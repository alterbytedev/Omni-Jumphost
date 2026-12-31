"use client";

import { useState } from "react";
import { CircleHelp } from "lucide-react";
import { toast } from "sonner";
import { SettingsBody, SettingsSection } from "@/components/layout/SettingsSection";
import { Button, Callout, Checkbox, Form, FormField, Input, Label, Modal, ModalActions, PasswordInput, SidePanel, Status, SubmitButton, Textarea } from "@/components/ui";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { useServerAction } from "@/hooks";
import { saveRecordingStorage, testRecordingStorage } from "@/lib/server/settings-actions";
import { STORAGE_KINDS, STORAGE_NAMES, storageSchema, type StorageKind, type StorageView } from "@/lib/validation/recording";

const HELP: Record<Exclude<StorageKind, "none">, { steps: string[]; example: string }> = {
  s3: {
    steps: [
      "Make a bucket at AWS S3, Cloudflare R2, Backblaze B2, Wasabi or your own MinIO.",
      "Make an access key that may read, write and delete in that bucket only.",
      "Address: leave empty for AWS. Others show it as “S3 endpoint”. Region: as the bucket says, for R2 “auto”.",
    ],
    example: "Address  https://<account>.r2.cloudflarestorage.com\nRegion   auto\nBucket   jumphost-recordings",
  },
  sftp: {
    steps: [
      "Any Linux or NAS with SSH works. Make an account for this alone and give it one folder.",
      "Server: its IP address or name. A folder that starts with / is used as it is, else it is below the home of the account.",
      "A private key is safer than a password. Use one without a passphrase.",
    ],
    example: "sudo adduser --disabled-password records\nsudo install -d -o records /srv/recordings\nsudo install -d -m 700 -o records /home/records/.ssh\n# paste the public key into /home/records/.ssh/authorized_keys",
  },
  smb: {
    steps: [
      "Share a folder on a Windows PC, a NAS or Samba, and give one account the right to change it.",
      "Server: its IP address or name. Share: the name of the share, without slashes. Port 445 must be open.",
      "A domain account is written as DOMAIN\\user.",
    ],
    example: "Windows: right-click the folder > Properties > Sharing > Advanced Sharing\nServer 192.168.1.20   Share recordings   Folder jumphost",
  },
  webdav: {
    steps: [
      "Nextcloud, ownCloud, a NAS and many clouds offer WebDAV.",
      "Address: the WebDAV address of the service. Nextcloud shows it under Files settings.",
      "Use an app password, not the password of your account.",
    ],
    example: "https://cloud.example.com/remote.php/dav/files/<user>/",
  },
};

export function RecordingStorage({ storage, isAvailable }: { storage: StorageView | null; isAvailable: boolean }) {
  const [isOpen, setOpen] = useState(false);
  const { run, pending } = useServerAction();
  return (
    <SettingsSection title="Recording storage" description="A copy of each finished recording outside this server: screens as .guac, terminals as .cast files.">
      <SettingsBody>
        <div className="grid gap-4">
          <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
            <p className="min-w-0 wrap-anywhere text-muted-foreground">
              {storage ? `${STORAGE_NAMES[storage.kind]}: ${storage.url ?? storage.host ?? "AWS"}${storage.bucket ? ` / ${storage.bucket}` : ""}${storage.share ? ` / ${storage.share}` : ""}` : "Recordings stay only on this server."}
            </p>
            <Status tone={storage ? "success" : "neutral"}>{storage ? "On" : "Off"}</Status>
          </div>
          {!isAvailable && <Callout variant="warning">The gateway is not set up, so nothing can be copied: GATEWAY_URL and GATEWAY_SECRET are needed.</Callout>}
          <div className="flex flex-wrap justify-end gap-2">
            {storage && (
              <Button variant="outline" loading={pending} onClick={() => run(testRecordingStorage, "The storage works")}>
                Test
              </Button>
            )}
            <Button variant="outline" disabled={!isAvailable} aria-label={`${storage ? "Change" : "Set up"} recording storage`} onClick={() => setOpen(true)}>
              {storage ? "Change" : "Set up"}
            </Button>
          </div>
        </div>
        <SidePanel open={isOpen} onOpenChange={setOpen} title="Recording storage" description="It is tested first, and saved only when that works.">
          {isOpen && <StorageForm storage={storage} onClose={() => setOpen(false)} />}
        </SidePanel>
      </SettingsBody>
    </SettingsSection>
  );
}

function StorageForm({ storage, onClose }: { storage: StorageView | null; onClose: () => void }) {
  const [kind, setKind] = useState<StorageKind>(storage?.kind ?? "s3");
  const [isHelpOpen, setHelpOpen] = useState(false);
  // Saved values only belong to the kind that was saved.
  const saved = storage?.kind === kind ? storage : undefined;
  const keep = saved?.hasSecret || saved?.hasKey ? "Set. Leave empty to keep it for the same server and account." : undefined;
  const field = (name: keyof StorageView & keyof typeof storageSchema.shape, label: string, hint?: string, placeholder?: string) => (
    <FormField key={`${kind}-${name}`} name={name} label={label} hint={hint}>
      <Input defaultValue={String(saved?.[name] ?? "")} placeholder={placeholder} autoComplete="off" autoCapitalize="none" spellCheck={false} />
    </FormField>
  );

  return (
    <Form
      schema={storageSchema}
      action={saveRecordingStorage}
      onSuccess={() => {
        toast.success(kind === "none" ? "Recordings are no longer copied" : "The storage works and is saved");
        onClose();
      }}
      className="space-y-4"
    >
      <div className="flex items-end gap-2">
        <FormField name="kind" label="Kind" className="min-w-0 flex-1">
          <NativeSelect className="w-full" value={kind} onChange={(event) => setKind(event.target.value as StorageKind)}>
            {STORAGE_KINDS.map((one) => (
              <NativeSelectOption key={one} value={one}>{STORAGE_NAMES[one]}</NativeSelectOption>
            ))}
          </NativeSelect>
        </FormField>
        {kind !== "none" && (
          <Button variant="outline" size="icon" aria-label={`How to set up ${STORAGE_NAMES[kind]}`} onClick={() => setHelpOpen(true)}>
            <CircleHelp />
          </Button>
        )}
      </div>

      {kind === "none" && <Callout variant="warning">Recordings whose local file was deleted can then not be played.</Callout>}
      {kind === "s3" && (
        <>
          {field("url", "Address (empty for AWS)", undefined, "https://s3.example.com")}
          {field("region", "Region", undefined, "us-east-1")}
          {field("bucket", "Bucket")}
        </>
      )}
      {kind === "webdav" && field("url", "Address", undefined, "https://cloud.example.com/remote.php/dav/files/me/")}
      {(kind === "sftp" || kind === "smb") && field("host", "Server", "IP address or name", "192.168.1.20")}
      {kind === "sftp" && (
        <FormField name="port" label="Port">
          <Input defaultValue={String(saved?.port ?? 22)} inputMode="numeric" />
        </FormField>
      )}
      {kind === "smb" && field("share", "Share", undefined, "recordings")}
      {kind !== "none" && (
        <>
          {field("folder", "Folder (optional)")}
          {field("username", kind === "s3" ? "Access key ID" : "Username")}
          <FormField key={`${kind}-secret`} name="secret" label={kind === "s3" ? "Secret access key" : "Password"} hint={keep}>
            <PasswordInput autoComplete="new-password" />
          </FormField>
          {kind === "sftp" && (
            <FormField name="privateKey" label="Private key (instead of a password)" hint={saved?.hasKey ? "A key is set." : undefined}>
              <Textarea rows={4} className="font-mono" spellCheck={false} placeholder="-----BEGIN OPENSSH PRIVATE KEY-----" />
            </FormField>
          )}
          <Label className="flex items-start gap-2">
            <Checkbox name="deleteLocal" defaultChecked={saved?.deleteLocal} />
            <span>Delete the screen file on this server after its copy is checked. Playing then reads from the storage.</span>
          </Label>
        </>
      )}
      <FormField name="password" label="Your own password" hint="The one you sign in with, to be sure it is you.">
        <PasswordInput autoComplete="current-password" />
      </FormField>
      <ModalActions>
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <SubmitButton>{kind === "none" ? "Save" : "Test and save"}</SubmitButton>
      </ModalActions>

      {kind !== "none" && (
        <Modal open={isHelpOpen} onOpenChange={setHelpOpen} title={`How to: ${STORAGE_NAMES[kind]}`} description="Only recordings made from now on are copied, within a minute or so after the session ends.">
          <ol className="list-decimal space-y-1 pl-4">
            {HELP[kind].steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
          <pre className="rounded-md border bg-muted p-2 font-mono text-xs whitespace-pre-wrap wrap-anywhere">{HELP[kind].example}</pre>
          <p>
            <strong>A folder on this server, or of another computer mounted on it:</strong> choose SFTP, enter the network address of this server
            (not localhost) and the folder. A share that is mounted there, such as <code>/mnt/nas</code>, works the same way.
          </p>
          <ModalActions>
            <Button variant="outline" onClick={() => setHelpOpen(false)}>Close</Button>
          </ModalActions>
        </Modal>
      )}
    </Form>
  );
}
