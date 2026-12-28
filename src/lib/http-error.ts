export class HttpError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = "HttpError";
  }
}

/** Translation key for a failed save. It separates "not saved" from "unknown": when no answer
 * arrives the server may still have saved it, and retrying blindly would create a duplicate. */
export function saveErrorKey(error: unknown): string {
  if (!(error instanceof HttpError)) return "common.saveUnconfirmed";
  if (error.status === 401) return "common.saveSessionExpired";
  if (error.status === 409) return "common.saveConflict";
  if (error.status === 502 || error.status === 504) return "common.saveUnconfirmed";
  return "common.saveFailed";
}
