/**
 * Calls every function of every service with a full database. A new function fails
 * here until it has a line below, so none is forgotten.
 */
import { globSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { getSpeedDatabase } from "./database";
import { measureBest, watchDatabase } from "./database-watch";
import { CHANGE, expectWithin, READ, type Limits } from "./limits";
import { makeReport } from "./report";

/** The kind of the tasks in fill.sql. The real ones come and go. */
vi.mock("@/config/background-tasks", () => ({
  taskKinds: { nothing: { title: "Nothing", href: "/dashboard", permission: "app:dashboard", steps: 10, input: z.any(), run: async () => {} } },
}));

// payments:start
/** The providers of payments, which are not part of what is measured. */
vi.mock("@/lib/server/payments/stripe", () => ({
  createStripeCheckout: async () => "https://pay.example",
  endStripeSubscription: async () => {},
  readStripeEvent: (body: string) => JSON.parse(body),
}));
vi.mock("@/lib/server/payments/xendit", () => ({ createXenditInvoice: async () => "https://pay.example", isXenditMessage: () => true }));
vi.mock("@/config/payments", async (original) => ({ ...(await original<object>()), providerKeysSet: () => true }));
// payments:end

/** The same for who may send messages. */
vi.mock("@/config/webhooks", () => ({
  webhooks: { other: { read: (_: Headers, id: string) => ({ id, type: "news", data: {} }), events: { news: { data: z.any(), handle: async () => {} } } } },
}));

/** Push is on, so the rows are read, but nothing leaves this computer. */
vi.mock("web-push", () => ({ sendNotification: async () => {}, WebPushError: class extends Error {} }));
Object.assign(process.env, { VAPID_PUBLIC_KEY: "public", VAPID_PRIVATE_KEY: "private", VAPID_SUBJECT: "mailto:speed@example.com" });

// Before the services are loaded: they connect to this address.
const watch = await watchDatabase(getSpeedDatabase());
process.env.DATABASE_URL = watch.url;
afterAll(() => watch.close());

type Service = Record<string, unknown>;
const services = await Promise.all(
  globSync("src/**/*.service.ts").sort().map(async (file) => ({
    name: file.replaceAll("\\", "/").split("/").pop()!.replace(".service.ts", ""),
    exports: (await import(/* @vite-ignore */ resolve(file))) as Service,
  }))
);

type Arguments = (n: number) => unknown[];
const read = (args: Arguments, limits?: Partial<Limits>) => ({ args, limits: { ...READ, ...limits } });
const change = (args: Arguments, limits?: Partial<Limits>) => ({ args, limits: { ...CHANGE, ...limits } });

/** Someone who may do everything, and what a list asks. The rows are those of fill.sql. */
const actor = { id: "u20000", superAdmin: true };
const context = { tenant: { id: "t0" }, user: { id: "u1", email: "person1@example.com" } };
const list = { skip: 0, take: 20, order: "desc" };
const { prisma } = await import("@/lib/server/prisma");
const { getCallbackToken } = await import("@/lib/server/services/background-task.service");
/** Of a row of BackgroundTask in fill.sql. */
const ownerOf = (task: number) => ({ tenantId: "t0", userId: `u${(task % 300) + 1}` });
/** A change inside the transaction of someone else. */
const inTransaction = (run: (tx: unknown) => Promise<unknown>) => prisma.$transaction((tx) => run(tx));

// payments:start
/** A message of Stripe about a payment of "t0" that waits: every twelfth row. */
const paid = (n: number) => ({ type: "checkout.session.completed", data: { object: { mode: "payment", payment_status: "paid", metadata: { reference: `t0.${12 * (n + 100)}` } } } });
const plan = { id: "pro", name: "Pro", description: "", mode: "subscription", usd: 1900, idr: 300_000 };
// payments:end
/** `n` is another number every time, for changes that work only once on a row. */
const CALLS: Record<string, ReturnType<typeof read>> = {
  "activity.logActivity": change(() => [context, "member.added", "added someone"]),
  "activity.listActivity": read(() => ["t0"]),
  "activity.exportActivity": read(() => ["t0"]),
  "activity.readLogRetention": read(() => ["t0"]),
  "activity.setLogRetention": change(() => ["t0", 90]),
  "session-log.saveRecordingPart": change((n) => [{ tenantId: "t0", userId: "u1", hostId: "h200", recordingId: "00000000-0000-4000-8000-000000000000", seq: n, events: [[0, "o", "$ "]], truncated: false }]),
  "session-log.readRecording": read(() => ["t0", "00000000-0000-4000-8000-000000000000"]),
  "session-log.logRefusal": change(() => [context, "h200", "This host does not exist"]),
  "session-log.logSessionEvent": change(() => [{ tenantId: "t0", userId: "u1", hostId: "h200", event: "connected", notes: "Database migration" }]),
  "security-log.logSecurity": change(() => ["sign-in", { email: "a@example.com" }]),
  "security-log.listSecurityEvents": read(() => []),
  "host-folder.listFolders": read(() => ["t0"]),
  "host-folder.createFolder": change((n) => [context, "", `folder ${n}`]),
  "host-folder.renameFolder": change((n) => [context, `folder ${n}`, `renamed ${n}`]),
  "host-folder.deleteFolder": change((n) => [context, `renamed ${n}`]),
  "ssh-key.listSshKeys": read(() => ["t0"]),
  "ssh-key.createSshKey": change((n) => [context, { name: `key ${n}`, source: "generate" }]),
  "ssh-key.deleteSshKey": change((n) => [context, `key ${n}`]),
  "host.listHosts": read(() => ["t0"]),
  "host.readHost": read(() => ["t0", "h200"]),
  "host.findHostName": read(() => ["t0", "h200"]),
  "host.readLogin": read(() => ["t0", "h200"]),
  "host.hasHosts": read(() => ["t0"]),
  "host.createHost": change((n) => [context, { name: `new ${n}`, protocol: "ssh", address: "10.0.0.1", username: "ops", password: "secret", oldAlgorithms: false }]),
  "host.updateHost": change((n) => [context, "h200", { name: `changed ${n}`, protocol: "ssh", address: "10.0.0.200", username: "ops", password: "secret", oldAlgorithms: false }]),
  "host.deleteHost": change((n) => [context, `h${200 * (n + 2)}`]),
  "host.importHosts": change(() => [context, []]),
  "background-task.getTaskKind": read(() => ["nothing"]),
  "background-task.startTask": change((n) => [{ tenantId: "t0", userId: `u${n + 1000}` }, "nothing", {}]),
  "background-task.listTasks": read(() => [{ tenantId: "t0", userId: "u1" }]),
  "background-task.failSilentTasks": read(() => ["u1"]),
  "background-task.pauseTask": change((n) => [ownerOf(10 * n + 1), `b${10 * n + 1}`]),
  "background-task.resumeTask": change((n) => [ownerOf(10 * n + 10), `b${10 * n + 10}`]),
  "background-task.cancelTask": change((n) => [ownerOf(10 * n + 501), `b${10 * n + 501}`]),
  "background-task.readRun": read(() => [{ id: "b901", runId: "r901" }]),
  "background-task.saveProgress": change(() => [{ id: "b901", runId: "r901" }, 6, { steps: 10 }]),
  "background-task.finishRun": change((n) => [{ id: `b${10 * n + 1001}`, runId: `r${10 * n + 1001}` }]),
  "background-task.failRun": change((n) => [{ id: `b${10 * n + 1501}`, runId: `r${10 * n + 1501}` }, "Broken"]),
  "background-task.getCallbackToken": read(() => [{ id: "b901", runId: "r901" }]),
  "background-task.receiveCallback": change(() => ["b901", getCallbackToken({ id: "b901", runId: "r901" }), { status: "running", done: 7 }]),
  "error.recordError": change((n) => [new Error(`Broken ${String.fromCharCode(97 + n)}`), { source: "server", kind: "test" }], { scans: ["ErrorEvent"] }), // Clears out; the error log never gets large.
  "error.listErrorPage": read(() => [{ ...list, sort: "lastSeenAt", search: "person1" }], { scans: ["ErrorEvent"] }),
  "error.getErrorIssue": read(() => ["e1"]),
  "error.setErrorResolved": change(() => ["e1", true]),
  "notification.notify": change(() => [["u1", "u2"], { title: "Something happened" }]),
  "notification.notifyManagers": change(() => ["t0", "u1", { title: "Something happened" }]),
  "notification.notifyAddress": change(() => ["person1@example.com", { title: "Something happened" }]),
  "notification.removeNotifications": change((n) => [`/dashboard/welcome?invite=${n}`]),
  "notification.listNotifications": read(() => ["u1"]),
  "notification.markRead": change(() => ["u1", ["n1", "n2"]]),
  "push.sendPush": read(() => [["u1", "u2"], { title: "Something happened", href: "/dashboard" }]),
  "health.isDatabaseReachable": read(() => []),
  "push.getPushPublicKey": read(() => []),
  "push.isDeviceSaved": read(() => ["u1", "s20000", { endpoint: "https://fcm.googleapis.com/fcm/send/20000", p256dh: "key", auth: "key" }]),
  "push.saveDevice": change((n) => ["u1", "s20000", { endpoint: `https://fcm.googleapis.com/fcm/send/new${n}`, p256dh: "key", auth: "key" }]),
  "push.removeDevice": change((n) => ["u1", `https://fcm.googleapis.com/fcm/send/${n}`]),
  "push.sendTest": read(() => ["u1", "https://fcm.googleapis.com/fcm/send/20000"]),
  "role.readRoleLevels": read(() => []),
  "role.saveRoleLevels": change(() => [{}]),
  "setup.isSetUp": read(() => []),
  // Once in the life of an app, so looking through everyone is fine.
  "setup.makeFirstAdmin": change(() => [], { scans: ["User"] }),
  "setup.saveAdminAccount": change(() => [], { scans: ["User"] }),
  "setup.giveTenant": change(() => []),
  "setup.skipSetup": change(() => []),
  "sso.getRefusal": read(() => [{ id: "u1", email: "person1@example.com", emailVerified: true }, false]),
  "sso.getSsoSession": read(() => ["u1"]),
  "sso.endSsoSessions": change(() => [{ sub: "u5", sid: "browser" }]),
  "tenancy.isSignupAllowed": read(() => ["new1@example.com"]),
  "tenancy.addToOnlyTenant": change(() => [], { scans: ["Tenant"] }), // Runs only when there is one tenant.
  "tenancy.joinOnlyTenant": change((n) => [{ id: `u${19_000 + n}`, email: `person${19_000 + n}@example.com` }]),
  "tenancy.switchTenancy": change(() => []),
  "tenancy.setMultiTenant": change(() => [true]),
  "tenancy.countPeopleWithoutTenant": read(() => [], { scans: ["User", "TenantMember"] }),
  "tenant.readTenantOf": read(() => ["u1"]),
  "tenant.createTenant": change((n) => [`New ${n}`, `new-admin${n}@example.com`]),
  "tenant.listTenantPage": read(() => [{ ...list, sort: "createdAt", search: "company 1" }], { scans: ["Tenant", "TenantMember"] }),
  "tenant.findTenantById": read(() => ["t0"]),
  "tenant.renameTenant": change((n) => ["t0", `Company ${n}`]),
  "tenant.deleteTenant": change((n) => [`t${1000 + n}`]),
  "tenant.getMemberEmail": read(() => ["t0", "u1"]),
  "tenant.getInviteEmail": read(() => ["t0", "i200"]),
  "tenant.listMembers": read(() => ["t0"]),
  "tenant.changeMemberRole": change((n) => ["t0", actor, `u${n + 1}`, "operator"]),
  "tenant.removeMember": change((n) => ["t0", actor, `u${n + 101}`]),
  "tenant.leaveBeforeDeletion": change(() => []),
  "tenant.addMember": change(() => []),
  "tenant.listInvites": read(() => ["t0"]),
  "tenant.listInvitesFor": read(() => ["new1@example.com"]),
  "tenant.createInvite": change((n) => ["t0", actor, `invited${n}@example.com`, "viewer"]),
  "tenant.deleteInvite": change((n) => ["t0", actor, `i${200 * (n + 2)}`]),
  "tenant.acceptInvite": change((n) => [`i${n + 1}`, { id: `u${18_000 + n}`, email: `new${n + 1}@example.com` }]),
  "tenant.declineInvite": change((n) => [`i${n + 50}`, `new${n + 50}@example.com`]),
  // Totals and a search, for super admins. The last super admin is looked for among everyone.
  "user.listUserPage": read(() => [{ ...list, sort: "createdAt", search: "person1" }], { scans: ["User"] }),
  "user.getUserOverview": read(() => [], { queries: 10, scans: ["User", "Tenant", "TenantMember"] }),
  "user.addUser": change((n) => [`added${n}@example.com`]),
  "user.findUser": read(() => ["u1"]),
  "user.setSuperAdmin": change((n) => [`u${n + 1}`, true], { scans: ["User"] }),
  "user.deleteUser": change((n) => [`u${16_000 + n}`], { scans: ["User"] }),
  "webhook.receiveMessage": change((n) => ["other", new Headers(), `new${n}`]),
  // payments:start
  "payment.savePaymentProvider": change(() => ["none"]),
  "payment.startPayment": change((n) => [{ id: `t${n + 1}` }, { email: "person1@example.com" }, plan, "/dashboard"]),
  "payment.receiveStripe": change((n) => [JSON.stringify(paid(n)), "signature"]),
  "payment.applyStripeEvent": change((n) => [paid(n + 20)]),
  "payment.cancelSubscription": change((n) => ["t0", `pay${4 * (n + 1)}`]),
  "payment.receiveXendit": change((n) => ["token", { external_id: `t0.${12 * (n + 200)}`, status: "PAID" }]),
  "payment.listPayments": read(() => ["t0"]),
  // payments:end
};

/** These take the transaction they are part of. */
const PARTS: Record<string, (run: (...args: unknown[]) => Promise<unknown>, n: number) => Promise<unknown>> = {
  // It does nothing with many tenants, so for a moment there is one.
  "tenancy.addToOnlyTenant": async (run) => {
    await prisma.siteConfig.updateMany({ data: { multiTenant: false } });
    await inTransaction((tx) => run(tx, [{ id: "u19500", email: "person19500@example.com" }]));
    await prisma.siteConfig.updateMany({ data: { multiTenant: true } });
  },
  "tenancy.switchTenancy": (run) => inTransaction((tx) => run(tx, true)),
  // There is an admin already, so it looks for one and refuses.
  "setup.makeFirstAdmin": async (run, n) => {
    await expect(run({ email: `first${n}@example.com`, password: "speed-test-only" })).rejects.toThrow("There is an admin already");
  },
  "setup.saveAdminAccount": (run, n) => inTransaction((tx) => run(tx, `person${19_700 + n}@example.com`, "hash")),
  "setup.giveTenant": (run, n) => inTransaction((tx) => run(tx, `u${19_800 + n}`, "New")),
  "setup.skipSetup": (run) => inTransaction((tx) => run(tx)),
  "tenant.addMember": (run, n) => inTransaction((tx) => run(tx, "t0", { id: `u${19_600 + n}`, email: `person${19_600 + n}@example.com` }, "viewer")),
  "tenant.leaveBeforeDeletion": (run, n) => inTransaction((tx) => run(tx, `u${n + 201}`)),
};

const functions = services.flatMap(({ name, exports }) =>
  Object.entries(exports).flatMap(([key, value]) => (typeof value === "function" ? [{ name: `${name}.${key}`, run: value as (...args: unknown[]) => Promise<unknown> }] : []))
);

// First: the changes below empty some of them.
it("fills every table", async () => {
  const tables = await prisma.$queryRaw<{ name: string }[]>`SELECT relname AS name FROM pg_stat_user_tables WHERE n_live_tup = 0`;
  expect(tables.map(({ name }) => name), "Add rows for it to tests/speed/fill.sql").toEqual([]);
});

describe("functions of the services", () => {
  const report = makeReport(["function", "steps", "queries", "slowest ms", "reads whole table"]);

  it.each(functions)("$name", async ({ name, run }) => {
    const call = CALLS[name];
    expect(call, `Add a call of ${name} to CALLS in tests/speed/functions.speed.ts`).toBeDefined();
    let n = 0;
    const found = await measureBest(watch, () => (PARTS[name] ? PARTS[name](run, n++) : run(...call.args(n++))));
    report(name, found.steps, found.queries, found.slowest, found.scans.join(" "));
    expectWithin(name, found, call.limits);
  });

  it("has no line for a function that is gone", () => {
    expect(Object.keys(CALLS).filter((name) => !functions.some((one) => one.name === name))).toEqual([]);
  });
});

