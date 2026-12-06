import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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

// A scripted stand-in for the worker: each request gets the next reply, or a throw on postMessage.
describe("worker protocol", () => {
  type Req = { kind: string; id: string; bitmap?: unknown };
  const sent: Req[] = [];
  let script: ((req: Req) => unknown)[] = [];
  let throwOnPost = false;

  class FakeWorker {
    onmessage: ((e: { data: unknown }) => void) | null = null;
    onerror: (() => void) | null = null;
    postMessage(req: Req) {
      if (throwOnPost) throw new DOMException("could not be cloned", "DataCloneError");
      sent.push(req);
      if (req.kind === "config") return;
      const reply = script.shift()?.(req);
      queueMicrotask(() => this.onmessage?.({ data: reply }));
    }
    terminate() {}
  }

  async function load() {
    vi.resetModules();
    vi.doMock("../photo", async (orig) => ({ ...(await orig<typeof import("../photo")>()), decodePhoto: async () => ({ width: 400, height: 400, close() {} }) }));
    return import("./client");
  }
  const file = new File([new Uint8Array(10)], "a.jpg", { type: "image/jpeg" });
  const ok = (id: string) => ({ id, result: { ok: true, id, dataUrl: "data:image/webp;base64,AAAA", guesses: [], color: "navy", pieces: 1 } });

  beforeEach(() => {
    sent.length = 0;
    script = [];
    throwOnPost = false;
    vi.stubGlobal("Worker", FakeWorker);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("refine re-sends the photo after a cache miss and returns the edited cut", async () => {
    const { refine } = await load();
    script = [(r) => ({ id: r.id, miss: true }), (r) => ok(r.id)];
    const r = await refine("p1", [{ x: 0.5, y: 0.5, positive: false }], file);
    expect(r.ok).toBe(true);
    expect(sent.map((s) => [s.kind, !!s.bitmap])).toEqual([["refine", false], ["refine", true]]);
  });

  it("refine does not re-send the photo on a cache hit", async () => {
    const { refine } = await load();
    script = [(r) => ok(r.id)];
    expect((await refine("p1", [{ x: 0.1, y: 0.1, positive: true }], file)).ok).toBe(true);
    expect(sent).toHaveLength(1);
  });

  it("refine retries with the photo after a WASM restart, and fails cleanly without it", async () => {
    const { refine } = await load();
    script = [(r) => ({ id: r.id, restart: true }), (r) => ok(r.id)];
    expect((await refine("p1", [{ x: 0.1, y: 0.1, positive: true }], file)).ok).toBe(true);
    script = [(r) => ({ id: r.id, miss: true })];
    const none = await refine("p2", [{ x: 0.1, y: 0.1, positive: true }]);
    expect(none).toMatchObject({ ok: false, reason: "model-failed" });
  });

  it("cutOut never rejects when postMessage throws", async () => {
    const { cutOut } = await load();
    throwOnPost = true;
    await expect(cutOut(file)).resolves.toMatchObject({ ok: false, reason: "model-failed" });
  });
});
