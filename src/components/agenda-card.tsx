"use client";

import { ArrowClockwise, CalendarBlank, Clock, MapPin } from "@phosphor-icons/react";
import { useCallback, useEffect, useState } from "react";

type AgendaEvent = {
  uid: string;
  title: string;
  start: string;
  end?: string;
  allDay: boolean;
  location?: string;
  description?: string;
};
type AgendaState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; events: AgendaEvent[]; updatedAt: string };

function dateLabel(value: string) {
  return new Date(value).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
}
function timeLabel(event: AgendaEvent) {
  if (event.allDay) return "All day";
  const start = new Date(event.start).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  if (!event.end) return start;
  const end = new Date(event.end).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  return `${start} – ${end}`;
}

export default function AgendaCard() {
  const [state, setState] = useState<AgendaState>({ status: "loading" });
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async (manual = false) => {
    if (manual) setRefreshing(true);
    try {
      const response = await fetch("/api/agenda", { cache: "no-store" });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Could not load your Studyo calendar.");
      setState({ status: "ready", events: body.events, updatedAt: body.updatedAt });
    } catch (error) {
      setState({ status: "error", message: error instanceof Error ? error.message : "Calendar unavailable" });
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void load();
    const interval = window.setInterval(() => void load(), 5 * 60 * 1000);
    return () => window.clearInterval(interval);
  }, [load]);

  return (
    <section aria-labelledby="agenda-heading" className="card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-5 sm:px-7">
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-2xl bg-sleep/10 text-sleep">
            <CalendarBlank size={20} weight="duotone" />
          </span>
          <div>
            <h2 id="agenda-heading" className="text-lg font-semibold tracking-tight">School agenda</h2>
            <p className="text-xs text-muted">Your Studyo calendar · next 120 days</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void load(true)}
          disabled={refreshing}
          className="flex items-center gap-2 rounded-full border border-line px-3.5 py-2 text-xs font-medium text-secondary transition hover:text-primary disabled:opacity-50"
        >
          <ArrowClockwise size={14} className={refreshing ? "animate-spin" : ""} />
          Refresh
        </button>
      </div>

      <div className="px-5 py-2 sm:px-7">
        {state.status === "loading" && (
          <div className="space-y-3 py-6" aria-busy="true">
            <div className="h-4 w-1/3 animate-pulse rounded bg-surface-2" />
            <div className="h-16 animate-pulse rounded-2xl bg-surface-2" />
            <div className="h-16 animate-pulse rounded-2xl bg-surface-2" />
          </div>
        )}
        {state.status === "error" && (
          <div className="py-6">
            <p className="text-sm font-medium">Couldn’t load your Studyo agenda</p>
            <p className="mt-1 break-words text-sm text-secondary">{state.message}</p>
            <button onClick={() => void load(true)} className="mt-3 text-sm font-medium text-sleep hover:underline">Try again</button>
          </div>
        )}
        {state.status === "ready" && (
          <>
            {state.events.length === 0 ? (
              <div className="flex items-center gap-3 py-8 text-sm text-secondary">
                <CalendarBlank size={22} className="text-muted" />
                No upcoming events were found in the calendar feed.
              </div>
            ) : (
              <div className="divide-y divide-line">
                {state.events.slice(0, 12).map((event) => (
                  <article key={event.uid} className="flex gap-4 py-4">
                    <div className="w-[76px] shrink-0 pt-0.5">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">{dateLabel(event.start).split(",")[0]}</p>
                      <p className="mt-0.5 text-sm font-semibold tabular">{new Date(event.start).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</p>
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="font-medium leading-snug">{event.title}</p>
                      <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs text-secondary">
                        <span className="inline-flex items-center gap-1"><Clock size={13} />{timeLabel(event)}</span>
                        {event.location && <span className="inline-flex items-center gap-1"><MapPin size={13} />{event.location}</span>}
                      </div>
                      {event.description && <p className="mt-2 line-clamp-2 whitespace-pre-line text-xs leading-relaxed text-muted">{event.description}</p>}
                    </div>
                  </article>
                ))}
              </div>
            )}
            <p className="border-t border-line py-3 text-[11px] text-muted">
              Updated {new Date(state.updatedAt).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })} · auto-refreshes every 5 minutes
            </p>
          </>
        )}
      </div>
    </section>
  );
}
