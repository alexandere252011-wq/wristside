"use client";

import { Pulse, BookOpen, Brain, ForkKnife, House, SignOut, WarningCircle } from "@phosphor-icons/react";
import { motion, MotionConfig, useReducedMotion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { average } from "@/lib/format";
import { SettingsProvider } from "@/lib/settings";
import type { DashboardData } from "@/lib/types";
import { HeartTrend, NutritionTrend, SleepTrend, StepsTrend, ZoneTrend } from "./charts";
import Morning from "./morning";
import Calendar from "./calendar";
import Widgets from "./widgets";
import Insights from "./insights";
import Nutrition from "./nutrition";
import Footer from "./footer";
import { Segmented, staggerParent } from "./primitives";
import SettingsMenu from "./settings-menu";
import SleepCard from "./sleep-card";
import TodayCard from "./today-card";
import { HeartCard, ZoneCard } from "./vitals-cards";
import Workouts from "./workouts";

const RANGES = [7, 30, 90] as const;
type Range = (typeof RANGES)[number];

type State =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; data: DashboardData; range: Range };

function greeting(d = new Date()) {
  const h = d.getHours();
  return h < 5 ? "Good night" : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

export default function Dashboard({ demo }: { demo: boolean }) {
  const [range, setRange] = useState<Range>(30);
  const [state, setState] = useState<State>({ status: "loading" });
  const router = useRouter();
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const again = () => { if (document.visibilityState === "visible") setTick((t) => t + 1); };
    const timer = window.setInterval(again, 300_000);
    document.addEventListener("visibilitychange", again);
    return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange", again); };
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/dashboard?days=${range}${demo ? "&demo=1" : ""}`)
      .then(async (res) => {
        const body = await res.json();
        if (res.status === 401) {
          // Session expired or revoked: send back to the sign-in screen.
          router.replace("/");
          router.refresh();
          return;
        }
        if (!res.ok) throw new Error(body.error ?? res.statusText);
        if (!cancelled) setState({ status: "ready", data: body, range });
      })
      .catch((e) => !cancelled && setState({ status: "error", message: String(e.message ?? e) }));
    return () => {
      cancelled = true;
    };
  }, [range, demo, router, tick]);

  const refreshing = state.status === "ready" && state.range !== range;
  const device = state.status === "ready" ? state.data.device : null;

  return (
    <SettingsProvider>
    <MotionConfig reducedMotion="user">
      <main className="mx-auto flex w-full max-w-[1440px] flex-col gap-7 px-4 py-5 sm:px-6 md:gap-9 md:px-8 md:py-8">
        <header className="flex flex-col gap-5 rounded-[26px] border border-line bg-surface/70 p-4 shadow-[0_18px_55px_-38px_rgba(0,0,0,.9)] backdrop-blur-xl md:px-5 md:py-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <Link href="/" className="flex items-center gap-3" aria-label="Wristside home">
              <span className="ws-brand-mark"><Pulse size={19} weight="bold" /></span>
              <span className="text-[17px] font-semibold tracking-tight">wristside<span className="text-good">.</span></span>
            </Link>
            <nav aria-label="Main navigation" className="hidden items-center gap-1 md:flex">
              <Link href="/" aria-current="page" className="ws-nav-link"><House size={16} /> Home</Link>
              <a href="#health" className="ws-nav-link"><Pulse size={16} /> Health</a>
              <Link href="/nutrition" className="ws-nav-link"><ForkKnife size={16} /> Nutrition</Link>
              <Link href="/coach" className="ws-nav-link"><Brain size={16} /> Coach</Link>
              <Link href="/school" className="ws-nav-link"><BookOpen size={16} /> School</Link>
            </nav>
            <div className="flex items-center gap-2">
              <SettingsMenu />
              {demo ? (
                <Link href="/" className="card !rounded-full px-3.5 py-2 text-xs font-medium text-secondary transition hover:text-primary">Exit demo</Link>
              ) : (
                <form action="/api/auth/logout" method="post">
                  <button aria-label="Sign out" title="Sign out" className="card grid size-10 place-items-center !rounded-full text-secondary transition hover:text-primary active:scale-95"><SignOut size={16} /></button>
                </form>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-end justify-between gap-4 border-t border-line pt-4">
            <div className="space-y-1.5">
              <p className="font-mono text-[10px] tracking-[0.16em] text-muted uppercase" suppressHydrationWarning>
                {new Date().toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}
              </p>
              <h1 className="text-3xl font-semibold tracking-[-0.045em] md:text-[38px]" suppressHydrationWarning>{greeting()}</h1>
              <p className="flex items-center gap-2 text-xs text-secondary">
                <span className={`pulse-dot relative inline-block size-1.5 rounded-full ${demo ? "text-zone" : "text-good"}`} style={{ background: "currentColor" }} />
                {demo ? "Demo data · not your account" : (device ?? "Google Health")}
              </p>
            </div>
            <Segmented label="Date range" options={RANGES} value={range} onChange={setRange} format={(r) => `${r}D`} />
          </div>
        </header>
        <nav aria-label="Mobile navigation" className="ws-mobile-nav fixed inset-x-3 bottom-3 z-30 flex rounded-2xl px-2 py-1 md:hidden">
          <Link href="/" aria-current="page"><House size={19} /><span>Home</span></Link>
          <a href="#health"><Pulse size={19} /><span>Health</span></a>
          <Link href="/nutrition"><ForkKnife size={19} /><span>Nutrition</span></Link>
          <Link href="/coach"><Brain size={19} /><span>Coach</span></Link>
          <Link href="/school"><BookOpen size={19} /><span>School</span></Link>
        </nav>

        {state.status === "loading" && <Skeleton />}
        {state.status === "error" && (
          <div role="alert" className="card flex items-start gap-3 p-6">
            <WarningCircle size={20} className="mt-0.5 shrink-0 text-bad" />
            <div>
              <p className="font-medium">Couldn&apos;t load your data</p>
              <p className="mt-1 text-sm text-secondary">{state.message}</p>
            </div>
          </div>
        )}
        {state.status === "ready" && (
          <>
            <div className={`transition-opacity duration-300 ${refreshing ? "opacity-60" : ""}`}>
              <Content key={state.range} data={state.data} />
            </div>
          </>
        )}
        <Footer />
      </main>
    </MotionConfig>
    </SettingsProvider>
  );
}

function Content({ data }: { data: DashboardData }) {
  const { days, sleep, workouts } = data;
  const reduce = useReducedMotion();
  const [tab, setTab] = useState("Today");
  useEffect(() => {
    const read = () => { if (location.hash === "#health") setTab("Health"); };
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);
  return (
    <motion.div variants={staggerParent} initial={reduce ? false : "hidden"} animate="show" className="flex flex-col gap-10">
      {data.errors.length > 0 && (
        <details className="card px-6 py-4 text-sm">
          <summary className="flex cursor-pointer items-center gap-2 font-medium">
            <WarningCircle size={16} className="text-bad" />
            Some data couldn&apos;t be loaded: {data.errors.map((e) => e.section).join(", ")}
          </summary>
          <ul className="mt-2 space-y-1 pl-6 text-secondary">
            {data.errors.map((e) => (
              <li key={e.section}>
                <span className="font-medium text-primary">{e.section}:</span> {e.message}
              </li>
            ))}
          </ul>
        </details>
      )}

      <div role="tablist" aria-label="Home sections" className="sticky top-2 z-10 my-4 flex gap-1 rounded-full border border-line bg-surface p-1">
        {["Today", "Health", "Trends"].map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={`flex-1 rounded-full py-2 text-sm font-semibold ${tab === t ? "bg-ink text-ink-contrast" : "text-secondary"}`}>{t}</button>
        ))}
      </div>
      <div className={tab === "Today" ? "space-y-8" : "hidden"}>
      <Widgets items={{ "Your day": <Morning data={data} />, "Calendar": <Calendar data={data} /> }} />

      </div>
      <div className={tab === "Health" ? "" : "hidden"}><Insights data={data} /></div>
      <div className={tab === "Health" ? "mt-8" : "hidden"}>
      <section id="health" aria-label="Today" className="grid scroll-mt-8 gap-4 lg:grid-cols-12">
        <div className="grid lg:col-span-5">
          <TodayCard today={days[days.length - 1]} avgSteps={average(days.map((d) => d.steps))} />
        </div>
        <div className="grid gap-4 lg:col-span-7 lg:grid-cols-7">
          <SleepCard sleep={sleep} />
          <HeartCard days={days} />
          <ZoneCard days={days} />
        </div>
      </section>

      </div>
      <div className={tab === "Today" ? "mt-8" : "hidden"}>
      <section aria-label="Personal progress" className="grid gap-4 sm:grid-cols-2">
        <Link href="/habits" className="card group flex items-center justify-between gap-4 p-5 transition hover:border-good/30">
          <div><p className="text-xs font-medium text-good">PERSONAL PROGRESS</p><h2 className="mt-1 text-lg font-semibold">Habits & goals</h2><p className="mt-1 text-sm text-secondary">Build routines and track milestones.</p></div>
          <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-good/10 text-good transition group-hover:scale-105">↗</span>
        </Link>
        <Link href="/school" className="card group flex items-center justify-between gap-4 p-5 transition hover:border-sleep/30">
          <div><p className="text-xs font-medium text-sleep">STAY ORGANIZED</p><h2 className="mt-1 text-lg font-semibold">School planner</h2><p className="mt-1 text-sm text-secondary">Upcoming classes, deadlines and tasks.</p></div>
          <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-sleep/10 text-sleep transition group-hover:scale-105">↗</span>
        </Link>
      </section>

      </div>
      {tab === "Trends" && <div className="mt-4">
      <section aria-labelledby="trends" className="space-y-4">
        <h2 id="trends" className="px-1 text-lg font-semibold tracking-tight">
          Trends <span className="font-normal text-muted">· last {data.rangeDays} days</span>
        </h2>
        <div className="grid gap-4 lg:grid-cols-12">
          <StepsTrend days={days} />
          <SleepTrend sleep={sleep} />
          <HeartTrend days={days} />
          <ZoneTrend days={days} />
          <Nutrition compact />
          <NutritionTrend nutrition={data.nutrition} days={days} />
          <Workouts workouts={workouts} />
        </div>
      </section>
      </div>}
    </motion.div>
  );
}

function Skeleton() {
  const block = "card shimmer";
  return (
    <div className="flex flex-col gap-10" aria-label="Loading" aria-busy>
      <div className="grid gap-4 lg:grid-cols-12">
        <div className={`${block} h-[520px] lg:col-span-5`} />
        <div className="grid gap-4 lg:col-span-7 lg:grid-cols-7">
          <div className={`${block} h-[300px] lg:col-span-7`} />
          <div className={`${block} h-[204px] lg:col-span-4`} />
          <div className={`${block} h-[204px] lg:col-span-3`} />
        </div>
      </div>
      <div className="grid gap-4 lg:grid-cols-12">
        <div className={`${block} h-80 lg:col-span-7`} />
        <div className={`${block} h-80 lg:col-span-5`} />
      </div>
    </div>
  );
}
