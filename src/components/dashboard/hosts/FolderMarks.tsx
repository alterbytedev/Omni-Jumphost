"use client";

import { toast } from "sonner";
import { Button, Checkbox, Form, FormField, Label, Modal, ModalActions, NativeSelect, NativeSelectOption, SubmitButton } from "@/components/ui";
import { FOLDER_COLORS, type FolderColor, type FolderMark } from "@/lib/host-folders";
import { markFolder } from "@/lib/server/host-actions";
import { cn } from "@/lib/utils";
import { folderMarkSchema } from "@/lib/validation/host";

/** Colors of the theme, so that they read in light and dark. */
export const FOLDER_COLOR_CLASSES: Record<FolderColor, { text: string; bg: string; border: string }> = {
  red: { text: "text-destructive", bg: "bg-destructive", border: "border-destructive" },
  orange: { text: "text-chart-2", bg: "bg-chart-2", border: "border-chart-2" },
  yellow: { text: "text-chart-4", bg: "bg-chart-4", border: "border-chart-4" },
  green: { text: "text-chart-3", bg: "bg-chart-3", border: "border-chart-3" },
  blue: { text: "text-chart-1", bg: "bg-chart-1", border: "border-chart-1" },
  purple: { text: "text-chart-5", bg: "bg-chart-5", border: "border-chart-5" },
};

const colorName = (color: string) => color.charAt(0).toUpperCase() + color.slice(1);

/** A dot in the color of a folder. Nothing without one. */
export function ColorDot({ color, className }: { color?: FolderColor; className?: string }) {
  if (!color) return null;
  return <span role="img" aria-label={`${colorName(color)} folder`} title={colorName(color)} className={cn("inline-block size-2 shrink-0 rounded-full", FOLDER_COLOR_CLASSES[color].bg, className)} />;
}

export function FolderMarkDialog({ path, mark, onClose }: { path?: string; mark?: FolderMark; onClose: () => void }) {
  return (
    <Modal open={path !== undefined} onOpenChange={(open) => { if (!open) onClose(); }} title="Color and production" description={path && `The folder ${path} and all in it.`} size="sm">
      {path !== undefined && (
        <Form
          schema={folderMarkSchema}
          action={markFolder.bind(null, path)}
          onSuccess={() => {
            toast.success("Folder saved");
            onClose();
          }}
          className="space-y-4"
        >
          <FormField name="color" label="Color" hint="Shown in the menu and above a session">
            <NativeSelect defaultValue={mark?.color ?? ""} className="w-full">
              <NativeSelectOption value="">No color</NativeSelectOption>
              {FOLDER_COLORS.map((color) => <NativeSelectOption key={color} value={color}>{colorName(color)}</NativeSelectOption>)}
            </NativeSelect>
          </FormField>
          <Label className="flex items-start gap-2">
            <Checkbox name="isProduction" defaultChecked={mark?.isProduction} />
            <span>Production. A terminal asks once more before a dangerous command.</span>
          </Label>
          <ModalActions>
            <Button variant="outline" onClick={onClose}>Cancel</Button>
            <SubmitButton>Save</SubmitButton>
          </ModalActions>
        </Form>
      )}
    </Modal>
  );
}
