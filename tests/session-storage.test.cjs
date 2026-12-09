const assert = require('node:assert/strict');
const test = require('node:test');
const load = require('./helpers/load-typescript.cjs');

function withWindow(t, value) {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', { value, configurable: true });
  t.after(() => {
    if (descriptor) Object.defineProperty(globalThis, 'window', descriptor);
    else delete globalThis.window;
  });
}

function tabStorage() {
  const values = new Map();
  return { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: (key) => values.delete(key) };
}

test('web sessions survive reload in the same tab but are absent in a new tab', async (t) => {
  const firstTab = tabStorage();
  const window = { sessionStorage: firstTab, get localStorage() { throw new Error('Persistent token storage must not be used'); } };
  withWindow(t, window);
  const first = load('src/lib/session-storage.web.ts').sessionStorage;
  await first.setItem('ymeal.session', 'session-value');
  const reload = load('src/lib/session-storage.web.ts').sessionStorage;
  assert.equal(await reload.getItem('ymeal.session'), 'session-value');
  window.sessionStorage = tabStorage();
  assert.equal(await reload.getItem('ymeal.session'), null);
});

test('web rendering without a browser reads no session', async (t) => {
  withWindow(t, undefined);
  const storage = load('src/lib/session-storage.web.ts').sessionStorage;
  assert.equal(await storage.getItem('ymeal.session'), null);
  await assert.rejects(() => storage.setItem('ymeal.session', 'value'), /indisponible/);
});

test('blocked browser session storage fails instead of falling back to persistent storage', async (t) => {
  withWindow(t, {
    get sessionStorage() { throw new Error('Storage blocked'); },
    get localStorage() { throw new Error('Persistent storage must not be used'); },
  });
  const storage = load('src/lib/session-storage.web.ts').sessionStorage;
  await assert.rejects(() => storage.setItem('ymeal.session', 'value'), /Storage blocked/);
});

test('native sessions use SecureStore for every token read, write and removal', async () => {
  const values = new Map();
  const storage = load('src/lib/session-storage.ts', {
    'expo-secure-store': {
      getItemAsync: async (key) => values.get(key) ?? null,
      setItemAsync: async (key, value) => values.set(key, value),
      deleteItemAsync: async (key) => values.delete(key),
    },
  }).sessionStorage;
  await storage.setItem('ymeal.session', 'secure-session');
  assert.equal(await storage.getItem('ymeal.session'), 'secure-session');
  await storage.removeItem('ymeal.session');
  assert.equal(await storage.getItem('ymeal.session'), null);
});
