"use client";
import { useEffect, useState, type ReactNode } from "react";

export default function Widgets({ items }: { items: Record<string, ReactNode> }) {
  const names = Object.keys(items);
  const [order, setOrder] = useState(names);
  const [edit, setEdit] = useState(false);
  const [drag, setDrag] = useState("");
  useEffect(() => {
    try {
      const saved: string[] = JSON.parse(localStorage.getItem("ws-order") || "[]");
      setOrder((now) => [...saved.filter((n) => now.includes(n)), ...now.filter((n) => !saved.includes(n))]);
    } catch {}
  }, []);
  function move(name: string, to: number) {
    const next = order.filter((n) => n !== name);
    next.splice(Math.max(0, to), 0, name);
    setOrder(next);
    try { localStorage.setItem("ws-order", JSON.stringify(next)); } catch {}
  }
  return (
    <div className="space-y-5">
      <button onClick={() => setEdit(!edit)} className="ml-auto block rounded-full border border-line px-4 py-1.5 text-xs font-semibold">{edit ? "Done" : "Customize"}</button>
      {order.map((name, i) => (
        <div key={name} draggable={edit} onDragStart={() => setDrag(name)} onDragOver={(e) => edit && e.preventDefault()} onDrop={() => drag && move(drag, i)} className={edit ? "cursor-move rounded-3xl border border-dashed border-ink p-2" : ""}>
          {edit && <div className="mb-2 flex justify-between text-sm font-semibold"><span>{name}</span><button disabled={i === 0} onClick={() => move(name, i - 1)} className="disabled:opacity-30">Move up ↑</button></div>}
          {items[name]}
        </div>
      ))}
    </div>
  );
}
