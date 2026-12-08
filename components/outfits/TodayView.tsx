"use client";

import { useMemo, useState } from "react";
import { VStack, HStack } from "@astryxdesign/core/Stack";
import { Grid } from "@astryxdesign/core/Grid";
import { Heading, Text } from "@astryxdesign/core/Text";
import { Button } from "@astryxdesign/core/Button";
import { Divider } from "@astryxdesign/core/Divider";
import { useWardrobe } from "@/components/WardrobeProvider";
import OutfitFan from "./OutfitFan";
import OccasionPicker from "./OccasionPicker";
import LineSwitch from "./LineSwitch";
import StylePicker, { stylesFor } from "./StylePicker";
import WhyThisWorks from "./WhyThisWorks";
import MissingPieces from "./MissingPieces";
import { suggest, type Outfit } from "@/lib/outfits";
import { rulesFor, type Line, type OccasionId } from "@/lib/occasions";
import { styleById } from "@/lib/styles";
import { localToday, monthDay, weekdayLong } from "@/lib/dates";
import { mondayOf } from "@/lib/planner";
import { fromItems, toQuery, type TryOnCtx } from "@/lib/tryon/state";

/** The try-on page opened from the nav starts from the occasion and style last chosen here (spec §11a). */
const rememberForTryOn = (occasion: OccasionId, style: string | null, line: Line) => {
  try { sessionStorage.setItem("tryon:ctx", JSON.stringify({ occasion, style, line })); } catch { /* storage blocked: the try-on falls back to casual */ }
};
const tryOnHref = (o: Outfit, ctx: TryOnCtx) => `/try-on?${toQuery(null, fromItems(o.items), ctx)}`;

export default function TodayView() {
  const { status, state, logWear } = useWardrobe();
  const today = useMemo(() => localToday(), []);
  const planned = state?.plan && state.plan.weekStart === mondayOf(today)
    ? state.plan.days[(new Date(`${today}T12:00:00Z`).getUTCDay() + 6) % 7] : undefined;
  const [occasionSel, setOccasionSel] = useState<OccasionId | null>(null);
  const [lineSel, setLineSel] = useState<Line | null>(null);
  const [styleSel, setStyleSel] = useState<string | null | undefined>(undefined); // undefined = not touched: use the plan's
  const [seed, setSeed] = useState(0);
  const [worn, setWorn] = useState<string | null>(null);
  const outfitsFor = state?.profile.outfitsFor ?? "both";
  const occasion: OccasionId = occasionSel ?? planned?.occasion ?? "casual";
  const line: Line = outfitsFor === "both" ? lineSel ?? planned?.line ?? "menswear" : outfitsFor;
  // The style refinement is optional: absent unless the person (or the plan) picked one that belongs to this occasion.
  const styleId = styleSel !== undefined ? styleSel : occasionSel === null ? planned?.style ?? null : null;
  const style = styleId && stylesFor(occasion).some((s) => s.id === styleId) ? styleById(styleId) : undefined;
  const rules = rulesFor(occasion, line);
  const reset = () => { setSeed(0); setWorn(null); };

  const result = useMemo(
    () => (state ? suggest(state.items, { rules, style, date: today, wearLog: state.wearLog, offset: seed }) : null),
    [state, rules, style, today, seed],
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

      <VStack gap={4} hAlign="center">
        <OccasionPicker value={occasion} line={line}
          onChange={(id) => { setOccasionSel(id); setStyleSel(null); rememberForTryOn(id, null, line); reset(); }} />
        <HStack gap={4} wrap="wrap" hAlign="center" vAlign="end">
          <LineSwitch outfitsFor={outfitsFor} value={line} onChange={(l) => { setLineSel(l); rememberForTryOn(occasion, style?.id ?? null, l); reset(); }} />
          <StylePicker occasion={occasion} value={style?.id ?? null} onChange={(id) => { setStyleSel(id); rememberForTryOn(occasion, id, line); reset(); }} />
        </HStack>
      </VStack>

      {state.items.length === 0 ? (
        <VStack gap={3} hAlign="center">
          <Text type="body">Add clothes to get outfits</Text>
          <Button label="Go to my wardrobe" variant="primary" href="/wardrobe" />
        </VStack>
      ) : result.best ? (
        <VStack gap={5} hAlign="center">
          <OutfitFan outfit={result.best} />
          {result.missing.length > 0 && <Text type="label">Incomplete outfit: some pieces are missing</Text>}
          <Text type="body" justify="center" textWrap="balance">{result.best.reason}</Text>
          <MissingPieces missing={result.missing} rules={rules} line={line} />
          {result.missing.length > 0 ? (
            <HStack gap={3} wrap="wrap" hAlign="center">
              <Button label="Go to my wardrobe" variant="secondary" href="/wardrobe" />
              <Button label="Try on" variant="secondary" href={tryOnHref(result.best, { line, occasion, style: style?.id ?? null })} />
            </HStack>
          ) : (
            <HStack gap={3} wrap="wrap" hAlign="center">
              <Button label={isWorn(result.best) ? "Logged for today" : "I'm wearing this"} variant="primary"
                isDisabled={isWorn(result.best)} onClick={() => wear(result.best!)} />
              <Button label="Show me another" variant="secondary" onClick={() => { setSeed((s) => s + 1); setWorn(null); }} />
              <Button label="Try on" variant="secondary" href={tryOnHref(result.best, { line, occasion, style: style?.id ?? null })} />
            </HStack>
          )}
          <WhyThisWorks rules={rules} ruleIds={result.best.ruleIds} />
          {result.missing.length === 0 && (
            <Text type="supporting" color="secondary" justify="center">
              Logging what you wear keeps the same pieces from coming back tomorrow.
            </Text>
          )}
        </VStack>
      ) : (
        <VStack gap={3} hAlign="center">
          {result.missing.length > 0 ? <MissingPieces missing={result.missing} rules={rules} line={line} /> : <Text type="body">No outfit: add more clean clothes.</Text>}
          <Button label="Go to my wardrobe" variant="primary" href="/wardrobe" />
        </VStack>
      )}

      {result.missing.length === 0 && result.alternatives.length > 0 && (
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
