import { TYPES } from "../model";

// The three on-device models (spec §5.2-5.3). Each is pinned to a commit so an upstream update can't
// silently change results. Revisions read from https://huggingface.co/api/models/<id> (field `sha`)
// on 2026-12-05. Licenses: ormbg Apache-2.0, SlimSAM Apache-2.0, CLIP MIT.
export const MODELS = {
  background: { id: "onnx-community/ormbg-ONNX", revision: "034e2d884afbab897e10e78fc5bb566b29533fd6", dtype: "fp32" },
  sam: { id: "Xenova/slimsam-77-uniform", revision: "5850ab45f587c112167512ffef949107115e26a0", dtype: "q8" },
  clip: { id: "Xenova/clip-vit-base-patch32", revision: "6b7c523703ae26e39be4b03774966f8571c7f523", dtype: "q8" },
} as const;

/**
 * Prompts that beat the default wording on the 14 test photos (tuned with scripts/cutout-check.mjs,
 * changing one prompt at a time and keeping a change only if no photo moved to the wrong group).
 * Note: CLIP's q8 text model quantizes the whole prompt batch together, so changing any prompt shifts
 * every score a little. Re-run the check after any edit here.
 */
const PROMPT_OVERRIDES: Record<string, string> = {
  chinos: "a photo of khaki chino trousers",
  sweatpants: "a photo of sweatpants",
  "t-shirt": "a photo of a short-sleeve cotton t-shirt",
  "quarter-zip": "a photo of a quarter-zip pullover",
  jeans: "a photo of denim jeans",
  sneakers: "a photo of low-top sneakers",
  "high-top-sneakers": "a photo of a pair of high-top sneakers",
  "track-jacket": "a photo of a zip-up track jacket",
  jacket: "a photo of a casual jacket",
};

/** One CLIP zero-shot prompt per clothing type. */
export function clipLabels(): { type: string; prompt: string }[] {
  return TYPES.map((t) => ({ type: t.value, prompt: PROMPT_OVERRIDES[t.value] ?? `a photo of ${t.label.toLowerCase()}` }));
}
