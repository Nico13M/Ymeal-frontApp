const assert = require('node:assert/strict');
const test = require('node:test');
const load = require('./helpers/load-typescript.cjs');

function storedSession(session) {
  const issuedAt = Date.now();
  return JSON.stringify({ issuedAt, expiresAt: issuedAt + 3600000, ...session });
}

function fixture(initial) {
  let raw = initial;
  const removed = [];
  const legacyRemoved = [];
  const events = [];
  const auth = load('src/services/auth.ts', {
    '@react-native-async-storage/async-storage': {
      removeItem: async (key) => { legacyRemoved.push(key); },
    },
    '@/src/lib/session-events': { publishSessionEvent: (event) => events.push(event) },
    '@/src/lib/session-storage': { sessionStorage: {
      getItem: async () => raw,
      setItem: async (_key, value) => { raw = value; },
      removeItem: async (key) => { removed.push(key); raw = null; },
    } },
  });
  return { auth, removed, legacyRemoved, events, stored: () => raw };
}

test('missing, corrupt and empty stored sessions never authorize entry or make an API call', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => { throw new Error('Unexpected request'); });
  for (const raw of [null, 'invalid-json', 'null', '{}', JSON.stringify({ token: '   ' })]) {
    assert.equal(await fixture(raw).auth.verifyStoredSession(), null);
  }
  assert.equal(fetch.mock.callCount(), 0);
});

test('a stored token is accepted only after an authenticated server request succeeds', async (t) => {
  const session = { token: 'valid-token', user: { id: 7 } };
  const raw = storedSession(session);
  const f = fixture(raw);
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.ok(url.endsWith('/admin/user/preferences/person-count'));
    assert.equal(new Headers(options.headers).get('Authorization'), 'Bearer valid-token');
    assert.equal(options.credentials, 'include');
    return Response.json({ count: null });
  });
  assert.deepEqual(await f.auth.verifyStoredSession(), JSON.parse(raw));
  assert.equal(f.removed.length, 0);
});

test('expired tokens and expired cookie sessions are removed on server rejection', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({ message: 'Expired' }, { status: 401 }));
  for (const token of ['expired-token', '__cookie_session__']) {
    const f = fixture(storedSession({ token }));
    assert.equal(await f.auth.verifyStoredSession(), null);
    assert.equal(f.stored(), null);
    assert.deepEqual(f.removed, ['ymeal.session']);
  }
});

test('cookie sessions are validated without sending their local marker as a Bearer token', async (t) => {
  const f = fixture(storedSession({ token: '__cookie_session__', user: { id: 7 } }));
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    assert.equal(new Headers(options.headers).has('Authorization'), false);
    assert.equal(options.credentials, 'include');
    return Response.json({ count: 2 });
  });
  assert.ok(await f.auth.verifyStoredSession());
});

test('network and server failures block verification without deleting the stored session', async (t) => {
  const raw = storedSession({ token: 'valid-token' });
  const f = fixture(raw);
  const mock = t.mock.method(globalThis, 'fetch', async () => { throw new TypeError('Network unavailable'); });
  await assert.rejects(() => f.auth.verifyStoredSession(), /Impossible de contacter/);
  assert.equal(f.stored(), raw);
  for (const status of [403, 429, 500]) {
    mock.mock.mockImplementation(async () => Response.json({ message: 'Unavailable' }, { status }));
    await assert.rejects(() => f.auth.verifyStoredSession());
    assert.equal(f.stored(), raw);
  }
});

test('a late rejection for an old token cannot erase a newly saved session', async (t) => {
  const f = fixture(storedSession({ token: 'old-token' }));
  let release;
  let started;
  const requestStarted = new Promise((resolve) => { started = resolve; });
  t.mock.method(globalThis, 'fetch', () => {
    started();
    return new Promise((resolve) => { release = resolve; });
  });
  const verification = f.auth.verifyStoredSession();
  await requestStarted;
  const next = { token: 'new-token', user: { id: 8 } };
  await f.auth.saveSession(next);
  release(Response.json({ message: 'Expired' }, { status: 401 }));
  assert.equal(await verification, null);
  const stored = await f.auth.getSession();
  assert.equal(stored.token, next.token);
  assert.deepEqual(stored.user, next.user);
  assert.equal(f.removed.length, 0);
});

test('a failed login does not invalidate a session; a rejected private request does', async (t) => {
  const bus = load('src/lib/session-events.ts');
  const api = load('src/lib/api.ts', { '@/src/lib/session-events': bus });
  const events = [];
  const unsubscribe = bus.subscribeSessionEvents((event) => events.push(event));
  t.after(unsubscribe);
  t.mock.method(globalThis, 'fetch', async () => Response.json({}, { status: 401 }));
  await assert.rejects(() => api.apiRequest('/admin/auth/login', { method: 'POST' }));
  assert.equal(events.length, 0);
  await assert.rejects(() => api.apiRequest('/admin/recipes/1', { token: 'expired-token' }));
  assert.deepEqual(events, [{ type: 'rejected', token: 'expired-token' }]);
  await assert.rejects(() => api.apiRequest('/admin/user/preferences/person-count'));
  assert.deepEqual(events[1], { type: 'rejected', token: null });
});

test('the screen guard remains closed when anonymous, even after verification finishes', () => {
  let state = { checking: true, session: null };
  const useRequireAuth = load('src/hooks/useRequireAuth.tsx', {
    '@/src/context/SessionProvider': { useSession: () => state },
  }).default;
  assert.equal(useRequireAuth().checking, true);
  state = { checking: false, session: null };
  assert.equal(useRequireAuth().checking, true);
  state = { checking: false, session: { token: 'verified' } };
  assert.equal(useRequireAuth().checking, false);
});

test('local expiry removes the token and publishes logout without waiting for an API request', async (t) => {
  const now = 1800000000000;
  t.mock.method(Date, 'now', () => now);
  t.mock.method(globalThis, 'fetch', async () => { throw new Error('Unexpected request'); });
  const f = fixture(storedSession({ token: 'expired', expiresAt: now }));
  assert.equal(await f.auth.verifyStoredSession(), null);
  assert.equal(f.stored(), null);
  assert.deepEqual(f.events.at(-1), { type: 'updated', session: null });
  assert.equal(fetch.mock.callCount(), 0);
});

test('reading and resaving a session never extend its original deadline', async (t) => {
  let now = 1800000000000;
  t.mock.method(Date, 'now', () => now);
  const f = fixture(null);
  await f.auth.saveSession({ token: 'opaque-token' });
  const original = JSON.parse(f.stored());
  assert.equal(original.expiresAt, now + 3600000);
  now += 20 * 60 * 1000;
  const read = await f.auth.getSession();
  await f.auth.saveSession(read);
  assert.equal(JSON.parse(f.stored()).expiresAt, original.expiresAt);
  now = original.expiresAt;
  assert.equal(await f.auth.getSession(), null);
});

test('old sessions without a deadline are discarded and the legacy storage is cleaned', async () => {
  const f = fixture(JSON.stringify({ token: 'old-unlimited-token' }));
  assert.equal(await f.auth.getSession(), null);
  assert.equal(f.stored(), null);
  assert.deepEqual(f.legacyRemoved, ['@ymeal/session']);
});

test('login reads expires_in from the server and saving preserves the shorter deadline', async (t) => {
  const now = 1800000000000;
  t.mock.method(Date, 'now', () => now);
  t.mock.method(globalThis, 'fetch', async () => Response.json({ data: { token: 'server-token', expires_in: 300, user: { id: 7 } } }));
  const f = fixture(null);
  const session = await f.auth.loginRequest({ email: 'one@example.test', password: 'test-password' });
  assert.equal(session.expiresAt, now + 300000);
  await f.auth.saveSession(session);
  assert.equal(JSON.parse(f.stored()).expiresAt, now + 300000);
});

test('a session that expires during server verification is never returned as authenticated', async (t) => {
  let now = 1800000000000;
  t.mock.method(Date, 'now', () => now);
  const f = fixture(storedSession({ token: 'valid-token', expiresAt: now + 1000 }));
  t.mock.method(globalThis, 'fetch', async () => {
    now += 2000;
    return Response.json({ count: 2 });
  });
  assert.equal(await f.auth.verifyStoredSession(), null);
  assert.equal(f.stored(), null);
});
