import { redirect } from "next/navigation";
import SchoolDashboard from "@/components/school-dashboard";
import { getSession, isConfigured } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function SchoolPage() {
  if (!isConfigured()) redirect("/");
  const session = await getSession();
  if (!session.refreshToken && !session.accessToken) redirect("/");
  return <SchoolDashboard />;
}
