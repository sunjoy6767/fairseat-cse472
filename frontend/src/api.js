// Tiny fetch wrapper. Always relative /api URLs: never hardcode a host.

export class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

let currentToken = null;
let onUnauthorized = () => {};

export function setToken(token) {
  currentToken = token;
}
export function setUnauthorizedHandler(fn) {
  onUnauthorized = fn;
}

export async function api(path, { method = 'GET', body, signal } = {}) {
  let res;
  try {
    res = await fetch(`/api${path}`, {
      method,
      signal,
      headers: {
        Accept: 'application/json',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(currentToken ? { Authorization: `Bearer ${currentToken}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    throw new ApiError(0, 'network_error', 'Cannot reach the FairSeat API. Is the server running?');
  }

  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const code = data?.error?.code ?? 'http_error';
    const message = data?.error?.message ?? `Request failed (${res.status})`;
    if (res.status === 401 && currentToken) onUnauthorized();
    throw new ApiError(res.status, code, message);
  }
  return { status: res.status, data };
}
