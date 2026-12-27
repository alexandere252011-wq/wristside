export type Food = { id: string; date: string; meal: string; note: string; createdAt: number; kcal?: number; protein?: number; carbs?: number; fat?: number; water?: number };
export const localDay = () => new Date().toLocaleDateString("en-CA");
export async function loadFood(): Promise<Food[]> {
  const r = await fetch("/api/food-journal", { cache: "no-store" });
  const b = await r.json();
  if (!r.ok) throw new Error(b.error || "Could not load your food log");
  return b.entries;
}
export async function saveFood(entries: Food[]) {
  const r = await fetch("/api/food-journal", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ entries: entries.slice(-2000) }) });
  if (!r.ok) throw new Error("Could not save your food log");
  window.dispatchEvent(new Event("ws-food"));
}
