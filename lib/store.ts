import { createStore, get, set, del, type UseStore } from "idb-keyval";
import { z } from "zod";
import { EXPORT_VERSION, exportSchema, itemSchema, planSchema, planV2Schema, profileSchema, wearEntrySchema, type ExportFile, type Item, type Plan, type Profile } from "./model";
import { migratePlan } from "./migrate";
import type { WearEntry } from "./outfits";

// Browser-only storage (design doc §3): IndexedDB, nothing is sent to a server.

export interface WardrobeState {
  profile: Profile;
  items: Item[];
  /** True while the example wardrobe is shown and the user has not added their own items. */
  isSample: boolean;
  wearLog: WearEntry[];
  plan: Plan | null;
}

const KEYS = { profile: "profile", items: "items", meta: "meta", wearLog: "wearLog", plan: "plan" } as const;
let store: UseStore | undefined;
const db = () => (store ??= createStore("wardrobe", "kv"));

export const defaultProfile = (): Profile => profileSchema.parse({});

export async function loadState(sample: () => Item[]): Promise<WardrobeState> {
  const meta = (await get<{ initialized: boolean; isSample: boolean }>(KEYS.meta, db())) ?? null;
  if (!meta) {
    const state: WardrobeState = { profile: defaultProfile(), items: sample(), isSample: true, wearLog: [], plan: null };
    await saveState(state);
    return state;
  }
  const profile = profileSchema.safeParse((await get(KEYS.profile, db())) ?? {});
  const rawItems = ((await get<unknown[]>(KEYS.items, db())) ?? []);
  // Drop any stored row that no longer validates instead of failing the whole page.
  const items = rawItems.flatMap((r) => {
    const p = itemSchema.safeParse(r);
    return p.success ? [p.data] : [];
  });
  const wearLog = z.array(wearEntrySchema).safeParse((await get(KEYS.wearLog, db())) ?? []);
  const rawPlan = (await get(KEYS.plan, db())) ?? null;
  const resolvedProfile = profile.success ? profile.data : defaultProfile();
  // A plan saved before M6 has styles[7]: migrate it silently (it is written back in the new shape on the next save).
  const plan = planSchema.nullable().safeParse(rawPlan);
  const oldPlan = plan.success ? null : planV2Schema.safeParse(rawPlan);
  return {
    profile: resolvedProfile,
    items,
    isSample: meta.isSample,
    wearLog: wearLog.success ? wearLog.data : [],
    plan: plan.success ? plan.data : oldPlan?.success ? migratePlan(oldPlan.data, resolvedProfile.outfitsFor) : null,
  };
}

export async function saveState(state: WardrobeState): Promise<void> {
  await set(KEYS.profile, state.profile, db());
  await set(KEYS.items, state.items, db());
  await set(KEYS.wearLog, state.wearLog, db());
  await set(KEYS.plan, state.plan, db());
  await set(KEYS.meta, { initialized: true, isSample: state.isSample }, db());
}

export async function deleteAll(): Promise<void> {
  await Promise.all(Object.values(KEYS).map((k) => del(k, db())));
}

export function toExport(state: WardrobeState, now = new Date()): ExportFile {
  return { app: "wardrobe", version: EXPORT_VERSION, exportedAt: now.toISOString(), profile: state.profile, items: state.items, wearLog: state.wearLog, plan: state.plan };
}

export type ImportResult = { ok: true; data: ExportFile } | { ok: false; error: string };

/** Items may carry photos of up to 800,000 characters each (2,000 items), so a real backup can be large. */
export const IMPORT_MAX_CHARS = 50_000_000;

export function parseImport(text: string): ImportResult {
  if (text.length > IMPORT_MAX_CHARS) return { ok: false, error: "That file is too large for a wardrobe export (the limit is 50 MB)." };
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { ok: false, error: "That file is not valid JSON." };
  }
  const parsed = exportSchema.safeParse(json);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return { ok: false, error: `That file is not a wardrobe export (${issue.path.join(".") || "file"}: ${issue.message}).` };
  }
  return { ok: true, data: parsed.data };
}
