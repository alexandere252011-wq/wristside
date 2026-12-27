"use client";

import { ArrowLeft, Brain, PaperPlaneRight, Plus, Check, ForkKnife, Trash } from "@phosphor-icons/react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import type { DashboardData } from "@/lib/types";
import { loadFood, localDay, saveFood, type Food } from "@/lib/food";

type Message = { role: "user" | "assistant"; content: string };
type FoodNote = { id: string; date: string; meal: string; note: string; createdAt: number };
type Proposal =
  | { type: "school_task"; title: string; dueDate: string }
  | { type: "food_note"; note: string; date: string; meal: string };

const CHAT_KEY = "wristside-coach-chat-v1";
const today = localDay;

function safeMessages(value: string | null): Message[] {
  try {
    const parsed = value ? JSON.parse(value) : [];
    return Array.isArray(parsed) ? parsed.filter((m) => (m.role === "user" || m.role === "assistant") && typeof m.content === "string").slice(-14) : [];
  } catch { return []; }
}

export default function CoachDashboard() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [saving, setSaving] = useState(false);
  const [food, setFood] = useState<FoodNote[]>([]);
  const [foodNote, setFoodNote] = useState("");
  const [foodMeal, setFoodMeal] = useState("Meal");
  const [foodDate, setFoodDate] = useState(today());
  const [foodStatus, setFoodStatus] = useState("Loading your private food journal…");

  useEffect(() => {
    setMessages(safeMessages(window.localStorage.getItem(CHAT_KEY)));
    void fetch("/api/food-journal", { cache: "no-store" })
      .then(async (r) => { const b = await r.json(); if (!r.ok) throw new Error(b.error || "Could not load food journal"); setFood(Array.isArray(b.entries) ? b.entries : []); setFoodStatus("Synced privately with your Google account"); })
      .catch(() => setFoodStatus("Food journal is unavailable right now."));
  }, []);

  useEffect(() => {
    if (messages.length) window.localStorage.setItem(CHAT_KEY, JSON.stringify(messages.slice(-14)));
  }, [messages]);

  const context = useCallback(async () => {
    const [healthResponse, agendaResponse, tasksResponse, foodResponse] = await Promise.all([
      fetch("/api/dashboard?days=30", { cache: "no-store" }),
      fetch("/api/agenda", { cache: "no-store" }),
      fetch("/api/school-tasks", { cache: "no-store" }),
      fetch("/api/food-journal", { cache: "no-store" }),
    ]);
    const [health, agenda, tasks, journal] = await Promise.all([healthResponse.json(), agendaResponse.json(), tasksResponse.json(), foodResponse.json()]);
    const data = (healthResponse.ok ? health : { days: [], sleep: [], workouts: [], errors: [{ section: "all health data" }] }) as DashboardData;
    return JSON.stringify({
      date: today(),
      health: {
        device: data.device,
        days: data.days.slice(-14).map((d) => ({ date: d.date, steps: d.steps, distanceKm: d.distanceKm, activeZoneMinutes: d.activeZoneMinutes, restingHeartRate: d.restingHeartRate })),
        sleep: data.sleep.slice(-14).map((s) => ({ date: s.date, minutesAsleep: s.minutesAsleep })),
        workouts: data.workouts.slice(0, 12).map((w) => ({ name: w.name, start: w.start, durationMinutes: w.durationMinutes })),
        dataErrors: data.errors.map((e) => e.section),
      },
      schoolCalendar: Array.isArray(agenda.events) ? agenda.events.slice(0, 50) : [],
      schoolTasks: Array.isArray(tasks.tasks) ? tasks.tasks : [],
      foodJournal: Array.isArray(journal.entries) ? journal.entries.slice(-40) : [],
      notes: "Wearable data may be incomplete. Food macros are estimates.",
    });
  }, []);

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = draft.trim();
    if (!text || sending) return;
    const next = [...messages, { role: "user" as const, content: text }].slice(-14);
    setMessages(next);
    setDraft("");
    setSending(true);
    setError("");
    setProposal(null);
    try {
      const appContext = await context();
      const response = await fetch("/api/coach", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ messages: next, context: appContext }) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Coach could not respond");
      if (body.answer) setMessages((current) => [...current, { role: "assistant" as const, content: body.answer }].slice(-14));
      if (body.proposal) setProposal(body.proposal);
      if (body.foods?.length) {
        const entries: Food[] = await loadFood();
        for (const f of body.foods as Food[]) {
          const old = entries.findIndex((e) => e.id === f.id);
          if (old >= 0) entries[old] = { ...f, createdAt: entries[old].createdAt };
          else entries.push({ ...f, id: crypto.randomUUID(), createdAt: Date.now() });
        }
        await saveFood(entries);
        setFood(entries);
        setMessages((current) => [...current, { role: "assistant" as const, content: "Saved to Nutrition: " + (body.foods as Food[]).map((f) => f.water ? `${f.water} mL water` : `${f.note} (about ${f.kcal} kcal, P ${f.protein} g, C ${f.carbs} g, F ${f.fat} g)`).join("; ") }].slice(-14));
      }
      if (!body.answer && !body.proposal && !body.foods?.length) setMessages((current) => [...current, { role: "assistant" as const, content: "I couldn't form a response that time. Try asking another way." }].slice(-14));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally { setSending(false); }
  }

  async function saveProposal() {
    if (!proposal || saving) return;
    setSaving(true);
    setError("");
    try {
      if (proposal.type === "school_task") {
        const currentResponse = await fetch("/api/school-tasks", { cache: "no-store" });
        const currentBody = await currentResponse.json();
        if (!currentResponse.ok || !Array.isArray(currentBody.tasks)) throw new Error("Could not load your school checklist");
        const tasks = currentBody.tasks;
        tasks.unshift({ id: crypto.randomUUID(), title: proposal.title, dueDate: proposal.dueDate, done: false, createdAt: Date.now() });
        const saved = await fetch("/api/school-tasks", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tasks }) });
        if (!saved.ok) throw new Error("Could not save the school task");
        setMessages((current) => [...current, { role: "assistant" as const, content: "Added to your school to-do list." }].slice(-14));
      } else {
        const currentResponse = await fetch("/api/food-journal", { cache: "no-store" });
        const currentBody = await currentResponse.json();
        if (!currentResponse.ok || !Array.isArray(currentBody.entries)) throw new Error("Could not load your food journal");
        const entry: FoodNote = { id: crypto.randomUUID(), date: proposal.date, meal: proposal.meal, note: proposal.note, createdAt: Date.now() };
        const entries = [...currentBody.entries, entry].slice(-200);
        const saved = await fetch("/api/food-journal", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ entries }) });
        if (!saved.ok) throw new Error("Could not save the food note");
        setFood(entries);
        setMessages((current) => [...current, { role: "assistant" as const, content: "Saved that in your food journal." }].slice(-14));
      }
      setProposal(null);
    } catch (e) { setError(e instanceof Error ? e.message : "Could not save that change"); }
    finally { setSaving(false); }
  }

  async function addFood(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!foodNote.trim()) return;
    setSaving(true); setError("");
    try {
      const entry: FoodNote = { id: crypto.randomUUID(), date: foodDate, meal: foodMeal, note: foodNote.trim(), createdAt: Date.now() };
      const entries = [...food, entry].slice(-200);
      const response = await fetch("/api/food-journal", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ entries }) });
      if (!response.ok) throw new Error("Could not save your food note");
      setFood(entries); setFoodNote(""); setFoodStatus("Synced privately with your Google account");
    } catch (e) { setError(e instanceof Error ? e.message : "Could not save food note"); }
    finally { setSaving(false); }
  }

  async function deleteFood(id: string) {
    const entries = food.filter((entry) => entry.id !== id);
    const response = await fetch("/api/food-journal", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ entries }) });
    if (response.ok) setFood(entries);
    else setError("Could not delete that food note");
  }

  const sortedFood = useMemo(() => [...food].sort((a, b) => b.createdAt - a.createdAt).slice(0, 12), [food]);

  return (
    <main className="mx-auto flex w-full max-w-[1100px] flex-col gap-7 px-4 py-8 sm:px-6 md:py-12">
      <header className="space-y-3">
        <Link href="/" className="inline-flex items-center gap-2 text-xs font-medium text-muted transition hover:text-primary"><ArrowLeft size={14} /> Back to health dashboard</Link>
        <Link href="/nutrition" className="ml-4 text-xs font-medium text-good">Open Nutrition</Link>
        <p className="font-mono text-[11px] tracking-[0.14em] text-muted uppercase"><span className="text-good">Wristside</span> · LIFE OS COACH</p>
        <h1 className="text-3xl font-semibold tracking-tighter md:text-4xl">Your coach</h1>
        <p className="max-w-2xl text-sm leading-relaxed text-secondary">A real AI conversation connected to the information your dashboard can access. Ask about your routine, school workload, sleep, activity, training, or food journal.</p>
      </header>

      <section className="card overflow-hidden">
        <div className="flex items-center gap-3 border-b border-line p-5 sm:px-7"><span className="grid size-10 place-items-center rounded-xl bg-good/10 text-good"><Brain size={21} /></span><div><h2 className="font-semibold">LIFE OS assistant</h2><p className="text-xs text-muted">Uses your latest available app data · asks before changing anything</p></div></div>
        <div className="flex min-h-[320px] flex-col gap-3 p-4 sm:p-6">
          {messages.length === 0 && <div className="m-auto max-w-md py-12 text-center"><Brain size={30} className="mx-auto text-muted" /><h3 className="mt-3 font-medium">What should we work on?</h3><p className="mt-2 text-sm text-secondary">Try “Help me plan tomorrow around my classes” or “Can you look at my sleep and activity trends?”</p></div>}
          {messages.map((message, index) => <div key={index} className={`max-w-[88%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${message.role === "user" ? "ml-auto bg-ink text-ink-contrast" : "mr-auto bg-surface-2 text-primary"}`}><p className="mb-1 text-[10px] font-semibold uppercase tracking-wide opacity-60">{message.role === "user" ? "You" : "Coach"}</p><p className="whitespace-pre-wrap">{message.content}</p></div>)}
          {sending && <div className="mr-auto rounded-2xl bg-surface-2 px-4 py-3 text-sm text-secondary">Thinking with your latest app data…</div>}
          {proposal && <div className="mr-auto w-full max-w-lg rounded-2xl border border-line p-4"><p className="text-xs font-semibold uppercase tracking-wide text-muted">Proposed change · review before saving</p>{proposal.type === "school_task" ? <><p className="mt-2 font-medium">{proposal.title}</p><p className="mt-1 text-xs text-secondary">{proposal.dueDate || "No due date"}</p></> : <><p className="mt-2 font-medium">{proposal.meal} · {proposal.date}</p><p className="mt-1 text-sm text-secondary">{proposal.note}</p></>}<div className="mt-3 flex gap-2"><button onClick={() => void saveProposal()} disabled={saving} className="inline-flex items-center gap-2 rounded-xl bg-ink px-3 py-2 text-xs font-semibold text-ink-contrast disabled:opacity-50"><Check size={14} /> Confirm and save</button><button onClick={() => setProposal(null)} className="rounded-xl border border-line px-3 py-2 text-xs text-secondary">Cancel</button></div></div>}
          {error && <p role="alert" className="text-sm text-bad">{error}</p>}
        </div>
        <form onSubmit={send} className="flex items-end gap-2 border-t border-line p-3 sm:p-4"><textarea value={draft} onChange={(e) => setDraft(e.target.value)} rows={2} maxLength={3000} placeholder="Ask your coach anything…" className="min-h-12 flex-1 resize-y rounded-xl border border-line bg-surface-2 px-4 py-3 text-sm outline-none placeholder:text-muted focus:border-good" /><button type="submit" disabled={!draft.trim() || sending} aria-label="Send message" className="grid size-12 shrink-0 place-items-center rounded-xl bg-ink text-ink-contrast disabled:opacity-40"><PaperPlaneRight size={19} /></button></form>
      </section>

      <section className="card p-5 sm:p-7">
        <div className="flex items-center gap-3"><span className="grid size-10 place-items-center rounded-xl bg-zone/10 text-zone"><ForkKnife size={20} /></span><div><h2 className="font-semibold">Food journal</h2><p className="text-xs text-muted">Simple meal notes, synced privately across signed-in devices</p></div></div>
        <form onSubmit={addFood} className="mt-5 grid gap-2 sm:grid-cols-[130px_150px_1fr_auto]">
          <select value={foodMeal} onChange={(e) => setFoodMeal(e.target.value)} className="rounded-xl border border-line bg-surface-2 px-3 py-3 text-sm"><option>Meal</option><option>Breakfast</option><option>Lunch</option><option>Dinner</option><option>Snack</option></select>
          <input type="date" value={foodDate} onChange={(e) => setFoodDate(e.target.value)} className="rounded-xl border border-line bg-surface-2 px-3 py-3 text-sm" />
          <input value={foodNote} onChange={(e) => setFoodNote(e.target.value)} maxLength={500} placeholder="What did you eat? Add a simple note…" className="min-w-0 rounded-xl border border-line bg-surface-2 px-4 py-3 text-sm outline-none focus:border-zone" />
          <button type="submit" disabled={!foodNote.trim() || saving} className="inline-flex items-center justify-center gap-2 rounded-xl bg-ink px-4 py-3 text-sm font-semibold text-ink-contrast disabled:opacity-40"><Plus size={16} /> Save</button>
        </form>
        <p className="mt-2 text-[11px] text-muted">{foodStatus}. No calorie or macro targets are used.</p>
        {sortedFood.length > 0 && <div className="mt-5 divide-y divide-line">{sortedFood.map((entry) => <div key={entry.id} className="flex items-start gap-3 py-3"><div className="min-w-0 flex-1"><p className="text-xs text-muted">{entry.meal} · {entry.date}</p><p className="mt-1 text-sm">{entry.note}</p></div><button type="button" onClick={() => void deleteFood(entry.id)} aria-label="Delete food journal entry" className="grid size-8 place-items-center rounded-lg text-muted hover:bg-bad/10 hover:text-bad"><Trash size={15} /></button></div>)}</div>}
      </section>
      <p className="text-xs leading-relaxed text-muted">Your chat history stays in this browser. The coach receives the latest health, Studyo, task and food-journal information when you send a message. It cannot edit Studyo’s original feed; approved personal tasks and food notes are saved to your private Google account storage.</p>
    </main>
  );
}
