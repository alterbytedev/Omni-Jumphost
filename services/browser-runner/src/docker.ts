/** The few calls of the Docker Engine API that the runner needs, over its socket. */
import { request } from "node:http";

export class DockerError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export type Docker = <T = unknown>(method: "GET" | "POST" | "DELETE", path: string, body?: unknown) => Promise<T>;

export const docker = (socketPath = "/var/run/docker.sock"): Docker => <T>(method: string, path: string, body?: unknown) =>
  new Promise<T>((resolve, reject) => {
    const data = body === undefined ? "" : JSON.stringify(body);
    const sent = request({ socketPath, method, path, headers: { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(data) }, timeout: 60_000 }, (response) => {
      let text = "";
      response.setEncoding("utf8").on("data", (part) => { text += part; }).on("end", () => {
        const status = response.statusCode ?? 500;
        const parsed = (text && response.headers["content-type"]?.startsWith("application/json") ? JSON.parse(text) : text) as T & { message?: string };
        if (status < 400) resolve(parsed);
        else reject(new DockerError(status, parsed?.message ?? `Docker answered ${status}`));
      });
    });
    sent.on("timeout", () => sent.destroy(new Error("Docker did not answer in time")));
    sent.on("error", reject);
    sent.end(data);
  });
