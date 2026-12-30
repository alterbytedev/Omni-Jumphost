"use client";

import { useEffect, useEffectEvent, useState } from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { Button, Checkbox, ConfirmDialog, Form, FormField, Input, ModalActions, NativeSelect, NativeSelectOption, PasswordInput, SidePanel, Spinner, SubmitButton, Textarea } from "@/components/ui";
import { addHost, deleteHost, importHosts, loadHost, updateHost } from "@/lib/server/host-actions";
import type { HostInfo } from "@/lib/types";
import { HOST_PROTOCOLS, hostSchema, type HostDetails } from "@/lib/validation/host";
import { closeSession, endSession } from "./session-store";

export function HostFields({ host, onDone }: { host?: HostDetails; onDone: () => void }) {
  return (
    <Form
      schema={hostSchema}
      action={host ? updateHost.bind(null, host.id) : addHost}
      onSuccess={() => {
        toast.success(host ? "Host saved" : "Host added");
        onDone();
      }}
      className="space-y-4"
    >
      <FormField name="name" label="Name">
        <Input defaultValue={host?.name} />
      </FormField>
      <FormField name="folder" label="Folder" hint="Optional. A slash makes a folder in a folder: Jakarta/Switches">
        <Input defaultValue={host?.folder} />
      </FormField>
      <FormField name="protocol" label="Protocol">
        <NativeSelect defaultValue={host?.protocol ?? "ssh"} className="w-full">
          {HOST_PROTOCOLS.map((value) => <NativeSelectOption key={value} value={value}>{value.toUpperCase()}</NativeSelectOption>)}
        </NativeSelect>
      </FormField>
      <FormField name="address" label="Address" hint="IP address or name">
        <Input defaultValue={host?.address} autoComplete="off" />
      </FormField>
      <FormField name="port" label="Port" hint="Empty: 22 for SSH, 23 for Telnet, 3389 for RDP. Telnet is not encrypted">
        <Input inputMode="numeric" defaultValue={host?.port} />
      </FormField>
      <FormField name="username" label="Username" hint="With a Windows domain: DOMAIN\username. Telnet: empty when not asked">
        <Input defaultValue={host?.username} autoComplete="off" />
      </FormField>
      <FormField name="password" label="Password" hint={host ? "Empty keeps the saved one. It is never shown" : "Saved encrypted, and never shown again"}>
        <PasswordInput autoComplete="new-password" />
      </FormField>
      <FormField name="oldAlgorithms" label="Allow old algorithms" hint="SSH only, for old switches and routers. Less safe">
        <Checkbox defaultChecked={host?.oldAlgorithms} />
      </FormField>
      <FormField name="notes" label="Notes" hint="Optional. No passwords here">
        <Textarea rows={3} defaultValue={host?.notes} />
      </FormField>
      <ModalActions>
        <Button variant="outline" onClick={onDone}>Cancel</Button>
        <SubmitButton>{host ? "Save" : "Add host"}</SubmitButton>
      </ModalActions>
    </Form>
  );
}

/** Fetches what the list does not have, and then shows the form with it. */
function EditFields({ id, onDone }: { id: string; onDone: () => void }) {
  const [details, setDetails] = useState<HostDetails>();
  const fail = useEffectEvent((message: string) => {
    toast.error(message);
    onDone();
  });
  useEffect(() => {
    let hasLeft = false;
    void loadHost(id).then((result) => {
      if (hasLeft) return;
      if (result?.data) setDetails(result.data);
      else fail(result?.error ?? "The host could not be read");
    });
    return () => { hasLeft = true; };
  }, [id]);
  return details ? <HostFields host={details} onDone={onDone} /> : <Spinner />;
}

/** The one place where hosts are added, changed and deleted. `change` is the host, or "new". */
export function HostForms({ change, remove, onClose }: { change?: HostInfo | "new"; remove?: HostInfo; onClose: () => void }) {
  return (
    <>
      <SidePanel open={change !== undefined} onOpenChange={(open) => { if (!open) onClose(); }} title={change === "new" || !change ? "Add host" : `Edit ${change.label}`}>
        {change === "new" && <HostFields onDone={onClose} />}
        {change && change !== "new" && <EditFields key={change.id} id={change.id} onDone={onClose} />}
      </SidePanel>
      <ConfirmDialog
        open={remove !== undefined}
        onOpenChange={(open) => { if (!open) onClose(); }}
        title="Delete host"
        description={`Delete ${remove?.label ?? ""}? Its saved password goes too. This cannot be undone.`}
        confirmLabel="Delete"
        variant="destructive"
        onConfirm={async () => {
          if (!remove) return;
          const result = await deleteHost(remove.id);
          if (!result?.error) {
            endSession(remove.id);
            closeSession(remove.id);
            toast.success("Host deleted");
          }
          return result;
        }}
      />
    </>
  );
}

export function AddHostButton() {
  const [change, setChange] = useState<"new">();
  return (
    <>
      <Button onClick={() => setChange("new")}><Plus />Add host</Button>
      <HostForms change={change} onClose={() => setChange(undefined)} />
    </>
  );
}

/** For an empty list: the test servers of `.env`, in one go. */
export function ImportHostsButton({ count }: { count: number }) {
  const [isBusy, setIsBusy] = useState(false);
  return (
    <Button
      variant="outline"
      disabled={isBusy}
      onClick={async () => {
        setIsBusy(true);
        const result = await importHosts();
        if (result?.error) toast.error(result.error);
        setIsBusy(false);
      }}
    >
      Import {count} hosts from .env
    </Button>
  );
}
