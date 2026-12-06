import { describe, expect, it } from "vitest";
import { piecesHint } from "./piecesHint";

const HINT = "This looks like more than one piece. Tap the background to remove the extra one.";

describe("piecesHint", () => {
  it("is null for a single piece", () => {
    expect(piecesHint(1, "top")).toBeNull();
    expect(piecesHint(0, "top")).toBeNull();
  });
  it("hints when there are several pieces", () => {
    expect(piecesHint(2, "top")).toBe(HINT);
    expect(piecesHint(3, "bottom")).toBe(HINT);
  });
  it("exempts shoes, which come in pairs", () => {
    expect(piecesHint(2, "shoes")).toBeNull();
  });
});
