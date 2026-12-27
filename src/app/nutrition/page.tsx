import { redirect } from "next/navigation";
import NutritionDashboard from "@/components/nutrition-dashboard";
import { getSession, isConfigured } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function NutritionPage() {
  if (!isConfigured()) redirect("/");
  const session = await getSession();
  if (!session.refreshToken && !session.accessToken) redirect("/");
  return <NutritionDashboard />;
}
