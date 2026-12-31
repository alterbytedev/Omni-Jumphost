"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { SettingsRow, SettingsSection } from "@/components/layout/SettingsSection";
import { Switch } from "@/components/ui";
import { setRecording } from "@/lib/server/settings-actions";
import type { RecordingKind, RecordingSettings as Settings } from "@/lib/validation/recording";

const ROWS: { kind: RecordingKind; title: string; description: string }[] = [
  { kind: "terminal", title: "SSH and Telnet", description: "What the screen showed and what was typed. Passwords are left out." },
  { kind: "rdp", title: "RDP", description: "The screen, as a film. Takes much more disk space." },
  { kind: "browser", title: "Browsers", description: "The screen, so also the pages that were visited. Takes much more disk space." },
];

export function RecordingSettings({ settings }: { settings: Settings }) {
  const [isSaving, startSaving] = useTransition();
  const change = (kind: RecordingKind, title: string, isOn: boolean) =>
    startSaving(async () => {
      const result = await setRecording({ kind, isOn });
      if (result?.error) toast.error(result.error);
      else toast.success(`Recording of ${title} is ${isOn ? "on" : "off"}`);
    });

  return (
    <SettingsSection title="Session recording" description="Which sessions are recorded, for the audit log. A change counts from the next connect.">
      {ROWS.map(({ kind, title, description }) => (
        <SettingsRow key={kind} title={title} description={description}>
          <Switch aria-label={`Record ${title}`} checked={settings[kind]} disabled={isSaving} onCheckedChange={(isOn) => change(kind, title, isOn)} />
        </SettingsRow>
      ))}
    </SettingsSection>
  );
}
