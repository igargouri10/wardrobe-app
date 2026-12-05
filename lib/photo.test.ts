import { describe, expect, it } from "vitest";
import { dominantColor, nearestColor } from "./photo";
import { itemSchema } from "./model";

const block = (parts: [number, [number, number, number]][]) => {
  const px: number[] = [];
  for (const [count, [r, g, b]] of parts) for (let i = 0; i < count; i++) px.push(r, g, b, 255);
  return new Uint8ClampedArray(px);
};

describe("photo color", () => {
  it("maps RGB to the closest named color", () => {
    expect(nearestColor(20, 20, 22)).toBe("black");
    expect(nearestColor(36, 52, 107)).toBe("indigo");
    expect(nearestColor(200, 50, 45)).toBe("red");
    expect(nearestColor(250, 250, 248)).toBe("white");
  });
  it("ignores a white studio background around the garment", () => {
    expect(dominantColor(block([[55, [250, 250, 250]], [45, [31, 42, 77]]]))).toBe("navy");
  });
  it("still says white for a white tee filling the frame", () => {
    expect(dominantColor(block([[80, [248, 248, 245]], [20, [120, 120, 120]]]))).toBe("white");
  });
  it("skips transparent pixels", () => {
    const px = block([[10, [200, 50, 45]]]);
    const clear = new Uint8ClampedArray(40); // 10 fully transparent pixels
    expect(dominantColor(new Uint8ClampedArray([...px, ...clear]))).toBe("red");
  });
});

describe("item photo field", () => {
  const base = { id: "a", category: "top", type: "t-shirt", color: "white", pattern: "plain", sizeLabel: "M",
    fit: "regular", formality: 1, seasons: [], status: "clean", addedOn: "2026-12-05" };
  it("accepts a small JPEG data URL and rejects anything else", () => {
    expect(itemSchema.safeParse({ ...base, photo: "data:image/jpeg;base64,/9j/4AAQSk==" }).success).toBe(true);
    expect(itemSchema.safeParse({ ...base, photo: "https://example.com/x.jpg" }).success).toBe(false);
    expect(itemSchema.safeParse({ ...base, photo: "data:image/svg+xml;base64,PHN2Zz4=" }).success).toBe(false);
  });
});
