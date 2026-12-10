import { RECIPE_IMAGE_FALLBACK } from "@/constants/recipePresentation";

// Photos illustratives par type de plat : aucun service de recherche ni clé API.
const IMAGES: { words: string[]; url: string }[] = [
  { words: ["carbonara"], url: "https://www.themealdb.com/images/media/meals/llcbn01574260722.jpg" },
  { words: ["curry", "cari", "tikka"], url: "https://images.unsplash.com/photo-1603894584373-5ac82b2ae398?auto=format&fit=crop&w=1200&q=80" },
  { words: ["pizza"], url: "https://images.unsplash.com/photo-1513104890138-7c749659a591?auto=format&fit=crop&w=1200&q=80" },
  { words: ["pates", "spaghetti", "pasta", "tagliatelle"], url: "https://images.unsplash.com/photo-1551183053-bf91a1d81141?auto=format&fit=crop&w=1200&q=80" },
  { words: ["soupe", "potage", "veloute"], url: "https://images.unsplash.com/photo-1547592180-85f173990554?auto=format&fit=crop&w=1200&q=80" },
  { words: ["salade", "bowl"], url: RECIPE_IMAGE_FALLBACK },
  { words: ["burger", "hamburger"], url: "https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=1200&q=80" },
  { words: ["gateau", "chocolat", "brownie"], url: "https://images.unsplash.com/photo-1578985545062-69928b1d9587?auto=format&fit=crop&w=1200&q=80" },
];

function imageForName(name?: string | null): string {
  const words = (name ?? "").toLowerCase().normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "").split(/[^a-z0-9]+/);
  return IMAGES.find((image) => image.words.some((word) => words.includes(word)))?.url ?? RECIPE_IMAGE_FALLBACK;
}

/** Interface asynchrone utilisée lors de la sauvegarde d'une recette IA. */
export async function findRecipeImage(name?: string | null): Promise<string> {
  return imageForName(name);
}

/** Conserve la photo de la recette ; sinon choisit une illustration stable. */
export function useRecipeImage(name?: string | null, image?: string | null): string {
  return image?.trim() || imageForName(name);
}
