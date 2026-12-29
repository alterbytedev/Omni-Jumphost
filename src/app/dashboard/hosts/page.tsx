import type { Metadata } from "next";
import { Server } from "lucide-react";
import { HostSession } from "@/components/dashboard/hosts/HostSession";
import { Page } from "@/components/layout/Page";
import { EmptyState } from "@/components/ui";
import { requirePageAccess } from "@/lib/server/auth";
import { listHosts } from "@/lib/server/services/session-ticket.service";

export const metadata: Metadata = { title: "Hosts" };

export default async function HostsPage({ searchParams }: PageProps<"/dashboard/hosts">) {
  await requirePageAccess("/dashboard/hosts");
  const { host: id, try: attempt } = await searchParams;
  const hosts = listHosts();
  const host = hosts.find((one) => one.id === id);
  // Another key starts a session of its own.
  if (host) return <HostSession key={`${host.id} ${String(attempt)}`} host={host} />;

  return (
    <Page width="full" title="Hosts" description="Your browser never gets the password of a host.">
      {hosts.length === 0 ? (
        <EmptyState icon={Server} title="No hosts" description="Add one to services/gateway/.env and start again." />
      ) : (
        <EmptyState icon={Server} title="Choose a host in the menu" description="Click to connect. Right-click for more." />
      )}
    </Page>
  );
}
