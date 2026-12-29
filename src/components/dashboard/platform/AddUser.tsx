"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { RoleChoices } from "@/components/dashboard/tenant/RoleChoices";
import { useTenantWords } from "@/components/providers/tenant-words-provider";
import {
  Button,
  Choice,
  Combobox,
  CopyButton,
  Form,
  FormField,
  Input,
  ModalActions,
  SidePanel,
  SubmitButton,
  type ComboboxOption,
} from "@/components/ui";
import { useRefreshList, useServerTable } from "@/hooks";
import { getRolesBelow } from "@/lib/rbac";
import { addUser } from "@/lib/server/platform-actions";
import type { FromApi, TenantRow } from "@/lib/types";
import { addUserSchema } from "@/lib/validation/user";
import { TENANTS } from "./TenantTable";
import { USERS } from "./users";

/** Which tenant they start in, and as what. There can be thousands, so the server searches. */
function TenantAndRole() {
  const list = useServerTable<FromApi<TenantRow>>(TENANTS, { sort: { key: "name", descending: false } });
  const [chosen, setChosen] = useState<ComboboxOption>();
  const found = list.visibleRows.map(({ id, name }) => ({ value: id, label: name }));
  const options = chosen && !found.some(({ value }) => value === chosen.value) ? [chosen, ...found] : found;

  return (
    <>
      <FormField name="tenantId" label="Tenant" hint="Leave empty for someone without a tenant, such as a super admin">
        <Combobox
          options={options}
          value={chosen?.value ?? null}
          onValueChange={(value) => setChosen(options.find((option) => option.value === value))}
          onSearch={list.search}
          placeholder="Search a tenant"
          emptyMessage={list.error ? "The tenants could not be loaded." : list.isLoading ? "Loading…" : "No tenant found."}
        />
      </FormField>
      {chosen && <RoleChoices roles={getRolesBelow("super-admin")} defaultValue="viewer" />}
    </>
  );
}

/** Shown once: the link is not kept anywhere, so nobody can ask for it later. */
function LinkToPassOn({ link, onDone }: { link: string; onDone: () => void }) {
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

/** "Add user" button and the panel with its form. */
export function AddUser() {
  const [open, setOpen] = useState(false);
  const [added, setAdded] = useState<{ email: string; link: string }>();
  const { multiTenant } = useTenantWords();
  const refresh = useRefreshList(USERS);

  function finish() {
    setOpen(false);
    setAdded(undefined);
  }

  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <Plus />
        Add user
      </Button>
      <SidePanel
        open={open}
        // Closed by accident? The link is still there when it opens again, until "Done".
        onOpenChange={setOpen}
        title={added ? "User added" : "Add user"}
        description={added ? added.email : "They choose their own password, with a link."}
      >
        {added ? (
          <LinkToPassOn link={added.link} onDone={finish} />
        ) : (
          <Form
            // Opens empty every time.
            key={String(open)}
            schema={addUserSchema}
            action={async (formData) => {
              const result = await addUser(formData);
              if (result?.data) setAdded(result.data);
              return result;
            }}
            onSuccess={({ verified }) => {
              toast.success("User added");
              void refresh();
              // Otherwise the link is still to be copied.
              if (!verified) setOpen(false);
            }}
            className="space-y-4"
          >
            <FormField name="email" label="Email">
              <Input type="email" placeholder="name@company.com" />
            </FormField>
            {multiTenant && <TenantAndRole />}
            <Choice
              type="checkbox"
              name="verified"
              label="Set as verified"
              description="Active at once, without an email. You get the link and pass it on yourself. Only when you know that the address is theirs."
            />
            <ModalActions>
              <Button variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <SubmitButton>Add user</SubmitButton>
            </ModalActions>
          </Form>
        )}
      </SidePanel>
    </>
  );
}
