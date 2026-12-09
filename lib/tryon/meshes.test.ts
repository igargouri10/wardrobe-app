import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { MeshoptDecoder } from "meshoptimizer";
import { describe, expect, it } from "vitest";
import { TYPES } from "../model";
import { SHAPE_KEYS } from "./shape";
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
    expect(meshFor("high-top-sneakers")).toBe("boot");
    expect(meshFor("polo")).toBe("tee");
  });
  it("gives null for an unknown type", () => {
    expect(meshFor("spacesuit")).toBeNull();
  });
  it("does not treat inherited object keys as overrides", () => {
    expect(meshFor("toString")).toBeNull();
    expect(meshFor("constructor")).toBeNull();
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
  it("gives every GLB a CC0 or CC-BY licence in LICENSES.md", () => {
    const lines = readFileSync(join(MODELS, "LICENSES.md"), "utf8").split("\n");
    for (const f of glbs()) {
      const line = lines.find((l) => l.startsWith(`- \`${f}\``));
      expect(line, f).toBeDefined();
      expect(line, f).toMatch(/\b(CC0 1\.0|CC BY)\b/);
    }
  });
});

describe("body shape keys", () => {
  it("names every body GLB's morph targets exactly as SHAPE_KEYS", async () => {
    const m = manifest();
    for (const body of ["male", "female"] as const) {
      const { json } = await new NodeIO().binaryToJSON(new Uint8Array(readFileSync(join(MODELS, m.bodies[body].file))));
      const meshes = (json.meshes ?? []) as { extras?: { targetNames?: string[] } }[];
      expect(meshes.length, body).toBeGreaterThan(0);
      for (const mesh of meshes) expect(mesh.extras?.targetNames, body).toEqual([...SHAPE_KEYS]);
    }
  });
  it("names the morph targets of every garment that has them the same way", async () => {
    for (const f of glbs()) {
      const { json } = await new NodeIO().binaryToJSON(new Uint8Array(readFileSync(join(MODELS, f))));
      for (const mesh of (json.meshes ?? []) as { extras?: { targetNames?: string[] } }[]) {
        if (mesh.extras?.targetNames) expect(mesh.extras.targetNames, f).toEqual([...SHAPE_KEYS]);
      }
    }
  });
});

// Garments worn on the torso or legs must follow the body's bust, waist and hips shape keys.
// The head and feet do not change with those keys, so the cap and shoes carry no targets.
const FOLLOWS_BODY = MESH_IDS.filter((id) => !["cap", "sneaker", "boot", "loafer"].includes(id));

describe("garment GLBs", async () => {
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.decoder": MeshoptDecoder });
  const files = MESH_IDS.flatMap((id) => (["male", "female"] as const).map((body) => ({ id, file: manifest().meshes[id][body] }))).filter((f) => f.file);

  it.each(files)("$file has a front projection (TEXCOORD_1)", async ({ file }) => {
    const prim = (await io.read(join(MODELS, file!))).getRoot().listMeshes()[0].listPrimitives()[0];
    expect(prim.getAttribute("TEXCOORD_1")).not.toBeNull();
  });

  // Positions in model space: quantisation puts a transform on the node.
  const positions = async (file: string) => {
    const node = (await io.read(join(MODELS, file))).getRoot().listNodes()[0];
    const m = node.getWorldMatrix();
    const a = node.getMesh()!.listPrimitives()[0].getAttribute("POSITION")!;
    return Array.from({ length: a.getCount() }, (_, i) => {
      const [x, y, z] = a.getElement(i, [0, 0, 0]);
      return [0, 1, 2].map((k) => m[k] * x + m[4 + k] * y + m[8 + k] * z + m[12 + k]);
    });
  };

  it.each(["male", "female"] as const)("the %s tee has a crew neck, not a wide one", async (body) => {
    const tee = await positions(manifest().meshes.tee[body]!);
    const top = Math.max(...tee.map((p) => p[1]));
    // The top centimetre of a crew-neck tee is the band round the neck, not the shoulders.
    const xs = tee.filter((p) => p[1] > top - 0.01).map((p) => p[0]);
    expect(Math.max(...xs) - Math.min(...xs)).toBeLessThan(0.2);
  });

  it.each(files)("$file follows the body's shape keys where it should", async ({ id, file }) => {
    const prim = (await io.read(join(MODELS, file!))).getRoot().listMeshes()[0].listPrimitives()[0];
    const targets = prim.listTargets();
    if (!FOLLOWS_BODY.includes(id)) {
      expect(targets).toHaveLength(0);
      return;
    }
    expect(targets).toHaveLength(manifest().bodies.male.shapeKeys.length);
    // Not every key moves every garment (bust does not move jeans), but some key must.
    let max = 0;
    for (const t of targets) {
      const a = t.getAttribute("POSITION")!;
      for (let i = 0; i < a.getCount(); i++) max = Math.max(max, ...a.getElement(i, [0, 0, 0]).map(Math.abs));
    }
    expect(max, file).toBeGreaterThan(0.001);
  });
});
