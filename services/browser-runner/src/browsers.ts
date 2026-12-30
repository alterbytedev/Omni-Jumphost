/**
 * Starts, lists and removes browsers. One browser is a network, a gate (the way out) and a Chromium that stands only on
 * that network. All about it is in the labels of its containers, so a restart of the runner loses nothing.
 */
import { randomBytes } from "node:crypto";
import { DockerError, type Docker } from "./docker.ts";

export type Mode = "public" | "private";
export type NewBrowser = { tenantId: string; hostId: string; mode: Mode; startedBy: string; startUrl: string; width: number; height: number };
export type BrowserInfo = { id: string; hostId: string; mode: Mode; startedBy: string };
export type Screen = { id: string; vncHost: string; vncPort: number; password: string };

export type Settings = {
  /** The network of guacd and the gates, and the one that leads out. They name this install too. */
  vncNetwork: string;
  browseNetwork: string;
  browserImage: string;
  gateImage: string;
  seccomp: string;
  limit: number;
  readyMs?: number;
};

export class Refused extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

type Listed = { Labels: Record<string, string>; State: string };
type Inspected = { State: { Running: boolean; Health?: { Status: string } } };

const LABEL = "jumphost.browser";
const GB = 1024 ** 3;

export function browsers(call: Docker, settings: Settings) {
  const project = settings.vncNetwork;
  /** One start at a time: else two people would each get the public browser, or pass the limit. */
  let queue: Promise<unknown> = Promise.resolve();
  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const next = queue.then(work, work);
    queue = next.catch(() => {});
    return next;
  };

  /** The browser containers of this install. */
  async function all(): Promise<Listed[]> {
    const filters = encodeURIComponent(JSON.stringify({ label: [`${LABEL}.project=${project}`, `${LABEL}.role=browser`] }));
    return call<Listed[]>("GET", `/containers/json?all=true&filters=${filters}`);
  }

  const info = ({ Labels }: Listed): BrowserInfo => ({
    id: Labels[`${LABEL}.id`] ?? "", hostId: Labels[`${LABEL}.host`] ?? "", mode: Labels[`${LABEL}.mode`] as Mode, startedBy: Labels[`${LABEL}.by`] ?? "",
  });

  const screenOf = (id: string, password: string): Screen => ({ id, vncHost: `vnc-${id}`, vncPort: 5900, password });

  /** What is not there is removed already. */
  const gone = (error: unknown): void => { if (!(error instanceof DockerError && error.status === 404)) throw error; };

  /** On their way out. Not listed any more: who looks at one is told that it is gone the moment its screen drops. */
  const removing = new Set<string>();

  async function destroy(id: string): Promise<void> {
    removing.add(id);
    try {
      await call("DELETE", `/containers/jh-${id}-browser?force=true&v=true`).catch(gone);
      await call("DELETE", `/containers/jh-${id}-gate?force=true&v=true`).catch(gone);
      await call("DELETE", `/networks/jh-${id}`).catch(gone);
    } finally {
      removing.delete(id);
    }
  }

  async function ready(name: string): Promise<void> {
    const until = Date.now() + (settings.readyMs ?? 30_000);
    for (;;) {
      const { State } = await call<Inspected>("GET", `/containers/${name}/json`);
      if (!State.Running) throw new Refused(502, "The browser stopped while it started.");
      if (!State.Health || State.Health.Status === "healthy") return;
      if (Date.now() > until) throw new Refused(502, "The browser did not start in time.");
      await new Promise((done) => setTimeout(done, 250));
    }
  }

  /** The networks of Docker are part of the jump host: no browser may reach one, except through the way out. */
  async function barredSubnets(): Promise<string> {
    const networks = await call<{ Name: string; IPAM: { Config?: { Subnet?: string }[] | null } }[]>("GET", "/networks");
    return networks.filter(({ Name }) => Name !== settings.browseNetwork)
      .flatMap(({ IPAM }) => (IPAM.Config ?? []).flatMap(({ Subnet }) => (Subnet?.includes(".") ? [Subnet] : []))).join(",");
  }

  /**
   * Healthy when the screen listens (port 5900 is 170C). Never by connecting: the VNC server bans an address that
   * connects and does not sign in, and that is the address every viewer comes from.
   */
  const check = { Test: ["CMD-SHELL", "grep -q ':170C [0-9A-F]*:0000 0A' /proc/net/tcp /proc/net/tcp6"], Interval: 30e9, StartPeriod: 30e9, StartInterval: 25e7, Retries: 3 };

  async function create(wanted: NewBrowser): Promise<Screen> {
    const existing = await all();
    if (wanted.mode === "public") {
      const running = existing.find(({ Labels }) => Labels[`${LABEL}.mode`] === "public" && Labels[`${LABEL}.tenant`] === wanted.tenantId && Labels[`${LABEL}.host`] === wanted.hostId);
      if (running) {
        const { id } = info(running);
        if (running.State !== "running") {
          await call("POST", `/containers/jh-${id}-gate/start`).catch((error: unknown) => { if (!(error instanceof DockerError && error.status === 304)) throw error; });
          await call("POST", `/containers/jh-${id}-browser/start`);
        }
        await ready(`jh-${id}-gate`);
        await ready(`jh-${id}-browser`);
        return screenOf(id, running.Labels[`${LABEL}.password`] ?? "");
      }
    }
    if (existing.length >= settings.limit) throw new Refused(409, `${settings.limit} browsers run already. Close one first.`);

    const id = randomBytes(6).toString("hex");
    // A VNC password has 8 characters at most.
    const password = randomBytes(6).toString("base64url");
    const network = `jh-${id}`;
    const labels = (role: string) => ({
      [`${LABEL}.project`]: project, [`${LABEL}.role`]: role, [`${LABEL}.id`]: id, [`${LABEL}.tenant`]: wanted.tenantId,
      [`${LABEL}.host`]: wanted.hostId, [`${LABEL}.mode`]: wanted.mode, [`${LABEL}.by`]: wanted.startedBy,
      ...(role === "browser" && { [`${LABEL}.password`]: password }),
    });
    const hardening = (memory: number) => ({
      CapDrop: ["ALL"], Memory: memory, MemorySwap: memory, PidsLimit: 512, Init: true,
      RestartPolicy: { Name: wanted.mode === "public" ? "unless-stopped" : "no" },
      LogConfig: { Type: "json-file", Config: { "max-size": "5m", "max-file": "1" } },
    });
    try {
      const barred = await barredSubnets();
      await call("POST", "/networks/create", { Name: network, Driver: "bridge", Internal: true, Labels: labels("network") });
      const host = hardening(GB / 4);
      await call("POST", `/containers/create?name=${network}-gate`, {
        Image: settings.gateImage, User: "node", Cmd: ["node", "gate.mjs"], Labels: labels("gate"),
        Env: [`VNC_NAME=vnc-${id}`, `BARRED_SUBNETS=${barred}`],
        Healthcheck: check,
        HostConfig: { ...host, SecurityOpt: ["no-new-privileges:true"], NetworkMode: settings.browseNetwork, ReadonlyRootfs: true },
      });
      await call("POST", `/networks/${network}/connect`, { Container: `${network}-gate`, EndpointConfig: { Aliases: ["gate"] } });
      await call("POST", `/networks/${settings.vncNetwork}/connect`, { Container: `${network}-gate`, EndpointConfig: { Aliases: [`vnc-${id}`] } });
      await call("POST", `/containers/create?name=${network}-browser`, {
        Image: settings.browserImage, Labels: labels("browser"),
        Env: [`VNC_PASSWORD=${password}`, `SCREEN=${wanted.width}x${wanted.height}`, "PROXY=http://gate:3128", `START_URL=${wanted.startUrl}`],
        Healthcheck: check,
        HostConfig: {
          ...hardening(GB), ShmSize: GB / 4, NetworkMode: network,
          SecurityOpt: ["no-new-privileges:true", `seccomp=${settings.seccomp}`],
        },
        NetworkingConfig: { EndpointsConfig: { [network]: { Aliases: ["browser"] } } },
      });
      await call("POST", `/containers/${network}-gate/start`);
      await call("POST", `/containers/${network}-browser/start`);
      await ready(`${network}-gate`);
      await ready(`${network}-browser`);
    } catch (error) {
      await destroy(id).catch(() => {});
      throw error;
    }
    return screenOf(id, password);
  }

  return {
    start: (wanted: NewBrowser) => inTurn(() => create(wanted)),
    list: async (tenantId: string): Promise<BrowserInfo[]> => (await all()).filter(({ Labels }) => Labels[`${LABEL}.tenant`] === tenantId).map(info).filter(({ id }) => !removing.has(id)),
    /** False when the tenant has no such browser. */
    remove: (tenantId: string, id: string) => inTurn(async () => {
      const found = (await all()).some(({ Labels }) => Labels[`${LABEL}.id`] === id && Labels[`${LABEL}.tenant`] === tenantId);
      if (found) await destroy(id);
      return found;
    }),
    /** A private browser without its gateway session belongs to nobody. */
    removePrivate: () => inTurn(async () => {
      const found = (await all()).map(info).filter(({ mode }) => mode === "private");
      for (const { id } of found) await destroy(id);
      return found.length;
    }),
  };
}
