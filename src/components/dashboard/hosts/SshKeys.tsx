"use client";

import { useState } from "react";
import { CircleHelp, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button, CodeBlock, ConfirmDialog, CopyButton, FileDrop, Form, FormField, InlineCode, Input, Modal, ModalActions, NativeSelect, NativeSelectOption, PasswordInput, SegmentedControl, SubmitButton, Textarea } from "@/components/ui";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { addSshKey, deleteSshKey } from "@/lib/server/host-actions";
import type { SshKeyInfo } from "@/lib/types";
import { sshKeySchema } from "@/lib/validation/host";

/** Adds the key once, and sets the rights that sshd wants. The public key has plain characters only, see ssh-key.ts. */
const installScript = (publicKey: string) => `mkdir -p ~/.ssh && chmod 700 ~/.ssh
touch ~/.ssh/authorized_keys && chmod 600 ~/.ssh/authorized_keys
KEY='${publicKey}'
grep -qxF "$KEY" ~/.ssh/authorized_keys || printf '\\n%s\\n' "$KEY" >> ~/.ssh/authorized_keys`;

/** A question mark beside "Copy public key": where the key goes, with a script that puts it there. */
export function PublicKeyHelp({ publicKey }: { publicKey: string }) {
  const [isOpen, setIsOpen] = useState(false);
  const script = installScript(publicKey);
  return (
    <>
      <Button variant="ghost" size="icon-xs" aria-label="How to put the public key on a server" title="How to put it on a server" onClick={() => setIsOpen(true)}><CircleHelp /></Button>
      <Modal open={isOpen} onOpenChange={setIsOpen} title="Put the public key on the server" size="lg">
        <ol className="list-decimal space-y-1 pl-5">
          <li>Sign in to the server as the <strong>same user</strong> as the username of the host.</li>
          <li>The key goes into the file <InlineCode>~/.ssh/authorized_keys</InlineCode>, one key on each line.</li>
          <li>Copy the script below, paste it in the terminal of the server and press Enter. No editor is needed.</li>
        </ol>
        <CodeBlock title="Linux, macOS, BSD">{script}</CodeBlock>
        <p className="text-muted-foreground">Rather by hand? Open the file with <InlineCode>nano ~/.ssh/authorized_keys</InlineCode>, paste the public key on a new line, then save with Ctrl+O, Enter and Ctrl+X. Switches and routers have commands of their own for this.</p>
        <ModalActions>
          <Button variant="outline" onClick={() => setIsOpen(false)}>Close</Button>
          <CopyButton variant="outline" text={publicKey}>Copy public key</CopyButton>
          <CopyButton text={script}>Copy script</CopyButton>
        </ModalActions>
      </Modal>
    </>
  );
}

/** Makes a key or takes one, and then shows its public key. */
function NewKeyForm({ onSaved, onClose }: { onSaved?: (id: string) => void; onClose: () => void }) {
  const [source, setSource] = useState<"generate" | "import">("generate");
  const [privateKey, setPrivateKey] = useState("");
  const [made, setMade] = useState<string>();

  async function readFile([file]: File[]) {
    if (!file) return;
    // A key is a few thousand characters: a larger file is something else.
    if (file.size > 16_000) toast.error("This file is too large for a private key.");
    else setPrivateKey(await file.text());
  }

  if (made !== undefined) {
    return (
      <div className="space-y-3">
        <p>Put this public key on the server, as a line of <code>~/.ssh/authorized_keys</code>.</p>
        <Textarea readOnly rows={4} aria-label="Public key" className="font-mono text-xs break-all" value={made} />
        <ModalActions>
          <PublicKeyHelp publicKey={made} />
          <CopyButton variant="outline" text={made}>Copy public key</CopyButton>
          <Button onClick={onClose}>Done</Button>
        </ModalActions>
      </div>
    );
  }
  return (
    <Form
      schema={sshKeySchema}
      action={async (form) => {
        const result = await addSshKey(form);
        if (result?.data) {
          setMade(result.data.publicKey);
          onSaved?.(result.data.id);
        }
        return result;
      }}
      className="space-y-4"
    >
      <SegmentedControl label="Where the key comes from" value={source} onValueChange={setSource} options={[{ value: "generate", label: "Generate new" }, { value: "import", label: "Use my own" }]} />
      <input type="hidden" name="source" value={source} />
      <FormField name="name" label="Name">
        <Input autoFocus autoComplete="off" placeholder="e.g. Jump host, NOC" />
      </FormField>
      {source === "generate" ? (
        <FormField name="type" label="Type">
          <NativeSelect defaultValue="ed25519" className="w-full">
            <NativeSelectOption value="ed25519">Ed25519 (recommended)</NativeSelectOption>
            <NativeSelectOption value="rsa">RSA 3072, for old devices</NativeSelectOption>
          </NativeSelect>
        </FormField>
      ) : (
        <>
          <FileDrop id="ssh-key-file" hint="The private key file, such as id_ed25519" onFiles={(files) => void readFile(files)} />
          <FormField name="privateKey" label="Private key" hint="Or paste it here. OpenSSH or PEM">
            <Textarea rows={5} value={privateKey} onChange={(event) => setPrivateKey(event.target.value)} className="font-mono text-xs" spellCheck={false} autoComplete="off" placeholder="-----BEGIN OPENSSH PRIVATE KEY-----" />
          </FormField>
          <FormField name="passphrase" label="Key passphrase" hint="Only for a key that has one">
            <PasswordInput autoComplete="new-password" />
          </FormField>
        </>
      )}
      <ModalActions>
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <SubmitButton>{source === "generate" ? "Generate key" : "Save key"}</SubmitButton>
      </ModalActions>
    </Form>
  );
}

export function NewKeyDialog({ open, onClose, onSaved }: { open: boolean; onClose: () => void; onSaved?: (id: string) => void }) {
  return (
    <Modal open={open} onOpenChange={(next) => { if (!next) onClose(); }} title="New SSH key">
      {open && <NewKeyForm onSaved={onSaved} onClose={onClose} />}
    </Modal>
  );
}

/** All saved keys: copy a public key, make one, delete one that no host uses. */
export function SshKeyList({ keys }: { keys: SshKeyInfo[] }) {
  const [isAdding, setIsAdding] = useState(false);
  const [remove, setRemove] = useState<SshKeyInfo>();
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <p className="min-w-0 flex-1 basis-64 text-muted-foreground">A saved key signs in to every host that chooses it. The private key never leaves the server.</p>
        <Button onClick={() => setIsAdding(true)}><Plus />New key</Button>
      </div>
      {keys.length === 0 ? (
        <p className="rounded-md border border-dashed border-border p-6 text-center text-muted-foreground">No keys yet. Make one, or bring your own.</p>
      ) : (
        <Table stacked>
          <TableHeader>
            <TableRow>
              <TableHead className="w-full">Name</TableHead>
              <TableHead>Type</TableHead>
              <TableHead>Used by</TableHead>
              <TableHead><span className="sr-only">Actions</span></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {keys.map((key) => (
              <TableRow key={key.id}>
                <TableCell label="Name" className="font-medium wrap-anywhere">{key.name}</TableCell>
                <TableCell label="Type" className="whitespace-nowrap text-muted-foreground">{key.publicKey.split(" ")[0]}</TableCell>
                <TableCell label="Used by" className="whitespace-nowrap text-muted-foreground">{key.hosts === 1 ? "1 host" : `${key.hosts} hosts`}</TableCell>
                <TableCell label="Actions">
                  <div className="flex items-center justify-end gap-1">
                    <CopyButton variant="outline" size="xs" text={key.publicKey}>Copy public key</CopyButton>
                    <PublicKeyHelp publicKey={key.publicKey} />
                    <Button variant="ghost" size="icon-xs" className="text-destructive" aria-label={`Delete the key ${key.name}`} title={key.hosts ? "A host uses it" : "Delete"} disabled={key.hosts > 0} onClick={() => setRemove(key)}><Trash2 /></Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      <NewKeyDialog open={isAdding} onClose={() => setIsAdding(false)} />
      <ConfirmDialog
        open={remove !== undefined}
        onOpenChange={(next) => { if (!next) setRemove(undefined); }}
        title="Delete SSH key"
        description={`Delete the key ${remove?.name ?? ""}? Its private key is gone then. This cannot be undone.`}
        confirmLabel="Delete"
        variant="destructive"
        onConfirm={async () => {
          if (!remove) return;
          const result = await deleteSshKey(remove.id);
          if (!result?.error) toast.success("Key deleted");
          return result;
        }}
      />
    </div>
  );
}
