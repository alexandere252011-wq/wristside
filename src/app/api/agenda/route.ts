import { NextResponse } from "next/server";
import { getSession, isConfigured } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type AgendaEvent = {
  uid: string;
  title: string;
  start: string;
  end?: string;
  allDay: boolean;
  location?: string;
  description?: string;
};

function unescapeIcs(value: string) {
  return value.replace(/\\n/gi, "\n").replace(/\\,/g, ",").replace(/\\;/g, ";").replace(/\\\\/g, "\\");
}

function parseDate(value: string): { iso: string; allDay: boolean } | null {
  const dateOnly = /^\d{8}$/.test(value);
  const match = value.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/);
  if (!match) return null;
  const [, y, mo, d, h = "00", mi = "00", s = "00", z] = match;
  const iso = dateOnly
    ? `${y}-${mo}-${d}T00:00:00`
    : z
      ? `${y}-${mo}-${d}T${h}:${mi}:${s}Z`
      : `${y}-${mo}-${d}T${h}:${mi}:${s}`;
  return { iso, allDay: dateOnly };
}

function parseCalendar(source: string): AgendaEvent[] {
  const lines = source.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
  const unfolded: string[] = [];
  for (const line of lines) {
    if (/^[ \t]/.test(line) && unfolded.length) unfolded[unfolded.length - 1] += line.slice(1);
    else unfolded.push(line);
  }
  const events: AgendaEvent[] = [];
  let current: Record<string, string> | null = null;
  for (const line of unfolded) {
    if (line === "BEGIN:VEVENT") { current = {}; continue; }
    if (line === "END:VEVENT" && current) {
      const start = current.DTSTART ? parseDate(current.DTSTART) : null;
      if (start && current.SUMMARY && current.STATUS !== "CANCELLED") {
        const end = current.DTEND ? parseDate(current.DTEND) : null;
        events.push({
          uid: current.UID || `${current.DTSTART}-${current.SUMMARY}`,
          title: unescapeIcs(current.SUMMARY),
          start: start.iso,
          end: end?.iso,
          allDay: start.allDay,
          location: current.LOCATION ? unescapeIcs(current.LOCATION) : undefined,
          description: current.DESCRIPTION ? unescapeIcs(current.DESCRIPTION).slice(0, 1200) : undefined,
        });
      }
      current = null;
      continue;
    }
    if (!current) continue;
    const colon = line.indexOf(":");
    if (colon < 0) continue;
    const key = line.slice(0, colon).split(";")[0].toUpperCase();
    if (["UID", "SUMMARY", "DTSTART", "DTEND", "LOCATION", "DESCRIPTION", "STATUS"].includes(key)) {
      current[key] = line.slice(colon + 1);
    }
  }
  const now = Date.now();
  const horizon = now + 1000 * 60 * 60 * 24 * 120;
  return events
    .filter((event) => new Date(event.start).getTime() >= now - 1000 * 60 * 60 * 24 && new Date(event.start).getTime() <= horizon)
    .sort((a, b) => new Date(a.start).getTime() - new Date(b.start).getTime())
    .slice(0, 100);
}

export async function GET() {
  if (!isConfigured()) return NextResponse.json({ error: "not_configured" }, { status: 401 });
  const session = await getSession();
  if (!session.refreshToken && !session.accessToken) {
    return NextResponse.json({ error: "not_signed_in" }, { status: 401 });
  }

  const feedUrl = process.env.STUDYO_ICS_URL;
  if (!feedUrl) return NextResponse.json({ error: "agenda_not_configured" }, { status: 503 });
  let url: URL;
  try {
    url = new URL(feedUrl);
    if (url.protocol !== "https:" || !(url.hostname === "studyo.app" || url.hostname.endsWith(".studyo.app"))) throw new Error("Only secure Studyo calendar URLs are supported");
  } catch {
    return NextResponse.json({ error: "invalid_agenda_url" }, { status: 500 });
  }

  try {
    const response = await fetch(url, {
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(10000),
      headers: { Accept: "text/calendar, text/plain;q=0.9" },
    });
    if (!response.ok) throw new Error(`Calendar feed returned HTTP ${response.status}`);
    const source = await response.text();
    if (source.length > 2_000_000) throw new Error("Calendar feed is larger than 2 MB");
    if (!source.includes("BEGIN:VCALENDAR")) throw new Error("The URL did not return a valid calendar feed");
    const events = parseCalendar(source);
    return NextResponse.json(
      { events, updatedAt: new Date().toISOString(), count: events.length },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to load calendar";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
