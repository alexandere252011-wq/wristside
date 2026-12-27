"use client";
import { useEffect, useState } from "react";
import { notify } from "@/lib/notify";

export default function Reminders() {
  const [on, setOn] = useState(false);
  useEffect(() => { try { setOn(localStorage.getItem("ws-water") === "on"); } catch {} }, []);
  async function toggle() {
    if (!on && "Notification" in window) await Notification.requestPermission();
    setOn(!on);
    try { localStorage.setItem("ws-water", on ? "off" : "on"); localStorage.setItem("ws-water-at", String(Date.now())); } catch {}
  }
  return <button onClick={() => void toggle()} className="rounded-full border border-line px-3 py-1.5 text-xs font-semibold">{on ? "Water reminders on" : "Remind me to drink"}</button>;
}

export function ReminderClock() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const t = window.setInterval(() => {
      try {
        const hour = new Date().getHours();
        if (localStorage.getItem("ws-water") !== "on" || hour < 8 || hour >= 21 || Date.now() - Number(localStorage.getItem("ws-water-at")) < 7_200_000) return;
        localStorage.setItem("ws-water-at", String(Date.now()));
        setShow(true);
        notify("Time for some water");
      } catch {}
    }, 60_000);
    return () => window.clearInterval(t);
  }, []);
  return show ? <button onClick={() => setShow(false)} className="fixed inset-x-4 top-4 z-50 rounded-2xl bg-ink p-4 text-sm font-semibold text-ink-contrast">Time for some water. Tap to close.</button> : null;
}
