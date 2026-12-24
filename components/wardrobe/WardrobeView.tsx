"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { VStack, HStack } from "@astryxdesign/core/Stack";
import { Grid } from "@astryxdesign/core/Grid";
import { Heading, Text } from "@astryxdesign/core/Text";
import { Button } from "@astryxdesign/core/Button";
import { ClickableCard } from "@astryxdesign/core/ClickableCard";
import { Selector } from "@astryxdesign/core/Selector";
import { Banner } from "@astryxdesign/core/Banner";
import { ToggleButton, ToggleButtonGroup } from "@astryxdesign/core/ToggleButton";
import ItemVisual from "@/components/ItemVisual";
import { useWardrobe } from "@/components/WardrobeProvider";
import { CATEGORIES, STATUS_LABELS, itemName, itemSizeLine, type Item } from "@/lib/model";
import Counter from "@/components/motion/Counter";
import Flip from "@/components/motion/Flip";
import { fly } from "@/components/motion/flight";
import { useUndo } from "@/components/motion/useUndo";
import { ITEM_SORTS, sortItems, type ItemSort } from "@/lib/sortItems";
import AddFromPhotos from "@/components/photos/AddFromPhotos";
import { storageUsage } from "@/lib/storage";
import WardrobeGaps from "./WardrobeGaps";
import ItemSheet from "./ItemSheet";
import ItemForm from "./ItemForm";

const FILTERS = [{ value: "all", label: "All" }, ...CATEGORIES.map((c) => ({ value: c.value, label: c.plural })), { value: "laundry", label: "Laundry" }];

const pictureIn = (root: HTMLElement | null, id: string) =>
  [...(root?.querySelectorAll<HTMLElement>("[data-picture]") ?? [])].find((el) => el.dataset.picture === id) ?? null;
const sheetPicture = () => document.querySelector<HTMLElement>("dialog [data-sheet-picture]");

export default function WardrobeView() {
  const { status, state, saveItem, deleteItem, restoreItem, clearSample } = useWardrobe();
  const [filter, setFilter] = useState("all");
  const [sort, setSort] = useState<ItemSort>("added");
  const grid = useRef<HTMLDivElement>(null);
  const undo = useUndo();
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
  const wearLog = state?.wearLog;
  const shown = useMemo(() => sortItems(items.filter((i) =>
    filter === "all" ? true
      : filter === "laundry" ? i.status === "laundry"
        : i.category === filter), sort, wearLog), [items, filter, sort, wearLog]);

  if (status === "error") return <Text type="body">This browser blocked local storage, so the app can&apos;t save anything here.</Text>;
  if (!state) return <Text type="body" color="secondary">Loading your wardrobe…</Text>;

  const openIndex = shown.findIndex((i) => i.id === openId);
  const openItem = openIndex >= 0 ? shown[openIndex] : null;

  // A card grows into its sheet and shrinks back into its place.
  const openSheet = (id: string) => {
    const picture = pictureIn(grid.current, id);
    if (picture && grid.current) fly(picture, grid.current, sheetPicture);
    setOpenId(id);
  };
  const closeSheet = () => {
    const picture = sheetPicture();
    const id = openId;
    if (picture && grid.current && id) fly(picture, grid.current, () => (sheetPicture() ? null : pictureIn(grid.current, id)));
    setOpenId(null);
  };
  const remove = (item: Item) => {
    const index = items.findIndex((i) => i.id === item.id);
    const worn = state.wearLog.filter((w) => w.itemId === item.id);
    const { isSample } = state;
    const next = shown[openIndex + 1] ?? shown[openIndex - 1];
    deleteItem(item.id);
    setOpenId(null);
    // The card that opened the sheet is gone: the keyboard goes on from its neighbour.
    if (next) setTimeout(() => pictureIn(grid.current, next.id)?.closest("[data-flip]")?.querySelector("button")?.focus(), 0);
    undo(`${itemName(item)} deleted.`, () => restoreItem(item, index, worn, isSample));
  };

  return (
    <VStack gap={6}>
      <HStack gap={4} hAlign="between" vAlign="end" wrap="wrap">
        <VStack gap={1}>
          <Heading level={1}>My wardrobe</Heading>
          <Text type="body" color="secondary">
            {state.isSample
              ? <>These <Counter value={items.length} />{" pieces are an example. Add your first item and they're replaced by your own."}</>
              : <><Counter value={items.length} />{` ${items.length === 1 ? "piece" : "pieces"}, saved in this browser.`}</>}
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

      <HStack gap={4} wrap="wrap" hAlign="between" vAlign="end">
      <ToggleButtonGroup label="Show" type="single" value={filter} onChange={(v) => setFilter((v as string | null) ?? "all")}>
        {FILTERS.map((f) => <ToggleButton key={f.value} value={f.value} label={f.label} />)}
      </ToggleButtonGroup>
      <Selector label="Sort by" size="sm" value={sort} options={ITEM_SORTS} onChange={(v) => setSort((v as ItemSort | null) ?? "added")} />
      </HStack>

      <VStack gap={0} ref={grid} className="mo-list">
      <Flip root={grid} token={shown.map((i) => i.id).join()} />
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
              <ClickableCard key={item.id} data-flip={item.id} label={`${name}, ${itemSizeLine(item)}`} onClick={() => openSheet(item.id)} padding={2}>
                <VStack gap={2}>
                  <VStack data-picture={item.id}><ItemVisual item={item} size="100%" /></VStack>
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
      </VStack>

      {openItem && (
        <ItemSheet
          item={openItem}
          position={openIndex + 1}
          total={shown.length}
          onClose={closeSheet}
          onPrev={() => setOpenId(shown[(openIndex - 1 + shown.length) % shown.length].id)}
          onNext={() => setOpenId(shown[(openIndex + 1) % shown.length].id)}
          onEdit={() => { setEditing(openItem); setOpenId(null); }}
          onStatus={(s) => saveItem({ ...openItem, status: s })}
          onDelete={() => remove(openItem)}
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
