import { TYPES } from "../model";

// Try-on garment meshes (spec §6, §11a). A separate map from GarmentKind so the SVG illustrations stay unchanged.
export const MESH_IDS = [
  "tee", "shirt", "sweater", "hoodie", "jacket",
  "jeans", "shorts", "dress", "skirt",
  "sneaker", "boot", "loafer",
  "cap", "belt",
] as const;
export type MeshId = (typeof MESH_IDS)[number];

export type BodyId = "male" | "female";

export type MeshManifest = {
  bodies: Record<BodyId, { file: string; heightM: number; shapeKeys: string[] }>;
  meshes: Record<MeshId, { male?: string; female?: string; frontPanel: { w: number; h: number } }>;
};

// Spec §11a: dress and skirt meshes for womenswear; tie and bag are not modelled.
const OVERRIDES: Record<string, MeshId | null> = {
  dress: "dress",
  jumpsuit: "dress",
  skirt: "skirt",
  leggings: "jeans",
  cardigan: "jacket",
  "high-top-sneakers": "boot", // the low sneaker mesh cannot show a high-top; the boot mesh is the tallest we have
  tie: null,
  bag: null,
};

export function meshFor(type: string): MeshId | null {
  if (Object.hasOwn(OVERRIDES, type)) return OVERRIDES[type];
  return TYPES.find((t) => t.value === type)?.kind ?? null;
}
