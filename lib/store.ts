import { createStore, get, set, del, type UseStore } from "idb-keyval";
import { EXPORT_VERSION, exportSchema, itemSchema, profileSchema, type ExportFile, type Item, type Profile } from "./model";

// Browser-only storage (design doc §3): IndexedDB, nothing is sent to a server.

export interface WardrobeState {
  profile: Profile;
  items: Item[];
  /** True while the example wardrobe is shown and the user has not added their own items. */
  isSample: boolean;
}

const KEYS = { profile: "profile", items: "items", meta: "meta" } as const;
let store: UseStore | undefined;
const db = () => (store ??= createStore("wardrobe", "kv"));

export const defaultProfile = (): Profile => profileSchema.parse({});

export async function loadState(sample: () => Item[]): Promise<WardrobeState> {
  const meta = (await get<{ initialized: boolean; isSample: boolean }>(KEYS.meta, db())) ?? null;
  if (!meta) {
    const state = { profile: defaultProfile(), items: sample(), isSample: true };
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
  return { profile: profile.success ? profile.data : defaultProfile(), items, isSample: meta.isSample };
}

export async function saveState(state: WardrobeState): Promise<void> {
  await set(KEYS.profile, state.profile, db());
  await set(KEYS.items, state.items, db());
  await set(KEYS.meta, { initialized: true, isSample: state.isSample }, db());
}

export async function deleteAll(): Promise<void> {
  await Promise.all([del(KEYS.profile, db()), del(KEYS.items, db()), del(KEYS.meta, db())]);
}

export function toExport(state: WardrobeState, now = new Date()): ExportFile {
  return { app: "wardrobe", version: EXPORT_VERSION, exportedAt: now.toISOString(), profile: state.profile, items: state.items };
}

export type ImportResult = { ok: true; data: ExportFile } | { ok: false; error: string };

export function parseImport(text: string): ImportResult {
  if (text.length > 5_000_000) return { ok: false, error: "That file is too large for a wardrobe export." };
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
