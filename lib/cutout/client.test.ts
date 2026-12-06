import { describe, expect, it } from "vitest";
import { PHOTO_MAX_BYTES } from "../photo";
import { checkImage } from "./client";

describe("checkImage", () => {
  it("rejects a 159 px long side as too small", () => {
    expect(checkImage(159, 100, 1000)).toBe("too-small");
    expect(checkImage(100, 159, 1000)).toBe("too-small");
  });

  it("accepts a 160 px long side", () => {
    expect(checkImage(160, 40, 1000)).toBeNull();
  });

  it("rejects files over PHOTO_MAX_BYTES as too large", () => {
    expect(checkImage(4000, 3000, PHOTO_MAX_BYTES + 1)).toBe("too-large");
    expect(checkImage(4000, 3000, PHOTO_MAX_BYTES)).toBeNull();
  });
});
