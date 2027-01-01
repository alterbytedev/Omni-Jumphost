import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { ConsoleWindow } from "@/components/dashboard/hosts/ConsoleWindow";
import { TimeZoneProvider } from "@/components/providers/time-zone-provider";
import { requirePageAccess } from "@/lib/server/auth";
import { getPermissions } from "@/lib/server/permissions";
import { seesAllHosts } from "@/lib/server/services/grant.service";
import { listHosts } from "@/lib/server/services/host.service";
import { markRecorded } from "@/lib/server/services/recording-settings.service";
import { getActiveTenant } from "@/lib/server/tenant";

/** A host of the tenant of the person, who may connect. Outside the dashboard, so no menu takes room. */
const findHost = cache(async (id: string) => {
  const user = await requirePageAccess("/dashboard/hosts");
  const [tenant, permissions] = await Promise.all([getActiveTenant(user), getPermissions(user)]);
  const hosts = await listHosts(tenant.id, { userId: user.id, seesAll: seesAllHosts(permissions) });
  return (await markRecorded(hosts)).find((host) => host.id === id);
});

export async function generateMetadata({ params }: PageProps<"/console/[id]">): Promise<Metadata> {
  return { title: (await findHost((await params).id))?.label ?? "Console", robots: { index: false } };
}

export default async function ConsolePage({ params }: PageProps<"/console/[id]">) {
  const host = await findHost((await params).id);
  if (!host) notFound();
  const tenant = await getActiveTenant(await requirePageAccess("/dashboard/hosts"));
  return (
    <TimeZoneProvider timeZone={tenant.timeZone}>
      <ConsoleWindow host={host} />
    </TimeZoneProvider>
  );
}
