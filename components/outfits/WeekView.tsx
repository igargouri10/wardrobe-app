"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { VStack, HStack } from "@astryxdesign/core/Stack";
import { Heading, Text } from "@astryxdesign/core/Text";
import { Button } from "@astryxdesign/core/Button";
import { Selector } from "@astryxdesign/core/Selector";
import { ToggleButton } from "@astryxdesign/core/ToggleButton";
import { Divider } from "@astryxdesign/core/Divider";
import { useToast } from "@astryxdesign/core/Toast";
import Flip from "@/components/motion/Flip";
import LockIcon from "@/components/motion/LockIcon";
import MoveControl from "@/components/motion/MoveControl";
import { useLatest, useUndo } from "@/components/motion/useUndo";
import { useReorder } from "@/components/motion/useReorder";
import { swapItems } from "@/lib/motion";
import { useWardrobe } from "@/components/WardrobeProvider";
import ItemVisual from "@/components/ItemVisual";
import OutlinedLabel from "./OutlinedLabel";
import LineSwitch from "./LineSwitch";
import MissingPieces from "./MissingPieces";
import { OCCASION_IDS, rulesFor, type Line, type OccasionId } from "@/lib/occasions";
import { defaultLine } from "@/lib/migrate";
import { addDays, mondayOf, planWeek, swapDays, withProfileLine } from "@/lib/planner";
import { itemName, type Plan } from "@/lib/model";
import { localToday, monthDay, weekdayLong, weekdayShort } from "@/lib/dates";
import { fromItems, toQuery } from "@/lib/tryon/state";

/** Occasion options labelled by the rules of the given line (so womenswear days read right). */
const occasionOptions = (line: Line) => OCCASION_IDS.map((id) => ({ value: id, label: rulesFor(id, line).label }));
const DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

function freshPlan(weekStart: string, days: Plan["days"]): Plan {
  return { weekStart, days, locked: {}, laundryDay: null, seed: 1 };
}

export default function WeekView() {
  const { status, state, setPlan, logWear } = useWardrobe();
  const today = useMemo(() => localToday(), []);
  const monday = mondayOf(today);
  const outfitsFor = state?.profile.outfitsFor;
  // The profile's line wins over whatever line was stored with the plan, unless the profile says "both".
  const stored = state?.plan && state.plan.weekStart === monday ? state.plan : null;
  const plan = useMemo(() => (stored ? { ...stored, days: withProfileLine(stored.days, outfitsFor) } : null), [stored, outfitsFor]);

  // A plan from an earlier week starts over, keeping the styles the person picked.
  useEffect(() => {
    if (state && !plan) setPlan(freshPlan(monday, withProfileLine(state.plan?.days ?? Array(7).fill({ occasion: "casual", line: defaultLine(state.profile.outfitsFor) }), state.profile.outfitsFor)));
  }, [state, plan, monday, setPlan]);

  const days = useMemo(() => (state && plan ? planWeek(state.items, plan, state.wearLog.filter((w) => w.date < monday)) : []),
    [state, plan, monday]);

  // Each outfit keeps its row while it moves; the days stay where they are.
  const [rows, setRows] = useState(() => DAY_NAMES.map((_, i) => `row${i}`));
  const list = useRef<HTMLDivElement>(null);
  const latest = useLatest(plan);
  const undo = useUndo();
  const toast = useToast();
  const reorder = useReorder({
    root: list, ids: rows, arrange: swapItems,
    onMove: (id, order) => {
      if (!state || !plan) return;
      const from = rows.indexOf(id);
      const to = order.indexOf(id);
      const swapped = swapDays(state.items, plan, from, to, state.wearLog.filter((w) => w.date < monday));
      if (!swapped.ok) {
        toast({ body: `${itemName(swapped.item)} can't move to ${DAY_NAMES[swapped.day]}: still in the laundry.`, uniqueID: "undo" });
        return;
      }
      setPlan(swapped.plan);
      setRows(order);
      undo(`${DAY_NAMES[from]} and ${DAY_NAMES[to]} swapped. ${Object.keys(swapped.plan.locked).length} days are now locked, so the week stays as you see it.`, () => {
        if (latest.current) setPlan({ ...latest.current, days: plan.days, locked: plan.locked });
        setRows(rows);
      });
    },
  });

  if (status === "error") return <Text type="body">This browser blocked local storage, so the app can&apos;t save anything here.</Text>;
  if (!state || !plan) return <Text type="body" color="secondary">Planning your week…</Text>;

  if (state.items.length === 0) {
    return (
      <VStack gap={3} hAlign="center">
        <Heading level={1}>Your week</Heading>
        <Text type="body">Add clothes to get outfits</Text>
        <Button label="Go to my wardrobe" variant="primary" href="/wardrobe" />
      </VStack>
    );
  }

  const change = (patch: Partial<Plan>) => setPlan({ ...plan, ...patch });
  const allSame = plan.days.every((d) => d.occasion === plan.days[0].occasion);
  // The profile decides the line unless it says "both"; the week switch then sets every day.
  const weekLine: Line = plan.days[0].line;
  const setLine = (line: Line) => change({ days: plan.days.map((d) => ({ ...d, line })) });

  return (
    <VStack gap={8}>
      <VStack gap={2}>
        <Heading level={1}>Your week</Heading>
        <Text type="body" color="secondary">
          {`${monthDay(monday)} to ${monthDay(addDays(monday, 6))}. Each top is used once and bottoms and shoes at most twice, unless your wardrobe is too small; then the day says which rule was loosened. Drag an outfit by its handle, or use the arrow keys on the handle, to swap two days.`}
        </Text>
      </VStack>

      <HStack gap={4} wrap="wrap" vAlign="end">
        <Selector label="Occasion for the whole week" value={allSame ? plan.days[0].occasion : undefined} placeholder="Mixed"
          options={occasionOptions(weekLine)} onChange={(v) => v && change({ days: plan.days.map((d) => ({ line: d.line, occasion: v as OccasionId })) })} />
        <LineSwitch outfitsFor={outfitsFor ?? "both"} value={weekLine} onChange={setLine} />
        <Selector label="Laundry day" value={plan.laundryDay === null ? "none" : String(plan.laundryDay)}
          description="Clothes in the laundry come back the next day."
          options={[{ value: "none", label: "No laundry this week" }, ...DAY_NAMES.map((d, i) => ({ value: String(i), label: d }))]}
          onChange={(v) => change({ laundryDay: v === null || v === "none" ? null : Number(v) })} />
        <Button label="Shuffle the week" variant="secondary" onClick={() => change({ seed: (plan.seed % 999_999) + 1 })} />
      </HStack>

      <VStack gap={0} ref={list} className="mo-list">
        <Flip root={list} token={reorder.order.join()} held={reorder.held} />
        {reorder.order.map((row, i) => {
          // While an outfit is dragged, the rows show the swap before it is saved.
          const was = rows.indexOf(row);
          if (!days[was]) return null;
          const day = { ...days[was], date: days[i].date };
          const isToday = day.date === today;
          const locked = !!plan.locked[String(was)];
          return (
            <VStack key={row} data-flip={row} data-dragging={reorder.dragging === row ? "true" : undefined} className="mo-drag" gap={4} paddingBlock={5}>
              {i > 0 && <Divider />}
              <HStack gap={6} wrap="wrap" vAlign="center">
                <VStack gap={1} width={170}>
                  <OutlinedLabel text={weekdayShort(day.date)} />
                  <Heading level={2}>{`${weekdayLong(day.date)}${isToday ? " (today)" : ""}`}</Heading>
                  <HStack gap={2} vAlign="center">
                    <Text type="supporting" color="secondary">{monthDay(day.date)}</Text>
                    <MoveControl id={row} name={`${weekdayLong(day.date)}'s outfit`} reorder={reorder} isFirst={i === 0} isLast={i === 6} />
                  </HStack>
                </VStack>

                <VStack gap={3}>
                  {day.outfit && (
                    <HStack gap={2} wrap="wrap" role="list" aria-label={`Outfit for ${weekdayLong(day.date)}`}>
                      {day.outfit.items.map((it) => (
                        <VStack key={it.id} gap={1} hAlign="center" width={88} role="listitem">
                          <ItemVisual item={it} size={76} />
                          <Text type="supporting" justify="center">{itemName(it)}</Text>
                        </VStack>
                      ))}
                    </HStack>
                  )}
                  {day.outfit && day.missing.length > 0 && <Text type="label">Incomplete outfit</Text>}
                  {!day.outfit && day.missing.length === 0 && <Text type="body">No outfit: add more clean clothes.</Text>}
                  <MissingPieces missing={day.missing} rules={rulesFor(day.occasion, day.line)} line={day.line} />
                  {day.outfit && !day.isLocked && <Text type="supporting" color="secondary">{day.outfit.reason}</Text>}
                  {day.relaxed && <Text type="supporting">{day.relaxed}</Text>}
                </VStack>
              </HStack>

              <HStack gap={3} wrap="wrap" vAlign="end">
                <Selector label={`Occasion for ${weekdayLong(day.date)}`} size="sm" value={plan.days[was].occasion} options={occasionOptions(plan.days[was].line)}
                  onChange={(v) => v && change({ days: plan.days.map((d, j) => (j === was ? { line: d.line, occasion: v as OccasionId } : d)) })} />
                <ToggleButton label={locked ? "Locked" : "Lock this day"} size="sm" isPressed={locked} icon={<LockIcon isLocked={locked} />} isDisabled={!day.outfit || (day.missing.length > 0 && !locked)}
                  onPressedChange={(pressed) => {
                    const next = { ...plan.locked };
                    if (pressed && day.outfit) next[String(was)] = day.outfit.items.map((it) => it.id);
                    else delete next[String(was)];
                    change({ locked: next });
                  }} />
                {day.outfit && (
                  <Button label="Try on" size="sm" variant="secondary" href={`/try-on?${toQuery(day.date, fromItems(day.outfit.items), { line: day.line, occasion: day.occasion, style: day.style })}`} />
                )}
                {isToday && day.outfit && day.missing.length === 0 && (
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
