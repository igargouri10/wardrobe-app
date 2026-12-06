"use client";

import { useEffect, useRef, useState } from "react";
import { VStack, HStack } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";
import { Button } from "@astryxdesign/core/Button";
import { Dialog, DialogHeader } from "@astryxdesign/core/Dialog";
import { FileInput } from "@astryxdesign/core/FileInput";
import { useWardrobe } from "@/components/WardrobeProvider";
import { cutOut, modelsCached } from "@/lib/cutout/client";
import { processPhoto } from "@/lib/photo";
import { SEASONS, itemSchema, typeInfo, type Item } from "@/lib/model";
import ReviewCard, { type Entry } from "./ReviewCard";

const DEFAULT_TYPE = "t-shirt";
const newId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `item-${Date.now()}-${Math.random()}`);

/** Add several clothes from photos: cut out on this device, review, then save the good ones. */
export default function AddFromPhotos({ onClose }: { onClose: () => void }) {
  const { saveItem } = useWardrobe();
  const [phase, setPhase] = useState<"checking" | "notice" | "main">("checking");
  const [entries, setEntries] = useState<Entry[]>([]);
  const [progress, setProgress] = useState<{ n: number; total: number } | null>(null);
  const alive = useRef(true);
  const urls = useRef(new Set<string>());

  useEffect(() => {
    alive.current = true;
    const live = urls.current;
    void modelsCached().then((cached) => alive.current && setPhase(cached ? "main" : "notice"));
    return () => {
      alive.current = false;
      live.forEach((u) => URL.revokeObjectURL(u));
      live.clear();
    };
  }, []);

  const patch = (key: string, p: Partial<Entry>) => setEntries((es) => es.map((e) => (e.key === key ? { ...e, ...p } : e)));
  const drop = (key: string) => setEntries((es) => {
    const gone = es.find((e) => e.key === key);
    if (gone) { URL.revokeObjectURL(gone.url); urls.current.delete(gone.url); }
    return es.filter((e) => e.key !== key);
  });

  const onFiles = async (picked: File | File[] | null) => {
    const files = Array.isArray(picked) ? picked : picked ? [picked] : [];
    if (!files.length) return;
    const batch: Entry[] = files.map((file, i) => {
      const url = URL.createObjectURL(file);
      urls.current.add(url);
      return { key: newId(), file, url, n: i + 1, total: files.length, phase: "queued", type: DEFAULT_TYPE, color: "grey", size: "", showSizeError: false };
    });
    setEntries((es) => [...es, ...batch]);
    try {
      for (const e of batch) {
        if (!alive.current) return;
        setProgress({ n: e.n, total: e.total });
        patch(e.key, { phase: "working" });
        let r: Awaited<ReturnType<typeof cutOut>>;
        try {
          r = await cutOut(e.file);
        } catch {
          r = { ok: false, reason: "model-failed" }; // cutOut should never reject; one bad photo must not stall the batch
        }
        if (!alive.current) return;
        if (r.ok) {
          const top = r.guesses.find((g) => typeInfo(g.type));
          patch(e.key, { phase: "ready", first: r, cut: r, type: top?.type ?? DEFAULT_TYPE, color: r.color });
        } else {
          patch(e.key, { phase: "failed", reason: r.reason });
        }
      }
    } finally {
      if (alive.current) setProgress(null);
    }
  };

  const wholePhoto = async (e: Entry) => {
    try {
      const whole = await processPhoto(e.file);
      if (alive.current) patch(e.key, { phase: "ready", whole, color: whole.color });
    } catch {
      if (alive.current) patch(e.key, { phase: "failed", reason: "unsupported" });
    }
  };

  const ready = entries.filter((e) => e.phase === "ready");
  const busy = entries.some((e) => e.phase === "queued" || e.phase === "working");

  const addAll = () => {
    const today = new Date().toISOString().slice(0, 10);
    const saved: string[] = [];
    for (const e of ready) {
      if (!e.size.trim()) { patch(e.key, { showSizeError: true }); continue; }
      const photo = e.whole?.dataUrl ?? e.cut?.dataUrl;
      const category = typeInfo(e.type)?.category ?? "top";
      const candidate: Item = {
        id: newId(), category, type: e.type, color: e.color, pattern: "plain", sizeLabel: e.size.trim(), fit: "regular",
        formality: 2, seasons: [...SEASONS], status: "clean", addedOn: today, photo, photoSource: e.whole ? "upload" : "cutout",
      };
      const r = itemSchema.safeParse(candidate);
      if (!r.success) { patch(e.key, { saveError: "This photo is too large to save. Remove it or use a smaller one." }); continue; }
      saveItem(r.data);
      saved.push(e.key);
    }
    saved.forEach(drop);
    if (saved.length === ready.length) onClose();
  };

  if (phase === "checking") return null;

  if (phase === "notice") {
    return (
      <Dialog isOpen onOpenChange={(o) => !o && onClose()} width={480} purpose="info">
        <DialogHeader title="Add from photos" onOpenChange={(o) => !o && onClose()} />
        <VStack gap={5} padding={4}>
          <Text type="body">
            Getting the photo tools ready: a one-time download of about 250 MB, saved in this browser. Your photos never leave this device.
          </Text>
          <HStack gap={3} hAlign="end">
            <Button label="Cancel" variant="secondary" onClick={onClose} />
            <Button label="Continue" variant="primary" onClick={() => setPhase("main")} />
          </HStack>
        </VStack>
      </Dialog>
    );
  }

  return (
    <Dialog isOpen onOpenChange={(o) => !o && onClose()} width={760} purpose="form">
      <DialogHeader title="Add from photos" onOpenChange={(o) => !o && onClose()} />
      <VStack gap={5} padding={4}>
        <FileInput label="Photos" isMultiple accept="image/jpeg,image/png,image/webp,image/heic" value={[]}
          description="Pick one or more photos of single pieces. They are cut out on this device and never uploaded."
          isLoading={busy} onChange={(f) => { void onFiles(f); }} />
        {progress && busy && <Text type="body" role="status">{`Photo ${progress.n} of ${progress.total}…`}</Text>}
        {entries.map((e) => (
          <ReviewCard key={e.key} entry={e} onChange={(p) => patch(e.key, p)} onUseWhole={() => { void wholePhoto(e); }} onRemove={() => drop(e.key)} />
        ))}
        <HStack gap={3} hAlign="end">
          <Button label="Cancel" variant="secondary" onClick={onClose} />
          <Button label={`Add ${ready.length} to wardrobe`} variant="primary" isDisabled={busy || ready.length === 0} onClick={addAll} />
        </HStack>
      </VStack>
    </Dialog>
  );
}
