import { describe, expect, it } from "vitest";
import { parseMhclo } from "./clothes.mjs";
import { checkLicence } from "./licences.mjs";

describe("parseMhclo", () => {
  it("reads bindings after a keyword line that sits between verts and its numbers", () => {
    const m = parseMhclo(["# license CC0", "name shoe", "x_scale 1 2 0.5", "verts 0", "material shoe.mhmat",
      "1 2 3 0.2 0.3 0.5 0.01 0.02 0.03", "7", "delete_verts", "4 5 6"].join("\n"));
    expect(m.header.license).toBe("CC0");
    expect(m.scale.x).toEqual({ a: 1, b: 2, den: 0.5 });
    expect(m.refs).toEqual([
      { v: [1, 2, 3], w: [0.2, 0.3, 0.5], d: [0.01, 0.02, 0.03] },
      { v: [7, 7, 7], w: [1, 0, 0], d: [0, 0, 0] },
    ]);
  });
});

describe("checkLicence", () => {
  const mhclo = (license) => (license ? `# author X\n# license ${license}\nname a\n` : "# A comment\nname a\n");
  const check = (packLicence, fileLicence) => {
    const text = mhclo(fileLicence);
    return checkLicence("pack", "a", { author: "X", license: packLicence, source: "s" }, text, parseMhclo(text).header);
  };
  it("accepts CC0 and CC-BY", () => {
    expect(check("CC0", "CC0").licence).toBe("CC0 1.0");
    expect(check("CC0", "CC-0").licence).toBe("CC0 1.0");
    expect(check("CC0").licence).toBe("CC0 1.0");
    expect(check("CC-BY", "CC-BY").licence).toBe("CC BY");
  });
  it("rejects an AGPL .mhclo even in a CC0 pack", () => {
    expect(() => check("CC0", "AGPL3 (see also external_tools_license)")).toThrow(/not CC0 or CC-BY/);
  });
  it("rejects a pack licence that is neither CC0 nor CC-BY", () => {
    expect(() => check("CC-BY-SA", "CC0")).toThrow(/not CC0 or CC-BY/);
  });
  it("rejects an asset whose pack and .mhclo disagree", () => {
    expect(() => check("CC-BY", "CC0")).toThrow(/pack says/);
  });
});
