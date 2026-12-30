import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { ConsoleWindow } from "@/components/dashboard/hosts/ConsoleWindow";
import { requirePageAccess } from "@/lib/server/auth";
import { listHosts } from "@/lib/server/services/host.service";
import { getActiveTenant } from "@/lib/server/tenant";

/** A host of the tenant of the person, who may connect. Outside the dashboard, so no menu takes room. */
const findHost = cache(async (id: string) => {
  const user = await requirePageAccess("/dashboard/hosts");
  const hosts = await listHosts((await getActiveTenant(user)).id);
  return hosts.find((host) => host.id === id);
});

export async function generateMetadata({ params }: PageProps<"/console/[id]">): Promise<Metadata> {
  return { title: (await findHost((await params).id))?.label ?? "Console", robots: { index: false } };
}

export default async function ConsolePage({ params }: PageProps<"/console/[id]">) {
  const host = await findHost((await params).id);
  if (!host) notFound();
  return <ConsoleWindow host={host} />;
}
