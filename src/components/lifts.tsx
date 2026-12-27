"use client";
import { useEffect, useState } from "react";
import { localDay } from "@/lib/food";

type Lift = { id: string; date: string; name: string; weight: number; reps: number };

export default function Lifts() {
  const [lifts, setLifts] = useState<Lift[]>([]);
  useEffect(() => { try { setLifts(JSON.parse(localStorage.getItem("ws-lifts") || "[]")); } catch {} }, []);
  function save(next: Lift[]) {
    setLifts(next);
    try { localStorage.setItem("ws-lifts", JSON.stringify(next)); } catch {}
  }
  const names = [...new Set(lifts.map((l) => l.name))];
  const input = "w-20 rounded-xl border border-line bg-surface-2 px-3 py-2";
  return (
    <section className="card p-6 text-sm md:col-span-2">
      <h2 className="font-semibold">Lifts and personal records</h2>
      <form className="mt-3 flex flex-wrap gap-2" onSubmit={(e) => {
        e.preventDefault();
        const d = new FormData(e.currentTarget);
        save([...lifts, { id: crypto.randomUUID(), date: localDay(), name: String(d.get("name")).trim().toLowerCase(), weight: Number(d.get("weight")), reps: Number(d.get("reps")) }]);
      }}>
        <input name="name" required aria-label="Exercise" placeholder="Exercise" className={`${input} !w-40`} />
        <input name="weight" type="number" min="0" step="any" required aria-label="Weight in lb" placeholder="lb" className={input} />
        <input name="reps" type="number" min="1" required aria-label="Reps" placeholder="reps" className={input} />
        <button className="rounded-full bg-ink px-4 font-semibold text-ink-contrast">Log set</button>
      </form>
      {names.map((n) => {
        const sets = lifts.filter((l) => l.name === n);
        const best = Math.max(...sets.map((l) => l.weight));
        return (
          <div key={n} className="mt-4">
            <p className="flex justify-between capitalize"><strong>{n}</strong><span>Best {best} lb</span></p>
            <div className="mt-1 flex h-12 items-end gap-1">{sets.slice(-14).map((l) => <i key={l.id} title={`${l.date}: ${l.weight} lb × ${l.reps}`} className="w-3 rounded-t bg-ink" style={{ height: `${best ? (l.weight / best) * 100 : 5}%` }} />)}</div>
            <button onClick={() => save(lifts.filter((l) => l.id !== sets[sets.length - 1].id))} className="mt-1 text-xs text-muted">Undo last set</button>
          </div>
        );
      })}
      <p className="mt-3 text-xs text-muted">Saved on this device only.</p>
    </section>
  );
}
