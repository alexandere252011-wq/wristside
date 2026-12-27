"use client";
import Link from "next/link";
import AppNavigation from "./app-navigation";
import { useEffect, useState } from "react";
import { loadFood, localDay, saveFood, type Food } from "@/lib/food";

const fields = ["kcal", "protein", "carbs", "fat"] as const;

export default function Nutrition({ compact = false }: { compact?: boolean }) {
  const [food, setFood] = useState<Food[]>([]);
  const [day, setDay] = useState(localDay);
  const [error, setError] = useState("");
  useEffect(() => {
    const load = () => void loadFood().then(setFood).catch((e) => setError(e.message));
    load();
    window.addEventListener("focus", load);
    return () => window.removeEventListener("focus", load);
  }, []);
  async function change(make: (all: Food[]) => Food[]) {
    try {
      const next = make(await loadFood());
      await saveFood(next);
      setFood(next);
      setError("");
    } catch (e) { setError(e instanceof Error ? e.message : "Could not save"); }
  }
  const list = food.filter((f) => f.date === day);
  const sum = (k: keyof Food) => Math.round(list.reduce((n, f) => n + (Number(f[k]) || 0), 0));
  const addWater = () => change((all) => [...all, { id: crypto.randomUUID(), date: day, meal: "Water", note: "Water", water: 250, createdAt: Date.now() }]);

  const totals = (
    <section className="card p-5">
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-5">
        {[...fields, "water" as const].map((k) => (
          <div key={k}><p className="text-2xl font-semibold">{sum(k)}</p><p className="text-xs text-muted">{k === "kcal" ? "kcal" : k === "water" ? "mL water" : `g ${k}`}</p></div>
        ))}
      </div>
      <div className="mt-4 flex gap-3 text-sm">
        <button onClick={() => void addWater()} className="rounded-xl bg-ink px-4 py-2 font-semibold text-ink-contrast">Add 250 mL water</button>
        {compact && <Link href="/nutrition" className="self-center text-secondary">Meals you logged with Coach</Link>}
      </div>
      {error && <p role="alert" className="mt-2 text-sm text-bad">{error}</p>}
    </section>
  );
  if (compact) return totals;

  return (
    <main className="mx-auto flex w-full max-w-[1100px] flex-col gap-6 px-4 py-5 sm:px-6 md:py-8">
      <AppNavigation active="nutrition" />
      <div className="flex flex-wrap items-center justify-between gap-3"><div><p className="font-mono text-[10px] tracking-[0.16em] text-muted uppercase">YOUR DAILY OVERVIEW</p><h1 className="mt-1 text-3xl font-semibold tracking-tight">Nutrition</h1></div><Link href="/coach" className="text-sm font-medium text-good">Log with Coach ↗</Link></div>
      <input type="date" aria-label="Day" value={day} onChange={(e) => setDay(e.target.value)} className="w-fit rounded-xl border border-line bg-surface-2 px-3 py-2 text-sm" />
      {totals}
      {list.length === 0 && <p className="text-sm text-secondary">Nothing logged for this day. Tell the coach what you ate.</p>}
      {list.map((f) => (
        <form key={f.id + JSON.stringify(f)} className="card flex flex-wrap items-end gap-2 p-4 text-xs text-muted" onSubmit={(e) => {
          e.preventDefault();
          const d = new FormData(e.currentTarget);
          const edit: Partial<Food> = { note: String(d.get("note")) };
          for (const k of [...fields, "water" as const]) if (d.has(k)) edit[k] = Number(d.get(k));
          void change((all) => all.map((x) => (x.id === f.id ? { ...x, ...edit } : x)));
        }}>
          <label className="w-full">{f.meal}<input name="note" required maxLength={500} defaultValue={f.note} className="mt-1 w-full rounded-lg border border-line bg-surface-2 p-2 text-sm text-primary" /></label>
          {(f.meal === "Water" ? (["water"] as const) : fields).map((k) => (
            <label key={k}>{k}<input name={k} type="number" min="0" step="any" defaultValue={f[k] ?? 0} className="mt-1 block w-20 rounded-lg border border-line bg-surface-2 p-2 text-sm text-primary" /></label>
          ))}
          <button className="rounded-lg border border-line px-3 py-2">Save</button>
          <button type="button" onClick={() => void change((all) => all.filter((x) => x.id !== f.id))} className="px-3 py-2 text-bad">Delete</button>
        </form>
      ))}
      <p className="text-xs text-muted">Macros are estimates from your description, not measurements.</p>
    </main>
  );
}
