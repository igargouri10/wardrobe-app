"use client";

import { useState, type KeyboardEvent } from "react";
import { VStack, HStack } from "@astryxdesign/core/Stack";
import { Grid } from "@astryxdesign/core/Grid";
import { Text } from "@astryxdesign/core/Text";
import { Button } from "@astryxdesign/core/Button";
import { Icon } from "@astryxdesign/core/Icon";
import { Dialog, DialogHeader } from "@astryxdesign/core/Dialog";
import ItemVisual from "@/components/ItemVisual";
import OtherBrands from "@/components/fit/OtherBrands";
import Replacements from "@/components/listings/Replacements";
import { categoryInfo, colorInfo, itemName, itemSizeLine, STATUS_LABELS, type Item } from "@/lib/model";

/** Item detail (design doc §9b): big illustration, index, size and fit, color name, status actions. */
export default function ItemSheet({
  item, position, total, onClose, onPrev, onNext, onEdit, onStatus, onDelete,
}: {
  item: Item;
  position: number;
  total: number;
  onClose: () => void;
  onPrev: () => void;
  onNext: () => void;
  onEdit: () => void;
  onStatus: (s: Item["status"]) => void;
  onDelete: () => void;
}) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [shoppingFor, setShoppingFor] = useState<string | null>(null);
  const shopping = shoppingFor === item.id;
  const name = itemName(item);
  const onKeyDown = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement;
    if (t.closest("input, textarea, [role=combobox]")) return;
    if (e.key === "ArrowLeft") { e.preventDefault(); setConfirmDelete(false); onPrev(); }
    if (e.key === "ArrowRight") { e.preventDefault(); setConfirmDelete(false); onNext(); }
  };
  const rows: [string, string][] = [
    ["Size and fit", itemSizeLine(item)],
    ["Color", `${colorInfo(item.color)?.label ?? item.color}${item.pattern === "plain" ? "" : `, ${item.pattern}`}`],
    ["Brand", item.brand || "Not set"],
    ["Dress level", `${item.formality} of 5`],
    ["Seasons", item.seasons.length === 4 ? "All year" : item.seasons.join(", ") || "Not set"],
    ["Status", STATUS_LABELS[item.status]],
  ];

  return (
    <Dialog isOpen onOpenChange={(o) => !o && onClose()} width={760} purpose="info">
      <VStack gap={0} onKeyDown={onKeyDown}>
        <DialogHeader title={name} subtitle={`${String(position).padStart(2, "0")} / ${String(total).padStart(2, "0")} · ${categoryInfo(item.category).plural}`} onOpenChange={(o) => !o && onClose()} />
        <Grid columns={{ minWidth: 240, max: 2 }} gap={6} align="start">
          <VStack gap={3} padding={4}>
            <ItemVisual item={item} size="100%" label={item.photo ? `Photo of your ${name.toLowerCase()}` : `Drawing of a ${name.toLowerCase()}`} />
            <HStack gap={2} hAlign="between">
              <Button label="Previous item" isIconOnly icon={<Icon icon="chevronLeft" />} variant="secondary" onClick={onPrev} />
              <Text type="supporting" color="secondary">Use ← and → to switch</Text>
              <Button label="Next item" isIconOnly icon={<Icon icon="chevronRight" />} variant="secondary" onClick={onNext} />
            </HStack>
          </VStack>
          <VStack gap={4} padding={4}>
            <VStack gap={2}>
              {rows.map(([k, v]) => (
                <HStack key={k} gap={3} hAlign="between">
                  <Text type="supporting" color="secondary">{k}</Text>
                  <Text type="label">{v}</Text>
                </HStack>
              ))}
            </VStack>
            <OtherBrands item={item} />
            <HStack gap={2} wrap="wrap">
              <Button label="Edit" variant="primary" onClick={onEdit} />
              {item.status !== "clean" && <Button label="Mark clean" variant="secondary" onClick={() => onStatus("clean")} />}
              {item.status !== "laundry" && <Button label="Put in laundry" variant="secondary" onClick={() => onStatus("laundry")} />}
              {item.status !== "worn_out" && <Button label="Mark worn out" variant="secondary" onClick={() => onStatus("worn_out")} />}
            </HStack>
            {shopping || item.status === "worn_out" ? (
              <Replacements item={item} />
            ) : (
              <Button label="Find a replacement" variant="secondary" onClick={() => setShoppingFor(item.id)} />
            )}
            {confirmDelete ? (
              <HStack gap={2} wrap="wrap" vAlign="center">
                <Text type="supporting">Delete this item for good?</Text>
                <Button label="Yes, delete" variant="destructive" size="sm" onClick={onDelete} />
                <Button label="Keep it" variant="ghost" size="sm" onClick={() => setConfirmDelete(false)} />
              </HStack>
            ) : (
              <Button label="Delete item" variant="ghost" onClick={() => setConfirmDelete(true)} />
            )}
          </VStack>
        </Grid>
      </VStack>
    </Dialog>
  );
}
