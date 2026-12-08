// CC0 MakeHuman source files, pinned to one commit so the build can be repeated.
// Licence: makehuman/LICENSE.md §C ("These assets have been released under CC0 1.0 Universal").
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const COMMIT = "3c701a8e52f09e69922e8b598d23be2d7dfc49e3";
export const BASE_URL = `https://raw.githubusercontent.com/makehumancommunity/makehuman/${COMMIT}/makehuman/data/`;

// path under BASE_URL -> sha256 (checked on every build; a mismatch stops it)
export const FILES = {
  "3dobjs/base.obj":
    "8e761e6624b8f54536409135d1636da63b32486a90d4897f84e121d144f6fb4c",
  "targets/macrodetails/caucasian-female-young.target":
    "118379f6e8ba9266247fdb8788a20e1df40a239f97ced0b9905bcbcc74f6e820",
  "targets/macrodetails/african-female-young.target":
    "92d61eeb3c164b421fd5a7c3537ee45e7e1a51de4d49bf312e19c3df2be1d8fc",
  "targets/macrodetails/asian-female-young.target":
    "617d77ead49043461b6dfec9736a34885c8eb6866b88db02ef13c3db015d537d",
  "targets/macrodetails/caucasian-male-young.target":
    "70e228ba7164737dae664454394536fc5935fa48d333c1a97d77e2dc6eacc5f5",
  "targets/macrodetails/african-male-young.target":
    "894abc1fbb3d28543a51fef16f89d5d4bdf9aa2e1534413339811a3d47818b7d",
  "targets/macrodetails/asian-male-young.target":
    "ed2e8c191cb6b87b4a2d97c80486acb2604fa549316c7aa2a738a5d5a14334dc",
  "targets/macrodetails/universal-female-young-averagemuscle-averageweight.target":
    "4ba5396ddabda448ece15650a566fbebfbb10239256ccb201e8f883429e12249",
  "targets/macrodetails/universal-male-young-averagemuscle-averageweight.target":
    "4ba5396ddabda448ece15650a566fbebfbb10239256ccb201e8f883429e12249",
  "targets/measure/measure-bust-circ-incr.target":
    "46394c7f9cdfac31654f14950b57bbfb874c9a2fa68e48c9cc3e7bba619b75f4",
  "targets/measure/measure-bust-circ-decr.target":
    "3d4c9f8c7d084e4d6c35ffc3a798bc35bdbe80fd56929d03e0c6f1b31ec5c736",
  "targets/measure/measure-waist-circ-incr.target":
    "4949212ec9a5e227b177a029ee42b0be3fd3b273a211bc91c6f4d4dbf0334856",
  "targets/measure/measure-waist-circ-decr.target":
    "6a976bd7819fa037a290b381bb3e04dfd04220dddeac194c476472295d2baba8",
  "targets/measure/measure-hips-circ-incr.target":
    "e4294db231dd3283680e6be4b9d3d8d81aa7c575a32f937f8d0751b1ec3d6512",
  "targets/measure/measure-hips-circ-decr.target":
    "8a98e80047ab89148d60067aad3b452ce715eadcaf7a1e28402140dd1ac8fb11",
};

export const CACHE = join(dirname(fileURLToPath(import.meta.url)), ".cache");

/** Returns the text of a source file, downloading it into the cache first if needed. */
export async function source(path) {
  const local = join(CACHE, path);
  if (!existsSync(local)) {
    const res = await fetch(BASE_URL + path);
    if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
    mkdirSync(dirname(local), { recursive: true });
    writeFileSync(local, Buffer.from(await res.arrayBuffer()));
  }
  const bytes = readFileSync(local);
  const sha = createHash("sha256").update(bytes).digest("hex");
  const want = FILES[path];
  if (want === undefined) throw new Error(`${path} is not a pinned source`);
  if (want && want !== sha) throw new Error(`${path}: sha256 ${sha}, expected ${want}`);
  return bytes.toString("utf8");
}
