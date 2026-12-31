import { redirect } from "next/navigation";
import { requireVerifiedAuth } from "@/lib/server/auth";
import { getPermissions } from "@/lib/server/permissions";
import { findTenant } from "@/lib/server/tenant";

/** No page of its own: goes on to the hosts, or to the account for who cannot connect. Keeps what is in the address. */
export default async function DashboardPage({ searchParams }: PageProps<"/dashboard">) {
  const user = await requireVerifiedAuth();
  const [tenant, permissions, query] = await Promise.all([findTenant(user.id), getPermissions(user), searchParams]);
  const rest = new URLSearchParams(query as Record<string, string>).toString();
  const target = tenant && permissions.includes("hosts:connect") ? "/dashboard/hosts" : "/dashboard/settings";
  redirect(rest ? `${target}?${rest}` : target);
}
