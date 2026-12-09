import { describe, expect, it } from "vitest";
import { customShoeFor } from "./custom";

describe("customShoeFor", () => {
  it("finds the model of a photographed shoe", () => {
    expect(customShoeFor("/sample/adidas-sneakers.webp")).toBe("custom/adidas-sneaker.glb");
    expect(customShoeFor("/sample/converse-high-tops.webp")).toBe("custom/converse-high-top.glb");
    expect(customShoeFor("/sample/orange-running-shoes.webp")).toBe("custom/orange-running-shoe.glb");
  });
  it("is null for other photos, uploads and nothing", () => {
    expect(customShoeFor("/sample/white-tee.webp")).toBeNull();
    expect(customShoeFor("data:image/webp;base64,AAAA")).toBeNull();
    expect(customShoeFor("toString")).toBeNull();
    expect(customShoeFor(null)).toBeNull();
  });
});
