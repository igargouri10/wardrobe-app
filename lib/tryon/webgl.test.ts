import { afterEach, describe, expect, it, vi } from "vitest";
import { hasWebGL } from "./webgl";

const fakeDocument = (getContext: () => unknown) => ({ createElement: () => ({ getContext }) });

describe("hasWebGL", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("false on the server", () => {
    expect(hasWebGL()).toBe(false);
  });
  it("true when a WebGL 2 context is made", () => {
    vi.stubGlobal("document", fakeDocument(() => ({})));
    expect(hasWebGL()).toBe(true);
  });
  it("false when the context is null or throws", () => {
    vi.stubGlobal("document", fakeDocument(() => null));
    expect(hasWebGL()).toBe(false);
    vi.stubGlobal("document", fakeDocument(() => { throw new Error("blocked"); }));
    expect(hasWebGL()).toBe(false);
  });
});
