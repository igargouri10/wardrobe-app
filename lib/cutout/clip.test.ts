import { describe, expect, it } from "vitest";
import { TYPES } from "../model";
import { clipLabels } from "./models";

describe("clipLabels", () => {
  it("clipLabels covers every type exactly once", () => {
    const labels = clipLabels();
    const types = labels.map((l) => l.type);
    expect(types.length).toBe(TYPES.length);
    expect(new Set(types)).toEqual(new Set(TYPES.map((t) => t.value)));
  });

  it("chinos prompt is overridden", () => {
    const chinos = clipLabels().find((l) => l.type === "chinos");
    expect(chinos?.prompt).toBe("a photo of khaki chino trousers");
  });

  it("uses 'a photo of {label lowercase}' by default", () => {
    expect(clipLabels().find((l) => l.type === "running-shoes")?.prompt).toBe("a photo of running shoes");
  });
});
