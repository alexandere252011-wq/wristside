"use client";

import {
  ArrowClockwise,
  ArrowLeft,
  BookOpen,
  CalendarBlank,
  CheckCircle,
  ClipboardText,
  Notebook,
  WarningCircle,
} from "@phosphor-icons/react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";

type SchoolEvent = {
  uid: string;
  title: string;
  start: string;
  end?: string;
  allDay: boolean;
  location?: string;
  description?: string;
};
type LoadState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; events: SchoolEvent[]; updatedAt: string };

function localDayKey(value: Date) {
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`;
}
function eventDayKey(value: string) {
  return localDayKey(new Date(value));
}
function formatDay(value: string, options: Intl.DateTimeFormatOptions = { weekday: "long", month: "long", day: "numeric" }) {
  return new Date(value).toLocaleDateString(undefined, options);
}
function formatTime(event: SchoolEvent) {
  if (event.allDay) return "All day";
  const start = new Date(event.start).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  if (!event.end) return start;
  const end = new Date(event.end).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  return `${start} – ${end}`;
}
function kind(event: SchoolEvent): "exam" | "homework" | "class" {
  const text = `${event.title} ${event.description ?? ""}`.toLowerCase();
  if (/(exam|test|quiz|midterm|final|examen|contrôle|controle|évaluation|evaluation|épreuve|epreuve)/i.test(text)) return "exam";
  if (/(homework|assignment|due|deadline|devoir|travail à remettre|travail a remettre|remise|projet|lecture|étude|etude)/i.test(text)) return "homework";
  return "class";
}
function dayLabel(value: string) {
  const today = localDayKey(new Date());
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  if (eventDayKey(value) === today) return "Today";
  if (eventDayKey(value) === localDayKey(tomorrow)) return "Tomorrow";
  return formatDay(value, { weekday: "short", month: "short", day: "numeric" });
}

export default function SchoolDashboard() {
  const [state, setState] = useState<LoadState>({ status: "loading" });
  const [refreshing, setRefreshing] = useState(false);
  const load = useCallback(async (manual = false) => {
    if (manual) setRefreshing(true);
    try {
      const response = await fetch("/api/agenda", { cache: "no-store" });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Could not load your Studyo calendar.");
      setState({ status: "ready", events: body.events ?? [], updatedAt: body.updatedAt });
    } catch (error) {
      setState({ status: "error", message: error instanceof Error ? error.message : "Calendar unavailable" });
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), 5 * 60 * 1000);
    return () => window.clearInterval(timer);
  }, [load]);

  const todayKey = localDayKey(new Date());
  const events = state.status === "ready" ? state.events : [];
  const todaysClasses = useMemo(
    () => events.filter((event) => eventDayKey(event.start) === todayKey && kind(event) === "class").sort((a, b) => a.start.localeCompare(b.start)),
    [events, todayKey],
  );
  const allPriorities = useMemo(
    () => events.filter((event) => eventDayKey(event.start) >= todayKey && kind(event) !== "class").sort((a, b) => a.start.localeCompare(b.start)),
    [events, todayKey],
  );
  const priorities = allPriorities.slice(0, 8);
  const nextEvents = useMemo(
    () => events.filter((event) => eventDayKey(event.start) >= todayKey).slice(0, 10),
    [events, todayKey],
  );
  const examCount = allPriorities.filter((event) => kind(event) === "exam").length;
  const homeworkCount = allPriorities.filter((event) => kind(event) === "homework").length;

  return (
    <main className="mx-auto flex w-full max-w-[1240px] flex-col gap-8 px-4 py-8 sm:px-6 md:py-12">
      <header className="flex flex-wrap items-end justify-between gap-5">
        <div className="space-y-3">
          <Link href="/" className="inline-flex items-center gap-2 text-xs font-medium text-muted transition hover:text-primary">
            <ArrowLeft size={14} /> Back to health dashboard
          </Link>
          <p className="font-mono text-[11px] tracking-[0.14em] text-muted uppercase"><span className="text-sleep">Wristside</span> · SCHOOL</p>
          <h1 className="text-3xl font-semibold tracking-tighter md:text-4xl">Your school day.</h1>
          <p className="text-sm text-secondary">A clear view of classes, deadlines, and what’s coming next.</p>
        </div>
        <button type="button" onClick={() => void load(true)} disabled={refreshing || state.status === "loading"} className="card flex items-center gap-2 !rounded-full px-4 py-2.5 text-sm font-medium text-secondary transition hover:text-primary disabled:opacity-50">
          <ArrowClockwise size={16} className={refreshing ? "animate-spin" : ""} /> Refresh
        </button>
      </header>

      {state.status === "loading" && <div className="card h-64 animate-pulse" aria-label="Loading school calendar" />}
      {state.status === "error" && (
        <section role="alert" className="card flex items-start gap-3 p-6">
          <WarningCircle size={20} className="mt-0.5 text-bad" />
          <div><h2 className="font-medium">Couldn’t load your Studyo calendar</h2><p className="mt-1 text-sm text-secondary">{state.message}</p><button onClick={() => void load(true)} className="mt-3 text-sm font-medium text-sleep hover:underline">Try again</button></div>
        </section>
      )}

      {state.status === "ready" && (
        <>
          <section className="grid gap-4 sm:grid-cols-3">
            <div className="card flex items-center gap-4 p-5">
              <span className="grid size-11 place-items-center rounded-2xl bg-sleep/10 text-sleep"><BookOpen size={21} /></span>
              <div><p className="text-2xl font-semibold tabular">{todaysClasses.length}</p><p className="text-xs text-muted">Classes today</p></div>
            </div>
            <div className="card flex items-center gap-4 p-5">
              <span className="grid size-11 place-items-center rounded-2xl bg-bad/10 text-bad"><ClipboardText size={21} /></span>
              <div><p className="text-2xl font-semibold tabular">{examCount}</p><p className="text-xs text-muted">Upcoming exams & tests</p></div>
            </div>
            <div className="card flex items-center gap-4 p-5">
              <span className="grid size-11 place-items-center rounded-2xl bg-zone/10 text-zone"><Notebook size={21} /></span>
              <div><p className="text-2xl font-semibold tabular">{homeworkCount}</p><p className="text-xs text-muted">Upcoming assignments</p></div>
            </div>
          </section>

          <section className="grid gap-4 lg:grid-cols-[1.15fr_0.85fr]">
            <div className="card overflow-hidden">
              <div className="flex items-center justify-between border-b border-line px-5 py-5 sm:px-7">
                <div><p className="text-xs font-medium uppercase tracking-[0.12em] text-sleep">Daily schedule</p><h2 className="mt-1 text-xl font-semibold tracking-tight">Classes today</h2><p className="mt-1 text-xs text-muted">{formatDay(new Date().toISOString())}</p></div>
                <CalendarBlank size={22} className="text-muted" />
              </div>
              {todaysClasses.length ? (
                <div className="divide-y divide-line px-5 sm:px-7">
                  {todaysClasses.map((event, index) => (
                    <article key={event.uid} className="flex gap-4 py-4">
                      <div className="w-20 shrink-0 pt-0.5"><p className="text-sm font-semibold tabular">{formatTime(event).split(" – ")[0]}</p><p className="mt-1 text-[11px] text-muted">{event.end ? new Date(event.end).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }) : " "}</p></div>
                      <div className="relative min-w-0 flex-1 border-l-2 border-sleep/30 pl-4"><p className="font-medium">{event.title}</p>{event.location && <p className="mt-1 text-xs text-muted">{event.location}</p>}{event.description && <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-secondary">{event.description}</p>}</div>
                      <span className="pt-0.5 text-xs text-muted">{String(index + 1).padStart(2, "0")}</span>
                    </article>
                  ))}
                </div>
              ) : <div className="px-5 py-10 text-sm text-secondary sm:px-7"><CheckCircle size={22} className="mb-3 text-good" /><p className="font-medium text-primary">No classes listed for today.</p><p className="mt-1 text-xs text-muted">If today is a day off, enjoy it. Studyo events will show here when they’re in your calendar.</p></div>}
            </div>

            <div className="card overflow-hidden">
              <div className="border-b border-line px-5 py-5 sm:px-7"><p className="text-xs font-medium uppercase tracking-[0.12em] text-zone">Your focus list</p><h2 className="mt-1 text-xl font-semibold tracking-tight">What to do</h2><p className="mt-1 text-xs text-muted">Upcoming work detected in Studyo</p></div>
              <div className="px-5 sm:px-7">
                {priorities.length ? <div className="divide-y divide-line">
                  {priorities.map((event) => {
                    const exam = kind(event) === "exam";
                    return <article key={event.uid} className="flex gap-3 py-4">
                      <span className={`mt-0.5 grid size-9 shrink-0 place-items-center rounded-xl ${exam ? "bg-bad/10 text-bad" : "bg-zone/10 text-zone"}`}>{exam ? <ClipboardText size={17} /> : <Notebook size={17} />}</span>
                      <div className="min-w-0 flex-1"><p className="text-sm font-medium leading-snug">{event.title}</p><p className="mt-1 text-xs text-muted">{exam ? "Exam / test" : "Homework / assignment"} · {dayLabel(event.start)}</p>{event.description && <p className="mt-1 line-clamp-2 text-xs text-secondary">{event.description}</p>}</div>
                    </article>;
                  })}
                </div> : <div className="py-10 text-sm text-secondary"><CheckCircle size={22} className="mb-3 text-good" /><p className="font-medium text-primary">Nothing flagged as due soon.</p><p className="mt-1 text-xs text-muted">When Studyo includes an exam or assignment in its feed, it’ll appear here.</p></div>}
              </div>
            </div>
          </section>

          <section className="card overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-5 sm:px-7"><div><p className="text-xs font-medium uppercase tracking-[0.12em] text-muted">Coming up</p><h2 className="mt-1 text-xl font-semibold tracking-tight">Next on your calendar</h2></div><span className="text-xs text-muted">Next 10 events</span></div>
            {nextEvents.length ? <div className="grid gap-px bg-line sm:grid-cols-2 lg:grid-cols-3">{nextEvents.map((event) => <article key={event.uid} className="bg-surface p-5"><p className="text-[11px] font-semibold uppercase tracking-wide text-muted">{dayLabel(event.start)} · {formatTime(event)}</p><p className="mt-2 font-medium">{event.title}</p>{event.location && <p className="mt-1 text-xs text-muted">{event.location}</p>}<span className={`mt-3 inline-flex rounded-full px-2.5 py-1 text-[10px] font-medium ${kind(event) === "exam" ? "bg-bad/10 text-bad" : kind(event) === "homework" ? "bg-zone/10 text-zone" : "bg-sleep/10 text-sleep"}`}>{kind(event) === "exam" ? "Exam / test" : kind(event) === "homework" ? "Assignment" : "Class / event"}</span></article>)}</div> : <p className="px-5 py-8 text-sm text-secondary">No upcoming events in the Studyo feed.</p>}
            <p className="border-t border-line px-5 py-3 text-[11px] text-muted sm:px-7">Synced from Studyo · updated {new Date(state.updatedAt).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })} · refreshes every 5 minutes</p>
          </section>
          <p className="text-xs leading-relaxed text-muted">This page only displays information included in your Studyo calendar feed. Some homework or recurring classes may not appear if Studyo doesn’t export them.</p>
        </>
      )}
    </main>
  );
}
