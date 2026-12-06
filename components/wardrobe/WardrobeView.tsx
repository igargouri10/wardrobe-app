"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { VStack, HStack } from "@astryxdesign/core/Stack";
import { Grid } from "@astryxdesign/core/Grid";
import { Heading, Text } from "@astryxdesign/core/Text";
import { Button } from "@astryxdesign/core/Button";
import { ClickableCard } from "@astryxdesign/core/ClickableCard";
import { Banner } from "@astryxdesign/core/Banner";
import { ToggleButton, ToggleButtonGroup } from "@astryxdesign/core/ToggleButton";
import ItemVisual from "@/components/ItemVisual";
import { useWardrobe } from "@/components/WardrobeProvider";
import { CATEGORIES, STATUS_LABELS, itemName, itemSizeLine, type Item } from "@/lib/model";
import AddFromPhotos from "@/components/photos/AddFromPhotos";
import { storageUsage } from "@/lib/storage";
import WardrobeGaps from "./WardrobeGaps";
import ItemSheet from "./ItemSheet";
import ItemForm from "./ItemForm";

const FILTERS = [{ value: "all", label: "All" }, ...CATEGORIES.map((c) => ({ value: c.value, label: c.plural })), { value: "laundry", label: "Laundry" }];

export default function WardrobeView() {
  const { status, state, saveItem, deleteItem, clearSample } = useWardrobe();
  const [filter, setFilter] = useState("all");
  const [openId, setOpenId] = useState<string | null>(null);
  const [editing, setEditing] = useState<Item | "new" | null>(null);

  const [fromPhotos, setFromPhotos] = useState(false);
  const [usage, setUsage] = useState<{ used: number; quota: number } | null>(null);
  const itemCount = state?.items.length ?? 0;
  const refreshUsage = useCallback(() => { void storageUsage().then(setUsage); }, []);
  // Re-read after the wardrobe changes (the write lands a moment later).
  useEffect(() => {
    const t = setTimeout(refreshUsage, 1000);
    return () => clearTimeout(t);
  }, [itemCount, refreshUsage]);
  const usedPct = usage ? Math.round((usage.used / usage.quota) * 100) : 0;

  const items = useMemo(() => state?.items ?? [], [state]);
  const shown = useMemo(() => items.filter((i) =>
    filter === "all" ? true
      : filter === "laundry" ? i.status === "laundry"
        : i.category === filter), [items, filter]);

  if (status === "error") return <Text type="body">This browser blocked local storage, so the app can&apos;t save anything here.</Text>;
  if (!state) return <Text type="body" color="secondary">Loading your wardrobe…</Text>;

  const openIndex = shown.findIndex((i) => i.id === openId);
  const openItem = openIndex >= 0 ? shown[openIndex] : null;

  return (
    <VStack gap={6}>
      <HStack gap={4} hAlign="between" vAlign="end" wrap="wrap">
        <VStack gap={1}>
          <Heading level={1}>My wardrobe</Heading>
          <Text type="body" color="secondary">
            {state.isSample
              ? `These ${items.length} pieces are an example. Add your first item and they're replaced by your own.`
              : `${items.length} ${items.length === 1 ? "piece" : "pieces"}, saved in this browser.`}
          </Text>
        </VStack>
        <HStack gap={3} wrap="wrap">
          {state.isSample && <Button label="Clear the example" variant="secondary" onClick={clearSample} />}
          <Button label="Add from photos" variant="secondary" onClick={() => setFromPhotos(true)} />
          <Button label="Add an item" variant="primary" onClick={() => setEditing("new")} />
        </HStack>
      </HStack>

      {usedPct > 80 && (
        <Banner status="warning" collapsible={false} title={`This browser's storage is ${usedPct}% full.`}
          description="Remove pieces you no longer wear, or download a backup on My measurements, before adding more photos." />
      )}

      <ToggleButtonGroup label="Show" type="single" value={filter} onChange={(v) => setFilter((v as string | null) ?? "all")}>
        {FILTERS.map((f) => <ToggleButton key={f.value} value={f.value} label={f.label} />)}
      </ToggleButtonGroup>

      {shown.length === 0 ? (
        <VStack gap={3} hAlign="start">
          <Text type="body">
            {items.length === 0 ? "Your wardrobe is empty. Add the clothes you wear most first." : "Nothing here with this filter."}
          </Text>
          {items.length === 0 && <Button label="Add an item" variant="primary" onClick={() => setEditing("new")} />}
        </VStack>
      ) : (
        <Grid columns={{ minWidth: 160, max: 5 }} gap={4}>
          {shown.map((item) => {
            const name = itemName(item);
            return (
              <ClickableCard key={item.id} label={`${name}, ${itemSizeLine(item)}`} onClick={() => setOpenId(item.id)} padding={2}>
                <VStack gap={2}>
                  <ItemVisual item={item} size="100%" />
                  <VStack gap={0.5}>
                    <Text type="label">{name}</Text>
                    <Text type="supporting" color="secondary">{itemSizeLine(item)}</Text>
                    {item.status !== "clean" && <Text type="supporting">{STATUS_LABELS[item.status]}</Text>}
                  </VStack>
                </VStack>
              </ClickableCard>
            );
          })}
        </Grid>
      )}

      {openItem && (
        <ItemSheet
          item={openItem}
          position={openIndex + 1}
          total={shown.length}
          onClose={() => setOpenId(null)}
          onPrev={() => setOpenId(shown[(openIndex - 1 + shown.length) % shown.length].id)}
          onNext={() => setOpenId(shown[(openIndex + 1) % shown.length].id)}
          onEdit={() => { setEditing(openItem); setOpenId(null); }}
          onStatus={(s) => saveItem({ ...openItem, status: s })}
          onDelete={() => { deleteItem(openItem.id); setOpenId(null); }}
        />
      )}

      <WardrobeGaps items={items} outfitsFor={state.profile.outfitsFor} />

      {fromPhotos && <AddFromPhotos onClose={() => setFromPhotos(false)} />}

      {editing && (
        <ItemForm
          initial={editing === "new" ? null : editing}
          onCancel={() => setEditing(null)}
          onSave={(item) => { saveItem(item); setEditing(null); }}
        />
      )}
    </VStack>
  );
}
