"use client";

import { useState } from "react";
import { Pencil, Plus, Trash2, Users } from "lucide-react";
import { toast } from "sonner";
import { Button, Choice, ConfirmDialog, DataTable, EmptyState, Form, FormField, Input, ModalActions, SidePanel, SubmitButton, type DataTableColumn } from "@/components/ui";
import { createGroup, deleteGroup, updateGroup } from "@/lib/server/grant-actions";
import type { GroupRow } from "@/lib/types";
import { groupSchema } from "@/lib/validation/grant";

type Person = { id: string; name: string; email: string };

function GroupForm({ group, people, onDone }: { group?: GroupRow; people: Person[]; onDone: () => void }) {
  return (
    <Form
      schema={groupSchema}
      action={group ? updateGroup.bind(null, group.id) : createGroup}
      onSuccess={() => {
        toast.success(group ? "Group saved" : "Group added");
        onDone();
      }}
      className="space-y-4"
    >
      <FormField name="name" label="Name" hint="Such as NOC or Security">
        <Input defaultValue={group?.name} />
      </FormField>
      <fieldset className="space-y-1.5">
        <legend className="mb-1.5 text-sm font-medium">Members</legend>
        {people.map(({ id, name, email }) => (
          <Choice key={id} type="checkbox" name="memberIds" value={id} label={name} description={email} defaultChecked={group?.memberIds.includes(id)} />
        ))}
      </fieldset>
      <ModalActions>
        <Button variant="outline" onClick={onDone}>Cancel</Button>
        <SubmitButton>{group ? "Save" : "Add group"}</SubmitButton>
      </ModalActions>
    </Form>
  );
}

const columns: DataTableColumn<GroupRow>[] = [
  { key: "name", header: "Name", mobile: "title", sortValue: ({ name }) => name, cell: ({ name }) => <span className="font-medium">{name}</span> },
  { key: "members", header: "Members", mobile: "subtitle", className: "w-full", cell: ({ memberNames }) => memberNames.join(", ") || "Nobody yet" },
];

export function GroupList({ groups, people }: { groups: GroupRow[]; people: Person[] }) {
  /** The group in the panel, or "new". */
  const [change, setChange] = useState<GroupRow | "new">();
  const [remove, setRemove] = useState<GroupRow>();
  const add = <Button onClick={() => setChange("new")}><Plus />Add group</Button>;

  return (
    <>
      {groups.length === 0 ? (
        <EmptyState icon={Users} title="No groups" description="Make one to give several people the same hosts at once." action={add} />
      ) : (
        <div className="space-y-3">
          <div className="flex justify-end">{add}</div>
          <DataTable
            columns={columns}
            data={groups}
            getRowId={({ id }) => id}
            searchText={({ name, memberNames }) => `${name} ${memberNames.join(" ")}`}
            searchPlaceholder="Search name or member"
            pageSize={50}
            actions={(group) => (
              <>
                <Button variant="ghost" size="icon-xs" aria-label={`Edit ${group.name}`} title="Edit" onClick={() => setChange(group)}><Pencil /></Button>
                <Button variant="ghost" size="icon-xs" className="text-destructive" aria-label={`Delete ${group.name}`} title="Delete" onClick={() => setRemove(group)}><Trash2 /></Button>
              </>
            )}
          />
        </div>
      )}
      <SidePanel open={change !== undefined} onOpenChange={(open) => { if (!open) setChange(undefined); }} title={change === "new" || !change ? "Add group" : `Edit ${change.name}`}>
        {change && <GroupForm key={change === "new" ? "new" : change.id} group={change === "new" ? undefined : change} people={people} onDone={() => setChange(undefined)} />}
      </SidePanel>
      <ConfirmDialog
        open={remove !== undefined}
        onOpenChange={(open) => { if (!open) setRemove(undefined); }}
        title="Delete group"
        description={`Delete ${remove?.name ?? ""}? Its members lose the access that it gave.`}
        confirmLabel="Delete"
        variant="destructive"
        onConfirm={async () => {
          if (!remove) return;
          const result = await deleteGroup(remove.id);
          if (!result?.error) toast.success("Group deleted");
          return result;
        }}
      />
    </>
  );
}
