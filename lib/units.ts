// Measurements are stored in cm; the US display uses inches rounded to 0.5 in.
export const CM_PER_IN = 2.54;

export const cmToIn = (cm: number) => Math.round((cm / CM_PER_IN) * 2) / 2;
export const inToCm = (inches: number) => Math.round(inches * CM_PER_IN * 10) / 10;

export const toDisplay = (cm: number | undefined, system: "metric" | "us") =>
  cm === undefined ? undefined : system === "us" ? cmToIn(cm) : Math.round(cm);

export const fromDisplay = (value: number, system: "metric" | "us") =>
  system === "us" ? inToCm(value) : value;

/** Range limits in the display unit, rounded inward so they stay inside the cm range. */
export function displayRange(minCm: number, maxCm: number, system: "metric" | "us") {
  if (system === "metric") return { min: minCm, max: maxCm, step: 1, unit: "cm" };
  return { min: Math.ceil((minCm / CM_PER_IN) * 2) / 2, max: Math.floor((maxCm / CM_PER_IN) * 2) / 2, step: 0.5, unit: "in" };
}
