"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { loadFood, localDay } from "@/lib/food";
import type { DashboardData } from "@/lib/types";

type Task = { id: string; title: string; dueDate: string; done: boolean };

export default function Morning({ data }: { data: DashboardData }) {
  const [tasks, setTasks] = useState<Task[] | null>(null);
  const [water, setWater] = useState<number | null>(null);
  useEffect(() => {
    void fetch("/api/school-tasks", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((b) => b && setTasks(b.tasks)).catch(() => {});
    void loadFood().then((f) => setWater(f.filter((x) => x.date === localDay()).reduce((n, x) => n + (x.water ?? 0), 0))).catch(() => {});
  }, []);
  const hour = new Date().getHours();
  const night = data.sleep.at(-1);
  const due = tasks?.filter((t) => !t.done && t.dueDate && t.dueDate <= localDay()) ?? [];
  const next = tasks?.filter((t) => !t.done && t.dueDate > localDay()).sort((a, b) => a.dueDate.localeCompare(b.dueDate))[0];
  const stats = [
    ["Last sleep", night ? `${Math.floor(night.minutesAsleep / 60)}h ${Math.round(night.minutesAsleep % 60)}m` : "No data", "#9b8cf0"],
    ["Steps", data.days.at(-1)?.steps?.toLocaleString() ?? "No data", "#7cb8ff"],
    ["Water today", water === null ? "–" : `${water} mL`, "#45b7e8"],
  ];
  return (
    <section aria-label="Your day" className="card overflow-hidden p-6 sm:p-8" style={{ background: "radial-gradient(circle at 0 0, rgb(124 184 255 / .18), transparent 55%), radial-gradient(circle at 100% 0, rgb(155 140 240 / .22), transparent 55%), var(--surface)" }}>
      <p className="text-xs uppercase tracking-widest text-muted">{new Date().toLocaleDateString("en-CA", { weekday: "long", month: "long", day: "numeric" })}</p>
      <h1 className="mt-1 text-4xl font-semibold tracking-tighter">{hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening"}</h1>
      <div className="mt-6 grid grid-cols-3 gap-3">
        {stats.map(([label, value, tone]) => (
          <div key={label} className="rounded-2xl border border-line p-3" style={{ borderTop: `3px solid ${tone}` }}>
            <p className="text-lg font-semibold sm:text-2xl">{value}</p>
            <p className="text-xs text-muted">{label}</p>
          </div>
        ))}
      </div>
      <h2 className="mt-6 font-semibold">On your plate today</h2>
      {tasks === null ? <p className="text-sm text-muted">School list not loaded.</p> : due.length ? (
        <ul className="mt-1 space-y-1 text-sm">{due.slice(0, 5).map((t) => <li key={t.id}>• {t.title}{t.dueDate < localDay() ? " (overdue)" : ""}</li>)}</ul>
      ) : <p className="text-sm text-secondary">Nothing due today.{next ? ` Next up: ${next.title} on ${next.dueDate}.` : ""}</p>}
      <div className="mt-5 flex flex-wrap gap-2 text-sm font-semibold">
        <Link href="/coach" className="rounded-full bg-ink px-4 py-2 text-ink-contrast">Plan my day with Coach</Link>
        <Link href="/school" className="rounded-full border border-line px-4 py-2">School</Link>
        <Link href="/habits" className="rounded-full border border-line px-4 py-2">Habits</Link>
      </div>
    </section>
  );
}
