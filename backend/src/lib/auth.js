// Express middleware: reads "Authorization: Bearer <jwt>" and sets req.user.
import { unauthorized } from './errors.js';

function bearer(req) {
  const header = req.get('authorization') ?? '';
  const [scheme, token] = header.split(' ');
  return scheme?.toLowerCase() === 'bearer' && token ? token : null;
}

export async function requireAuth(req, res, next) {
  const token = bearer(req);
  if (!token) throw unauthorized('Missing Authorization: Bearer <token> header');
  req.user = await req.ctx.auth.verify(token);
  next();
}

/** Like requireAuth, but anonymous requests pass through with req.user = null. */
export async function optionalAuth(req, res, next) {
  const token = bearer(req);
  req.user = token ? await req.ctx.auth.verify(token).catch(() => null) : null;
  next();
}
