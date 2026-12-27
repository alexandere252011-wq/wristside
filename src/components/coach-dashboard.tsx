"use client";

import { ArrowClockwise, ArrowLeft, Brain, Moon, TrendUp, WarningCircle, Heartbeat } from "@phosphor-icons/react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { DashboardData } from "@/lib/types";

type LoadState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; data: DashboardData; updatedAt: string };

function dayKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
function average(values: (number | null | undefined)[]) {
  const valid = values.filter((value): value is number => typeof value === "number" && Number.isFinite(value));
  return valid.length ? valid.reduce((sum, value) => sum + value, 0) / valid.length : null;
}
function hours(minutes: number) {
  const value = minutes / 60;
  return `${value.toFixed(1)} h`;
}
function rounded(value: number) {
  return Math.round(value).toLocaleString();
}

export default function CoachDashboard() {
  const [state, setState] = useState<LoadState>({ status: "loading" });
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async (manual = false) => {
    if (manual) setRefreshing(true);
    try {
      const response = await fetch("/api/dashboard?days=30", { cache: "no-store" });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Could not load your health data.");
      setState({ status: "ready", data: body, updatedAt: new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) });
    } catch (error) {
      setState({ status: "error", message: error instanceof Error ? error.message : "Coach data unavailable" });
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const insights = useMemo(() => {
    if (state.status !== "ready") return [];
    const { data } = state;
    const today = new Date();
    const cutoff = new Date(today);
    cutoff.setDate(today.getDate() - 7);
    const previousCutoff = new Date(today);
    previousCutoff.setDate(today.getDate() - 14);
    const recentSleep = data.sleep.filter((night) => new Date(`${night.date}T12:00:00`) >= cutoff);
    const sleepAvg = average(recentSleep.map((night) => night.minutesAsleep));
    const recentSteps = data.days.filter((day) => new Date(`${day.date}T12:00:00`) >= cutoff);
    const priorSteps = data.days.filter((day) => {
      const date = new Date(`${day.date}T12:00:00`);
      return date >= previousCutoff && date < cutoff;
    });
    const recentStepAvg = average(recentSteps.map((day) => day.steps));
    const priorStepAvg = average(priorSteps.map((day) => day.steps));
    const recentWorkouts = data.workouts.filter((workout) => new Date(workout.start) >= cutoff);
    const recentWorkoutMinutes = recentWorkouts.reduce((sum, workout) => sum + workout.durationMinutes, 0);
    const cards: { icon: "sleep" | "activity" | "recovery"; title: string; detail: string; suggestion: string; tone: string }[] = [];

    if (sleepAvg !== null) {
      if (sleepAvg < 8 * 60) {
        cards.push({
          icon: "sleep",
          title: "Sleep may be worth prioritizing",
          detail: `Your recorded sleep averaged ${hours(sleepAvg)} per night over the last 7 days.`,
          suggestion: "Teens generally need 8–10 hours. A steady wind-down and sleep schedule may help; use how rested you feel as well as the tracker.",
          tone: "sleep",
        });
      } else {
        cards.push({
          icon: "sleep",
          title: "Your sleep has been getting recorded",
          detail: `Your recorded sleep averaged ${hours(sleepAvg)} per night over the last 7 days.`,
          suggestion: "Keep a consistent routine where possible. Wearable sleep estimates are useful for patterns, not exact measurements.",
          tone: "sleep",
        });
      }
    }

    if (recentStepAvg !== null) {
      let detail = `Your recorded daily average was ${rounded(recentStepAvg)} steps over the last 7 days.`;
      if (priorStepAvg !== null) {
        const difference = recentStepAvg - priorStepAvg;
        const percent = priorStepAvg > 0 ? Math.round(Math.abs(difference) / priorStepAvg * 100) : 0;
        detail += difference > 0
          ? ` That's about ${percent}% higher than the previous 7 days.`
          : difference < 0
            ? ` That's about ${percent}% lower than the previous 7 days.`
            : " That's about the same as the previous 7 days.";
      }
      cards.push({
        icon: "activity",
        title: "Movement snapshot",
        detail,
        suggestion: "Look at the overall pattern alongside sport, school, and how you feel. Rest days are part of a balanced routine too.",
        tone: "activity",
      });
    }

    if (data.workouts.length > 0) {
      cards.push({
        icon: "recovery",
        title: "Recent training",
        detail: `Your tracker recorded ${recentWorkouts.length} workout${recentWorkouts.length === 1 ? "" : "s"} in the last 7 days${recentWorkoutMinutes ? `, totalling ${rounded(recentWorkoutMinutes)} minutes` : ""}.`,
        suggestion: "Make room for recovery, regular meals, and hydration around activity. The tracker may not capture every sport session.",
        tone: "recovery",
      });
    }

    if (!cards.length) {
      cards.push({
        icon: "activity",
        title: "More data will make this useful",
        detail: "There isn't enough recent sleep, step, or workout data to make a meaningful observation yet.",
        suggestion: "Keep your tracker connected and check back after it has recorded a few days. Nothing here is a score or a target to chase.",
        tone: "activity",
      });
    }
    return cards;
  }, [state]);

  return (
    <main className="mx-auto flex w-full max-w-[1100px] flex-col gap-7 px-4 py-8 sm:px-6 md:py-12">
      <header className="flex flex-wrap items-end justify-between gap-5">
        <div className="space-y-3">
          <Link href="/" className="inline-flex items-center gap-2 text-xs font-medium text-muted transition hover:text-primary"><ArrowLeft size={14} /> Back to health dashboard</Link>
          <p className="font-mono text-[11px] tracking-[0.14em] text-muted uppercase"><span className="text-good">Wristside</span> · WELLNESS COACH</p>
          <h1 className="text-3xl font-semibold tracking-tighter md:text-4xl">Your coach</h1>
          <p className="max-w-xl text-sm text-secondary">Simple observations from the health data your tracker actually records.</p>
        </div>
        <button type="button" onClick={() => void load(true)} disabled={refreshing || state.status === "loading"} className="card flex items-center gap-2 !rounded-full px-4 py-2.5 text-sm font-medium text-secondary transition hover:text-primary disabled:opacity-50">
          <ArrowClockwise size={16} className={refreshing ? "animate-spin" : ""} /> Refresh data
        </button>
      </header>

      <section className="card flex items-start gap-4 p-5 sm:p-7">
        <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-good/10 text-good"><Brain size={24} /></span>
        <div>
          <h2 className="font-semibold">A balanced view, not a score</h2>
          <p className="mt-1 text-sm leading-relaxed text-secondary">These observations use your synced sleep, steps, and workout records. They are general wellness guidance—not medical advice, a diagnosis, or instructions to push harder. Your tracker can miss activities or estimate sleep imperfectly.</p>
        </div>
      </section>

      {state.status === "loading" && <div className="card h-56 animate-pulse" aria-label="Loading coach insights" />}
      {state.status === "error" && <section role="alert" className="card flex items-start gap-3 p-6"><WarningCircle size={20} className="mt-0.5 text-bad" /><div><h2 className="font-medium">Couldn’t load your health data</h2><p className="mt-1 text-sm text-secondary">{state.message}</p><button type="button" onClick={() => void load(true)} className="mt-3 text-sm font-medium text-good hover:underline">Try again</button></div></section>}

      {state.status === "ready" && (
        <>
          <section className="grid gap-4 md:grid-cols-3">
            {insights.map((insight) => {
              const Icon = insight.icon === "sleep" ? Moon : insight.icon === "recovery" ? Heartbeat : TrendUp;
              return (
                <article key={insight.title} className="card flex flex-col gap-4 p-5 sm:p-6">
                  <span className="grid size-10 place-items-center rounded-xl bg-surface-2 text-secondary"><Icon size={20} /></span>
                  <div><h2 className="font-semibold">{insight.title}</h2><p className="mt-2 text-sm leading-relaxed text-secondary">{insight.detail}</p></div>
                  <div className="mt-auto border-t border-line pt-4"><p className="text-[11px] font-semibold uppercase tracking-wide text-muted">A gentle suggestion</p><p className="mt-2 text-sm leading-relaxed">{insight.suggestion}</p></div>
                </article>
              );
            })}
          </section>
          <p className="text-right text-[11px] text-muted">Data refreshed at {state.updatedAt} · Based on your last 30 days of available records</p>
        </>
      )}

      <section className="card p-5 sm:p-7">
        <h2 className="font-semibold">What this version can do</h2>
        <p className="mt-2 text-sm leading-relaxed text-secondary">This first version creates transparent, data-based observations inside Wristside. It does not yet have a connected AI chat model, so it won't invent answers or pretend to understand data it cannot access. A true conversational AI coach can be added later with a secure AI service connection.</p>
      </section>
    </main>
  );
}
