// Every error that this code throws on purpose.

const STATUS = {
  invalid_input: 400,
  bad_json: 400,
  unauthorized: 401,
  not_found: 404,
  method_not_allowed: 405,
  duplicate_sku: 409,
  too_large: 413,
  busy: 429,
  internal: 500,
} as const;

export type ErrorCode = keyof typeof STATUS;

/** Goes to the caller. The compiler refuses a code that is not in the list above. */
export class ApiError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  constructor(code: ErrorCode, message: string) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = STATUS[code];
  }
}

/** A failed SDK call. Goes to the log, never to the caller. */
export class DataStoreError extends Error {
  readonly code: string;
  readonly status: number | undefined;
  constructor(operation: string, thrown: unknown) {
    // The SDK often throws plain objects, which have no stack trace. Take chosen fields only:
    // the whole object can hold more than belongs in a log.
    const { code, message, statusCode } = (thrown ?? {}) as { code?: unknown; message?: unknown; statusCode?: unknown };
    super(`${operation}: ${typeof message === 'string' ? message : 'no message'}`);
    this.name = 'DataStoreError';
    this.code = typeof code === 'string' ? code : 'UNKNOWN';
    this.status = typeof statusCode === 'number' ? statusCode : undefined;
  }
}
