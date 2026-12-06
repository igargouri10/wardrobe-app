"use client";

import { useEffect, useMemo } from "react";
import { VStack, HStack } from "@astryxdesign/core/Stack";
import { Heading, Text } from "@astryxdesign/core/Text";
import { Button } from "@astryxdesign/core/Button";
import { Selector } from "@astryxdesign/core/Selector";
import { ToggleButton } from "@astryxdesign/core/ToggleButton";
import { Divider } from "@astryxdesign/core/Divider";
import { useWardrobe } from "@/components/WardrobeProvider";
import ItemVisual from "@/components/ItemVisual";
import OutlinedLabel from "./OutlinedLabel";
import { STYLES } from "@/lib/styles";
import { addDays, mondayOf, planWeek } from "@/lib/planner";
import { itemName, type Plan } from "@/lib/model";
import { localToday, monthDay, weekdayLong, weekdayShort } from "@/lib/dates";

const STYLE_OPTIONS = STYLES.map((s) => ({ value: s.id, label: s.label }));
const DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

function freshPlan(weekStart: string, style = "minimalist"): Plan {
  return { weekStart, styles: Array(7).fill(style), locked: {}, laundryDay: null, seed: 1 };
}

export default function WeekView() {
  const { status, state, setPlan, logWear } = useWardrobe();
  const today = useMemo(() => localToday(), []);
  const monday = mondayOf(today);
  const plan = state?.plan && state.plan.weekStart === monday ? state.plan : null;

  // A plan from an earlier week starts over, keeping the styles the person picked.
  useEffect(() => {
    if (state && !plan) setPlan({ ...freshPlan(monday), styles: state.plan?.styles ?? Array(7).fill("minimalist") });
  }, [state, plan, monday, setPlan]);

  const days = useMemo(() => (state && plan ? planWeek(state.items, { ...plan, line: state.profile.outfitsFor === "womenswear" ? "womenswear" : "menswear" }, state.wearLog.filter((w) => w.date < monday)) : []),
    [state, plan, monday]);

  if (status === "error") return <Text type="body">This browser blocked local storage, so the app can&apos;t save anything here.</Text>;
  if (!state || !plan) return <Text type="body" color="secondary">Planning your week…</Text>;

  const change = (patch: Partial<Plan>) => setPlan({ ...plan, ...patch });
  const allSame = plan.styles.every((s) => s === plan.styles[0]);

  return (
    <VStack gap={8}>
      <VStack gap={2}>
        <Heading level={1}>Your week</Heading>
        <Text type="body" color="secondary">
          {`${monthDay(monday)} to ${monthDay(addDays(monday, 6))}. Each top is used once and bottoms and shoes at most twice, unless your wardrobe is too small; then the day says which rule was loosened.`}
        </Text>
      </VStack>

      <HStack gap={4} wrap="wrap" vAlign="end">
        <Selector label="Style for the whole week" value={allSame ? plan.styles[0] : undefined} placeholder="Mixed"
          options={STYLE_OPTIONS} onChange={(v) => v && change({ styles: Array(7).fill(v) })} />
        <Selector label="Laundry day" value={plan.laundryDay === null ? "none" : String(plan.laundryDay)}
          description="Clothes in the laundry come back the next day."
          options={[{ value: "none", label: "No laundry this week" }, ...DAY_NAMES.map((d, i) => ({ value: String(i), label: d }))]}
          onChange={(v) => change({ laundryDay: v === null || v === "none" ? null : Number(v) })} />
        <Button label="Shuffle the week" variant="secondary" onClick={() => change({ seed: (plan.seed % 999_999) + 1 })} />
      </HStack>

      <VStack gap={0}>
        {days.map((day, i) => {
          const isToday = day.date === today;
          const locked = !!plan.locked[String(i)];
          return (
            <VStack key={day.date} gap={4} paddingBlock={5}>
              {i > 0 && <Divider />}
              <HStack gap={6} wrap="wrap" vAlign="center">
                <VStack gap={1} width={170}>
                  <OutlinedLabel text={weekdayShort(day.date)} />
                  <Heading level={2}>{`${weekdayLong(day.date)}${isToday ? " (today)" : ""}`}</Heading>
                  <Text type="supporting" color="secondary">{monthDay(day.date)}</Text>
                </VStack>

                <VStack gap={3}>
                  {day.outfit ? (
                    <HStack gap={2} wrap="wrap" role="list" aria-label={`Outfit for ${weekdayLong(day.date)}`}>
                      {day.outfit.items.map((it) => (
                        <VStack key={it.id} gap={1} hAlign="center" width={88} role="listitem">
                          <ItemVisual item={it} size={76} />
                          <Text type="supporting" justify="center">{itemName(it)}</Text>
                        </VStack>
                      ))}
                    </HStack>
                  ) : (
                    <Text type="body">{`No outfit: the app needs ${day.missing.join(", ") || "more clean clothes"}.`}</Text>
                  )}
                  {day.outfit && !day.isLocked && <Text type="supporting" color="secondary">{day.outfit.reason}</Text>}
                  {day.relaxed && <Text type="supporting">{day.relaxed}</Text>}
                </VStack>
              </HStack>

              <HStack gap={3} wrap="wrap" vAlign="end">
                <Selector label={`Style for ${weekdayLong(day.date)}`} size="sm" value={plan.styles[i]} options={STYLE_OPTIONS}
                  onChange={(v) => v && change({ styles: plan.styles.map((s, j) => (j === i ? v : s)) })} />
                <ToggleButton label={locked ? "Locked" : "Lock this day"} size="sm" isPressed={locked} isDisabled={!day.outfit}
                  onPressedChange={(pressed) => {
                    const next = { ...plan.locked };
                    if (pressed && day.outfit) next[String(i)] = day.outfit.items.map((it) => it.id);
                    else delete next[String(i)];
                    change({ locked: next });
                  }} />
                {isToday && day.outfit && (
                  <Button label="I'm wearing this today" size="sm" variant="primary"
                    onClick={() => logWear(day.outfit!.items.map((it) => it.id), today)} />
                )}
              </HStack>
            </VStack>
          );
        })}
      </VStack>
    </VStack>
  );
}
