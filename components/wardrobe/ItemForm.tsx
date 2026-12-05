"use client";

import { useMemo, useState } from "react";
import { VStack, HStack } from "@astryxdesign/core/Stack";
import { Grid } from "@astryxdesign/core/Grid";
import { Text } from "@astryxdesign/core/Text";
import { Button } from "@astryxdesign/core/Button";
import { Dialog, DialogHeader } from "@astryxdesign/core/Dialog";
import { Selector } from "@astryxdesign/core/Selector";
import { TextInput } from "@astryxdesign/core/TextInput";
import { FileInput } from "@astryxdesign/core/FileInput";
import { SegmentedControl, SegmentedControlItem } from "@astryxdesign/core/SegmentedControl";
import { ToggleButton, ToggleButtonGroup } from "@astryxdesign/core/ToggleButton";
import ItemVisual from "@/components/ItemVisual";
import MeasureInput from "@/components/MeasureInput";
import { PHOTO_MAX_BYTES, processPhoto } from "@/lib/photo";
import {
  BRANDS, CATEGORIES, COLORS, colorInfo, FITS, PATTERNS, SEASONS, STATUSES, STATUS_LABELS, TYPES,
  itemName, itemSchema, type Category, type Item,
} from "@/lib/model";

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const OTHER = "__other";

function blank(): Item {
  return {
    id: typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `item-${Date.now()}`,
    category: "top", type: "t-shirt", color: "white", pattern: "plain", sizeLabel: "", fit: "regular",
    brand: undefined, formality: 2, seasons: [...SEASONS], status: "clean", addedOn: new Date().toISOString().slice(0, 10),
  };
}

export default function ItemForm({ initial, onCancel, onSave }: {
  initial: Item | null;
  onCancel: () => void;
  onSave: (item: Item) => void;
}) {
  const [draft, setDraft] = useState<Item>(() => initial ?? blank());
  const [brandMode, setBrandMode] = useState<"list" | "other">(
    draft.brand && !(BRANDS as readonly string[]).includes(draft.brand) ? "other" : "list");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoNote, setPhotoNote] = useState<{ type: "success" | "error"; message: string } | undefined>();
  const [photoBusy, setPhotoBusy] = useState(false);
  const onPhoto = async (f: File | File[] | null) => {
    const file = Array.isArray(f) ? f[0] ?? null : f;
    setPhotoFile(file);
    if (!file) { setPhotoNote(undefined); return; }
    setPhotoBusy(true);
    try {
      const { dataUrl, color } = await processPhoto(file);
      set({ photo: dataUrl, color });
      setPhotoNote({ type: "success", message: `Color set to ${colorInfo(color)?.label ?? color} from your photo. Change it below if it's off.` });
    } catch {
      setPhotoNote({ type: "error", message: "This photo couldn't be read. Try a JPEG or PNG." });
    } finally {
      setPhotoBusy(false);
    }
  };
  const set = (patch: Partial<Item>) => setDraft((d) => ({ ...d, ...patch }));
  const typeOptions = useMemo(() => TYPES.filter((t) => t.category === draft.category).map((t) => ({ value: t.value, label: t.label })), [draft.category]);
  const isBottom = draft.category === "bottom";

  const save = () => {
    const candidate: Item = {
      ...draft,
      brand: draft.brand?.trim() || undefined,
      sizeLabel: isBottom && draft.waistIn && draft.inseamIn && !draft.sizeLabel.trim() ? `${draft.waistIn}W x ${draft.inseamIn}L` : draft.sizeLabel,
      waistIn: isBottom ? draft.waistIn : undefined,
      inseamIn: isBottom ? draft.inseamIn : undefined,
    };
    const r = itemSchema.safeParse(candidate);
    if (!r.success) {
      setErrors(Object.fromEntries(r.error.issues.map((i) => [String(i.path[0] ?? "form"), i.message])));
      return;
    }
    onSave(r.data);
  };
  const err = (k: string) => (errors[k] ? { type: "error" as const, message: errors[k] } : undefined);

  return (
    <Dialog isOpen onOpenChange={(o) => !o && onCancel()} width={760} purpose="form">
      <DialogHeader title={initial ? `Edit ${itemName(initial).toLowerCase()}` : "Add an item"} onOpenChange={(o) => !o && onCancel()} />
      <VStack gap={5} padding={4}>
        <HStack gap={4} vAlign="center">
          <ItemVisual item={draft} size={88} />
          <VStack gap={0.5}>
            <Text type="large">{itemName(draft)}</Text>
            <Text type="supporting" color="secondary">
              {draft.photo ? "Your photo." : "Preview. Pick the closest type and color, or add a photo."}
            </Text>
            {draft.photo && <Button label="Remove photo" variant="ghost" size="sm" onClick={() => { set({ photo: undefined }); setPhotoFile(null); setPhotoNote(undefined); }} />}
          </VStack>
        </HStack>

        <FileInput label="Photo" isOptional accept="image/jpeg,image/png,image/webp,image/heic" maxSize={PHOTO_MAX_BYTES}
          description="Stays on this device: it is shrunk and saved in your browser, never uploaded. The main color is picked from it."
          value={photoFile} onChange={(f) => { void onPhoto(f); }} isLoading={photoBusy} status={photoNote} />

        <Grid columns={{ minWidth: 220, max: 2 }} gap={4}>
          <Selector label="Category" value={draft.category} isRequired
            options={CATEGORIES.map((c) => ({ value: c.value, label: c.label }))}
            onChange={(v) => {
              const category = (v ?? "top") as Category;
              set({ category, type: TYPES.find((t) => t.category === category)!.value });
            }} />
          <Selector label="Type" value={draft.type} options={typeOptions} isRequired status={err("type")}
            onChange={(v) => v && set({ type: v })} />
          <Selector label="Color" value={draft.color} hasSearch isRequired status={err("color")}
            options={COLORS.map((c) => ({ value: c.value, label: c.label }))}
            onChange={(v) => v && set({ color: v })} />
          <Selector label="Pattern" value={draft.pattern} options={PATTERNS.map((p) => ({ value: p, label: cap(p) }))}
            onChange={(v) => v && set({ pattern: v as Item["pattern"] })} />
          <Selector label="Fit" value={draft.fit} options={FITS.map((f) => ({ value: f, label: cap(f) }))}
            onChange={(v) => v && set({ fit: v as Item["fit"] })} />
          <TextInput label="Size on the label" value={draft.sizeLabel} isRequired={!isBottom} status={err("sizeLabel")}
            description={isBottom ? "For jeans and trousers you can use waist and length below instead." : "As printed, e.g. M, 42, US 10."}
            onChange={(v) => set({ sizeLabel: v })} />
        </Grid>

        {isBottom && (
          <Grid columns={{ minWidth: 260, max: 2 }} gap={4}>
            <MeasureInput label="Waist" unit="in" min={24} max={60} step={1} value={draft.waistIn} onChange={(v) => set({ waistIn: v })}
              description="The W number, e.g. 30W." />
            <MeasureInput label="Length" unit="in" min={24} max={40} step={1} value={draft.inseamIn} onChange={(v) => set({ inseamIn: v })}
              description="The L number, e.g. 32L." />
          </Grid>
        )}

        <Grid columns={{ minWidth: 220, max: 2 }} gap={4}>
          <Selector label="Brand" isOptional hasSearch value={brandMode === "other" ? OTHER : draft.brand ?? null} hasClear
            options={[...BRANDS.map((b) => ({ value: b, label: b })), { value: OTHER, label: "Another brand…" }]}
            onChange={(v) => {
              if (v === OTHER) { setBrandMode("other"); set({ brand: "" }); }
              else { setBrandMode("list"); set({ brand: v ?? undefined }); }
            }} />
          {brandMode === "other" && (
            <TextInput label="Brand name" value={draft.brand ?? ""} onChange={(v) => set({ brand: v })} status={err("brand")} />
          )}
          <Selector label="Status" value={draft.status} options={STATUSES.map((s) => ({ value: s, label: STATUS_LABELS[s] }))}
            onChange={(v) => v && set({ status: v as Item["status"] })} />
        </Grid>

        <VStack gap={2}>
          <Text type="label">Dress level (1 = very casual, 5 = formal)</Text>
          <SegmentedControl label="Dress level" value={String(draft.formality)} onChange={(v) => set({ formality: Number(v) })}>
            {[1, 2, 3, 4, 5].map((n) => <SegmentedControlItem key={n} value={String(n)} label={String(n)} />)}
          </SegmentedControl>
        </VStack>

        <VStack gap={2}>
          <Text type="label">Seasons you wear it</Text>
          <ToggleButtonGroup label="Seasons" type="multiple" value={draft.seasons}
            onChange={(v) => set({ seasons: (Array.isArray(v) ? v : []) as Item["seasons"] })}>
            {SEASONS.map((s) => <ToggleButton key={s} value={s} label={cap(s)} />)}
          </ToggleButtonGroup>
        </VStack>

        {errors.form && <Text type="body">{errors.form}</Text>}
        <HStack gap={3} hAlign="end">
          <Button label="Cancel" variant="secondary" onClick={onCancel} />
          <Button label={initial ? "Save changes" : "Add to wardrobe"} variant="primary" onClick={save} />
        </HStack>
      </VStack>
    </Dialog>
  );
}
