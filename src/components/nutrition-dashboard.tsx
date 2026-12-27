"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { ArrowLeft, Brain, BowlFood, Check, ClockCounterClockwise, Sparkle, Trash } from "@phosphor-icons/react";
import Link from "next/link";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

type NutritionItem = {
  name: string;
  portionDescription: string;
  grams: number;
  caloriesKcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  confidence: "low" | "medium" | "high";
  source: "product_database" | "AI estimate";
  matchedProduct: string | null;
  productUrl: string | null;
};

type Totals = { caloriesKcal: number; proteinG: number; carbsG: number; fatG: number };
type NutritionEntry = {
  id: string;
  date: string;
  mealType: string;
  mealName: string;
  description: string;
  items: NutritionItem[];
  totals: Totals;
  createdAt: number;
};
type Analysis = Omit<NutritionEntry, "id" | "date" | "mealType" | "description" | "createdAt"> & {
  estimateNote: string;
};

const MEALS = ["Breakfast", "Lunch", "Dinner", "Snack", "Meal"];
const localDate = (date = new Date()) => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return y + "-" + m + "-" + d;
};
const fmt = (n: number, digits = 0) => new Intl.NumberFormat("en-CA", { maximumFractionDigits: digits }).format(n || 0);
const emptyTotals: Totals = { caloriesKcal: 0, proteinG: 0, carbsG: 0, fatG: 0 };

function sumTotals(entries: NutritionEntry[]): Totals {
  return entries.reduce((sum, entry) => ({
    caloriesKcal: sum.caloriesKcal + entry.totals.caloriesKcal,
    proteinG: sum.proteinG + entry.totals.proteinG,
    carbsG: sum.carbsG + entry.totals.carbsG,
    fatG: sum.fatG + entry.totals.fatG,
  }), { ...emptyTotals });
}

export default function NutritionDashboard() {
  const [entries, setEntries] = useState<NutritionEntry[]>([]);
  const [selectedDate, setSelectedDate] = useState(localDate());
  const [mealType, setMealType] = useState("Meal");
  const [description, setDescription] = useState("");
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [loading, setLoading] = useState(true);
  const [analyzing, setAnalyzing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("Loading Dad Nutrition…");

  useEffect(() => {
    let active = true;
    fetch("/api/nutrition", { cache: "no-store" })
      .then(async (response) => {
        const body = await response.json();
        if (!response.ok) throw new Error(body.error || "Could not load nutrition history");
        if (active) {
          setEntries(Array.isArray(body.entries) ? body.entries : []);
          setStatus("Private sync active");
        }
      })
      .catch((e) => { if (active) setError(e instanceof Error ? e.message : "Nutrition history unavailable"); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const dayEntries = useMemo(() => entries.filter((entry) => entry.date === selectedDate).sort((a, b) => a.createdAt - b.createdAt), [entries, selectedDate]);
  const totals = useMemo(() => sumTotals(dayEntries), [dayEntries]);

  const mealChart = useMemo(() => {
    const grouped = new Map<string, { meal: string; protein: number; carbs: number; fat: number }>();
    for (const entry of dayEntries) {
      const key = entry.mealType;
      const current = grouped.get(key) || { meal: key, protein: 0, carbs: 0, fat: 0 };
      current.protein += entry.totals.proteinG;
      current.carbs += entry.totals.carbsG;
      current.fat += entry.totals.fatG;
      grouped.set(key, current);
    }
    return Array.from(grouped.values());
  }, [dayEntries]);

  const weekChart = useMemo(() => {
    return Array.from({ length: 7 }, (_, index) => {
      const date = new Date(selectedDate + "T12:00:00");
      date.setDate(date.getDate() - (6 - index));
      const key = localDate(date);
      const day = entries.filter((entry) => entry.date === key);
      return { day: date.toLocaleDateString("en-CA", { weekday: "short" }), calories: sumTotals(day).caloriesKcal };
    });
  }, [entries, selectedDate]);

  async function analyzeMeal(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!description.trim() || analyzing) return;
    setAnalyzing(true);
    setError("");
    setAnalysis(null);
    try {
      const response = await fetch("/api/nutrition/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ description: description.trim(), mealType }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Could not analyze the meal");
      setAnalysis(body as Analysis);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Meal analysis failed");
    } finally {
      setAnalyzing(false);
    }
  }

  async function saveMeal() {
    if (!analysis || saving) return;
    setSaving(true);
    setError("");
    try {
      const entry: NutritionEntry = {
        id: crypto.randomUUID(),
        date: selectedDate,
        mealType,
        mealName: analysis.mealName,
        description: description.trim(),
        items: analysis.items,
        totals: analysis.totals,
        createdAt: Date.now(),
      };
      const next = [...entries, entry].slice(-500);
      const response = await fetch("/api/nutrition", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entries: next }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Could not save this meal");
      setEntries(next);
      setAnalysis(null);
      setDescription("");
      setStatus("Saved and synced privately");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save this meal");
    } finally {
      setSaving(false);
    }
  }

  async function deleteMeal(id: string) {
    const next = entries.filter((entry) => entry.id !== id);
    setError("");
    try {
      const response = await fetch("/api/nutrition", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entries: next }),
      });
      if (response.ok) {
        setEntries(next);
        setStatus("Changes synced");
      } else {
        const body = await response.json().catch(() => ({}));
        setError(body.error || "Could not delete that meal");
      }
    } catch {
      setError("Could not reach private nutrition storage");
    }
  }

  const macroCards = [
    { label: "Calories", value: fmt(totals.caloriesKcal), unit: "kcal", color: "text-primary" },
    { label: "Protein", value: fmt(totals.proteinG, 1), unit: "g", color: "text-good" },
    { label: "Carbs", value: fmt(totals.carbsG, 1), unit: "g", color: "text-sleep" },
    { label: "Fat", value: fmt(totals.fatG, 1), unit: "g", color: "text-zone" },
  ];

  return (
    <main className="mx-auto flex w-full max-w-[1240px] flex-col gap-7 px-4 py-8 sm:px-6 md:py-12">
      <header className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link href="/" className="inline-flex items-center gap-2 text-xs font-medium text-muted transition hover:text-primary"><ArrowLeft size={14} /> Health dashboard</Link>
          <Link href="/coach" className="inline-flex items-center gap-2 text-xs font-medium text-muted transition hover:text-primary"><Brain size={14} /> AI Coach</Link>
        </div>
        <p className="font-mono text-[11px] tracking-[0.14em] text-muted uppercase"><span className="text-good">Wristside</span> · DAD NUTRITION</p>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div><h1 className="text-3xl font-semibold tracking-tighter md:text-4xl">Nutrition</h1><p className="mt-2 max-w-2xl text-sm leading-relaxed text-secondary">AI meal estimates, branded product lookups and daily nutrition insights — kept separate from the personal health dashboard.</p></div>
          <label className="flex items-center gap-2 rounded-xl border border-line bg-surface px-3 py-2 text-xs text-secondary">
            <ClockCounterClockwise size={15} />
            <span className="sr-only">Choose day</span>
            <input type="date" value={selectedDate} onChange={(e) => { setSelectedDate(e.target.value); setAnalysis(null); }} disabled={Boolean(analysis)} className="bg-transparent text-sm text-primary outline-none disabled:opacity-60" />
          </label>
        </div>
        <p className="text-[11px] text-muted">{status} · Separate Dad Nutrition journal</p>
      </header>

      {error && <div role="alert" className="rounded-xl border border-bad/20 bg-bad/5 px-4 py-3 text-sm text-bad">{error}</div>}

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {macroCards.map((card) => <div key={card.label} className="card p-5 sm:p-6"><p className="text-xs font-medium text-muted">{card.label}</p><p className={"tabular mt-2 text-2xl font-semibold tracking-tight sm:text-3xl " + card.color}>{card.value}<span className="ml-1 text-xs font-normal text-muted">{card.unit}</span></p></div>)}
      </section>

      <section className="grid gap-4 lg:grid-cols-12">
        <div className="card p-5 sm:p-7 lg:col-span-7">
          <div className="flex items-center gap-3"><span className="grid size-10 place-items-center rounded-xl bg-good/10 text-good"><Sparkle size={20} /></span><div><h2 className="font-semibold">Add a meal with AI</h2><p className="text-xs text-muted">Describe portions and brands for a better estimate</p></div></div>
          <form onSubmit={analyzeMeal} className="mt-5 space-y-3">
            <div className="grid gap-2 sm:grid-cols-[150px_1fr]">
              <select value={mealType} onChange={(e) => { setMealType(e.target.value); setAnalysis(null); }} disabled={Boolean(analysis)} className="rounded-xl border border-line bg-surface-2 px-3 py-3 text-sm disabled:opacity-60">{MEALS.map((meal) => <option key={meal}>{meal}</option>)}</select>
              <div className="rounded-xl border border-line bg-surface-2 px-3 py-3 text-xs text-muted">Logging for {new Date(selectedDate + "T12:00:00").toLocaleDateString("en-CA", { month: "long", day: "numeric", year: "numeric" })}</div>
            </div>
            <textarea value={description} onChange={(e) => setDescription(e.target.value)} maxLength={1500} rows={4} placeholder="Example: 150 g Barilla spaghetti, 180 g homemade beef Bolognese sauce, and a tablespoon of parmesan…" className="w-full resize-y rounded-xl border border-line bg-surface-2 px-4 py-3 text-sm leading-relaxed outline-none placeholder:text-muted focus:border-good" />
            <button type="submit" disabled={!description.trim() || analyzing} className="inline-flex items-center justify-center gap-2 rounded-xl bg-ink px-5 py-3 text-sm font-semibold text-ink-contrast transition hover:opacity-90 disabled:opacity-40"><Sparkle size={16} /> {analyzing ? "Analyzing meal…" : "Analyze meal"}</button>
          </form>
          <p className="mt-3 text-[11px] leading-relaxed text-muted">Branded products are checked against an online food database. If there is no reliable match, the AI uses a generic estimate instead.</p>
        </div>

        <div className="card flex flex-col p-5 sm:p-7 lg:col-span-5">
          <h2 className="font-semibold">Last 7 days</h2><p className="mt-1 text-xs text-muted">Estimated calories logged per day</p>
          <div className="mt-5 h-[230px] w-full">
            <ResponsiveContainer>
              <BarChart data={weekChart} margin={{ top: 8, right: 0, left: -22, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke="var(--line)" />
                <XAxis dataKey="day" tickLine={false} axisLine={false} tick={{ fill: "var(--text-muted)", fontSize: 11 }} />
                <YAxis tickLine={false} axisLine={false} tick={{ fill: "var(--text-muted)", fontSize: 10 }} width={44} />
                <Tooltip contentStyle={{ background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 12, color: "var(--text-primary)", fontSize: 12 }} formatter={(value) => [fmt(Number(value)) + " kcal", "Logged"]} />
                <Bar dataKey="calories" fill="var(--good)" radius={[5, 5, 0, 0]} maxBarSize={28} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {analysis && <section className="card overflow-hidden border border-good/20">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line p-5 sm:px-7">
          <div><p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-good">AI estimate · review before saving</p><h2 className="mt-1 text-lg font-semibold">{analysis.mealName}</h2><p className="mt-1 text-xs text-muted">{analysis.items.length} food items detected</p></div>
          <button type="button" onClick={() => setAnalysis(null)} className="rounded-lg border border-line px-3 py-2 text-xs text-secondary hover:text-primary">Discard</button>
        </div>
        <div className="grid grid-cols-2 gap-3 p-5 sm:grid-cols-4 sm:px-7">
          {[
            ["Calories", fmt(analysis.totals.caloriesKcal), "kcal"],
            ["Protein", fmt(analysis.totals.proteinG, 1), "g"],
            ["Carbs", fmt(analysis.totals.carbsG, 1), "g"],
            ["Fat", fmt(analysis.totals.fatG, 1), "g"],
          ].map(([label, value, unit]) => <div key={label} className="rounded-xl bg-surface-2 p-3"><p className="text-[11px] text-muted">{label}</p><p className="tabular mt-1 text-xl font-semibold">{value}<span className="ml-1 text-xs font-normal text-muted">{unit}</span></p></div>)}
        </div>
        <div className="divide-y divide-line px-5 sm:px-7">
          {analysis.items.map((item, index) => <div key={index} className="flex flex-wrap items-start justify-between gap-3 py-3">
            <div className="min-w-0 flex-1"><p className="text-sm font-medium">{item.name}</p><p className="mt-0.5 text-xs text-muted">{item.portionDescription} · {item.grams} g · {item.confidence} confidence</p>{item.matchedProduct && <p className="mt-1 text-[11px] text-good">Matched: {item.matchedProduct} {item.productUrl && <a href={item.productUrl} target="_blank" rel="noreferrer" className="underline underline-offset-2">Source</a>}</p>}{!item.matchedProduct && <p className="mt-1 text-[11px] text-muted">Generic AI estimate</p>}</div>
            <div className="text-right text-xs tabular text-secondary"><p>{fmt(item.caloriesKcal)} kcal</p><p className="mt-1">P {fmt(item.proteinG, 1)} · C {fmt(item.carbsG, 1)} · F {fmt(item.fatG, 1)} g</p></div>
          </div>)}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line p-5 sm:px-7"><p className="max-w-xl text-[11px] leading-relaxed text-muted">{analysis.estimateNote}</p><button type="button" onClick={() => void saveMeal()} disabled={saving} className="inline-flex items-center gap-2 rounded-xl bg-ink px-5 py-3 text-sm font-semibold text-ink-contrast disabled:opacity-40"><Check size={16} /> {saving ? "Saving…" : "Confirm and save meal"}</button></div>
      </section>}

      <section className="card p-5 sm:p-7">
        <div className="flex flex-wrap items-end justify-between gap-3"><div><h2 className="font-semibold">Daily macro breakdown</h2><p className="mt-1 text-xs text-muted">Protein, carbs and fat by meal · {dayEntries.length} meals logged</p></div><div className="text-right"><p className="tabular text-2xl font-semibold">{fmt(totals.caloriesKcal)} <span className="text-xs font-normal text-muted">kcal</span></p><p className="text-[11px] text-muted">Total for selected day</p></div></div>
        <div className="mt-5 h-[260px] w-full">
          {mealChart.length ? <ResponsiveContainer>
            <BarChart data={mealChart} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke="var(--line)" />
              <XAxis dataKey="meal" tickLine={false} axisLine={false} tick={{ fill: "var(--text-muted)", fontSize: 11 }} />
              <YAxis tickLine={false} axisLine={false} tick={{ fill: "var(--text-muted)", fontSize: 10 }} width={42} />
              <Tooltip contentStyle={{ background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 12, color: "var(--text-primary)", fontSize: 12 }} formatter={(value) => [fmt(Number(value), 1) + " g"]} />
              <Legend wrapperStyle={{ fontSize: 11, color: "var(--text-muted)" }} />
              <Bar dataKey="protein" name="Protein" stackId="macro" fill="var(--good)" />
              <Bar dataKey="carbs" name="Carbs" stackId="macro" fill="var(--sleep)" />
              <Bar dataKey="fat" name="Fat" stackId="macro" fill="var(--zone)" radius={[5, 5, 0, 0]} />
            </BarChart>
          </ResponsiveContainer> : <div className="grid h-full place-items-center rounded-2xl bg-surface-2 text-center"><div><BowlFood size={28} className="mx-auto text-muted" /><p className="mt-2 text-sm font-medium">No meals logged for this day</p><p className="mt-1 text-xs text-muted">Analyze a meal to start the daily chart.</p></div></div>}
        </div>
      </section>

      <section className="card p-5 sm:p-7">
        <div className="flex items-center justify-between gap-3"><div><h2 className="font-semibold">Meals</h2><p className="mt-1 text-xs text-muted">Saved entries for the selected date</p></div><span className="rounded-full bg-surface-2 px-3 py-1 text-xs text-muted">{dayEntries.length} entries</span></div>
        {loading ? <p className="py-10 text-center text-sm text-muted">Loading meals…</p> : dayEntries.length === 0 ? <div className="py-12 text-center"><BowlFood size={30} className="mx-auto text-muted" /><p className="mt-3 text-sm font-medium">Nothing logged yet</p><p className="mt-1 text-xs text-muted">Describe a meal above and let AI estimate it.</p></div> : <div className="mt-4 divide-y divide-line">
          {dayEntries.map((entry) => <article key={entry.id} className="py-4">
            <div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="text-[11px] text-muted">{entry.mealType}</p><h3 className="mt-1 font-medium">{entry.mealName}</h3><p className="mt-1 text-xs leading-relaxed text-secondary">{entry.description}</p></div><button type="button" onClick={() => void deleteMeal(entry.id)} aria-label="Delete meal" className="grid size-8 shrink-0 place-items-center rounded-lg text-muted hover:bg-bad/10 hover:text-bad"><Trash size={15} /></button></div>
            <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs tabular text-secondary"><span>{fmt(entry.totals.caloriesKcal)} kcal</span><span className="text-good">P {fmt(entry.totals.proteinG, 1)} g</span><span className="text-sleep">C {fmt(entry.totals.carbsG, 1)} g</span><span className="text-zone">F {fmt(entry.totals.fatG, 1)} g</span></div>
            <details className="mt-3"><summary className="cursor-pointer text-[11px] text-muted">View food items</summary><ul className="mt-2 space-y-1 pl-4 text-xs text-secondary">{entry.items.map((item, index) => <li key={index}>{item.name} · {item.portionDescription} · {fmt(item.caloriesKcal)} kcal</li>)}</ul></details>
          </article>)}
        </div>}
      </section>

      <p className="text-[11px] leading-relaxed text-muted">This is a separate Dad Nutrition journal saved privately in the signed-in Google account's app storage. Estimates depend on portion sizes, recipes and database coverage; they are not exact measurements or medical advice.</p>
    </main>
  );
}
