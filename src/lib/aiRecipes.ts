/** Métadonnées IA renvoyées par le serveur, complétées par les créations locales. */
type AiRecipe = {
  id?: number | string;
  is_ai?: boolean | number | string;
  isAi?: boolean;
  source?: string | null;
  description?: string | null;
};

const STORAGE_KEY = "@ymeal/ai_recipe_ids";
const recipeIds = new Set<number>();
let loading: Promise<void> | undefined;
let writes = Promise.resolve();

export async function loadAiRecipeIds(): Promise<Set<number>> {
  if (!loading) {
    loading = (async () => {
      try {
        const { default: storage } = await import("@react-native-async-storage/async-storage");
        const raw = await storage.getItem(STORAGE_KEY);
        const ids: unknown = raw ? JSON.parse(raw) : [];
        if (Array.isArray(ids)) {
          ids.forEach((id) => {
            if (typeof id === "number" && Number.isSafeInteger(id) && id > 0) recipeIds.add(id);
          });
        }
      } catch {
        // Le stockage peut être indisponible pendant le rendu web côté serveur.
        loading = undefined;
      }
    })();
  }
  await loading;
  return new Set(recipeIds);
}

export async function rememberAiRecipe(id: number): Promise<void> {
  if (!Number.isSafeInteger(id) || id <= 0) return;
  recipeIds.add(id);
  await loadAiRecipeIds();
  writes = writes.then(async () => {
    try {
      const { default: storage } = await import("@react-native-async-storage/async-storage");
      await storage.setItem(STORAGE_KEY, JSON.stringify([...recipeIds]));
    } catch {
      // Une recette déjà créée reste utilisable si la persistance locale échoue.
    }
  });
  await writes;
}

export function isAiRecipe(recipe: AiRecipe | null | undefined): boolean {
  if (!recipe) return false;
  return recipe.isAi === true ||
    recipe.is_ai === true || recipe.is_ai === 1 || recipe.is_ai === "1" || recipe.is_ai === "true" ||
    ["ai", "ia"].includes(recipe.source?.trim().toLowerCase() ?? "") ||
    (recipe.id != null && recipeIds.has(Number(recipe.id)));
}

// Ne pas identifier une recette comme IA sur son seul titre ou son prix.
const PRICE_LINE = /^[\t ]*(?:💰[\t ]*)?Prix estim[ée]+[\t ]*:[^\r\n]*/gim;

export function extractPriceLine(description?: string | null): string | null {
  return description?.match(PRICE_LINE)?.[0]?.trim() ?? null;
}

export function stripPriceLine(description?: string | null): string {
  return (description ?? "").replace(PRICE_LINE, "").replace(/\n{3,}/g, "\n\n").trim();
}
