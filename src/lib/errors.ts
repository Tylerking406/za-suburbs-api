export class HttpError extends Error {
  constructor(
    public readonly statusCode: number,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
  }
}

export class UpstreamError extends Error {
  constructor(
    public readonly service: string,
    message: string,
  ) {
    super(`${service}: ${message}`);
  }
}
