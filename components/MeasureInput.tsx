"use client";

import { HStack, StackItem } from "@astryxdesign/core/Stack";
import { NumberInput } from "@astryxdesign/core/NumberInput";
import { Button } from "@astryxdesign/core/Button";
import { Icon } from "@astryxdesign/core/Icon";
import { MinusIcon, PlusIcon } from "@heroicons/react/20/solid";

/**
 * A number field you can type into, with − and + buttons that stay visible on touch screens too
 * (house rule: every number input allows typing and −/+).
 */
export default function MeasureInput({
  label, value, onChange, min, max, step, unit, description,
}: {
  label: string;
  value: number | undefined;
  onChange: (v: number | undefined) => void;
  min: number;
  max: number;
  step: number;
  unit?: string;
  description?: string;
}) {
  const clamp = (v: number) => Math.min(max, Math.max(min, Math.round(v / step) * step));
  const start = value ?? Math.round((min + max) / 2 / step) * step;
  return (
    <HStack gap={2} vAlign="end">
      <Button label={`Decrease ${label.toLowerCase()}`} isIconOnly icon={<Icon icon={MinusIcon} />} variant="secondary"
        isDisabled={value !== undefined && value <= min}
        onClick={() => onChange(clamp(start - step))} />
      <StackItem size="fill">
      <NumberInput
        width="100%"
        label={label}
        description={description}
        value={value ?? null}
        onChange={(v) => onChange(v === null || Number.isNaN(v) ? undefined : clamp(v))}
        min={min}
        max={max}
        step={step}
        units={unit}
        hasClear
        isOptional
        isWheelEnabled={false}
      />
      </StackItem>
      <Button label={`Increase ${label.toLowerCase()}`} isIconOnly icon={<Icon icon={PlusIcon} />} variant="secondary"
        isDisabled={value !== undefined && value >= max}
        onClick={() => onChange(clamp(start + step))} />
    </HStack>
  );
}
