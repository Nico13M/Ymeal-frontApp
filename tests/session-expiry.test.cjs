const assert = require('node:assert/strict');
const test = require('node:test');
const load = require('./helpers/load-typescript.cjs');
const { getSessionTiming, getResponseExpiry, SESSION_MAX_AGE_MS } = load('src/lib/session-expiry.ts');

function jwt(exp) {
  return 'header.' + Buffer.from(JSON.stringify({ exp })).toString('base64url') + '.signature';
}

test('the earliest deadline wins between one hour, server metadata and JWT exp', () => {
  const now = 1800000000000;
  assert.equal(getSessionTiming('opaque', now).expiresAt, now + SESSION_MAX_AGE_MS);
  assert.equal(getSessionTiming(jwt(now / 1000 + 300), now, now + 600000).expiresAt, now + 300000);
  assert.equal(getSessionTiming(jwt(now / 1000 + 600), now, now + 120000).expiresAt, now + 120000);
  assert.equal(getSessionTiming(jwt(now / 1000 + 86400), now).expiresAt, now + SESSION_MAX_AGE_MS);
  assert.equal(getSessionTiming(jwt(now / 1000 - 1), now).expiresAt, now - 1000);
});

test('metadata expiry supports expires_in and absolute timestamps without accepting unlimited durations', () => {
  const now = 1800000000000;
  assert.equal(getResponseExpiry({ data: { expires_in: 120 } }, now), now + 120000);
  assert.equal(getResponseExpiry({ expires_in: 0 }, now), now);
  assert.equal(getResponseExpiry({ expires_at: (now + 60000) / 1000 }, now), now + 60000);
  assert.equal(getResponseExpiry({ expires_at: new Date(now + 60000).toISOString() }, now), now + 60000);
  assert.equal(getResponseExpiry({ expires_in: 'invalid' }, now), undefined);
  assert.equal(getSessionTiming('malformed.jwt.payload', now).expiresAt, now + SESSION_MAX_AGE_MS);
});
