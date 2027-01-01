import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HostFields } from "@/components/dashboard/hosts/HostForms";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock("@/lib/server/host-actions", () => ({
  addHost: async () => {},
  updateHost: async () => {},
  loadFolders: async () => ({ data: [] }),
  loadSshKeys: async () => ({ data: [] }),
}));

let root: Root;
let container: HTMLElement;
const names = (selector: string) => [...container.querySelectorAll(selector)].map((one) => one.textContent);
const fields = () => [...container.querySelectorAll<HTMLInputElement>("input[name], select[name], textarea[name]")].map((field) => field.name);
const choose = (protocol: string) => act(() => {
  const select = container.querySelector<HTMLSelectElement>('select[name="protocol"]')!;
  select.value = protocol;
  select.dispatchEvent(new Event("change", { bubbles: true }));
});

beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
  container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
  await act(async () => root.render(<HostFields onDone={() => {}} />));
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

describe("The form of a host", () => {
  it("has its fields in three parts, the last one closed", () => {
    expect(names("form legend, form summary")).toEqual(["Basics", "Login", "Advanced"]);
    expect(container.querySelector("details")?.open).toBe(false);
    expect(fields()).toEqual(["name", "protocol", "address", "port", "folder", "username", "askLogin", "password", "sshKeyId", "oldAlgorithms", "notes"]);
  });

  it("asks only what the protocol needs", () => {
    choose("rdp");
    expect(fields()).toEqual(["name", "protocol", "address", "port", "folder", "username", "askLogin", "password", "notes"]);
    choose("browser-private");
    expect(names("form legend, form summary")).toEqual(["Basics", "Advanced"]);
    expect(fields()).toEqual(["name", "protocol", "address", "folder", "notes"]);
  });
});
