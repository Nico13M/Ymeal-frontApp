export const SESSION_MAX_AGE_MS = 60 * 60 * 1000;

function jwtExpiresAt(token: string): number | null {
  try {
    const part = token.split('.')[1];
    if (!part || typeof atob !== 'function') return null;
    const base64 = part.replace(/-/g, '+').replace(/_/g, '/');
    const payload = JSON.parse(atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '=')));
    return typeof payload.exp === 'number' && Number.isFinite(payload.exp) ? payload.exp * 1000 : null;
  } catch { return null; }
}

export function getSessionTiming(token: string, issuedAt: number, serverExpiresAt?: number) {
  // Decoding exp only shortens the UI session; the backend still verifies the token.
  const deadlines = [issuedAt + SESSION_MAX_AGE_MS];
  const jwtExpiry = jwtExpiresAt(token);
  if (jwtExpiry !== null) deadlines.push(jwtExpiry);
  if (serverExpiresAt !== undefined && Number.isFinite(serverExpiresAt)) deadlines.push(serverExpiresAt);
  return { issuedAt, expiresAt: Math.min(...deadlines) };
}

export function getResponseExpiry(payload: unknown, receivedAt: number): number | undefined {
  if (!payload || typeof payload !== 'object') return undefined;
  const root = payload as Record<string, unknown>;
  const data = root.data && typeof root.data === 'object' ? root.data as Record<string, unknown> : {};
  const deadlines: number[] = [];
  for (const source of [root, data]) {
    const seconds = source.expires_in;
    if ((typeof seconds === 'number' || typeof seconds === 'string') && String(seconds).trim() && Number.isFinite(Number(seconds))) {
      deadlines.push(receivedAt + Number(seconds) * 1000);
    }
    const absolute = source.expires_at;
    if (typeof absolute === 'number' && Number.isFinite(absolute)) deadlines.push(absolute < 1e12 ? absolute * 1000 : absolute);
    else if (typeof absolute === 'string' && Number.isFinite(Date.parse(absolute))) deadlines.push(Date.parse(absolute));
  }
  return deadlines.length ? Math.min(...deadlines) : undefined;
}
