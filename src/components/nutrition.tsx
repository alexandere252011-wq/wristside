"use client";
import Link from "next/link";
import Reminders from "./reminders";
import AppNavigation from "./app-navigation";
import { useEffect, useState } from "react";
import { Bar, BarChart, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis } from "recharts";
import { loadFood, localDay, saveFood, type Food } from "@/lib/food";

const fields = ["kcal", "protein", "carbs", "fat"] as const;
const color = { kcal: "#4f9bff", protein: "#4f9bff", carbs: "#9b8cf0", fat: "#f0a95c", water: "#45b7e8" };
const input = "rounded-xl border border-line bg-surface-2 px-3 py-2 text-sm text-primary";
const pill = (on: boolean) => `rounded-full px-3 py-1.5 text-xs font-semibold capitalize ${on ? "bg-ink text-ink-contrast" : "border border-line text-secondary"}`;

export default function Nutrition({ compact = false }: { compact?: boolean }) {
  const [food, setFood] = useState<Food[]>([]);
  const [day, setDay] = useState(localDay);
  const [error, setError] = useState("");
  const [metric, setMetric] = useState<keyof typeof color>("kcal");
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

  const on = (d: string, k: keyof Food) => Math.round(food.filter((f) => f.date === d).reduce((n, f) => n + (Number(f[k]) || 0), 0));
  const week = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(`${day}T12:00:00`);
    d.setDate(d.getDate() - 6 + i);
    const key = d.toLocaleDateString("en-CA");
    return { key, label: d.toLocaleDateString("en-CA", { weekday: "short" }), value: on(key, metric) };
  });
  const split = (["protein", "carbs", "fat"] as const).map((k) => ({ name: k, value: sum(k) }));
  const addMeal = (d: FormData) => change((all) => [...all, { id: crypto.randomUUID(), date: day, meal: String(d.get("meal")), note: String(d.get("note")), createdAt: Date.now() }]);

  return (
    <main className="mx-auto flex w-full max-w-[1000px] flex-col gap-5 px-4 py-8">
      <AppNavigation active="nutrition" />
      <header className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-4xl font-semibold tracking-tighter">Nutrition</h1>
        <input type="date" aria-label="Day" value={day} onChange={(e) => e.target.value && setDay(e.target.value)} className={input} />
      </header>
      {error && <p role="alert" className="card p-4 text-sm text-bad">{error}</p>}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {fields.map((k) => (
          <button key={k} onClick={() => setMetric(k)} aria-pressed={metric === k} className="card p-4 text-left" style={{ borderTop: `4px solid ${color[k]}`, outline: metric === k ? `2px solid ${color[k]}` : "none" }}>
            <p className="text-3xl font-semibold">{sum(k)}</p>
            <p className="text-xs text-muted">{k === "kcal" ? "kcal" : `g ${k}`}</p>
          </button>
        ))}
      </div>

      <div className="grid gap-5 md:grid-cols-5">
        <section className="card p-5 md:col-span-3">
          <h2 className="font-semibold">Last 7 days · {metric}</h2>
          <p className="text-xs text-muted">Tap a bar to open that day.</p>
          <div className="mt-3 h-52">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={week}>
                <XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={12} />
                <Tooltip cursor={false} />
                <Bar dataKey="value" name={metric} radius={8} cursor="pointer" onClick={(_, i) => setDay(week[i].key)}>
                  {week.map((w) => <Cell key={w.key} fill={color[metric]} fillOpacity={w.key === day ? 1 : 0.4} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
        <section className="card p-5 md:col-span-2">
          <h2 className="font-semibold">Macro mix (grams)</h2>
          {split.every((m) => !m.value) ? <p className="py-12 text-center text-sm text-muted">No macros for this day yet.</p> : (
            <div className="h-44">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={split} dataKey="value" innerRadius={50} outerRadius={75} paddingAngle={3}>
                    {split.map((m) => <Cell key={m.name} fill={color[m.name]} />)}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
          <div className="flex justify-center gap-4 text-xs capitalize">{split.map((m) => <span key={m.name}><span style={{ color: color[m.name] }}>● </span>{m.name}</span>)}</div>
        </section>
      </div>

      <section className="card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-semibold">Hydration · {sum("water")} mL</h2>
          <div className="flex gap-2"><Reminders />{[250, 500].map((ml) => <button key={ml} onClick={() => void change((all) => [...all, { id: crypto.randomUUID(), date: day, meal: "Water", note: "Water", water: ml, createdAt: Date.now() }])} className={pill(false)}>+ {ml} mL</button>)}</div>
        </div>
        <div className="mt-3 flex flex-wrap gap-2" aria-hidden>
          {Array.from({ length: Math.ceil(sum("water") / 250) }, (_, i) => <span key={i} className="h-10 w-7 rounded-b-xl rounded-t-sm" style={{ background: color.water }} />)}
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Meals</h2>
        <form className="card flex flex-wrap gap-2 p-3" onSubmit={(e) => { e.preventDefault(); const form = e.currentTarget; void addMeal(new FormData(form)); form.reset(); }}>
          <select name="meal" aria-label="Meal type" className={input}><option>Breakfast</option><option>Lunch</option><option>Dinner</option><option>Snack</option></select>
          <input name="note" required maxLength={500} aria-label="What you ate" placeholder="Add a meal yourself…" className={`${input} min-w-0 flex-1`} />
          <button className={pill(true)}>Add</button>
        </form>
        {list.length === 0 && <p className="text-sm text-secondary">Nothing logged for this day.</p>}
        {list.map((f) => (
          <details key={f.id} className="card p-4">
            <summary className="cursor-pointer text-sm"><span className="font-semibold">{f.meal}</span> · {f.note} <span className="text-muted">{f.meal === "Water" ? `${f.water} mL` : `${f.kcal ?? 0} kcal`}</span></summary>
            <form key={JSON.stringify(f)} className="mt-3 flex flex-wrap items-end gap-2 text-xs capitalize text-muted" onSubmit={(e) => {
              e.preventDefault();
              const d = new FormData(e.currentTarget);
              const edit: Partial<Food> = { note: String(d.get("note")) };
              for (const k of [...fields, "water" as const]) if (d.has(k)) edit[k] = Number(d.get(k));
              void change((all) => all.map((x) => (x.id === f.id ? { ...x, ...edit } : x)));
            }}>
              <input name="note" required maxLength={500} aria-label="Description" defaultValue={f.note} className={`${input} w-full`} />
              {(f.meal === "Water" ? (["water"] as const) : fields).map((k) => (
                <label key={k}>{k}<input name={k} type="number" min="0" step="any" defaultValue={f[k] ?? 0} className={`${input} mt-1 block w-20`} /></label>
              ))}
              <button className={pill(true)}>Save</button>
              <button type="button" onClick={() => void change((all) => all.filter((x) => x.id !== f.id))} className="px-3 py-2 text-bad">Delete</button>
            </form>
          </details>
        ))}
      </section>
      <p className="text-xs text-muted">Macros are estimates from your description, not measurements.</p>
    </main>
  );
}
