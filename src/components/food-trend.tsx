"use client";
import { useEffect, useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { loadFood, localDay, saveFood, type Food } from "@/lib/food";

export default function FoodTrend({ range }: { range: number }) {
  const [food, setFood] = useState<Food[]>([]);
  const [metric, setMetric] = useState<"kcal" | "protein" | "carbs" | "fat">("kcal");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    const load = () => void loadFood().then((f) => { setFood(f); setError(""); }).catch((e) => setError(e.message));
    load();
    // Reload after a save in this tab, when the app regains focus, and every 30 seconds for other devices.
    window.addEventListener("ws-food", load);
    window.addEventListener("focus", load);
    const timer = window.setInterval(load, 30_000);
    return () => { window.removeEventListener("ws-food", load); window.removeEventListener("focus", load); window.clearInterval(timer); };
  }, []);
  const total = (date: string, key: keyof Food) => Math.round(food.filter((f) => f.date === date).reduce((n, f) => n + (Number(f[key]) || 0), 0));
  const days = Array.from({ length: Math.min(range, 90) }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (Math.min(range, 90) - 1 - i));
    const key = d.toLocaleDateString("en-CA");
    return { label: d.toLocaleDateString("en-CA", { month: "short", day: "numeric" }), value: total(key, metric) };
  });
  const water = total(localDay(), "water");
  async function add(ml: number) {
    setSaving(true);
    try {
      await saveFood([...(await loadFood()), { id: crypto.randomUUID(), date: localDay(), meal: "Water", note: "Water", water: ml, createdAt: Date.now() }]);
    } catch (e) { setError(e instanceof Error ? e.message : "Could not save"); }
    finally { setSaving(false); }
  }
  return (
    <>
      <section className="card min-w-0 p-6 lg:col-span-8">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold">Nutrition</h3>
          <div className="flex gap-1">{(["kcal", "protein", "carbs", "fat"] as const).map((k) => <button key={k} onClick={() => setMetric(k)} aria-pressed={metric === k} className={`rounded-full px-3 py-1 text-xs font-semibold capitalize ${metric === k ? "bg-ink text-ink-contrast" : "text-secondary"}`}>{k}</button>)}</div>
        </div>
        <div className="mt-4 h-56">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={days}>
              <CartesianGrid vertical={false} stroke="var(--line)" />
              <XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={11} minTickGap={24} />
              <YAxis width={36} tickLine={false} axisLine={false} fontSize={11} />
              <Tooltip cursor={false} />
              <Bar dataKey="value" name={metric === "kcal" ? "kcal" : `${metric} (g)`} fill="#4f9bff" radius={[6, 6, 0, 0]} maxBarSize={24} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        {error && <p role="alert" className="mt-2 text-sm text-bad">{error}</p>}
      </section>
      <section className="card flex min-w-0 flex-col items-center gap-4 p-6 lg:col-span-4">
        <h3 className="self-start font-semibold">Water today</h3>
        <div className="relative h-36 w-24 overflow-hidden rounded-b-3xl rounded-t-lg border-2 border-line" aria-hidden>
          <div className="absolute inset-x-0 bottom-0 transition-all duration-700" style={{ height: `${Math.min(water / 20, 100)}%`, background: "linear-gradient(#7cd4ff, #3b82f6)" }} />
        </div>
        <p className="text-3xl font-semibold">{water} <span className="text-sm text-muted">mL</span></p>
        <div className="grid w-full grid-cols-2 gap-2">
          {[250, 500].map((ml) => <button key={ml} disabled={saving} onClick={() => void add(ml)} className="rounded-full bg-ink py-2 text-sm font-semibold text-ink-contrast disabled:opacity-50">+ {ml} mL</button>)}
        </div>
      </section>
    </>
  );
}
