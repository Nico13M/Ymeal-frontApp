const assert = require("node:assert/strict");
const test = require("node:test");
const load = require("./helpers/load-typescript.cjs");

test("AI creation IDs survive a reload and do not classify ordinary recipes by their price", async () => {
  let saved = JSON.stringify([12, "invalid", -1]);
  const mocks = {
    "@react-native-async-storage/async-storage": {
      getItem: async () => saved,
      setItem: async (_, value) => { saved = value; },
    },
  };
  const helpers = load("src/lib/aiRecipes.ts", mocks);
  await Promise.all([helpers.rememberAiRecipe(20), helpers.rememberAiRecipe(21)]);
  const reloaded = load("src/lib/aiRecipes.ts", mocks);
  await reloaded.loadAiRecipeIds();
  for (const id of [12, 20, 21]) assert.equal(reloaded.isAiRecipe({ id }), true);
  assert.equal(reloaded.isAiRecipe({ id: 99, description: "Prix estimé : 5 €" }), false);
  assert.equal(reloaded.isAiRecipe({ is_ai: true }), true);
  assert.equal(reloaded.isAiRecipe({ source: "AI" }), true);
});

test("unavailable local storage does not prevent using a newly created AI recipe", async () => {
  const helpers = load("src/lib/aiRecipes.ts", {
    "@react-native-async-storage/async-storage": {
      getItem: async () => { throw new Error("Unavailable"); },
      setItem: async () => { throw new Error("Unavailable"); },
    },
  });
  await helpers.rememberAiRecipe(42);
  assert.equal(helpers.isAiRecipe({ id: 42 }), true);
});

test("hiding the estimated price preserves ingredients and steps", () => {
  const helpers = load("src/lib/aiRecipes.ts", {});
  const description = "Ingrédients :\n- Riz\n\n💰 Prix estimé : 6,50 €\n\nÉtapes : cuire.";
  assert.equal(helpers.extractPriceLine(description), "💰 Prix estimé : 6,50 €");
  assert.equal(helpers.stripPriceLine(description), "Ingrédients :\n- Riz\n\nÉtapes : cuire.");
  assert.equal(helpers.stripPriceLine(null), "");
});

test("recipe images preserve uploaded photos and use a stable matching illustration", async () => {
  const images = load("src/lib/recipeImage.ts");
  const photo = "data:image/png;base64,example";
  assert.equal(images.useRecipeImage("Pizza", photo), photo);
  assert.equal(images.useRecipeImage("Pâtes carbonara", null), await images.findRecipeImage("Pâtes carbonara"));
  assert.notEqual(await images.findRecipeImage("Pizza"), await images.findRecipeImage("Soupe"));
  assert.match(images.useRecipeImage(undefined, null), /^https:\/\//);
});
