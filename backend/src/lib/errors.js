// One consistent JSON error format for the whole API:
//   { "error": { "code": "section_not_found", "message": "Section CSE999-1 does not exist" } }

export class HttpError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const badRequest = (message, code = 'bad_request') => new HttpError(400, code, message);
export const unauthorized = (message = 'Authentication required', code = 'unauthorized') => new HttpError(401, code, message);
export const forbidden = (message = 'Forbidden', code = 'forbidden') => new HttpError(403, code, message);
export const notFound = (message = 'Not found', code = 'not_found') => new HttpError(404, code, message);

export function notFoundHandler(req, res) {
  res.status(404).json({ error: { code: 'route_not_found', message: `No route for ${req.method} ${req.originalUrl}` } });
}

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  // Malformed JSON bodies from express.json()
  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({ error: { code: 'invalid_json', message: 'Request body is not valid JSON' } });
  }
  const status = err instanceof HttpError ? err.status : 500;
  if (status >= 500) console.error('[api] unhandled error:', err);
  const body = {
    error: {
      code: err instanceof HttpError ? err.code : 'internal_error',
      message: err instanceof HttpError ? err.message : 'Something went wrong. Please try again.',
    },
  };
  if (err instanceof HttpError && err.details) body.error.details = err.details;
  res.status(status).json(body);
}
