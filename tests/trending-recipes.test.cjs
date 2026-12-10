const assert = require('node:assert/strict');
const test = require('node:test');
const load = require('./helpers/load-typescript.cjs');
const { normalizeTrendingRecipes } = load('src/lib/trendingRecipes.ts');

const recipes = [{ id: 8, name: 'Soupe', favorites_count: 7 }, { id: 2, name: 'Pizza', favorites_count: 3 }];

test('trending responses preserve server rank for direct and wrapped recipe lists', () => {
  for (const payload of [recipes, { recipes }, { data: { recipes } }, { data: recipes }]) {
    assert.deepEqual(normalizeTrendingRecipes(payload).recipes, recipes);
  }
  const window = { days: 30, since: '2026-11-10' };
  assert.deepEqual(normalizeTrendingRecipes({ window, data: { recipes } }).window, window);
});

test('an explicit empty trending list is different from an invalid API response', () => {
  assert.deepEqual(normalizeTrendingRecipes({ recipes: [] }).recipes, []);
  for (const payload of [null, {}, { message: 'Unavailable' }, { success: false, recipes: [] }, { recipes: 'invalid' }, { recipes: [{ name: 'Missing ID' }] }]) {
    assert.throws(() => normalizeTrendingRecipes(payload));
  }
});

test('trending service reads the authenticated API response and propagates failures', async () => {
  let failed = false;
  const calls = [];
  const service = load('src/services/recipes.ts', {
    './auth': { getSession: async () => ({ token: 'test-token' }) },
    '@/src/lib/api': {
      ApiError: class extends Error {},
      apiRequest: async (path, options) => {
        calls.push({ path, options });
        if (failed) throw new Error('Unavailable');
        return { data: { recipes } };
      },
    },
  });
  assert.deepEqual((await service.getTrendingRecipes()).recipes, recipes);
  assert.equal(calls[0].path, '/admin/recipes/trending');
  assert.equal(calls[0].options.token, 'test-token');
  failed = true;
  await assert.rejects(service.getTrendingRecipes(), /Unavailable/);
});
