import { weekdayLong } from "../dates";
import type { Listing } from "../listings";
import { itemName, typeInfo, type Item, type Plan } from "../model";
import { LINES, OCCASION_IDS, SLOTS, type Line, type OccasionId, type Slot } from "../occasions";
import { slotsOf } from "../outfits";

export type Piece =
  | { source: "mine"; item: Item }
  | { source: "online"; listing: Listing; type: string; color: string; pattern: Item["pattern"] };

export type TryOnState = {
  worn: Partial<Record<Slot, Piece>>;
  hidden: Partial<Record<Slot, Piece>>; // top and bottom set aside while a dress is worn
};

const without = <T extends object>(o: T, ...keys: (keyof T)[]): T => {
  const copy = { ...o };
  for (const k of keys) delete copy[k];
  return copy;
};

export function put(s: TryOnState, slot: Slot, p: Piece): TryOnState {
  if (slot === "dress") {
    const hidden = { ...s.hidden };
    if (s.worn.top) hidden.top = s.worn.top;
    if (s.worn.bottom) hidden.bottom = s.worn.bottom;
    return { worn: { ...without(s.worn, "top", "bottom"), dress: p }, hidden };
  }
  if ((slot === "top" || slot === "bottom") && s.worn.dress) {
    const other = slot === "top" ? "bottom" : "top";
    const worn = { ...without(s.worn, "dress"), [slot]: p };
    if (s.hidden[other]) worn[other] = s.hidden[other];
    return { worn, hidden: {} };
  }
  return { ...s, worn: { ...s.worn, [slot]: p } };
}

const REMOVABLE: Slot[] = ["outer", "accessory", "dress"];

export function remove(s: TryOnState, slot: Slot): TryOnState {
  if (!REMOVABLE.includes(slot)) return s;
  if (slot === "dress") return { worn: { ...without(s.worn, "dress"), ...s.hidden }, hidden: {} };
  return { ...s, worn: without(s.worn, slot) };
}

export function fromItems(items: Item[]): TryOnState {
  const slots = slotsOf(items);
  let s: TryOnState = { worn: {}, hidden: {} };
  for (const [slot, item] of Object.entries(slots) as [Slot, Item][]) {
    if (slot !== "dress") s = put(s, slot, { source: "mine", item });
  }
  if (slots.dress) s = put(s, "dress", { source: "mine", item: slots.dress });
  return s;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const validDay = (d: string) => {
  const t = new Date(`${d}T00:00:00Z`);
  return DAY.test(d) && !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === d;
};

/** The context a try-on link can carry besides the outfit: all optional. */
export type TryOnCtx = { line?: Line | null; occasion?: OccasionId | null; style?: string | null };

export function parseQuery(
  sp: URLSearchParams,
  wardrobe: Item[],
): { day: string | null; state: TryOnState | null; line: Line | null; occasion: OccasionId | null; style: string | null } {
  const rawDay = sp.get("day");
  const day = rawDay && validDay(rawDay) ? rawDay : null;
  const ids = (sp.get("items") ?? "").split(",").filter(Boolean);
  const byId = new Map(wardrobe.map((i) => [i.id, i]));
  const items = ids.flatMap((id) => byId.get(id) ?? []);
  const line = LINES.find((l) => l === sp.get("line")) ?? null;
  const occasion = OCCASION_IDS.find((o) => o === sp.get("occasion")) ?? null;
  const rawStyle = sp.get("style");
  const style = rawStyle && /^[\w-]{1,40}$/.test(rawStyle) ? rawStyle : null;
  return { day, state: items.length ? fromItems(items) : null, line, occasion, style };
}

export function toQuery(day: string | null, s: TryOnState, ctx: TryOnCtx = {}): string {
  const ids = Object.values(s.worn).flatMap((p) => (p.source === "mine" ? [p.item.id] : []));
  const parts: string[] = [];
  if (day) parts.push(`day=${day}`);
  if (ids.length) parts.push(`items=${ids.map(encodeURIComponent).join(",")}`);
  if (ctx.line) parts.push(`line=${ctx.line}`);
  if (ctx.occasion) parts.push(`occasion=${ctx.occasion}`);
  if (ctx.style) parts.push(`style=${encodeURIComponent(ctx.style)}`);
  return parts.join("&");
}

export function saveAction(
  day: string | null,
  today: string,
  plan: Plan | null,
): { kind: "wear" } | { kind: "plan"; index: number; label: string } | { kind: "none" } {
  if (day === null || day === today) return { kind: "wear" };
  if (plan) {
    const index = Math.round((Date.parse(day) - Date.parse(plan.weekStart)) / 86_400_000);
    if (index >= 0 && index <= 6) return { kind: "plan", index, label: `Save to ${weekdayLong(day)}` };
  }
  return { kind: "none" };
}

export const hasOnline = (s: TryOnState): boolean => Object.values(s.worn).some((p) => p.source === "online");

const pieceName = (p: Piece): string => {
  if (p.source === "online") return itemName({ color: p.color, type: p.type });
  const { item } = p;
  return item.brand ? `${item.brand} ${(typeInfo(item.type)?.label ?? item.type).toLowerCase()}` : itemName(item);
};

/** Text alternative for the mannequin: what is worn, top to toe ("Mannequin wearing White t-shirt, Lee jeans"). */
export function wornLabel(s: TryOnState): string {
  const names = SLOTS.flatMap((slot) => (s.worn[slot] ? [pieceName(s.worn[slot])] : []));
  return names.length ? `Mannequin wearing ${names.join(", ")}` : "Mannequin, nothing worn";
}
