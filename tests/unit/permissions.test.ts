import { describe, expect, it } from "vitest";
import { assignableRoles, can, canManageUser, type Action } from "@/lib/permissions";

const root = { id: "r", role: "ROOT" } as const;
const owner = { id: "o", role: "OWNER" } as const;
const worker = { id: "w", role: "WORKER" } as const;

describe("can", () => {
  it("refuse tout sans utilisateur", () => {
    expect(can(null, "dashboard.view")).toBe(false);
  });

  it("worker : maquettes et devis uniquement", () => {
    const allowed: Action[] = ["mockup.view", "mockup.update", "mockup.download", "quote.view", "quote.update", "dashboard.view"];
    const denied: Action[] = [
      "product.write",
      "pricing.write",
      "watermark.write",
      "settings.write",
      "user.write",
      "user.view",
      "audit.view",
      "category.write",
    ];
    for (const a of allowed) expect(can(worker, a), a).toBe(true);
    for (const a of denied) expect(can(worker, a), a).toBe(false);
  });

  it("owner et root : tout", () => {
    expect(can(owner, "product.write")).toBe(true);
    expect(can(owner, "user.write")).toBe(true);
    expect(can(root, "audit.view")).toBe(true);
  });
});

describe("canManageUser", () => {
  it("un owner ne gère jamais un compte root et n'attribue pas le rôle root", () => {
    expect(canManageUser(owner, { id: "x", role: "ROOT" })).toBe(false);
    expect(canManageUser(owner, { id: "x", role: "WORKER" }, "ROOT")).toBe(false);
    expect(canManageUser(owner, { id: "x", role: "WORKER" }, "OWNER")).toBe(true);
  });
  it("root gère tout le monde", () => {
    expect(canManageUser(root, { id: "x", role: "ROOT" }, "OWNER")).toBe(true);
  });
  it("personne ne change son propre rôle", () => {
    expect(canManageUser(root, { id: "r", role: "ROOT" }, "WORKER")).toBe(false);
  });
  it("un worker ne gère aucun compte", () => {
    expect(canManageUser(worker, { id: "x", role: "WORKER" })).toBe(false);
    expect(assignableRoles(worker)).toEqual([]);
  });
  it("rôles attribuables", () => {
    expect(assignableRoles(owner)).toEqual(["OWNER", "WORKER"]);
    expect(assignableRoles(root)).toEqual(["ROOT", "OWNER", "WORKER"]);
  });
});
