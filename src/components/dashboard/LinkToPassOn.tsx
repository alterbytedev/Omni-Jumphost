import { Button, CopyButton, FormField, Input, ModalActions } from "@/components/ui";

/** For a new account, in the panel that made it. Shown once: the link is not kept anywhere, so nobody can ask for it later. */
export function LinkToPassOn({ link, onDone }: { link: string; onDone: () => void }) {
  return (
    <div className="space-y-4">
      <FormField id="welcome-link" label="Link to choose a password" hint="Works once, for 7 days. It is shown only now.">
        <Input id="welcome-link" readOnly value={link} onFocus={(event) => event.target.select()} />
      </FormField>
      <p className="text-muted-foreground">
        Send it only to this person: whoever opens it first chooses the password.
      </p>
      <ModalActions>
        <Button variant="outline" onClick={onDone}>
          Done
        </Button>
        <CopyButton text={link}>Copy link</CopyButton>
      </ModalActions>
    </div>
  );
}
