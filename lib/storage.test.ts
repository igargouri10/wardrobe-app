import { afterEach, describe, expect, it, vi } from "vitest";
import { storageUsage } from "./storage";

afterEach(() => vi.unstubAllGlobals());

describe("storageUsage", () => {
  it("returns usage and quota", async () => {
    vi.stubGlobal("navigator", { storage: { estimate: async () => ({ usage: 5, quota: 10 }) } });
    expect(await storageUsage()).toEqual({ used: 5, quota: 10 });
  });
  it("is null when the browser can't estimate", async () => {
    vi.stubGlobal("navigator", {});
    expect(await storageUsage()).toBeNull();
  });
  it("is null when estimate throws", async () => {
    vi.stubGlobal("navigator", { storage: { estimate: async () => { throw new Error("no"); } } });
    expect(await storageUsage()).toBeNull();
  });
});
