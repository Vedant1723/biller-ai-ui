import { ApiError } from './api-error';
import { ParsedDocument } from './models';

/**
 * Sends a document in requests small enough for whatever proxy stands in front of the backend.
 *
 * A proxy answers 413 to a request over its limit (ingress-nginx: 1 MB unless it is raised), and the backend never sees it.
 * So a document goes whole when it fits, gzipped when that makes it fit, and in parts otherwise. When even a part is refused,
 * the parts get smaller. A part that is lost on the way is sent again, and the backend reads the document only when all of it
 * has arrived.
 *
 * A long manual takes longer to read than a gateway waits. The backend then answers with a job, which says how far it is until
 * it has the document.
 */

/** Bytes of the document per request: base64 makes 600 KB about 800 KB, which is under nginx's default limit. */
export const PART = 600_000;
const SMALLEST = 50_000;
const AT_ONCE = 3;
/** Pauses in milliseconds before a part is sent again, and before the document is asked for again. */
const PART_PAUSES = [500, 1500, 4000];
const READ_PAUSES = [1500, 4000];
/** Large documents are read one after the other. The backend says 429 while others are before this one, and keeps its parts. */
const TURNS = 8;
const TURN_PAUSE = 3000;
/** A proxy that cannot reach the backend says so at once. A document that stops the backend takes longer, and would stop the next instance too. */
const AT_ONCE_MS = 3000;

/** Smaller files are read within a second or two, by every version of the backend. */
const LONG = 100_000;
/** Between two looks at a job. Later on they are further apart. */
const LOOK_PAUSES = [700, 1000, 2000];
/** A job is asked for again when the network or a proxy fails this many times in a row. */
const LOST = 15;

/** What the backend says about a document that it reads in the background. */
export interface Job {
  job: string;
  state: 'waiting' | 'reading' | 'sorting';
  page: number;
  pages: number;
}
/** Percent sent, null once everything has arrived, and how far it is when the backend reads for longer. */
export type Step = number | null | Job;
export type Progress = (step: Step) => void;
type Send = <T>(path: string, body: unknown) => Promise<T>;
interface Source {
  name: string;
  arrayBuffer(): Promise<ArrayBuffer>;
}

const statusOf = (error: unknown) => (error instanceof ApiError ? error.status : -1);

export class Uploader {
  /** What fits in one request here. Smaller once a proxy has refused more, until the page is reloaded. */
  private size = PART;
  /** Whether this backend reads long documents in the background. */
  private background = true;

  constructor(
    private readonly send: Send,
    private readonly pause = (ms: number) => new Promise<void>((done) => setTimeout(done, ms)),
  ) {}

  async document(file: Source, progress: Progress = () => undefined): Promise<ParsedDocument> {
    const bytes = new Uint8Array(await file.arrayBuffer());
    let packed: Uint8Array | null | undefined;
    for (let restarted = false; ; ) {
      // Sent as it is whenever it fits, which every version of the backend can read.
      const large = bytes.length > this.size;
      if (large && packed === undefined) packed = await smaller(bytes);
      const data = (large && packed) || bytes;
      const extra = { ...(data === bytes ? {} : { encoding: 'gzip' }), ...(bytes.length > LONG && this.background ? { background: true } : {}) };
      try {
        if (data.length > this.size) return await this.inParts(file.name, data, extra, progress);
        progress(null);
        return await this.read({ filename: file.name, content: base64(data), ...extra }, progress);
      } catch (error) {
        const refused = Math.min(data.length, this.size);
        if (statusOf(error) === 413 && refused > SMALLEST) this.size = Math.max(SMALLEST, Math.floor(refused / 2));
        // Something did not arrive, or the answer got lost after the backend had already deleted the parts.
        // 410: the backend was restarted while it read.
        else if ((statusOf(error) === 409 || statusOf(error) === 410) && !restarted) restarted = true;
        else if (this.background && statusOf(error) === 422 && /^background\b/.test((error as ApiError).message)) this.background = false;
        else throw explained(error, large, bytes.length);
      }
    }
  }

  private async inParts(filename: string, data: Uint8Array, extra: object, progress: Progress): Promise<ParsedDocument> {
    const size = this.size;
    const parts = Math.ceil(data.length / size);
    // getRandomValues also works on pages without HTTPS, unlike randomUUID.
    const upload = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
    let sent = 0;
    let next = 1;
    let failed = false;
    const one = async (index: number) => {
      const part = data.subarray(index * size, (index + 1) * size);
      try {
        // No answer in time has already cost minutes, so that is tried again only once.
        const again = (status: number, attempt: number) => (status === 408 ? attempt === 0 : [0, 429, 500, 502, 503, 504].includes(status));
        await this.retry(PART_PAUSES, again, () => this.send('documents/parts', { upload, index, content: base64(part) }));
      } catch (error) {
        failed = true;
        throw error;
      }
      sent += part.length;
      if (!failed) progress(Math.min(99, Math.round((sent / data.length) * 100)));
    };
    progress(0);
    // The first one goes alone: it shows whether this size gets through, and whether this backend takes parts at all.
    await one(0);
    await Promise.all(
      Array.from({ length: AT_ONCE }, async () => {
        while (next < parts && !failed) await one(next++);
      }),
    );
    progress(null);
    return this.read({ filename, upload, parts, size: data.length, ...extra }, progress);
  }

  private async read(body: object, progress: Progress): Promise<ParsedDocument> {
    for (let turn = 1; ; turn++) {
      try {
        const answer = await this.retry(READ_PAUSES, (status, _attempt, took) => [0, 502, 503].includes(status) && took < AT_ONCE_MS, () => this.send<ParsedDocument | Job>('documents', body));
        return 'job' in answer ? await this.waitFor(answer, progress) : answer;
      } catch (error) {
        if (statusOf(error) === 504 || statusOf(error) === 408)
          throw new ApiError(504, 'Reading this document took too long. Upload only the pages that describe the APIs.');
        if (statusOf(error) !== 429 || turn === TURNS) throw error;
        await this.pause(TURN_PAUSE);
      }
    }
  }

  /** Asks how far a job is until the document is there. */
  private async waitFor(job: Job, progress: Progress): Promise<ParsedDocument> {
    progress(job);
    for (let looks = 0, lost = 0; ; looks++) {
      await this.pause(LOOK_PAUSES[Math.min(Math.floor(looks / 20), LOOK_PAUSES.length - 1)]);
      try {
        const answer = await this.send<ParsedDocument | Job>(`documents/jobs/${job.job}`, undefined);
        if (!('job' in answer)) return answer;
        progress(answer);
        lost = 0;
      } catch (error) {
        if (![0, 404, 408, 500, 502, 503].includes(statusOf(error)) || ++lost === LOST) throw error;
      }
    }
  }

  private async retry<T>(pauses: number[], again: (status: number, attempt: number, took: number) => boolean, call: () => Promise<T>): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      const started = Date.now();
      try {
        return await call();
      } catch (error) {
        if (attempt >= pauses.length || !again(statusOf(error), attempt, Date.now() - started)) throw error;
        await this.pause(pauses[attempt]);
      }
    }
  }
}

function explained(error: unknown, large: boolean, bytes: number): unknown {
  const status = statusOf(error);
  const say = (text: string) => new ApiError(status, text);
  if (status === 413) return say('A proxy in front of the backend refuses even small requests. Its request size limit has to be raised.');
  if (!large) return error;
  // All parts arrived, so this backend takes parts. What it refuses is how large they are together.
  if (status === 422 && /^size\b/.test((error as ApiError).message))
    return say(`This file has ${(bytes / 1_000_000).toFixed(1)} MB, which is more than can be read. The limit is 10 MB, unless it was changed on the backend. Upload only the pages that describe the APIs.`);
  if (status === 404 || (status === 422 && /^(encoding|upload|parts|content)\b/.test((error as ApiError).message)))
    return say('This document is too large for one request, and the deployed backend cannot take it in parts yet. Deploy the latest backend, then upload it again.');
  if (status === 0 || status === 408) return say('The connection was lost while the document was being sent. Check your network or VPN, then upload it again.');
  return error;
}

/** The gzipped bytes when that saves at least 10%, which it does for JSON, YAML and XML; PDF, Word and Excel are compressed already. */
async function smaller(bytes: Uint8Array): Promise<Uint8Array | null> {
  const packed = await gzip(bytes);
  return packed && packed.length < bytes.length * 0.9 ? packed : null;
}

/** gzip with the browser's own CompressionStream; null where the browser has none. */
export async function gzip(bytes: Uint8Array): Promise<Uint8Array | null> {
  if (typeof CompressionStream === 'undefined') return null;
  try {
    const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new CompressionStream('gzip'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  } catch {
    return null;
  }
}

export function base64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 32768) binary += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return btoa(binary);
}
