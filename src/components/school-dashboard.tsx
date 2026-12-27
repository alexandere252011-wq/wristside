"use client";

import {
  ArrowClockwise,
  ArrowLeft,
  BookOpen,
  CalendarBlank,
  CaretLeft,
  CaretRight,
  CheckCircle,
  ClipboardText,
  GraduationCap,
  Notebook,
  Plus,
  Trash,
  WarningCircle,
} from "@phosphor-icons/react";
import Link from "next/link";
import AppNavigation from "./app-navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";

type SchoolEvent = {
  uid: string;
  title: string;
  start: string;
  end?: string;
  allDay: boolean;
  location?: string;
  description?: string;
};
type SchoolTask = {
  id: string;
  title: string;
  dueDate: string;
  done: boolean;
  createdAt: number;
};
type LoadState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; events: SchoolEvent[]; updatedAt: string };

const TASKS_KEY = "wristside-school-tasks-v1";

function localDayKey(value: Date) {
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`;
}
function dateFromKey(key: string) {
  const [year, month, day] = key.split("-").map(Number);
  return new Date(year, month - 1, day);
}
function eventDayKey(value: string) {
  return localDayKey(new Date(value));
}
function formatDay(value: Date, options: Intl.DateTimeFormatOptions = { weekday: "long", month: "long", day: "numeric" }) {
  return value.toLocaleDateString(undefined, options);
}
function formatTime(event: SchoolEvent) {
  if (event.allDay) return "All day";
  const start = new Date(event.start).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  if (!event.end) return start;
  const end = new Date(event.end).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  return `${start} – ${end}`;
}
function kind(event: SchoolEvent): "exam" | "homework" | "class" | "off" {
  const text = `${event.title} ${event.description ?? ""}`.toLowerCase();
  if (/(congé|conge|holiday|no school|pedagogical day|journée pédagogique|journee pedagogique|vacances|school closed|fermé|ferme)/i.test(text)) return "off";
  if (/(exam|test|quiz|midterm|final|examen|contrôle|controle|évaluation|evaluation|épreuve|epreuve)/i.test(text)) return "exam";
  if (/(homework|assignment|due|deadline|devoir|travail à remettre|travail a remettre|remise|projet|lecture|étude|etude)/i.test(text)) return "homework";
  return "class";
}
function dayLabel(value: string) {
  const today = localDayKey(new Date());
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  if (value === today) return "Today";
  if (value === localDayKey(tomorrow)) return "Tomorrow";
  return formatDay(dateFromKey(value), { weekday: "short", month: "short", day: "numeric" });
}

export default function SchoolDashboard() {
  const [state, setState] = useState<LoadState>({ status: "loading" });
  const [refreshing, setRefreshing] = useState(false);
  const [selectedDay, setSelectedDay] = useState(() => localDayKey(new Date()));
  const [tasks, setTasks] = useState<SchoolTask[]>([]);
  const [tasksLoaded, setTasksLoaded] = useState(false);
  const [taskSyncStatus, setTaskSyncStatus] = useState<"loading" | "synced" | "offline">("loading");
  const lastCloudTasks = useRef("");
  const [newTask, setNewTask] = useState("");
  const [dueDate, setDueDate] = useState(() => localDayKey(new Date()));
  const [visibleMonth, setVisibleMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));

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

  useEffect(() => {
    let active = true;
    async function loadCloudTasks() {
      let localTasks: SchoolTask[] = [];
      try {
        const saved = window.localStorage.getItem(TASKS_KEY);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed)) localTasks = parsed;
        }
      } catch {
        // Ignore damaged or unavailable local browser storage.
      }

      try {
        const response = await fetch("/api/school-tasks", { cache: "no-store" });
        const body = await response.json();
        if (!response.ok || !Array.isArray(body.tasks)) throw new Error("Cloud sync unavailable");
        let cloudTasks = body.tasks as SchoolTask[];
        // Move an existing browser checklist into private cloud storage once.
        if (cloudTasks.length === 0 && localTasks.length > 0) {
          const migrated = await fetch("/api/school-tasks", {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ tasks: localTasks }),
          });
          if (!migrated.ok) throw new Error("Could not move your checklist to cloud storage");
          cloudTasks = localTasks;
        }
        if (!active) return;
        lastCloudTasks.current = JSON.stringify(cloudTasks);
        setTasks(cloudTasks);
        setTaskSyncStatus("synced");
      } catch {
        if (!active) return;
        setTasks(localTasks);
        setTaskSyncStatus("offline");
      } finally {
        if (active) setTasksLoaded(true);
      }
    }
    void loadCloudTasks();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!tasksLoaded) return;
    const snapshot = JSON.stringify(tasks);
    try {
      window.localStorage.setItem(TASKS_KEY, snapshot);
    } catch {
      // Cloud sync remains the primary storage.
    }
    if (snapshot === lastCloudTasks.current) return;
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch("/api/school-tasks", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ tasks }),
        });
        if (!response.ok) throw new Error("Sync failed");
        lastCloudTasks.current = snapshot;
        setTaskSyncStatus("synced");
      } catch {
        setTaskSyncStatus("offline");
      }
    }, 500);
    return () => window.clearTimeout(timer);
  }, [tasks, tasksLoaded, taskSyncStatus]);

  useEffect(() => {
    if (!tasksLoaded) return;
    const timer = window.setInterval(async () => {
      // Only apply another device's changes when this device has no pending edits.
      if (JSON.stringify(tasks) !== lastCloudTasks.current) return;
      try {
        const response = await fetch("/api/school-tasks", { cache: "no-store" });
        const body = await response.json();
        if (!response.ok || !Array.isArray(body.tasks)) return;
        const snapshot = JSON.stringify(body.tasks);
        if (snapshot !== lastCloudTasks.current) {
          lastCloudTasks.current = snapshot;
          setTasks(body.tasks);
        }
        setTaskSyncStatus("synced");
      } catch {
        setTaskSyncStatus("offline");
      }
    }, 15000);
    return () => window.clearInterval(timer);
  }, [tasks, tasksLoaded]);

  const todayKey = localDayKey(new Date());
  const events = state.status === "ready" ? state.events : [];
  const weekDays = useMemo(() => {
    const today = new Date();
    const monday = new Date(today);
    monday.setDate(today.getDate() - ((today.getDay() + 6) % 7));
    return Array.from({ length: 7 }, (_, index) => {
      const day = new Date(monday);
      day.setDate(monday.getDate() + index);
      return day;
    });
  }, []);
  const selectedDate = dateFromKey(selectedDay);
  const monthDays = useMemo(() => {
    const first = new Date(visibleMonth.getFullYear(), visibleMonth.getMonth(), 1);
    const offset = (first.getDay() + 6) % 7;
    const startDay = new Date(first);
    startDay.setDate(first.getDate() - offset);
    return Array.from({ length: 42 }, (_, index) => {
      const day = new Date(startDay);
      day.setDate(startDay.getDate() + index);
      return day;
    });
  }, [visibleMonth]);
  const selectedDayTasks = tasks.filter((task) => task.dueDate === selectedDay);
  const selectedDayEvents = useMemo(
    () => events.filter((event) => eventDayKey(event.start) === selectedDay),
    [events, selectedDay],
  );
  const isWeekend = selectedDate.getDay() === 0 || selectedDate.getDay() === 6;
  const holiday = selectedDayEvents.some((event) => kind(event) === "off");
  const noSchool = isWeekend || holiday;
  const todaysClasses = useMemo(
    () => noSchool ? [] : selectedDayEvents.filter((event) => kind(event) === "class").sort((a, b) => a.start.localeCompare(b.start)),
    [selectedDayEvents, noSchool],
  );
  const allPriorities = useMemo(
    () => events.filter((event) => eventDayKey(event.start) >= todayKey && (kind(event) === "exam" || kind(event) === "homework")).sort((a, b) => a.start.localeCompare(b.start)),
    [events, todayKey],
  );
  const priorities = allPriorities.slice(0, 8);
  const nextEvents = useMemo(
    () => events.filter((event) => eventDayKey(event.start) >= todayKey).slice(0, 10),
    [events, todayKey],
  );
  const examCount = allPriorities.filter((event) => kind(event) === "exam").length;
  const homeworkCount = allPriorities.filter((event) => kind(event) === "homework").length;
  const completedTasks = tasks.filter((task) => task.done).length;
  const pendingTasks = tasks.filter((task) => !task.done);

  function addTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const title = newTask.trim();
    if (!title) return;
    setTasks((current) => [{ id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, title, dueDate, done: false, createdAt: Date.now() }, ...current]);
    setNewTask("");
    setDueDate("");
  }

  return (
    <main className="mx-auto flex w-full max-w-[1240px] flex-col gap-7 px-4 py-8 sm:px-6 md:py-12">\n      <AppNavigation active="school" />
      <header className="flex flex-wrap items-end justify-between gap-5">
        <div className="space-y-3">
          <Link href="/" className="inline-flex items-center gap-2 text-xs font-medium text-muted transition hover:text-primary">
            <ArrowLeft size={14} /> Back to health dashboard
          </Link>
          <p className="font-mono text-[11px] tracking-[0.14em] text-muted uppercase"><span className="text-sleep">Wristside</span> · STUDENT PLANNER</p>
          <h1 className="text-3xl font-semibold tracking-tighter md:text-4xl">School planner</h1>
          <p className="text-sm text-secondary">Your timetable, deadlines, and personal school checklist.</p>
        </div>
        <button type="button" onClick={() => void load(true)} disabled={refreshing || state.status === "loading"} className="card flex items-center gap-2 !rounded-full px-4 py-2.5 text-sm font-medium text-secondary transition hover:text-primary disabled:opacity-50">
          <ArrowClockwise size={16} className={refreshing ? "animate-spin" : ""} /> Sync Studyo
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
          <section className="grid gap-3 sm:grid-cols-3">
            <div className="card flex items-center gap-4 p-5">
              <span className="grid size-11 place-items-center rounded-2xl bg-sleep/10 text-sleep"><BookOpen size={21} /></span>
              <div><p className="text-2xl font-semibold tabular">{todaysClasses.length}</p><p className="text-xs text-muted">{selectedDay === todayKey ? "Classes today" : "Classes selected"}</p></div>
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

          <section className="card p-5 sm:p-7">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div><p className="text-xs font-semibold uppercase tracking-[0.13em] text-sleep">School calendar</p><h2 className="mt-1 text-xl font-semibold tracking-tight">Your calendar</h2><p className="mt-1 text-xs text-muted">Select any day to see classes, schoolwork and your own plans.</p></div>
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => setVisibleMonth(new Date(visibleMonth.getFullYear(), visibleMonth.getMonth() - 1, 1))} className="grid size-10 place-items-center rounded-xl border border-line bg-surface-2 text-secondary hover:text-primary" aria-label="Previous month"><CaretLeft size={18} /></button>
                <p className="min-w-36 text-center text-sm font-semibold">{visibleMonth.toLocaleDateString(undefined, { month: "long", year: "numeric" })}</p>
                <button type="button" onClick={() => setVisibleMonth(new Date(visibleMonth.getFullYear(), visibleMonth.getMonth() + 1, 1))} className="grid size-10 place-items-center rounded-xl border border-line bg-surface-2 text-secondary hover:text-primary" aria-label="Next month"><CaretRight size={18} /></button>
                <button type="button" onClick={() => { const today = new Date(); setVisibleMonth(new Date(today.getFullYear(), today.getMonth(), 1)); setSelectedDay(localDayKey(today)); setDueDate(localDayKey(today)); }} className="rounded-xl border border-line px-3 py-2 text-xs font-medium text-secondary hover:text-primary">Today</button>
              </div>
            </div>
            <div className="mt-5 grid grid-cols-7 gap-1 sm:gap-2">
              {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((name) => <div key={name} className="py-2 text-center text-[10px] font-semibold uppercase tracking-wide text-muted">{name}</div>)}
              {monthDays.map((day) => {
                const key = localDayKey(day);
                const inMonth = day.getMonth() === visibleMonth.getMonth();
                const active = key === selectedDay;
                const dayEvents = events.filter((event) => eventDayKey(event.start) === key);
                const dayTasks = tasks.filter((task) => task.dueDate === key && !task.done);
                const hasSchoolwork = dayEvents.some((event) => kind(event) === "exam" || kind(event) === "homework");
                const hasClasses = dayEvents.some((event) => kind(event) === "class");
                return <button key={key} type="button" onClick={() => { setSelectedDay(key); setDueDate(key); if (!inMonth) setVisibleMonth(new Date(day.getFullYear(), day.getMonth(), 1)); }} aria-pressed={active} className={`relative flex min-h-[66px] flex-col items-center justify-center rounded-xl border p-1 transition sm:min-h-[82px] sm:rounded-2xl ${active ? "border-sleep bg-sleep text-white shadow-sm" : inMonth ? "border-line bg-surface-2 text-primary hover:border-sleep/50" : "border-transparent bg-surface text-muted hover:bg-surface-2"}`}>
                  <span className="text-sm font-semibold tabular">{day.getDate()}</span>
                  <span className="mt-1 flex h-2 items-center gap-1">{hasClasses && <span className={`size-1.5 rounded-full ${active ? "bg-white/80" : "bg-sleep"}`} />}{hasSchoolwork && <span className={`size-1.5 rounded-full ${active ? "bg-white/80" : "bg-zone"}`} />}{dayTasks.length > 0 && <span className={`size-1.5 rounded-full ${active ? "bg-white/80" : "bg-good"}`} />}</span>
                </button>;
              })}
            </div>
            <div className="mt-4 flex flex-wrap gap-4 text-[11px] text-muted"><span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-sleep" /> Classes</span><span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-zone" /> Exams / homework</span><span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-good" /> Your tasks</span></div>
          </section>
          <section className="grid gap-4 lg:grid-cols-[1.1fr_0.9fr]">
            <div className="card overflow-hidden">
              <div className="flex items-center justify-between border-b border-line px-5 py-5 sm:px-7">
                <div><p className="text-xs font-semibold uppercase tracking-[0.12em] text-sleep">Daily timetable</p><h2 className="mt-1 text-xl font-semibold tracking-tight">{selectedDay === todayKey ? "Today's classes" : formatDay(selectedDate, { weekday: "long" })}</h2><p className="mt-1 text-xs text-muted">{formatDay(selectedDate)}</p></div>
                <CalendarBlank size={22} className="text-muted" />
              </div>
              {selectedDayTasks.length > 0 && <div className="border-b border-line bg-good/5 px-5 py-4 sm:px-7"><p className="mb-2 text-xs font-semibold uppercase tracking-wide text-good">Your tasks for this day</p>{selectedDayTasks.map((task) => <div key={task.id} className="flex items-center gap-2 py-1.5"><input type="checkbox" checked={task.done} onChange={(event) => setTasks((current) => current.map((item) => item.id === task.id ? { ...item, done: event.target.checked } : item))} aria-label={task.title} /><span className={task.done ? "text-sm text-muted line-through" : "text-sm text-primary"}>{task.title}</span></div>)}</div>}
              {todaysClasses.length ? (
                <div className="divide-y divide-line px-5 sm:px-7">
                  {todaysClasses.map((event, index) => (
                    <article key={event.uid} className="flex gap-4 py-4">
                      <div className="w-20 shrink-0 pt-0.5"><p className="text-sm font-semibold tabular">{formatTime(event).split(" – ")[0]}</p><p className="mt-1 text-[11px] text-muted">{event.end ? new Date(event.end).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }) : " "}</p></div>
                      <div className="relative min-w-0 flex-1 border-l-2 border-sleep/40 pl-4"><p className="font-medium">{event.title}</p>{event.location && <p className="mt-1 text-xs text-muted">{event.location}</p>}{event.description && <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-secondary">{event.description}</p>}</div>
                      <span className="pt-0.5 text-xs text-muted">{String(index + 1).padStart(2, "0")}</span>
                    </article>
                  ))}
                </div>
              ) : (
                <div className="px-5 py-10 text-center sm:px-7">
                  <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-good/10 text-good"><CheckCircle size={24} /></span>
                  <p className="mt-3 text-2xl font-semibold tabular">0 classes</p>
                  <p className="mt-1 font-medium text-primary">{isWeekend || holiday ? "No school today" : "No classes scheduled"}</p>
                  <p className="mt-1 text-xs text-muted">{isWeekend ? "It's the weekend. Enjoy the break." : holiday ? "Your calendar marks this as a day off." : "There are no classes listed in Studyo for this day."}</p>
                </div>
              )}
            </div>

            <div className="card overflow-hidden">
              <div className="border-b border-line px-5 py-5 sm:px-7"><p className="text-xs font-semibold uppercase tracking-[0.12em] text-zone">Upcoming schoolwork</p><h2 className="mt-1 text-xl font-semibold tracking-tight">Tests & assignments</h2><p className="mt-1 text-xs text-muted">Pulled from your Studyo calendar</p></div>
              <div className="px-5 sm:px-7">
                {priorities.length ? <div className="divide-y divide-line">
                  {priorities.map((event) => {
                    const exam = kind(event) === "exam";
                    return <article key={event.uid} className="flex gap-3 py-4">
                      <span className={`mt-0.5 grid size-9 shrink-0 place-items-center rounded-xl ${exam ? "bg-bad/10 text-bad" : "bg-zone/10 text-zone"}`}>{exam ? <ClipboardText size={17} /> : <Notebook size={17} />}</span>
                      <div className="min-w-0 flex-1"><p className="text-sm font-medium leading-snug">{event.title}</p><p className="mt-1 text-xs text-muted">{exam ? "Exam / test" : "Homework / assignment"} · {dayLabel(eventDayKey(event.start))}</p>{event.description && <p className="mt-1 line-clamp-2 text-xs text-secondary">{event.description}</p>}</div>
                    </article>;
                  })}
                </div> : <div className="py-9 text-sm text-secondary"><CheckCircle size={22} className="mb-3 text-good" /><p className="font-medium text-primary">No upcoming tests or assignments found.</p><p className="mt-1 text-xs text-muted">Anything Studyo exports will show up here.</p></div>}
              </div>
            </div>
          </section>

          <section className="card overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-5 sm:px-7">
              <div><p className="text-xs font-semibold uppercase tracking-[0.12em] text-good">Personal checklist</p><h2 className="mt-1 text-xl font-semibold tracking-tight">My school to-do list</h2><p className="mt-1 text-xs text-muted">Add homework, revision or personal reminders. They’ll also appear on the calendar date you choose.</p></div>
              <div className="text-right"><p className="text-xl font-semibold tabular">{completedTasks}/{tasks.length}</p><p className="text-[11px] text-muted">completed</p></div>
            </div>
            <div className="p-5 sm:p-7">
              <form onSubmit={addTask} className="grid gap-2 sm:grid-cols-[1fr_170px_auto]">
                <input value={newTask} onChange={(event) => setNewTask(event.target.value)} placeholder="e.g. Review chapter 3 for science" maxLength={120} className="min-w-0 rounded-xl border border-line bg-surface-2 px-4 py-3 text-sm outline-none transition placeholder:text-muted focus:border-sleep" aria-label="New school task" />
                <input type="date" value={dueDate} onChange={(event) => { setDueDate(event.target.value); if (event.target.value) { setSelectedDay(event.target.value); const d = dateFromKey(event.target.value); setVisibleMonth(new Date(d.getFullYear(), d.getMonth(), 1)); } }} className="rounded-xl border border-line bg-surface-2 px-3 py-3 text-sm text-secondary outline-none focus:border-sleep" aria-label="Task due date" />
                <button type="submit" disabled={!newTask.trim()} className="inline-flex items-center justify-center gap-2 rounded-xl bg-ink px-4 py-3 text-sm font-semibold text-ink-contrast transition hover:opacity-85 disabled:opacity-40"><Plus size={17} /> Add task</button>
              </form>
              <div className="mt-5 flex items-center justify-between gap-3"><p className="text-xs font-semibold uppercase tracking-wide text-muted">Your tasks</p><p className="text-xs text-muted">{pendingTasks.length} remaining</p></div>
              {tasks.length ? <ul className="mt-2 divide-y divide-line">
                {[...tasks].sort((a, b) => Number(a.done) - Number(b.done) || (a.dueDate || "9999").localeCompare(b.dueDate || "9999") || b.createdAt - a.createdAt).map((task) => <li key={task.id} className="flex items-center gap-3 py-3">
                  <input type="checkbox" checked={task.done} onChange={(event) => setTasks((current) => current.map((item) => item.id === task.id ? { ...item, done: event.target.checked } : item))} className="size-4 accent-current" aria-label={`Mark ${task.title} as ${task.done ? "not done" : "done"}`} />
                  <span className={`min-w-0 flex-1 text-sm ${task.done ? "text-muted line-through" : "text-primary"}`}>{task.title}<span className="mt-0.5 block text-[11px] text-muted">{task.dueDate ? `Due ${new Date(`${task.dueDate}T12:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric" })}` : "No due date"}</span></span>
                  <button type="button" onClick={() => setTasks((current) => current.filter((item) => item.id !== task.id))} className="grid size-9 place-items-center rounded-xl text-muted transition hover:bg-bad/10 hover:text-bad" aria-label={`Delete ${task.title}`}><Trash size={16} /></button>
                </li>)}
              </ul> : <div className="mt-3 rounded-2xl border border-dashed border-line px-4 py-8 text-center"><GraduationCap size={25} className="mx-auto text-muted" /><p className="mt-2 text-sm font-medium">Your checklist is ready.</p><p className="mt-1 text-xs text-muted">Add your first task above and keep your schoolwork organized.</p></div>}
              <p className="mt-4 text-[11px] text-muted">{taskSyncStatus === "loading" ? "Connecting your checklist…" : taskSyncStatus === "synced" ? "Synced with your Google account · available on your other signed-in devices" : "Offline · changes are saved on this device and will sync when reconnected."}</p>
            </div>
          </section>

          <section className="card overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-5 sm:px-7"><div><p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted">Calendar feed</p><h2 className="mt-1 text-xl font-semibold tracking-tight">Coming up</h2></div><span className="text-xs text-muted">Next 10 events</span></div>
            {nextEvents.length ? <div className="grid gap-px bg-line sm:grid-cols-2 lg:grid-cols-3">{nextEvents.map((event) => <article key={event.uid} className="bg-surface p-5"><p className="text-[11px] font-semibold uppercase tracking-wide text-muted">{dayLabel(eventDayKey(event.start))} · {formatTime(event)}</p><p className="mt-2 font-medium">{event.title}</p>{event.location && <p className="mt-1 text-xs text-muted">{event.location}</p>}<span className={`mt-3 inline-flex rounded-full px-2.5 py-1 text-[10px] font-medium ${kind(event) === "exam" ? "bg-bad/10 text-bad" : kind(event) === "homework" ? "bg-zone/10 text-zone" : kind(event) === "off" ? "bg-good/10 text-good" : "bg-sleep/10 text-sleep"}`}>{kind(event) === "exam" ? "Exam / test" : kind(event) === "homework" ? "Assignment" : kind(event) === "off" ? "Day off" : "Class / event"}</span></article>)}</div> : <p className="px-5 py-8 text-sm text-secondary">No upcoming events in the Studyo feed.</p>}
            <p className="border-t border-line px-5 py-3 text-[11px] text-muted sm:px-7">Studyo synced {new Date(state.updatedAt).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })} · automatic refresh every 5 minutes</p>
          </section>
          <p className="text-xs leading-relaxed text-muted">Only information included in your Studyo calendar feed appears here. Some homework or recurring classes may not appear if Studyo doesn’t export them.</p>
        </>
      )}
    </main>
  );
}
