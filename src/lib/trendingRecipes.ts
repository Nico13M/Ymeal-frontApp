import type { TrendingRecipesResult, RecipeMinimal } from "@/src/services/recipes";

/** Accepte la réponse directe ou enveloppée, sans confondre erreur et liste vide. */
export function normalizeTrendingRecipes(payload: unknown): TrendingRecipesResult {
  let current = payload;
  let window: TrendingRecipesResult["window"];
  for (let depth = 0; depth < 5; depth += 1) {
    if (Array.isArray(current)) {
      if (!current.every((recipe) => recipe && typeof recipe === "object" &&
        Number.isSafeInteger(recipe.id) && recipe.id > 0 && typeof recipe.name === "string")) {
        throw new Error("Les recettes tendances reçues sont invalides.");
      }
      return { recipes: current as RecipeMinimal[], total_results: current.length, ...(window ? { window } : {}) };
    }
    if (!current || typeof current !== "object") break;
    const record = current as Record<string, unknown>;
    if (record.success === false) break;
    const period = record.window as { days?: unknown; since?: unknown } | undefined;
    if (period && typeof period.days === "number" && period.days > 0 && typeof period.since === "string") {
      window = { days: period.days, since: period.since };
    }
    if (Array.isArray(record.recipes)) current = record.recipes;
    else if (record.data !== undefined) current = record.data;
    else break;
  }
  throw new Error("Impossible de lire les recettes tendances. Réessaie dans un instant.");
}
