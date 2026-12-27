"use client";

import { Brain, PaperPlaneRight, Check } from "@phosphor-icons/react";
import AppNavigation from "./app-navigation";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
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
  const [photo, setPhoto] = useState("");
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const chat = useRef<HTMLDivElement>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    setMessages(safeMessages(window.localStorage.getItem(CHAT_KEY)));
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
      foodJournalError: foodResponse.ok ? null : (journal.error || "Food journal unavailable"),
      notes: "Wearable data may be incomplete. Food journal data is unavailable when Google Drive reports an error.",
    });
  }, []);

  useEffect(() => {
    chat.current?.scrollTo({ top: chat.current.scrollHeight, behavior: "smooth" });
  }, [messages, sending]);

  async function send(event?: FormEvent<HTMLFormElement>, preset?: string) {
    event?.preventDefault();
    const text = preset || draft.trim() || (photo ? "Log the food in this photo." : "");
    if (!text || sending) return;
    const next = [...messages, { role: "user" as const, content: text }].slice(-14);
    setMessages(next);
    setDraft("");
    setSending(true);
    setError("");
    setProposal(null);
    setSuggestions([]);
    try {
      const appContext = await context();
      const response = await fetch("/api/coach", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ messages: next, context: appContext, image: photo }) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Coach could not respond");
      if (body.answer) setMessages((current) => [...current, { role: "assistant" as const, content: body.answer }].slice(-14));
      setPhoto("");
      setSuggestions(body.suggestions?.length ? body.suggestions : ["What should I focus on today?", "Help me plan tonight", "How was my sleep this week?"]);
      if (body.proposal) setProposal(body.proposal);
      if (body.foods?.length) {
        const entries: Food[] = await loadFood();
        for (const f of body.foods as Food[]) {
          const old = entries.findIndex((e) => e.id === f.id);
          if (old >= 0) entries[old] = { ...f, createdAt: entries[old].createdAt };
          else entries.push({ ...f, id: crypto.randomUUID(), createdAt: Date.now() });
        }
        await saveFood(entries);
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
        if (!currentResponse.ok || !Array.isArray(currentBody.entries)) throw new Error(currentBody.error || "Could not load your food journal");
        const entry: FoodNote = { id: crypto.randomUUID(), date: proposal.date, meal: proposal.meal, note: proposal.note, createdAt: Date.now() };
        const entries = [...currentBody.entries, entry].slice(-200);
        const saved = await fetch("/api/food-journal", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ entries }) });
        if (!saved.ok) {
          const saveError = await saved.json().catch(() => ({}));
          throw new Error(saveError.error || "Could not save the food note");
        }
        setMessages((current) => [...current, { role: "assistant" as const, content: "Saved that in your food journal." }].slice(-14));
      }
      setProposal(null);
    } catch (e) { setError(e instanceof Error ? e.message : "Could not save that change"); }
    finally { setSaving(false); }
  }

  return (
    <main className="mx-auto flex w-full max-w-[1100px] flex-col gap-6 px-4 py-5 sm:px-6 md:py-8">
      <AppNavigation active="coach" />
      <header className="space-y-3">
        <p className="font-mono text-[11px] tracking-[0.14em] text-muted uppercase"><span className="text-good">Wristside</span> · LIFE OS COACH</p>
        <h1 className="text-3xl font-semibold tracking-tighter md:text-4xl">Your coach</h1>
        <p className="max-w-2xl text-sm leading-relaxed text-secondary">A real AI conversation connected to the information your dashboard can access. Ask about your routine, school workload, sleep, activity, training, or what you ate.</p>
      </header>

      <section className="card overflow-hidden">
        <div className="flex items-center gap-3 border-b border-line p-5 sm:px-7"><span className="grid size-10 place-items-center rounded-xl bg-good/10 text-good"><Brain size={21} /></span><div><h2 className="font-semibold">LIFE OS assistant</h2><p className="text-xs text-muted">Uses your latest available app data · asks before changing anything</p></div></div>
        <div ref={chat} className="flex h-[55vh] min-h-[280px] overflow-y-auto overscroll-contain flex-col gap-3 p-4 sm:p-6">
          {messages.length === 0 && <div className="m-auto max-w-md py-12 text-center"><Brain size={30} className="mx-auto text-muted" /><h3 className="mt-3 font-medium">What should we work on?</h3><p className="mt-2 text-sm text-secondary">Try “Help me plan tomorrow around my classes” or “Can you look at my sleep and activity trends?”</p></div>}
          {messages.map((message, index) => <div key={index} className={`max-w-[88%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${message.role === "user" ? "ml-auto bg-ink text-ink-contrast" : "mr-auto bg-surface-2 text-primary"}`}><p className="mb-1 text-[10px] font-semibold uppercase tracking-wide opacity-60">{message.role === "user" ? "You" : "Coach"}</p><p className="whitespace-pre-wrap">{message.content}</p></div>)}
          {sending && <div className="mr-auto rounded-2xl bg-surface-2 px-4 py-3 text-sm text-secondary">Thinking with your latest app data…</div>}
          {proposal && <div className="mr-auto w-full max-w-lg rounded-2xl border border-line p-4"><p className="text-xs font-semibold uppercase tracking-wide text-muted">Proposed change · review before saving</p>{proposal.type === "school_task" ? <><p className="mt-2 font-medium">{proposal.title}</p><p className="mt-1 text-xs text-secondary">{proposal.dueDate || "No due date"}</p></> : <><p className="mt-2 font-medium">{proposal.meal} · {proposal.date}</p><p className="mt-1 text-sm text-secondary">{proposal.note}</p></>}<div className="mt-3 flex gap-2"><button onClick={() => void saveProposal()} disabled={saving} className="inline-flex items-center gap-2 rounded-xl bg-ink px-3 py-2 text-xs font-semibold text-ink-contrast disabled:opacity-50"><Check size={14} /> Confirm and save</button><button onClick={() => setProposal(null)} className="rounded-xl border border-line px-3 py-2 text-xs text-secondary">Cancel</button></div></div>}
          {error && <p role="alert" className="text-sm text-bad">{error}</p>}
        </div>
        {suggestions.length > 0 && !sending && (
          <div className="flex flex-col gap-2 px-3 pt-3 sm:flex-row sm:flex-wrap">
            {suggestions.map((q) => <button key={q} type="button" onClick={() => void send(undefined, q)} className="rounded-full border border-line px-3 py-2 text-left text-xs font-medium text-secondary hover:text-primary">{q}</button>)}
          </div>
        )}
        <label className="mx-3 mt-3 flex cursor-pointer items-center gap-3 rounded-xl border border-dashed border-line p-3 text-sm text-secondary">
          {photo ? <img src={photo} alt="Your food" className="size-14 rounded-lg object-cover" /> : null}
          {photo ? "Photo ready. Add the brand or portion, then send." : "📷 Scan food: take or choose a photo"}
          <input type="file" accept="image/*" className="sr-only" onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (!file) return;
            try {
              const img = await createImageBitmap(file);
              const scale = Math.min(1, 1024 / Math.max(img.width, img.height));
              const canvas = document.createElement("canvas");
              canvas.width = img.width * scale;
              canvas.height = img.height * scale;
              canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
              setPhoto(canvas.toDataURL("image/jpeg", 0.8));
            } catch { setError("That photo format could not be read. Try a JPG."); }
          }} />
        </label>
        <form onSubmit={send} className="flex items-end gap-2 border-t border-line p-3 sm:p-4"><textarea value={draft} onChange={(e) => setDraft(e.target.value)} rows={2} maxLength={3000} placeholder="Ask your coach anything…" className="min-h-12 flex-1 resize-y rounded-xl border border-line bg-surface-2 px-4 py-3 text-sm outline-none placeholder:text-muted focus:border-good" /><button type="submit" disabled={(!draft.trim() && !photo) || sending} aria-label="Send message" className="grid size-12 shrink-0 place-items-center rounded-xl bg-ink text-ink-contrast disabled:opacity-40"><PaperPlaneRight size={19} /></button></form>
      </section>

      <p className="text-xs leading-relaxed text-muted">Your chat history stays in this browser. The coach receives the latest health, Studyo, task and nutrition information when you send a message. It cannot edit Studyo’s original feed; approved personal tasks and meals are saved to your private Google account storage.</p>
    </main>
  );
}
