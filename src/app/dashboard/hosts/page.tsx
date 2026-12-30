import type { Metadata } from "next";
import { Server } from "lucide-react";
import { HostGrid } from "@/components/dashboard/hosts/HostGrid";
import { HostsConsole } from "@/components/dashboard/hosts/HostsConsole";
import { Page } from "@/components/layout/Page";
import { EmptyState } from "@/components/ui";
import { requirePageAccess } from "@/lib/server/auth";
import { listHosts } from "@/lib/server/services/session-ticket.service";

export const metadata: Metadata = { title: "Hosts" };

export default async function HostsPage() {
  await requirePageAccess("/dashboard/hosts");
  const hosts = listHosts();

  return (
    <HostsConsole
      hosts={hosts}
      overview={
        <Page width="full" title="Hosts" description="Your browser never gets the password of a host.">
          {hosts.length === 0 ? (
            <EmptyState icon={Server} title="No hosts" description="Add one to services/gateway/.env and start again." />
          ) : (
            <HostGrid hosts={hosts} />
          )}
        </Page>
      }
    />
  );
}
