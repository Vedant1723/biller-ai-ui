import { describe, expect, it, vi } from 'vitest';
import { ApiError } from './api-error';
import { ParsedDocument } from './models';
import { gzip, Job, PART, Step, Uploader } from './upload';

const pdf = (length: number) => {
  // Random bytes do not compress, like a PDF.
  const bytes = new Uint8Array(length);
  for (let i = 0; i < length; i += 65536) crypto.getRandomValues(bytes.subarray(i, i + 65536));
  return bytes;
};
// Some test DOMs have no File.arrayBuffer; browsers do.
const file = (name: string, bytes: Uint8Array) => ({ name, arrayBuffer: async () => bytes.slice().buffer as ArrayBuffer });
const bytesOf = (content: string) => Uint8Array.from(atob(content), (c) => c.charCodeAt(0));

interface Body {
  filename?: string;
  content?: string;
  encoding?: string;
  upload?: string;
  index?: number;
  parts?: number;
  size?: number;
  background?: boolean;
}

/** A proxy with a request limit in front of a backend that joins parts, with room for things to go wrong on the way. */
class Server {
  limit = 1_048_576;
  parts = true;
  gzip = true;
  background = true;
  requests: { path: string; body: Body; length: number; status: number }[] = [];
  received: Uint8Array | null = null;
  pauses: number[] = [];
  progress: Step[] = [];
  /** The answers to one look after another at a document that is read in the background. */
  looks: (Job | number)[] = [];
  open = 0;
  most = 0;
  /** Return a status to make this request fail on the way. */
  trouble: (path: string, body: Body, number: number) => number | undefined = () => undefined;
  private saved = new Map<string, string>();

  readonly uploader = new Uploader(
    async <T>(path: string, body: unknown): Promise<T> => {
      const sent = (body ?? {}) as Body;
      const length = JSON.stringify(body ?? {}).length;
      const request = { path, body: sent, length, status: 200 };
      this.requests.push(request);
      const number = this.requests.length;
      this.most = Math.max(this.most, ++this.open);
      await new Promise((done) => setTimeout(done, 1));
      this.open--;
      const fail = (status: number, message = `failed ${status}`): never => {
        request.status = status;
        throw new ApiError(status, message);
      };
      if (length > this.limit) fail(413);
      const trouble = this.trouble(path, sent, number);
      if (trouble !== undefined) fail(trouble);
      if (path.startsWith('documents/jobs/')) {
        const look = this.looks.shift();
        if (typeof look === 'number') fail(look);
        return (look ?? { operations: [] }) as T;
      }
      if (sent.background !== undefined && !this.background) fail(422, 'background: Extra inputs are not permitted');
      if (path === 'documents/parts') {
        if (!this.parts) fail(404, 'The deployed backend does not have this feature yet.');
        this.saved.set(`${sent.upload}:${sent.index}`, sent.content!);
        return {} as T;
      }
      if (sent.encoding && !this.gzip) fail(422, 'encoding: Invalid value.');
      let content = sent.content ? [sent.content] : [];
      if (sent.upload) {
        const pieces = Array.from({ length: sent.parts! }, (_, i) => this.saved.get(`${sent.upload}:${i}`));
        if (pieces.some((p) => p === undefined)) fail(409, 'Part of the file did not arrive. Upload it again.');
        content = pieces as string[];
      }
      const joined = content.map(bytesOf);
      this.received = new Uint8Array(joined.reduce((n, p) => n + p.length, 0));
      joined.reduce((at, piece) => (this.received!.set(piece, at), at + piece.length), 0);
      if (sent.size !== undefined) expect(this.received.length).toBe(sent.size);
      return (sent.background && this.looks.length ? this.looks.shift() : { operations: [] }) as T;
    },
    async (ms) => void this.pauses.push(ms),
  );

  upload(name: string, bytes: Uint8Array): Promise<ParsedDocument> {
    return this.uploader.document(file(name, bytes), (percent) => this.progress.push(percent));
  }
  paths() {
    return this.requests.map((r) => r.path);
  }
}

const same = (a: Uint8Array | null, b: Uint8Array) => !!a && a.length === b.length && a.every((value, i) => value === b[i]);

describe('uploading a document', () => {
  it('sends what fits as it is, in the form every backend version reads', async () => {
    const server = new Server();
    server.parts = server.gzip = false; // An old backend.
    const contract = new TextEncoder().encode(JSON.stringify({ openapi: '3.0.1', info: { description: 'meter token payment '.repeat(4500) } }));
    await server.upload('contract.json', contract);
    expect(Object.keys(server.requests[0].body)).toEqual(['filename', 'content']);
    expect(same(server.received, contract)).toBe(true);
    expect(server.progress).toEqual([null]);
  });

  it('sends a 913 KB PDF, which nginx refused, in parts under its limit', async () => {
    const server = new Server();
    const document = pdf(913_000);
    await server.upload('RURA.pdf', document);
    expect(server.paths()).toEqual(['documents/parts', 'documents/parts', 'documents']);
    expect(server.requests.every((r) => r.status === 200 && r.length < 1_000_000)).toBe(true);
    expect(server.requests[2].body).toEqual({ filename: 'RURA.pdf', upload: server.requests[0].body.upload, parts: 2, size: 913_000, background: true });
    expect(same(server.received, document)).toBe(true);
    expect(server.progress).toEqual([0, 66, 99, null]);
  });

  it('takes 10 MB, three parts at a time after the first', async () => {
    const server = new Server();
    const document = pdf(10_000_000);
    await server.upload('big.pdf', document);
    expect(server.paths().filter((p) => p === 'documents/parts')).toHaveLength(17);
    expect(server.most).toBe(3);
    expect(same(server.received, document)).toBe(true);
    const percents = server.progress.slice(0, -1) as number[];
    expect(percents).toEqual([...percents].sort((a, b) => a - b));
  });

  it('says page by page how far a long one is, and has the document in the end', async () => {
    const server = new Server();
    const at = (page: number, state: Job['state'] = 'reading'): Job => ({ job: 'j', state, page, pages: 212 });
    server.looks = [at(0, 'waiting'), at(1), 502, 0, at(212, 'sorting')];
    expect(await server.upload('a.pdf', pdf(300_000))).toEqual({ operations: [] });
    expect(server.progress).toEqual([null, at(0, 'waiting'), at(1), at(212, 'sorting')]);
    expect(server.requests.filter((r) => r.path === 'documents')).toHaveLength(1);
    expect(server.pauses).toEqual([700, 700, 700, 700, 700]);
  });

  it('sends a document again when the backend was restarted while it read, and says what is wrong with one', async () => {
    const server = new Server();
    const job: Job = { job: 'j', state: 'reading', page: 1, pages: 90 };
    server.looks = [job, 410];
    expect(await server.upload('a.pdf', pdf(300_000))).toEqual({ operations: [] });
    expect(server.requests.filter((r) => r.path === 'documents')).toHaveLength(2);
    server.looks = [job, 422];
    await expect(server.upload('a.pdf', pdf(300_000))).rejects.toMatchObject({ status: 422 });
    server.looks = [job, ...Array(20).fill(502)];
    await expect(server.upload('a.pdf', pdf(300_000))).rejects.toMatchObject({ status: 502 });
  });

  it('reads long documents the old way where the backend cannot do it in the background', async () => {
    const server = new Server();
    server.background = false;
    for (const more of [2, 1]) {
      server.requests = [];
      await server.upload('a.pdf', pdf(300_000));
      expect(server.requests).toHaveLength(more); // It remembers that.
    }
    expect(server.requests[0].body.background).toBeUndefined();
  });

  it('zips a large contract when that makes it fit in one request', async () => {
    if (!(await gzip(new Uint8Array([1])))) return; // This test DOM has no CompressionStream.
    const server = new Server();
    await server.upload('contract.json', new TextEncoder().encode('{"description": "' + 'meter token payment '.repeat(200_000) + '"}'));
    expect(server.paths()).toEqual(['documents']);
    expect(server.requests[0].body.encoding).toBe('gzip');
  });

  it.each([256 * 1024, 100 * 1024, 70 * 1024])('finds the size a stricter proxy accepts (%i bytes) and remembers it', async (limit) => {
    const server = new Server();
    server.limit = limit;
    const document = pdf(913_000);
    await server.upload('a.pdf', document);
    expect(same(server.received, document)).toBe(true);
    const refused = server.requests.filter((r) => r.status === 413).length;
    expect(refused).toBeGreaterThan(0);
    expect(refused).toBeLessThan(5);
    server.requests = [];
    await server.upload('b.pdf', document);
    expect(server.requests.some((r) => r.status === 413)).toBe(false);
    // A small file that no longer fits in one request goes in parts too.
    const small = pdf(200_000);
    await server.upload('c.pdf', small);
    expect(same(server.received, small)).toBe(true);
  });

  it('stops when even small requests are refused, and says where the limit is', async () => {
    const server = new Server();
    server.limit = 10_000;
    await expect(server.upload('a.pdf', pdf(913_000))).rejects.toThrow('A proxy in front of the backend refuses even small requests');
    expect(server.requests.length).toBeLessThan(7);
    server.requests = [];
    await expect(server.upload('tiny.pdf', pdf(20_000))).rejects.toThrow('refuses even small requests');
    expect(server.requests).toHaveLength(1);
  });

  it('sends lost parts again, whatever order the trouble comes in', async () => {
    for (const status of [0, 408, 500, 502, 503, 504]) {
      const server = new Server();
      const tried = new Set<number>();
      server.trouble = (path, body) => (path === 'documents/parts' && !tried.has(body.index!) ? (tried.add(body.index!), status) : undefined);
      const document = pdf(2_000_000);
      await server.upload('a.pdf', document);
      expect(same(server.received, document)).toBe(true);
      expect(server.pauses).toEqual([500, 500, 500, 500]);
    }
  });

  it('gives up on a part after three more tries, and sends nothing after that', async () => {
    const server = new Server();
    server.trouble = (path, body) => (path === 'documents/parts' && body.index === 1 ? 0 : undefined);
    await expect(server.upload('a.pdf', pdf(9_000_000))).rejects.toThrow('The connection was lost while the document was being sent');
    expect(server.requests.filter((r) => r.body.index === 1)).toHaveLength(4);
    expect(server.paths()).not.toContain('documents');
    const sent = server.requests.length;
    await new Promise((done) => setTimeout(done, 20));
    expect(server.requests.length).toBeLessThanOrEqual(sent + 2);
  });

  it('starts over once when the backend is missing something', async () => {
    const server = new Server();
    let lost = 1;
    server.trouble = (path) => (path === 'documents' && lost-- > 0 ? 409 : undefined);
    const document = pdf(913_000);
    await server.upload('a.pdf', document);
    expect(same(server.received, document)).toBe(true);
    expect(new Set(server.requests.map((r) => r.body.upload)).size).toBe(2); // Never mixed with the first try.
    lost = 5;
    await expect(server.upload('a.pdf', document)).rejects.toMatchObject({ status: 409 });
    expect(lost).toBe(3); // Once more, not for ever.
  });

  it('says that an older backend cannot take large documents yet', async () => {
    const old = new Server();
    old.parts = false;
    await expect(old.upload('a.pdf', pdf(913_000))).rejects.toThrow('Deploy the latest backend, then upload it again');
    expect(old.requests).toHaveLength(1);
    if (!(await gzip(new Uint8Array([1])))) return;
    const older = new Server();
    older.gzip = false;
    await expect(older.upload('a.json', new TextEncoder().encode('{"d": "' + 'meter '.repeat(400_000) + '"}'))).rejects.toThrow('Deploy the latest backend');
  });

  it('asks for the document again when a proxy says at once that it cannot reach the backend', async () => {
    const server = new Server();
    let down = 2;
    server.trouble = (path) => (path === 'documents' && down-- > 0 ? 502 : undefined);
    const document = pdf(913_000);
    await server.upload('a.pdf', document);
    expect(same(server.received, document)).toBe(true);
    expect(server.pauses).toEqual([1500, 4000]);
    // Down for longer: three tries, then the person decides.
    down = 99;
    server.requests = [];
    await expect(server.upload('a.pdf', pdf(1000))).rejects.toMatchObject({ status: 502 });
    expect(server.requests).toHaveLength(3);
  });

  it('waits for its turn while other large documents are read, without sending its parts again', async () => {
    const server = new Server();
    let before = 3;
    server.trouble = (path) => (path === 'documents' && before-- > 0 ? 429 : undefined);
    const document = pdf(913_000);
    await server.upload('a.pdf', document);
    expect([same(server.received, document), server.paths().filter((p) => p === 'documents/parts').length, server.pauses]).toEqual([true, 2, [3000, 3000, 3000]]);
    // Not for ever: then the person hears why.
    before = 99;
    server.requests = [];
    await expect(server.upload('a.pdf', pdf(1000))).rejects.toMatchObject({ status: 429 });
    expect(server.requests).toHaveLength(8);
  });

  it('does not ask again when the document itself is the trouble', async () => {
    const server = new Server();
    server.trouble = (path) => (path === 'documents' ? 504 : undefined);
    await expect(server.upload('a.pdf', pdf(913_000))).rejects.toThrow('Reading this document took too long');
    expect(server.paths().filter((p) => p === 'documents')).toHaveLength(1);
    // It was being read for a while, then the backend was gone: sending it to the next instance could stop that one too.
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      server.requests = [];
      server.trouble = (path) => (path === 'documents' ? (vi.setSystemTime(Date.now() + 5000), 502) : undefined);
      await expect(server.upload('a.pdf', pdf(1000))).rejects.toMatchObject({ status: 502 });
      expect(server.requests).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('says that a file is too large, and not that the backend is old', async () => {
    const uploader = new Uploader(async (path) => {
      if (path === 'documents/parts') return {} as never;
      throw new ApiError(422, 'size: Invalid value.');
    });
    await expect(uploader.document(file('all.pdf', pdf(21_465_261)))).rejects.toThrow('This file has 21.5 MB, which is more than can be read.');
  });

  it("passes the backend's own message on", async () => {
    const uploader = new Uploader(async () => {
      throw new ApiError(422, 'This PDF has no readable text, so it is probably scanned.');
    });
    await expect(uploader.document(file('scan.pdf', pdf(1000)))).rejects.toThrow('probably scanned');
  });
});
