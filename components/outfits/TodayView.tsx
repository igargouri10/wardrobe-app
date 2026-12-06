"use client";

import { useMemo, useState } from "react";
import { VStack, HStack } from "@astryxdesign/core/Stack";
import { Grid } from "@astryxdesign/core/Grid";
import { Heading, Text } from "@astryxdesign/core/Text";
import { Button } from "@astryxdesign/core/Button";
import { Divider } from "@astryxdesign/core/Divider";
import { useWardrobe } from "@/components/WardrobeProvider";
import OutfitFan from "./OutfitFan";
import StylePicker from "./StylePicker";
import { missingLabel, suggest, type Outfit } from "@/lib/outfits";
import { rulesFor } from "@/lib/occasions";
import { styleById } from "@/lib/styles";
import { localToday, monthDay, weekdayLong } from "@/lib/dates";
import { defaultLine } from "@/lib/migrate";
import { mondayOf } from "@/lib/planner";

export default function TodayView() {
  const { status, state, logWear } = useWardrobe();
  const today = useMemo(() => localToday(), []);
  const planned = state?.plan && state.plan.weekStart === mondayOf(today)
    ? state.plan.days[(new Date(`${today}T12:00:00Z`).getUTCDay() + 6) % 7] : undefined;
  const [styleId, setStyleId] = useState<string | null>(null);
  const [seed, setSeed] = useState(0);
  const [worn, setWorn] = useState<string | null>(null);
  const style = styleById(styleId ?? planned?.style ?? "minimalist"); // Task 9 replaces this with the occasion picker

  const result = useMemo(
    () => {
      if (!state) return null;
      const line = planned?.line ?? defaultLine(state.profile.outfitsFor); // "both" -> menswear until Task 9
      const s = suggest(state.items, { rules: rulesFor(planned?.occasion ?? "casual", line), style, date: today, wearLog: state.wearLog, offset: seed });
      return s.missing.length ? { best: null, alternatives: [], missing: s.missing } : s; // no partial outfits yet
    },
    [state, style, planned, today, seed],
  );

  if (status === "error") return <Text type="body">This browser blocked local storage, so the app can&apos;t save anything here.</Text>;
  if (!state || !result) return <Text type="body" color="secondary">Loading today&apos;s outfit…</Text>;

  const wear = (o: Outfit) => {
    logWear(o.items.map((i) => i.id), today);
    setWorn(o.items.map((i) => i.id).join());
  };
  const isWorn = (o: Outfit) => worn === o.items.map((i) => i.id).join();

  return (
    <VStack gap={8}>
      <VStack gap={2} hAlign="center">
        <Text type="label" color="secondary">{monthDay(today)}</Text>
        <Heading level={1} type="display-2" justify="center">{`Made for ${weekdayLong(today)}`}</Heading>
        {state.isSample && <Text type="supporting" color="secondary" justify="center">Using the example wardrobe. Add your own clothes to get your own outfits.</Text>}
      </VStack>

      <StylePicker value={style.id} onChange={(id) => { setStyleId(id); setSeed(0); setWorn(null); }} />

      {result.best ? (
        <VStack gap={5} hAlign="center">
          <OutfitFan outfit={result.best} />
          <Text type="body" justify="center" textWrap="balance">{result.best.reason}</Text>
          <HStack gap={3} wrap="wrap" hAlign="center">
            <Button label={isWorn(result.best) ? "Logged for today" : "I'm wearing this"} variant="primary"
              isDisabled={isWorn(result.best)} onClick={() => wear(result.best!)} />
            <Button label="Show me another" variant="secondary" onClick={() => { setSeed((s) => s + 1); setWorn(null); }} />
          </HStack>
          <Text type="supporting" color="secondary" justify="center">
            Logging what you wear keeps the same pieces from coming back tomorrow.
          </Text>
        </VStack>
      ) : (
        <VStack gap={3} hAlign="start">
          <Text type="body">{`To suggest an outfit the app needs ${result.missing.map(missingLabel).join(", ") || "pieces that fit the rules"}.`}</Text>
          <Button label="Go to my wardrobe" variant="primary" href="/wardrobe" />
        </VStack>
      )}

      {result.alternatives.length > 0 && (
        <VStack gap={5}>
          <Divider />
          <Heading level={2}>Or try</Heading>
          <Grid columns={{ minWidth: 300, max: 2 }} gap={8}>
            {result.alternatives.map((o) => (
              <VStack key={o.items.map((i) => i.id).join()} gap={3} hAlign="center">
                <OutfitFan outfit={o} size={92} hasDetails={false} />
                <Text type="supporting" justify="center">{o.reason}</Text>
                <Button label={isWorn(o) ? "Logged for today" : "Wear this instead"} variant="secondary" size="sm"
                  isDisabled={isWorn(o)} onClick={() => wear(o)} />
              </VStack>
            ))}
          </Grid>
        </VStack>
      )}
    </VStack>
  );
}
