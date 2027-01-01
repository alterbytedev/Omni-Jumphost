"use client";

import { useEffect, useEffectEvent, useState } from "react";
import { X } from "lucide-react";
import { toast } from "sonner";
import { Button, Form, FormField, Input, NativeSelect, NativeSelectOptGroup, NativeSelectOption, SidePanel, Spinner, SubmitButton } from "@/components/ui";
import { addGrant, loadAccess, removeGrant } from "@/lib/server/grant-actions";
import type { AccessInfo } from "@/lib/types";
import { formatDate } from "@/lib/utils";
import { grantSchema, type GrantTarget } from "@/lib/validation/grant";

/** `until` is the first moment without access, so the day before it is the last one with. */
const lastDay = (until: Date) => formatDate(new Date(until.getTime() - 1));

function Access({ target, onGone }: { target: GrantTarget; onGone: () => void }) {
  /** With the time it was read, by which a grant has ended or not. */
  const [access, setAccess] = useState<AccessInfo & { readAt: number }>();
  /** Goes up after a change: the list is fetched again, and the form starts empty. */
  const [version, setVersion] = useState(0);
  const key = JSON.stringify(target);
  const show = useEffectEvent((result: Awaited<ReturnType<typeof loadAccess>>) => {
    if (result?.data) return setAccess({ ...result.data, readAt: Date.now() });
    toast.error(result?.error ?? "The access could not be read");
    onGone();
  });
  useEffect(() => {
    let hasLeft = false;
    void loadAccess(JSON.parse(key) as GrantTarget).then((result) => { if (!hasLeft) show(result); });
    return () => { hasLeft = true; };
  }, [key, version]);

  if (!access) return <Spinner />;
  const changed = () => setVersion((now) => now + 1);

  return (
    <div className="space-y-4">
      {access.grants.length === 0 ? (
        <p className="text-muted-foreground">No access is granted here. Admins always have it.</p>
      ) : (
        <ul className="divide-y divide-border rounded-md border border-border">
          {access.grants.map(({ id, who, until, from }) => (
            <li key={id} className="flex items-center gap-2 px-3 py-1.5">
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{who}</p>
                <p className="text-xs text-muted-foreground">
                  {[from && `From the folder ${from}`, until ? (until.getTime() <= access.readAt ? "Ended" : `Until ${lastDay(until)}`) : "No end date"].filter(Boolean).join(" · ")}
                </p>
              </div>
              {!from && (
                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label={`Remove the access of ${who}`}
                  onClick={async () => {
                    const result = await removeGrant(id);
                    if (result?.error) toast.error(result.error);
                    changed();
                  }}
                >
                  <X />
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      <Form key={version} schema={grantSchema} action={addGrant.bind(null, target)} onSuccess={changed} className="space-y-4">
        <FormField name="who" label="Give access to">
          <NativeSelect defaultValue="" className="w-full">
            <NativeSelectOption value="">Choose…</NativeSelectOption>
            {access.groups.length > 0 && (
              <NativeSelectOptGroup label="Groups">
                {access.groups.map(({ id, name }) => <NativeSelectOption key={id} value={`group:${id}`}>{name}</NativeSelectOption>)}
              </NativeSelectOptGroup>
            )}
            <NativeSelectOptGroup label="People">
              {access.people.map(({ id, name, email }) => <NativeSelectOption key={id} value={`member:${id}`}>{name} ({email})</NativeSelectOption>)}
            </NativeSelectOptGroup>
          </NativeSelect>
        </FormField>
        <FormField name="until" label="Last day" hint="Optional. Empty: until you remove it">
          <Input type="date" />
        </FormField>
        <SubmitButton>Give access</SubmitButton>
      </Form>
    </div>
  );
}

/** Who may open a host or a folder. Undefined: closed. */
export function AccessPanel({ target, name, onClose }: { target: GrantTarget | undefined; name: string; onClose: () => void }) {
  return (
    <SidePanel open={target !== undefined} onOpenChange={(open) => { if (!open) onClose(); }} title={`Access to ${name}`}>
      {target && <Access key={JSON.stringify(target)} target={target} onGone={onClose} />}
    </SidePanel>
  );
}
