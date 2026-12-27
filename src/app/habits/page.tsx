"use client";

import { notify } from "@/lib/notify";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Check, Plus, Target, Trash, TrendUp } from "@phosphor-icons/react";
import AppNavigation from "@/components/app-navigation";

type Habit = { id: string; name: string; completed: string[] };
type Goal = { id: string; title: string; target: number; progress: number; unit: string };
type Data = { habits: Habit[]; goals: Goal[] };

function dayKey(d: Date) { return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`; }
function makeId() { return typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(36).slice(2); }

export default function HabitsPage() {
  const [data, setData] = useState<Data>({ habits: [], goals: [] });
  const [loaded, setLoaded] = useState(false);
  const [sync, setSync] = useState("Loading");
  const [habitName, setHabitName] = useState("");
  const [goalTitle, setGoalTitle] = useState("");
  const [goalTarget, setGoalTarget] = useState("5");
  const [goalUnit, setGoalUnit] = useState("sessions");
  const today = dayKey(new Date());
  const week = useMemo(() => Array.from({length:7},(_,i)=>{const d=new Date();d.setDate(d.getDate()-6+i);return dayKey(d);}),[]);
  const load = useCallback(async () => {
    try { const r=await fetch("/api/habits",{cache:"no-store"}); const b=await r.json(); if(!r.ok) throw new Error(b.error||"Sync failed"); if(!Array.isArray(b.habits)||!Array.isArray(b.goals)) throw new Error("Saved habit data is invalid"); setData({habits:b.habits,goals:b.goals}); setLoaded(true); setSync("Synced to your Google account"); }
    catch(e){ setSync(e instanceof Error?e.message:"Cloud sync unavailable"); }
  },[]);
  useEffect(()=>{void load();},[load]);
  useEffect(()=>{
    if(!loaded) return;
    const timer=window.setTimeout(async()=>{
      setSync("Saving…");
      try { const r=await fetch("/api/habits",{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)}); const b=await r.json(); if(!r.ok) throw new Error(b.error||"Save failed"); setSync("All changes saved"); }
      catch(e){setSync(e instanceof Error?e.message:"Save failed");}
    },500);
    return ()=>window.clearTimeout(timer);
  },[data,loaded]);
  const doneToday=data.habits.filter(h=>h.completed.includes(today)).length;
  const weeklyChecks=data.habits.reduce((n,h)=>n+h.completed.filter(d=>week.includes(d)).length,0);
  const [milestone, setMilestone] = useState("");
  useEffect(() => {
    const hits = data.goals.filter((g) => g.progress >= g.target).map((g) => `Goal reached: ${g.title}`);
    for (const h of data.habits) for (const n of [7, 30, 100]) {
      const streak = Array.from({ length: n }, (_, k) => new Date(Date.now() - k * 86400000).toLocaleDateString("en-CA"));
      if (streak.every((d) => h.completed.includes(d))) hits.push(`${n} day streak: ${h.name}`);
    }
    try {
      const seen: string[] = JSON.parse(localStorage.getItem("ws-milestones") || "[]");
      const fresh = hits.filter((t) => !seen.includes(t));
      if (!fresh.length) return;
      localStorage.setItem("ws-milestones", JSON.stringify([...seen, ...fresh]));
      setMilestone(fresh.join(" · "));
      notify(fresh.join(" · "));
    } catch {}
  }, [data]);
  function addHabit(e:FormEvent){e.preventDefault();const name=habitName.trim();if(!name)return;setData(d=>({...d,habits:[...d.habits,{id:makeId(),name,completed:[] }]}));setHabitName("");}
  function addGoal(e:FormEvent){e.preventDefault();const target=Math.max(1,Math.min(100000,Number(goalTarget)||1));const title=goalTitle.trim();if(!title)return;setData(d=>({...d,goals:[...d.goals,{id:makeId(),title,target,progress:0,unit:goalUnit.trim()}]}));setGoalTitle("");}
  return <main className="mx-auto flex w-full max-w-[1100px] flex-col gap-6 px-4 py-5 sm:px-6 md:py-8">
    <AppNavigation active="home"/>
    <header className="flex flex-wrap items-end justify-between gap-4"><div><p className="font-mono text-[10px] tracking-[.16em] text-muted uppercase">CONSISTENCY & PROGRESS</p><h1 className="mt-1 text-3xl font-semibold tracking-tight">Habits & goals</h1><p className="mt-2 text-sm text-secondary">Small steps, tracked over time.</p></div><p className="text-xs text-muted">{sync}</p></header>
    <section className="grid gap-3 sm:grid-cols-3">
      <div className="card p-5"><p className="text-xs text-muted">Habits today</p><p className="mt-2 text-3xl font-semibold tabular">{doneToday}<span className="text-base font-normal text-muted"> / {data.habits.length}</span></p></div>
      <div className="card p-5"><p className="text-xs text-muted">Check-ins this week</p><p className="mt-2 text-3xl font-semibold tabular">{weeklyChecks}</p></div>
      <div className="card p-5"><p className="text-xs text-muted">Goals in progress</p><p className="mt-2 text-3xl font-semibold tabular">{data.goals.filter(g=>g.progress<g.target).length}</p></div>
    </section>
    <section className="card p-5 sm:p-6">
      <div className="mb-5 flex items-center justify-between"><div><h2 className="text-lg font-semibold">Daily habits</h2><p className="text-xs text-muted">Check off what you complete each day.</p></div><span className="rounded-full bg-good/10 px-3 py-1 text-xs text-good">{doneToday}/{data.habits.length} today</span></div>
      {milestone && <p role="status" className="rounded-2xl bg-ink p-3 text-sm font-semibold text-ink-contrast">🎉 {milestone}</p>}
      {data.habits.length===0?<p className="py-5 text-sm text-secondary">Add your first habit below to start tracking.</p>:<div className="divide-y divide-line">{data.habits.map(h=><div key={h.id} className="flex items-center gap-3 py-3"><button aria-label={h.completed.includes(today)?`Uncheck ${h.name}`:`Complete ${h.name}`} onClick={()=>setData(d=>({...d,habits:d.habits.map(x=>x.id===h.id?{...x,completed:x.completed.includes(today)?x.completed.filter(v=>v!==today):[...x.completed,today]}:x)}))} className={`grid size-8 shrink-0 place-items-center rounded-xl border transition ${h.completed.includes(today)?"border-good bg-good text-ink-contrast":"border-line text-muted hover:border-good"}`}>{h.completed.includes(today)&&<Check size={17} weight="bold"/>}</button><span className={`flex-1 text-sm ${h.completed.includes(today)?"text-secondary line-through":""}`}>{h.name}</span><div className="hidden gap-1 sm:flex">{week.map(d=><span key={d} title={d} className={`size-2 rounded-full ${h.completed.includes(d)?"bg-good":"bg-surface-2"}`}/>)}</div><button aria-label={`Delete ${h.name}`} onClick={()=>setData(d=>({...d,habits:d.habits.filter(x=>x.id!==h.id)}))} className="p-2 text-muted hover:text-bad"><Trash size={16}/></button></div>)}</div>}
      <form onSubmit={addHabit} className="mt-4 flex gap-2"><input value={habitName} onChange={e=>setHabitName(e.target.value)} maxLength={80} placeholder="Add a habit…" className="min-w-0 flex-1 rounded-xl border border-line bg-surface px-4 py-3 text-sm outline-none focus:border-good"/><button className="flex items-center gap-2 rounded-xl bg-good px-4 py-3 text-sm font-semibold text-ink-contrast"><Plus size={17}/> Add</button></form>
    </section>
    <section className="card p-5 sm:p-6">
      <div className="mb-5 flex items-center gap-3"><span className="grid size-10 place-items-center rounded-xl bg-zone/10 text-zone"><Target size={20}/></span><div><h2 className="text-lg font-semibold">Goals & milestones</h2><p className="text-xs text-muted">Track meaningful milestones at your own pace.</p></div></div>
      {data.goals.length===0?<p className="py-4 text-sm text-secondary">Add a goal to see your progress here.</p>:<div className="space-y-4">{data.goals.map(g=><div key={g.id} className="rounded-2xl border border-line bg-surface/60 p-4"><div className="flex items-start gap-3"><div className="min-w-0 flex-1"><p className="font-medium">{g.title}</p><p className="mt-1 text-xs text-muted">{g.progress} / {g.target} {g.unit}</p></div><button aria-label={`Delete ${g.title}`} onClick={()=>setData(d=>({...d,goals:d.goals.filter(x=>x.id!==g.id)}))} className="p-1 text-muted hover:text-bad"><Trash size={16}/></button></div><div className="mt-3 h-2 overflow-hidden rounded-full bg-surface-2"><div className="h-full rounded-full bg-good transition-all" style={{width:`${Math.min(100,g.progress/g.target*100)}%`}}/></div><div className="mt-3 flex items-center justify-between"><span className="text-xs text-muted">{Math.round(g.progress/g.target*100)}% complete</span><div className="flex gap-2"><button onClick={()=>setData(d=>({...d,goals:d.goals.map(x=>x.id===g.id?{...x,progress:Math.max(0,x.progress-1)}:x)}))} className="rounded-lg border border-line px-3 py-1.5 text-xs">−</button><button onClick={()=>setData(d=>({...d,goals:d.goals.map(x=>x.id===g.id?{...x,progress:Math.min(x.target,x.progress+1)}:x)}))} className="rounded-lg border border-line px-3 py-1.5 text-xs">+1</button></div></div></div>)}</div>}
      <form onSubmit={addGoal} className="mt-5 grid gap-2 sm:grid-cols-[1fr_100px_130px_auto]"><input value={goalTitle} onChange={e=>setGoalTitle(e.target.value)} maxLength={100} placeholder="Goal name…" className="rounded-xl border border-line bg-surface px-4 py-3 text-sm outline-none focus:border-good"/><input type="number" min="1" max="100000" value={goalTarget} onChange={e=>setGoalTarget(e.target.value)} className="rounded-xl border border-line bg-surface px-3 py-3 text-sm outline-none focus:border-good" aria-label="Goal target"/><input value={goalUnit} onChange={e=>setGoalUnit(e.target.value)} maxLength={20} placeholder="Unit" className="rounded-xl border border-line bg-surface px-3 py-3 text-sm outline-none focus:border-good"/><button className="flex items-center justify-center gap-2 rounded-xl bg-good px-4 py-3 text-sm font-semibold text-ink-contrast"><Plus size={17}/> Add goal</button></form>
    </section>
    <section className="card flex items-center gap-3 p-5"><TrendUp size={20} className="text-good"/><p className="text-sm text-secondary">Your weekly view shows consistency, not perfection. Missed days simply give you a fresh chance to continue.</p></section>
  </main>;
}
