/**
 * Which step of a connection failed, from the reason that the gateway gave. The phrases are those of
 * services/gateway/src, and tests/unit/diagnosis.test.ts looks for each of them there.
 */

export const STEPS = ["name", "port", "identity", "login"] as const;
export type Step = (typeof STEPS)[number];

export const PHRASES: Record<Step, readonly string[]> = {
  name: ["was not found in DNS", "could not be found", "leads to the jump host itself"],
  port: ["is closed.", "does not answer on port", "The connection to the host failed", "could not be reached", "did not answer in time"],
  identity: ["changed, so the connection is refused", "does not finish the SSH handshake", "does not speak RDP", "offers no TLS and no NLA", "The TLS handshake with the host failed", "No common"],
  login: ["did not accept the username", "does not accept a private key", "does not accept a password", "may not sign in"],
};

const LABELS: Record<Step, string> = { name: "Name found", port: "Port open", identity: "Host identity", login: "Sign-in" };

const HINTS: Record<Step, string> = {
  name: "Check the address under Edit host, or the DNS of your network.",
  port: "Check that the host is on, that the port is right, and that no firewall blocks the jump host.",
  identity: "Check that the port is for this protocol. A changed key can be trusted by an admin under Edit host.",
  login: "Check the username and the password or key under Edit host. The account on the host may be locked.",
};

export interface StepView {
  label: string;
  result: "passed" | "now" | "failed" | "not tried";
}

/** The steps of an SSH connect while it runs: the gateway says after each that it is done. */
export function progress(done: Step | undefined): StepView[] {
  const at = done ? STEPS.indexOf(done) + 1 : 0;
  return STEPS.map((step, index) => ({ label: LABELS[step], result: index < at ? "passed" : index === at ? "now" : "not tried" }));
}

export interface Diagnosis {
  steps: StepView[];
  hint: string;
}

/** Null when the reason is not about reaching the host, such as a session that someone ended. */
export function diagnose(reason: string, type: string): Diagnosis | null {
  const failed = STEPS.find((step) => PHRASES[step].some((phrase) => reason.includes(phrase)));
  // Telnet shows no identity, and signs in on the screen. A browser is not a host.
  const tried: readonly Step[] = type === "telnet" ? ["name", "port"] : type === "ssh" || type === "rdp" ? STEPS : [];
  if (!failed || !tried.includes(failed)) return null;
  const at = tried.indexOf(failed);
  return {
    steps: tried.map((step, index) => ({ label: LABELS[step], result: index < at ? "passed" : index === at ? "failed" : "not tried" })),
    hint: HINTS[failed],
  };
}
