"use client";

import { useState } from "react";
import { Download } from "lucide-react";
import { toast } from "sonner";
import { Button, Form, FormField, Input, Modal, ModalActions, SubmitButton, Textarea } from "@/components/ui";
import { downloadCsv } from "@/lib/csv";
import { importCsvHosts } from "@/lib/server/host-actions";
import { IMPORT_COLUMNS, MOST_IMPORTED, importHostsSchema } from "@/lib/validation/host-import";

const EXAMPLE = [
  [...IMPORT_COLUMNS],
  ["Core switch", "ssh", "10.0.0.2", "", "admin", "", "Jakarta/Switches", "Asks for the password"],
  ["File server", "rdp", "10.0.0.10", "3389", "CORP\\ops", "change-me", "Jakarta", ""],
];

function ImportForm({ onClose }: { onClose: () => void }) {
  const [text, setText] = useState("");

  async function readFile(file: File | undefined) {
    if (!file) return;
    if (file.size > 200_000) toast.error("This file is too large.");
    else setText(await file.text());
  }

  return (
    <Form
      schema={importHostsSchema}
      action={importCsvHosts}
      onSuccess={() => {
        toast.success("Hosts imported");
        onClose();
      }}
      className="space-y-3"
    >
      <p className="text-muted-foreground">
        The first line names the columns: {IMPORT_COLUMNS.join(", ")}. A line without a password asks for it at each connect.
        At most {MOST_IMPORTED} hosts. A host with the same name in the same folder is left out.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Input type="file" accept=".csv,text/csv" aria-label="CSV file" className="w-auto" onChange={(event) => void readFile(event.target.files?.[0])} />
        <Button variant="outline" size="sm" onClick={() => downloadCsv("hosts-example.csv", EXAMPLE)}><Download />Example file</Button>
      </div>
      <FormField name="csv" label="Lines" hint="Passwords are saved encrypted. Delete your file after the import">
        <Textarea rows={8} className="font-mono text-xs" value={text} onChange={(event) => setText(event.target.value)} autoComplete="off" />
      </FormField>
      <ModalActions>
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <SubmitButton>Import</SubmitButton>
      </ModalActions>
    </Form>
  );
}

export function ImportCsvDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Modal open={open} onOpenChange={(next) => { if (!next) onClose(); }} title="Import hosts from CSV" size="lg">
      {open && <ImportForm onClose={onClose} />}
    </Modal>
  );
}
