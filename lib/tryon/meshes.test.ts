import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { TYPES } from "../model";
import { MESH_IDS, meshFor, type MeshManifest } from "./meshes";

const MODELS = join(__dirname, "../../public/models");
const manifest = (): MeshManifest => JSON.parse(readFileSync(join(MODELS, "manifest.json"), "utf8"));
const glbs = () => readdirSync(MODELS).filter((f) => f.endsWith(".glb"));

describe("meshFor", () => {
  it("maps every type to a mesh, except tie and bag", () => {
    for (const t of TYPES) {
      const m = meshFor(t.value);
      if (t.value === "tie" || t.value === "bag") expect(m, t.value).toBeNull();
      else expect(MESH_IDS, t.value).toContain(m);
    }
  });
  it("applies the spec §11a overrides", () => {
    expect(meshFor("dress")).toBe("dress");
    expect(meshFor("jumpsuit")).toBe("dress");
    expect(meshFor("skirt")).toBe("skirt");
    expect(meshFor("leggings")).toBe("jeans");
    expect(meshFor("cardigan")).toBe("jacket");
    expect(meshFor("polo")).toBe("tee");
  });
  it("gives null for an unknown type", () => {
    expect(meshFor("spacesuit")).toBeNull();
  });
});

describe("public/models", () => {
  it("lists both bodies, and every listed file exists", () => {
    const m = manifest();
    for (const body of ["male", "female"] as const) {
      const b = m.bodies[body];
      expect(b.heightM).toBeGreaterThan(1.4);
      expect(b.heightM).toBeLessThan(2.1);
      expect(existsSync(join(MODELS, b.file)), b.file).toBe(true);
    }
  });
  it("has at least one body file for every MeshId, and each exists", () => {
    const m = manifest();
    for (const id of MESH_IDS) {
      const entry = m.meshes[id];
      expect(entry, id).toBeDefined();
      const files = [entry.male, entry.female].filter((f): f is string => !!f);
      expect(files.length, id).toBeGreaterThan(0);
      for (const f of files) expect(existsSync(join(MODELS, f)), f).toBe(true);
      expect(entry.frontPanel.w).toBeGreaterThan(0);
      expect(entry.frontPanel.h).toBeGreaterThan(0);
    }
  });
  it("keeps all GLBs within 6 MB", () => {
    const total = glbs().reduce((n, f) => n + statSync(join(MODELS, f)).size, 0);
    expect(total).toBeLessThanOrEqual(6 * 1024 * 1024);
  });
  it("names every GLB in LICENSES.md", () => {
    const licences = readFileSync(join(MODELS, "LICENSES.md"), "utf8");
    expect(glbs().length).toBeGreaterThan(0);
    for (const f of glbs()) expect(licences, f).toContain(f);
  });
});
