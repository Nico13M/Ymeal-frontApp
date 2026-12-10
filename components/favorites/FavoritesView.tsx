import ScreenHeader from "@/components/ui/ScreenHeader";
import { brandGradient, palette, radius, shadow } from "@/constants/design";
import { translateDifficulty } from "@/constants/recipePresentation";
import useRequireAuth from "@/src/hooks/useRequireAuth";
import { isAiRecipe, loadAiRecipeIds } from "@/src/lib/aiRecipes";
import { ingredientMatches } from "@/src/lib/ingredientName";
import { notify } from "@/src/lib/notify";
import { useRecipeImage } from "@/src/lib/recipeImage";
import {
  getFavorites,
  getRecipe,
  getRecipes,
  removeFromFavorites,
  type RecipeFull,
  type RecipeMinimal,
} from "@/src/services/recipes";
import { Ionicons } from "@expo/vector-icons";
import { useIsFocused } from "@react-navigation/native";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  FlatList,
  Image,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";

type SortKey = "default" | "fast" | "slow";
type TimeBand = "15" | "30" | "60" | "60+";

const SORTS: { key: SortKey; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { key: "default", label: "Récents", icon: "heart-outline" },
  { key: "fast", label: "Plus rapides", icon: "flash-outline" },
  { key: "slow", label: "Plus longues", icon: "hourglass-outline" },
];
const TIME_BANDS: { key: TimeBand; label: string; test: (m: number) => boolean }[] = [
  { key: "15", label: "≤ 15 min", test: (m) => m <= 15 },
  { key: "30", label: "≤ 30 min", test: (m) => m <= 30 },
  { key: "60", label: "≤ 1 h", test: (m) => m <= 60 },
  { key: "60+", label: "> 1 h", test: (m) => m > 60 },
];

type FavoriteItem = {
  id: number;
  name: string;
  image: string | null;
  difficulty: string | null;
  totalTime: number;
  isAi: boolean;
  /** ingrédients (structurés, ou lignes « - … » de la description pour l'IA) */
  ingredients: string[];
  /** ordre d'origine (favoris les plus récents d'abord) */
  order: number;
};

function ingredientNamesOf(recipe: Partial<RecipeFull> | null | undefined): string[] {
  if (!recipe) return [];
  const structured = (recipe.nutrition?.ingredients ?? []).map((i) => i.name).filter(Boolean);
  if (structured.length) return structured;
  return (recipe.description ?? "")
    .split("\n")
    .filter((l) => /^\s*[-*•]\s+\S/.test(l))
    .map((l) => l.replace(/^\s*[-*•]\s+/, "").replace(/\s*[:(–-].*$/, "").trim())
    .filter(Boolean);
}

export default function FavoritesView({ showBack = false }: { showBack?: boolean }) {
  const router = useRouter();
  const { checking } = useRequireAuth();
  const isFocused = useIsFocused();

  const [favorites, setFavorites] = useState<FavoriteItem[]>([]);
  const scrollY = useRef(new Animated.Value(0)).current;
  const onScroll = useMemo(
    () => Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], { useNativeDriver: false }),
    [scrollY],
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [ingredientQuery, setIngredientQuery] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("default");
  const [timeBand, setTimeBand] = useState<TimeBand | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [favs, all] = await Promise.all([
        getFavorites(),
        getRecipes().catch(() => [] as RecipeFull[]),
        loadAiRecipeIds(),
      ]);
      // Détails (ingrédients, description) : liste complète, sinon recette par recette
      const byId = new Map<number, RecipeFull>(all.map((r) => [r.id, r]));
      const missing = favs.filter((f) => !byId.has(f.id)).slice(0, 30);
      const extra = await Promise.all(missing.map((f) => getRecipe(f.id).catch(() => null)));
      extra.forEach((r) => {
        if (r) byId.set(r.id, r);
      });

      setFavorites(
        favs.map((f: RecipeMinimal, order) => {
          const full = byId.get(f.id);
          const timing = full?.timing ?? f.timing;
          return {
            id: f.id,
            name: f.name ?? full?.name ?? "",
            image: f.image ?? full?.image ?? null,
            difficulty: f.difficulty ?? full?.difficulty ?? null,
            totalTime: (timing?.prep_time ?? 0) + (timing?.duration ?? 0),
            isAi: isAiRecipe(full ?? (f as unknown as RecipeFull)),
            ingredients: ingredientNamesOf(full),
            order,
          };
        }),
      );
    } catch {
      setError("Impossible de charger tes favoris.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!checking && isFocused) void load();
  }, [checking, isFocused, load]);

  const removeFavorite = async (id: number) => {
    const previous = favorites;
    setFavorites((prev) => prev.filter((r) => r.id !== id));
    try {
      await removeFromFavorites(id);
    } catch (e) {
      setFavorites(previous);
      notify("Favoris", e instanceof Error ? e.message : "Impossible de retirer ce favori.");
    }
  };

  const visible = useMemo(() => {
    const q = ingredientQuery.trim();
    const band = TIME_BANDS.find((b) => b.key === timeBand);
    const list = favorites.filter(
      (f) =>
        (!q || f.ingredients.some((n) => ingredientMatches(n, q)) || ingredientMatches(f.name, q)) &&
        (!band || band.test(f.totalTime)),
    );
    if (sortKey === "fast") return [...list].sort((a, b) => a.totalTime - b.totalTime);
    if (sortKey === "slow") return [...list].sort((a, b) => b.totalTime - a.totalTime);
    return [...list].sort((a, b) => a.order - b.order);
  }, [favorites, ingredientQuery, sortKey, timeBand]);

  const filtering = ingredientQuery.trim().length > 0 || timeBand !== null || sortKey !== "default";

  if (checking) return null;

  return (
    <View style={styles.container}>
      <StatusBar backgroundColor={palette.primary} barStyle="light-content" />
      <ScreenHeader
        title="Mes Favoris"
        subtitle={
          favorites.length > 0
            ? `${favorites.length} recette${favorites.length > 1 ? "s" : ""} sauvegardée${favorites.length > 1 ? "s" : ""}`
            : "Toutes tes recettes sauvegardées"
        }
        onBack={showBack ? () => router.back() : undefined}
        scrollY={scrollY}
        collapsible={
          favorites.length > 0 ? (
            <View style={styles.searchBar}>
              <Ionicons name="nutrition-outline" size={19} color={palette.primaryDark} />
              <TextInput
                value={ingredientQuery}
                onChangeText={setIngredientQuery}
                placeholder="Rechercher un ingrédient (ex : tomate)"
                placeholderTextColor={palette.textFaint}
                style={styles.searchInput}
                returnKeyType="search"
              />
              {ingredientQuery.length > 0 && (
                <TouchableOpacity onPress={() => setIngredientQuery("")} hitSlop={8}>
                  <Ionicons name="close-circle" size={19} color={palette.textFaint} />
                </TouchableOpacity>
              )}
            </View>
          ) : undefined
        }
      />

      {loading && favorites.length === 0 ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={palette.primary} />
        </View>
      ) : (
        <FlatList
          data={visible}
          onScroll={onScroll}
          scrollEventThrottle={16}
          keyExtractor={(item) => item.id.toString()}
          contentContainerStyle={styles.list}
          onRefresh={load}
          refreshing={loading}
          ListHeaderComponent={
            <View>
              {error ? <Text style={styles.error}>{error}</Text> : null}
              {favorites.length > 0 && (
                <View style={styles.tools}>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
                    {SORTS.map((o) => {
                      const on = sortKey === o.key;
                      return (
                        <TouchableOpacity
                          key={o.key}
                          style={[styles.chip, on && styles.chipOn]}
                          onPress={() => setSortKey(o.key)}
                        >
                          <Ionicons name={o.icon} size={14} color={on ? "#FFF" : palette.textMuted} />
                          <Text style={[styles.chipText, on && styles.chipTextOn]}>{o.label}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
                    <Ionicons name="time-outline" size={16} color={palette.primaryDark} style={{ alignSelf: "center" }} />
                    {TIME_BANDS.map((o) => {
                      const on = timeBand === o.key;
                      return (
                        <TouchableOpacity
                          key={o.key}
                          style={[styles.chip, styles.chipSmall, on && styles.chipOn]}
                          onPress={() => setTimeBand(on ? null : o.key)}
                        >
                          <Text style={[styles.chipText, on && styles.chipTextOn]}>{o.label}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>
                  {filtering && (
                    <View style={styles.resultRow}>
                      <Text style={styles.resultCount}>
                        {visible.length} / {favorites.length} favori{favorites.length > 1 ? "s" : ""}
                      </Text>
                      <TouchableOpacity
                        style={styles.resetBtn}
                        onPress={() => {
                          setIngredientQuery("");
                          setTimeBand(null);
                          setSortKey("default");
                        }}
                      >
                        <Ionicons name="refresh" size={14} color={palette.primaryDark} />
                        <Text style={styles.resetText}>Réinitialiser</Text>
                      </TouchableOpacity>
                    </View>
                  )}
                </View>
              )}
            </View>
          }
          renderItem={({ item }) => (
            <FavoriteRow
              item={item}
              highlight={ingredientQuery.trim()}
              onOpen={() => router.push(`/recipe/${item.id}`)}
              onRemove={() => removeFavorite(item.id)}
            />
          )}
          ListEmptyComponent={
            favorites.length > 0 ? (
              <View style={styles.empty}>
                <Ionicons name="search-outline" size={56} color="#E5D5BF" />
                <Text style={styles.emptyText}>
                  Aucun favori ne correspond{ingredientQuery.trim() ? ` à « ${ingredientQuery.trim()} »` : ""}.
                </Text>
              </View>
            ) : (
              <View style={styles.empty}>
                <Ionicons name="heart-outline" size={72} color="#E5D5BF" />
                <Text style={styles.emptyText}>Aucune recette enregistrée</Text>
                <TouchableOpacity
                  onPress={() => router.push("/recipes")}
                  activeOpacity={0.9}
                  style={{ borderRadius: radius.pill, ...shadow.soft }}
                >
                  <LinearGradient colors={brandGradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.cta}>
                    <Text style={styles.ctaText}>Parcourir les recettes</Text>
                  </LinearGradient>
                </TouchableOpacity>
              </View>
            )
          }
        />
      )}
    </View>
  );
}

function FavoriteRow({
  item,
  highlight,
  onOpen,
  onRemove,
}: {
  item: FavoriteItem;
  highlight: string;
  onOpen: () => void;
  onRemove: () => void;
}) {
  // Recette sans photo (ex. générée par l'IA) : image correspondant à son nom
  const cover = useRecipeImage(item.name, item.image);
  const matched = highlight ? item.ingredients.find((n) => ingredientMatches(n, highlight)) : undefined;

  return (
    <Pressable style={({ pressed }) => [styles.card, pressed && { opacity: 0.92 }]} onPress={onOpen}>
      <View>
        <Image source={{ uri: cover }} style={styles.cardImage} />
        {item.isAi && (
          <View style={styles.aiBadge}>
            <Ionicons name="sparkles" size={10} color="#4F5612" />
            <Text style={styles.aiBadgeText}>IA</Text>
          </View>
        )}
      </View>
      <View style={styles.cardContent}>
        <Text numberOfLines={2} style={styles.cardTitle}>
          {item.name}
        </Text>
        {matched ? (
          <Text numberOfLines={1} style={styles.matched}>
            Contient : {matched}
          </Text>
        ) : null}
        <View style={styles.metaRow}>
          <Ionicons name="time-outline" size={15} color={palette.textMuted} />
          <Text style={styles.metaText}>{item.totalTime} min</Text>
          <Ionicons name="flame-outline" size={15} color={palette.textMuted} />
          <Text style={styles.metaText} numberOfLines={1}>
            {translateDifficulty(item.difficulty)}
          </Text>
          <View style={{ flex: 1 }} />
          <TouchableOpacity onPress={onRemove} hitSlop={10} accessibilityLabel="Retirer des favoris">
            <Ionicons name="heart" size={22} color={palette.heart} />
          </TouchableOpacity>
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: palette.background },
  center: { flex: 1, justifyContent: "center", alignItems: "center" },
  list: { padding: 16, paddingBottom: 40, width: "100%", maxWidth: 720, alignSelf: "center" },
  error: { color: palette.danger, marginBottom: 10, fontWeight: "600" },
  searchBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "#FFF",
    borderRadius: radius.pill,
    paddingHorizontal: 16,
    height: 48,
    ...shadow.soft,
  },
  searchInput: { flex: 1, fontSize: 15, color: palette.ink, paddingVertical: 0 },
  tools: { gap: 8, marginBottom: 12 },
  chips: { gap: 8, paddingRight: 8 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: palette.surface,
    borderWidth: 1,
    borderColor: palette.border,
  },
  chipSmall: { paddingVertical: 6, paddingHorizontal: 11 },
  chipOn: { backgroundColor: palette.primary, borderColor: palette.primary },
  chipText: { fontSize: 13, fontWeight: "700", color: palette.textMuted },
  chipTextOn: { color: "#FFF" },
  resultRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingTop: 2 },
  resultCount: { fontSize: 13, fontWeight: "700", color: palette.textMuted },
  resetBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: palette.primarySoft,
  },
  resetText: { fontSize: 12.5, fontWeight: "800", color: palette.primaryDark },
  card: {
    flexDirection: "row",
    backgroundColor: palette.surface,
    borderRadius: radius.lg,
    marginBottom: 14,
    overflow: "hidden",
    ...shadow.soft,
  },
  cardImage: { width: 108, height: 108, backgroundColor: palette.primaryTint },
  aiBadge: {
    position: "absolute",
    top: 6,
    left: 6,
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: "#E5EA98",
  },
  aiBadgeText: { fontSize: 11, fontWeight: "800", color: "#4F5612" },
  cardContent: { flex: 1, padding: 12, justifyContent: "center", gap: 6 },
  cardTitle: { fontSize: 16.5, fontWeight: "800", color: palette.ink },
  matched: { fontSize: 12.5, color: palette.primaryDark, fontWeight: "700" },
  metaRow: { flexDirection: "row", alignItems: "center", gap: 5 },
  metaText: { color: palette.textMuted, fontSize: 13, fontWeight: "700", marginRight: 6, flexShrink: 1 },
  empty: { alignItems: "center", marginTop: 70, paddingHorizontal: 24 },
  emptyText: { color: palette.textMuted, fontSize: 16.5, marginTop: 14, marginBottom: 22, textAlign: "center" },
  cta: { paddingHorizontal: 28, paddingVertical: 14, borderRadius: radius.pill },
  ctaText: { color: "#FFF", fontWeight: "800", fontSize: 15 },
});
