"use client";

import { useState } from "react";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button, Callout, Checkbox, Form, FormField, Modal, ModalActions, PasswordInput, SubmitButton } from "@/components/ui";
import type { ActionResult } from "@/lib/forms";
import type { Cleanup } from "@/lib/validation/cleanup";
import { passwordConfirmSchema } from "@/lib/validation/user";

/** Which rows of the page are ticked. A row that is gone counts no more. */
export function useTicked(ids: readonly string[]) {
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  const chosen = ids.filter((id) => ticked.has(id));
  return {
    chosen,
    has: (id: string) => ticked.has(id),
    toggle: (id: string) =>
      setTicked((was) => {
        const next = new Set(was);
        if (!next.delete(id)) next.add(id);
        return next;
      }),
    toggleAll: () => setTicked(chosen.length === ids.length ? new Set() : new Set(ids)),
    clear: () => setTicked(new Set()),
  };
}

export function TickAll({ ticked, ids }: { ticked: ReturnType<typeof useTicked>; ids: readonly string[] }) {
  return <Checkbox aria-label="Tick all of this page" checked={ids.length > 0 && ticked.chosen.length === ids.length} onChange={ticked.toggleAll} />;
}

/** The line above a list: how much there is, and what can be deleted. */
export function CleanupBar<T>({ total, chosen, matching, noun, warning, action, done, onDone }: {
  total: string;
  /** Null for who may not delete. */
  chosen: string[] | null;
  /** The filter of the list. Empty: none is set. */
  matching: Record<string, string>;
  noun: string;
  warning: string;
  action: (what: Cleanup, formData: FormData) => Promise<ActionResult<T>>;
  done: (data: T) => string;
  onDone: () => void;
}) {
  const [asked, setAsked] = useState<{ what: Cleanup; title: string; text: string }>();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <p className="mr-auto text-muted-foreground tabular-nums">{total}</p>
      {chosen && (
        <>
          {chosen.length > 0 && (
            <Button variant="outline" size="sm" className="text-destructive" onClick={() => setAsked({ what: { ids: chosen }, title: "Delete the ticked ones", text: `${chosen.length} ticked ${noun} are deleted.` })}><Trash2 />Delete {chosen.length} ticked</Button>
          )}
          {Object.keys(matching).length > 0 && (
            <Button variant="outline" size="sm" className="text-destructive" onClick={() => setAsked({ what: { matching }, title: "Delete all that match", text: `All ${noun} that the filter shows are deleted, also the ones on other pages.` })}><Trash2 />Delete all that match</Button>
          )}
          <Button variant="outline" size="sm" className="text-destructive" onClick={() => setAsked({ what: { all: true }, title: "Empty all", text: `Every one of the ${noun} of this tenant is deleted.` })}><Trash2 />Empty all</Button>
        </>
      )}
      <Modal open={asked !== undefined} onOpenChange={(open) => { if (!open) setAsked(undefined); }} title={asked?.title ?? "Delete"} size="sm">
        {asked && (
          <Form
            schema={passwordConfirmSchema}
            action={async (formData) => {
              const result = await action(asked.what, formData);
              if (result?.data !== undefined) toast.success(done(result.data));
              return result;
            }}
            onSuccess={() => {
              setAsked(undefined);
              onDone();
            }}
            className="space-y-4"
          >
            <Callout variant="warning">{asked.text} {warning} This cannot be undone.</Callout>
            <FormField name="password" label="Your password">
              <PasswordInput autoFocus autoComplete="current-password" />
            </FormField>
            <ModalActions>
              <Button variant="outline" onClick={() => setAsked(undefined)}>Cancel</Button>
              <SubmitButton variant="destructive">Delete</SubmitButton>
            </ModalActions>
          </Form>
        )}
      </Modal>
    </div>
  );
}
