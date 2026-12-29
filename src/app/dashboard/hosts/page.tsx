import type { Metadata } from "next";
import { HostSession } from "@/components/dashboard/hosts/HostSession";
import { Page } from "@/components/layout/Page";
import { requirePageAccess } from "@/lib/server/auth";
import { listHosts } from "@/lib/server/services/session-ticket.service";

export const metadata: Metadata = { title: "Hosts" };

export default async function HostsPage() {
  await requirePageAccess("/dashboard/hosts");

  return (
    <Page width="full" title="Hosts" description="Open a session in this tab. Your browser never gets the password.">
      <HostSession hosts={listHosts()} />
    </Page>
  );
}
