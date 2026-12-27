import { redirect } from "next/navigation";
import CoachDashboard from "@/components/coach-dashboard";
import { getSession, isConfigured } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function CoachPage() {
  if (!isConfigured()) redirect("/");
  const session = await getSession();
  if (!session.refreshToken && !session.accessToken) redirect("/");
  return <CoachDashboard />;
}
