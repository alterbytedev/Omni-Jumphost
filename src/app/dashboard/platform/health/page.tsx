import type { Metadata } from "next";
import { Status } from "@/components/ui";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Page } from "@/components/layout/Page";
import { requirePageAccess } from "@/lib/server/auth";
import { checkHealth } from "@/lib/server/services/health.service";

export const metadata: Metadata = { title: "Health" };

const STATES = { ok: { tone: "success", text: "OK" }, problem: { tone: "destructive", text: "Problem" }, off: { tone: "neutral", text: "Not set up" } } as const;

export default async function HealthPage() {
  await requirePageAccess("/dashboard/platform/health");
  const checks = await checkHealth();

  return (
    <Page title="Health" description="Whether the parts of the jump host work now. Reload the page to check again.">
      <Table stacked>
        <TableHeader>
          <TableRow>
            <TableHead>Part</TableHead>
            <TableHead>State</TableHead>
            <TableHead className="w-full">Detail</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {checks.map(({ name, state, detail }) => (
            <TableRow key={name}>
              <TableCell label="Part" className="font-medium whitespace-nowrap">{name}</TableCell>
              <TableCell label="State" className="whitespace-nowrap"><Status tone={STATES[state].tone}>{STATES[state].text}</Status></TableCell>
              <TableCell label="Detail" className="text-muted-foreground">{detail}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Page>
  );
}
