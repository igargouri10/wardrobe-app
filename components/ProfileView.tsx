"use client";

import { useState } from "react";
import { VStack, HStack } from "@astryxdesign/core/Stack";
import { Grid } from "@astryxdesign/core/Grid";
import { Heading, Text } from "@astryxdesign/core/Text";
import { Button } from "@astryxdesign/core/Button";
import { SegmentedControl, SegmentedControlItem } from "@astryxdesign/core/SegmentedControl";
import { RadioList, RadioListItem } from "@astryxdesign/core/RadioList";
import { FileInput } from "@astryxdesign/core/FileInput";
import { Dialog, DialogHeader } from "@astryxdesign/core/Dialog";
import { Divider } from "@astryxdesign/core/Divider";
import MeasureInput from "@/components/MeasureInput";
import { useWardrobe } from "@/components/WardrobeProvider";
import { MEASUREMENTS, type Profile } from "@/lib/model";
import { displayRange, fromDisplay, toDisplay } from "@/lib/units";
import { IMPORT_MAX_CHARS, parseImport, toExport } from "@/lib/store";

export default function ProfileView() {
  const { status, state, setProfile, importData, deleteAll } = useWardrobe();
  const [importFile, setImportFile] = useState<File | null>(null);
  const [message, setMessage] = useState<{ type: "error" | "success"; text: string } | null>(null);
  const [isConfirmOpen, setConfirmOpen] = useState(false);

  if (status === "error") return <Text type="body">This browser blocked local storage, so the app can&apos;t save anything here.</Text>;
  if (!state) return <Text type="body" color="secondary">Loading your measurements…</Text>;
  const p = state.profile;
  const system = p.unitSystem;
  const update = (patch: Partial<Profile>) => setProfile({ ...p, ...patch });

  const exportFile = () => {
    const blob = new Blob([JSON.stringify(toExport(state), null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `wardrobe-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const onImport = async (f: File | File[] | null) => {
    const file = Array.isArray(f) ? f[0] ?? null : f;
    setImportFile(file);
    if (!file) return;
    const result = parseImport(await file.text());
    if (result.ok) {
      importData(result.data);
      setMessage({ type: "success", text: `Imported ${result.data.items.length} items and your measurements.` });
    } else {
      setMessage({ type: "error", text: result.error });
    }
  };

  return (
    <VStack gap={8} maxWidth={820}>
      <VStack gap={2}>
        <Heading level={1}>My measurements</Heading>
        <Text type="body" color="secondary">
          Used later to find your size at other brands. Every field is optional. They are saved in this browser only
          and are never sent anywhere.
        </Text>
      </VStack>

      <RadioList label="Outfits for" orientation="horizontal" value={p.outfitsFor}
        description="Which rules your outfits follow. With Both, Today and Week let you switch."
        onChange={(v) => update({ outfitsFor: v as Profile["outfitsFor"] })}>
        <RadioListItem value="menswear" label="Menswear" />
        <RadioListItem value="womenswear" label="Womenswear" />
        <RadioListItem value="both" label="Both" />
      </RadioList>

      <HStack gap={6} wrap="wrap">
        <VStack gap={2}>
          <Text type="label">Units</Text>
          <SegmentedControl label="Units" value={system} onChange={(v) => update({ unitSystem: v as Profile["unitSystem"] })}>
            <SegmentedControlItem value="us" label="Inches" />
            <SegmentedControlItem value="metric" label="Centimeters" />
          </SegmentedControl>
        </VStack>
        <VStack gap={2}>
          <Text type="label">How you like clothes to fit</Text>
          <SegmentedControl label="Fit preference" value={p.fitPreference} onChange={(v) => update({ fitPreference: v as Profile["fitPreference"] })}>
            <SegmentedControlItem value="slim" label="Slim" />
            <SegmentedControlItem value="regular" label="Regular" />
            <SegmentedControlItem value="relaxed" label="Relaxed" />
          </SegmentedControl>
        </VStack>
      </HStack>

      <Grid columns={{ minWidth: 300, max: 2 }} gap={6}>
        {MEASUREMENTS.map((m) => {
          const r = displayRange(m.min, m.max, system);
          return (
            <MeasureInput
              key={m.key}
              label={m.label}
              description={m.help}
              unit={r.unit}
              min={r.min}
              max={r.max}
              step={r.step}
              value={toDisplay(p[m.key], system)}
              onChange={(v) => update({ [m.key]: v === undefined ? undefined : fromDisplay(v, system) })}
            />
          );
        })}
      </Grid>

      <Divider />

      <VStack gap={4}>
        <Heading level={2}>Your data</Heading>
        <Text type="body" color="secondary">
          Keep a backup, move to another browser, or erase everything this app saved here.
        </Text>
        <HStack gap={3} wrap="wrap">
          <Button label="Download a backup (JSON)" variant="secondary" onClick={exportFile} />
          <Button label="Delete all my data" variant="destructive" onClick={() => setConfirmOpen(true)} />
        </HStack>
        <FileInput label="Restore from a backup" accept="application/json,.json" value={importFile} onChange={onImport}
          maxSize={IMPORT_MAX_CHARS} status={message ? { type: message.type, message: message.text } : undefined}
          description="Replaces the clothes and measurements saved in this browser." />
      </VStack>

      <Dialog isOpen={isConfirmOpen} onOpenChange={setConfirmOpen} purpose="required">
        <DialogHeader title="Delete all your data?" />
        <VStack gap={4} padding={4}>
          <Text type="body">
            This removes every item and measurement saved in this browser. It can&apos;t be undone unless you
            downloaded a backup. The example wardrobe comes back afterwards.
          </Text>
          <HStack gap={3} hAlign="end">
            <Button label="Cancel" variant="secondary" onClick={() => setConfirmOpen(false)} />
            <Button label="Delete everything" variant="destructive"
              clickAction={async () => { await deleteAll(); setConfirmOpen(false); setMessage(null); setImportFile(null); }} />
          </HStack>
        </VStack>
      </Dialog>
    </VStack>
  );
}
