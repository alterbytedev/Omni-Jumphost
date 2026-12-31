"use client";

import { useCallback, useEffect, useEffectEvent, useState } from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { Button, Checkbox, ConfirmDialog, CopyButton, Form, FormField, Input, ModalActions, NativeSelect, NativeSelectOption, PasswordInput, SidePanel, Spinner, SubmitButton, Textarea } from "@/components/ui";
import { addHost, deleteHost, importHosts, loadFolders, loadHost, loadSshKeys, updateHost } from "@/lib/server/host-actions";
import type { HostInfo, SshKeyInfo } from "@/lib/types";
import { HOST_PROTOCOLS, PROTOCOL_NAMES, canAskLogin, hostSchema, isBrowser, type HostDetails, type HostProtocol } from "@/lib/validation/host";
import { HostKey } from "./HostKey";
import { closeHost } from "./session-store";
import { NewKeyDialog, PublicKeyHelp } from "./SshKeys";

/** A choice from the folders that there are. New ones are made on All Hosts. */
function FolderField({ saved = "" }: { saved?: string }) {
  const [folders, setFolders] = useState<string[]>();
  useEffect(() => {
    let hasLeft = false;
    void loadFolders().then((result) => {
      if (hasLeft) return;
      if (result?.error) toast.error(result.error);
      // The saved one stays, also when the list could not be read.
      setFolders(result?.data ?? (saved ? [saved] : []));
    });
    return () => { hasLeft = true; };
  }, [saved]);
  return (
    <FormField name="folder" label="Folder" hint="For a new folder, use New folder on All Hosts">
      {/* Keyed: a select takes its value only when it is made. */}
      <NativeSelect key={folders ? "ready" : "loading"} defaultValue={saved} className="w-full">
        <NativeSelectOption value="">No folder</NativeSelectOption>
        {(folders ?? (saved ? [saved] : [])).map((path) => <NativeSelectOption key={path} value={path}>{path.replaceAll("/", " / ")}</NativeSelectOption>)}
      </NativeSelect>
    </FormField>
  );
}

function useSshKeys() {
  const [keys, setKeys] = useState<SshKeyInfo[]>();
  const load = useCallback(async () => {
    const result = await loadSshKeys();
    if (result?.data) setKeys(result.data);
    else if (result?.error) toast.error(result.error);
  }, []);
  useEffect(() => {
    let hasLeft = false;
    void loadSshKeys().then((result) => {
      if (!hasLeft && result?.data) setKeys(result.data);
    });
    return () => { hasLeft = true; };
  }, []);
  return [keys, load] as const;
}

/** `folder`: where a new host goes unless another is chosen. */
export function HostFields({ host, folder, onDone }: { host?: HostDetails; folder?: string; onDone: () => void }) {
  const [protocol, setProtocol] = useState<HostProtocol>(host?.protocol ?? "ssh");
  const browser = isBrowser(protocol);
  const [asks, setAsks] = useState(host?.askLogin ?? false);
  const askable = canAskLogin(protocol);
  const [keys, reloadKeys] = useSshKeys();
  const [key, setKey] = useState(host?.sshKeyId ?? "");
  const [isAddingKey, setIsAddingKey] = useState(false);
  const chosen = keys?.find(({ id }) => id === key);
  return (
    <>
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
      <FolderField saved={host?.folder ?? folder} />
      <FormField name="protocol" label="Protocol" hint={protocol === "browser-public" ? "One browser for everyone, on until it is disabled" : protocol === "browser-private" ? "A new browser for each tab, removed when it closes" : undefined}>
        <NativeSelect defaultValue={protocol} onChange={(event) => setProtocol(event.target.value as HostProtocol)} className="w-full">
          {HOST_PROTOCOLS.map((value) => <NativeSelectOption key={value} value={value}>{PROTOCOL_NAMES[value]}</NativeSelectOption>)}
        </NativeSelect>
      </FormField>
      <FormField name="address" label={browser ? "Start page" : "Address"} hint={browser ? "Optional, such as https://10.0.0.1. Any address can be opened" : "IP address or name"}>
        <Input defaultValue={host?.address} autoComplete="off" />
      </FormField>
      {!browser && (
      <>
      <FormField name="port" label="Port" hint="Empty: 22 for SSH, 23 for Telnet, 3389 for RDP. Telnet is not encrypted">
        <Input inputMode="numeric" defaultValue={host?.port} />
      </FormField>
      <FormField name="username" label="Username" hint="With a Windows domain: DOMAIN\username. Telnet: empty when not asked">
        <Input defaultValue={host?.username} autoComplete="off" />
      </FormField>
      {askable && (
        <FormField name="askLogin" label="Ask at each connect" hint="No password is saved. The person types it">
          <Checkbox defaultChecked={host?.askLogin} onChange={(event) => setAsks(event.target.checked)} />
        </FormField>
      )}
      {!(askable && asks) && (
      <>
      <FormField name="password" label="Password" hint={host ? "Empty keeps the saved one. It is never shown" : protocol === "ssh" ? "Empty when you sign in with a key only. Saved encrypted, and never shown again" : "Saved encrypted, and never shown again"}>
        <PasswordInput autoComplete="new-password" />
      </FormField>
      {protocol === "ssh" && (
        <div className="space-y-1.5">
          <FormField name="sshKeyId" label="SSH key" hint={key ? "Put its public key on the host, in authorized_keys" : "Optional"}>
            {/* Keyed: a select takes its value only when it is made. */}
            <NativeSelect key={`${keys ? "ready" : "loading"} ${key}`} defaultValue={key} onChange={(event) => setKey(event.target.value)} className="w-full">
              <NativeSelectOption value="">No key, password only</NativeSelectOption>
              {keys ? keys.map(({ id, name }) => <NativeSelectOption key={id} value={id}>{name}</NativeSelectOption>) : key && <NativeSelectOption value={key}>Saved key</NativeSelectOption>}
            </NativeSelect>
          </FormField>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="xs" onClick={() => setIsAddingKey(true)}><Plus />New key</Button>
            {chosen && (
              <>
                <CopyButton variant="outline" size="xs" text={chosen.publicKey}>Copy public key</CopyButton>
                <PublicKeyHelp publicKey={chosen.publicKey} />
              </>
            )}
          </div>
        </div>
      )}
      </>
      )}
      <FormField name="oldAlgorithms" label="Allow old algorithms" hint="SSH only, for old switches and routers. Less safe">
        <Checkbox defaultChecked={host?.oldAlgorithms} />
      </FormField>
      </>
      )}
      <FormField name="notes" label="Notes" hint="Optional. No passwords here">
        <Textarea rows={3} defaultValue={host?.notes} />
      </FormField>
      <ModalActions>
        <Button variant="outline" onClick={onDone}>Cancel</Button>
        <SubmitButton>{host ? "Save" : "Add host"}</SubmitButton>
      </ModalActions>
    </Form>
    {/* Outside the form of the host: it has a form of its own. */}
    <NewKeyDialog
      open={isAddingKey}
      onClose={() => setIsAddingKey(false)}
      onSaved={async (id) => {
        await reloadKeys();
        setKey(id);
      }}
    />
    </>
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
  if (!details) return <Spinner />;
  return (
    <>
      <HostFields host={details} onDone={onDone} />
      {(details.protocol === "ssh" || details.protocol === "rdp") && <HostKey id={id} />}
    </>
  );
}

/** The one place where hosts are added, changed and deleted. `change` is the host, or "new". */
export function HostForms({ change, remove, folder, onClose }: { change?: HostInfo | "new"; remove?: HostInfo; folder?: string; onClose: () => void }) {
  return (
    <>
      <SidePanel open={change !== undefined} onOpenChange={(open) => { if (!open) onClose(); }} title={change === "new" || !change ? "Add host" : `Edit ${change.label}`}>
        {change === "new" && <HostFields folder={folder} onDone={onClose} />}
        {change && change !== "new" && <EditFields key={change.id} id={change.id} onDone={onClose} />}
      </SidePanel>
      <ConfirmDialog
        open={remove !== undefined}
        onOpenChange={(open) => { if (!open) onClose(); }}
        title="Delete host"
        description={`Delete ${remove?.label ?? ""}? ${remove && isBrowser(remove.type) ? "A browser of it that runs is removed too" : "Its saved password goes too"}. This cannot be undone.`}
        confirmLabel="Delete"
        variant="destructive"
        onConfirm={async () => {
          if (!remove) return;
          const result = await deleteHost(remove.id);
          if (!result?.error) {
            closeHost(remove.id);
            toast.success("Host deleted");
          }
          return result;
        }}
      />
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
