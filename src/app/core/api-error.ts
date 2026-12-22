/** A failed call: the HTTP status and a sentence for the person. 0: no answer at all. 408: no answer in time. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}
