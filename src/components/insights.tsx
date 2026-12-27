"use client";
import { useEffect, useState } from "react";
import Lifts from "./lifts";
import { loadFood, localDay } from "@/lib/food";
import type { DashboardData } from "@/lib/types";

const avg = (n: number[]) => (n.length ? n.reduce((a, b) => a + b, 0) / n.length : 0);
const hm = (m: number) => `${Math.floor(m / 60)}h ${Math.round(m % 60)}m`;
const clock = (m: number) => new Date(2000, 0, 1, 0, ((m % 1440) + 1440) % 1440).toLocaleTimeString("en-CA", { hour: "numeric", minute: "2-digit" });
const minutes = (iso: string) => { const d = new Date(iso); return d.getHours() * 60 + d.getMinutes(); };

export default function Insights({ data }: { data: DashboardData }) {
  const [report, setReport] = useState("");
  const nights = data.sleep.slice(-7);
  const last = nights.at(-1);
  const week = data.days.slice(-7);
  const hr = week.flatMap((d) => (d.restingHeartRate ? [d.restingHeartRate] : []));
  const zone = week.map((d) => d.activeZoneMinutes ?? 0);
  // Simple, visible formula: sleep 60 points, resting heart rate 20, activity balance 20.
  const score = last && hr.length
    ? Math.round(Math.min(last.minutesAsleep / 540, 1) * 60 + Math.max(0, 20 - Math.max(0, hr[hr.length - 1] - avg(hr)) * 4) + Math.max(0, 20 - Math.max(0, (zone.at(-2) ?? 0) - avg(zone)) / 3))
    : null;
  // Wake times averaged, then 9 hours back. Bedtimes are shifted by 12h so midnight does not break the spread.
  const wake = avg(nights.map((n) => minutes(n.end)));
  const beds = nights.map((n) => (minutes(n.start) + 720) % 1440);
  const spread = avg(beds.map((b) => Math.abs(b - avg(beds))));
  const since = Date.now() - 7 * 86400000;
  const recent = data.workouts.filter((w) => Date.parse(w.start) >= since);
  const byName = Object.entries(data.workouts.reduce<Record<string, { count: number; best: number }>>((all, w) => {
    const item = (all[w.name] ??= { count: 0, best: 0 });
    item.count += 1;
    item.best = Math.max(item.best, w.durationMinutes);
    return all;
  }, {}));

  async function weekly() {
    setReport("Writing your report…");
    try {
      const get = (url: string): Promise<any> => fetch(url, { cache: "no-store" }).then((x) => (x.ok ? x.json() : {})).catch(() => ({}));
      const [school, goals, food] = await Promise.all([get("/api/school-tasks"), get("/api/habits"), loadFood().catch(() => [])]);
      const context = JSON.stringify({ food: food.filter((f) => f.date >= (week[0]?.date ?? localDay())).slice(-30).map((f) => [f.date, f.meal, f.note.slice(0, 60)]), school: (school.tasks ?? []).slice(0, 20), goals: goals.goals, habits: goals.habits?.map((h: { name: string; completed: string[] }) => [h.name, h.completed.slice(-7)]), days: week, sleep: nights.map((n) => ({ date: n.date, minutes: n.minutesAsleep })), workouts: recent.map((w) => ({ name: w.name, minutes: w.durationMinutes })) });
      const r = await fetch("/api/coach", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ context, messages: [{ role: "user", content: "Write a short weekly report on my fitness, nutrition, sleep, school and goals, with one achievable goal. Be honest." }] }) });
      const b = await r.json();
      setReport(b.answer || b.error || "No report this time.");
      if (b.answer) localStorage.setItem("ws-report", JSON.stringify([localDay(), b.answer]));
    } catch { setReport("Could not reach the coach."); }
  }

  useEffect(() => {
    try {
      const [date, text] = JSON.parse(localStorage.getItem("ws-report") || "[]");
      if (text) setReport(text);
      if (new Date().getDay() === 0 && date !== localDay()) void weekly();
    } catch {}
    // Runs once per visit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <section className="card p-6 text-center">
        <h2 className="font-semibold">Readiness</h2>
        <div className="mx-auto mt-3 grid size-36 place-items-center rounded-full" style={{ background: `conic-gradient(#4f9bff ${score ?? 0}%, var(--surface-2) 0)` }}>
          <div className="grid size-28 place-items-center rounded-full bg-surface text-4xl font-semibold">{score ?? "–"}</div>
        </div>
        <p className="mt-3 text-xs text-muted">A rough guide from sleep, resting heart rate and activity. Not medical advice.</p>
      </section>
      <section className="card p-6 text-sm">
        <h2 className="font-semibold">Sleep this week</h2>
        {nights.length ? <>
          <p className="mt-3 text-3xl font-semibold">{hm(avg(nights.map((n) => n.minutesAsleep)))}</p>
          <p className="text-muted">average per night</p>
          <p className="mt-3">Bedtime varies by about {Math.round(spread)} min.</p>
          <p>For 9 hours, be asleep around <strong>{clock(wake - 540)}</strong>.</p>
        </> : <p className="mt-3 text-muted">No sleep data yet.</p>}
      </section>
      <section className="card p-6 text-sm">
        <h2 className="font-semibold">Workouts</h2>
        <p className="mt-2">{recent.length} this week, {Math.round(recent.reduce((n, w) => n + w.durationMinutes, 0))} min total.</p>
        <ul className="mt-3 space-y-2">{byName.slice(0, 6).map(([name, v]) => <li key={name} className="flex justify-between border-b border-line pb-1"><span>{name} × {v.count}</span><span className="text-muted">longest {Math.round(v.best)} min</span></li>)}</ul>
      </section>
      <section className="card p-6 text-sm">
        <h2 className="font-semibold">Weekly AI report</h2>
        <button onClick={() => void weekly()} className="mt-3 rounded-full bg-ink px-4 py-2 font-semibold text-ink-contrast">Create report</button>
        <p className="mt-3 whitespace-pre-wrap text-secondary">{report}</p>
      </section>
      <Lifts />
    </div>
  );
}
