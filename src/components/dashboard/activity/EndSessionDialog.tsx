"use client";

import { toast } from "sonner";
import { Button, Form, FormField, Input, Modal, ModalActions, SubmitButton } from "@/components/ui";
import { endSession } from "@/lib/server/session-actions";
import type { RunningSession } from "@/lib/types";
import { endSessionSchema } from "@/lib/validation/session";

/** Asks why, and ends the running session of someone. */
export function EndSessionDialog({ session, onClose }: { session: RunningSession | null; onClose: () => void }) {
  return (
    <Modal open={Boolean(session)} onOpenChange={(open) => !open && onClose()} title="End session" description={session && `${session.who} on ${session.host}. The connection closes at once.`}>
      {session && (
        <Form
          key={session.id}
          schema={endSessionSchema}
          action={endSession.bind(null, session.id)}
          onSuccess={() => {
            toast.success("Session ended");
            onClose();
          }}
          className="space-y-4"
        >
          <FormField name="reason" label="Reason" hint="Optional. It goes into the activity log">
            <Input maxLength={200} />
          </FormField>
          <ModalActions>
            <Button variant="outline" onClick={onClose}>Cancel</Button>
            <SubmitButton variant="destructive">End session</SubmitButton>
          </ModalActions>
        </Form>
      )}
    </Modal>
  );
}
