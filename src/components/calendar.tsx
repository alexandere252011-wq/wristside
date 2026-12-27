"use client";
import { useEffect, useState } from "react";
import { localDay } from "@/lib/food";
import type { DashboardData } from "@/lib/types";

type Event = { date: string; title: string; kind: "School" | "Homework" | "Exam" | "Workout" | "Personal"; id?: string };
const tone = { School: "#4f9bff", Homework: "#9b8cf0", Exam: "#ff777c", Workout: "#45d0c8", Personal: "#f0a95c" };
const read = (key: string) => { try { return JSON.parse(localStorage.getItem(key) || "[]"); } catch { return []; } };
const dayOf = (iso: string) => (iso.length === 10 ? iso : new Date(iso).toLocaleDateString("en-CA"));

export default function Calendar({ data }: { data: DashboardData }) {
  const [remote, setRemote] = useState<Event[]>([]);
  const [mine, setMine] = useState<Event[]>([]);
  const [exams, setExams] = useState<Event[]>([]);
  const [day, setDay] = useState(localDay);
  useEffect(() => {
    setMine(read("ws-events"));
    setExams(read("ws-study").filter((i: { date?: string }) => i.date).map((i: { name: string; date: string }) => ({ date: i.date, title: `${i.name} exam`, kind: "Exam" })));
    const get = (url: string): Promise<any> => fetch(url, { cache: "no-store" }).then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
    void Promise.all([get("/api/agenda"), get("/api/school-tasks")]).then(([a, t]) => setRemote([
      ...(a.events ?? []).map((e: { title: string; start: string }) => ({ date: dayOf(e.start), title: e.title, kind: "School" })),
      ...(t.tasks ?? []).filter((x: { dueDate: string; done: boolean }) => x.dueDate && !x.done).map((x: { title: string; dueDate: string }) => ({ date: x.dueDate, title: x.title, kind: "Homework" })),
    ]));
  }, []);
  const all: Event[] = [...remote, ...exams, ...mine, ...data.workouts.map((w) => ({ date: dayOf(w.start), title: w.name, kind: "Workout" as const }))];
  const week = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(`${day}T12:00:00`);
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7) + i);
    return d;
  });
  function save(next: Event[]) {
    setMine(next);
    try { localStorage.setItem("ws-events", JSON.stringify(next)); } catch {}
  }
  const list = all.filter((e) => e.date === day);
  return (
    <section className="card space-y-3 p-5 text-sm">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">Calendar</h2>
        <input type="date" aria-label="Go to date" value={day} onChange={(e) => e.target.value && setDay(e.target.value)} className="rounded-xl border border-line bg-surface-2 px-3 py-1.5" />
      </div>
      <div className="grid grid-cols-7 gap-1">
        {week.map((d) => {
          const key = d.toLocaleDateString("en-CA");
          return (
            <button key={key} onClick={() => setDay(key)} aria-pressed={key === day} className={`rounded-2xl py-2 ${key === day ? "bg-ink text-ink-contrast" : "bg-surface-2"}`}>
              <span className="block text-[10px]">{d.toLocaleDateString("en-CA", { weekday: "short" })}</span>
              <span className="font-semibold">{d.getDate()}</span>
              <span className="flex h-1.5 justify-center gap-0.5">{[...new Set(all.filter((e) => e.date === key).map((e) => e.kind))].map((k) => <i key={k} className="size-1.5 rounded-full" style={{ background: tone[k] }} />)}</span>
            </button>
          );
        })}
      </div>
      {list.length === 0 && <p className="text-muted">Nothing planned.</p>}
      {list.map((e, i) => (
        <div key={i} className="flex justify-between gap-2 rounded-xl bg-surface-2 p-2" style={{ borderLeft: `4px solid ${tone[e.kind]}` }}>
          <span>{e.title} <span className="text-muted">· {e.kind}</span></span>
          {e.id && <button onClick={() => save(mine.filter((x) => x.id !== e.id))} className="text-bad">Remove</button>}
        </div>
      ))}
      <form className="flex gap-2" onSubmit={(ev) => {
        ev.preventDefault();
        const title = String(new FormData(ev.currentTarget).get("title")).trim();
        if (title) save([...mine, { id: crypto.randomUUID(), date: day, title, kind: "Personal" }]);
        ev.currentTarget.reset();
      }}>
        <input name="title" required aria-label="New event" placeholder="Add an event on this day" className="min-w-0 flex-1 rounded-xl border border-line bg-surface-2 px-3 py-2" />
        <button className="rounded-full bg-ink px-4 font-semibold text-ink-contrast">Add</button>
      </form>
    </section>
  );
}
