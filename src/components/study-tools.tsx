"use client";
import { useEffect, useState } from "react";

type Item = { id: string; name: string; grade?: number; date?: string };

export default function StudyTools() {
  const [items, setItems] = useState<Item[]>([]);
  const [left, setLeft] = useState(0);
  useEffect(() => { try { setItems(JSON.parse(localStorage.getItem("ws-study") || "[]")); } catch {} }, []);
  useEffect(() => {
    if (!left) return;
    const t = window.setTimeout(() => setLeft(left - 1), 1000);
    return () => window.clearTimeout(t);
  }, [left]);
  function save(next: Item[]) {
    setItems(next);
    try { localStorage.setItem("ws-study", JSON.stringify(next)); } catch {}
  }
  const grades = items.filter((i) => i.grade !== undefined);
  const exams = items.filter((i) => i.date).sort((a, b) => a.date!.localeCompare(b.date!));
  const input = "rounded-xl border border-line bg-surface-2 px-3 py-2 text-sm";
  return (
    <section className="card space-y-3 p-5 text-sm">
      <h2 className="text-lg font-semibold">Grades, exams and study</h2>
      <form className="flex flex-wrap gap-2" onSubmit={(e) => {
        e.preventDefault();
        const d = new FormData(e.currentTarget);
        const grade = String(d.get("grade"));
        const date = String(d.get("date"));
        if (!grade && !date) return;
        save([...items, { id: crypto.randomUUID(), name: String(d.get("name")), grade: grade ? Number(grade) : undefined, date: date || undefined }]);
        e.currentTarget.reset();
      }}>
        <input name="name" required aria-label="Subject" placeholder="Subject" className={input} />
        <input name="grade" type="number" min="0" max="100" aria-label="Grade in percent" placeholder="Grade %" className={`${input} w-24`} />
        <input name="date" type="date" aria-label="Exam date" className={input} />
        <button className="rounded-full bg-ink px-4 py-2 font-semibold text-ink-contrast">Add</button>
      </form>
      {grades.length > 0 && <p className="text-2xl font-semibold">{Math.round(grades.reduce((n, g) => n + g.grade!, 0) / grades.length)}% average</p>}
      <ul className="space-y-1">
        {[...exams, ...grades.filter((g) => !g.date)].map((i) => (
          <li key={i.id} className="flex justify-between gap-2 border-b border-line py-1">
            <span>{i.name}{i.grade !== undefined ? ` · ${i.grade}%` : ""}{i.date ? ` · exam in ${Math.ceil((Date.parse(`${i.date}T23:59:59`) - Date.now()) / 86400000) - 1} days` : ""}</span>
            <button onClick={() => save(items.filter((x) => x.id !== i.id))} className="text-bad">Remove</button>
          </li>
        ))}
      </ul>
      <button onClick={() => setLeft(left ? 0 : 1500)} className="rounded-full border border-line px-4 py-2 font-semibold">{left ? `Stop · ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}` : "Start 25 min study session"}</button>
      <p className="text-xs text-muted">Grades and exams are saved on this device only.</p>
    </section>
  );
}
