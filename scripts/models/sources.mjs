// MakeHuman source files, pinned so the build can be repeated: the base mesh and targets at one
// commit of the MakeHuman repository (licence: makehuman/LICENSE.md §C, CC0 1.0), and the CC0 asset
// packs the clothes come from (licences per asset, read from each pack: see licences.mjs).
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { zipEntries, zipRead } from "./zip.mjs";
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

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

/** The bytes of `local`, downloaded from `url` first if needed; the hash is checked before writing. */
async function cached(local, url, want) {
  if (!existsSync(local)) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
    const bytes = Buffer.from(await res.arrayBuffer());
    if (sha256(bytes) !== want) throw new Error(`${url}: sha256 ${sha256(bytes)}, expected ${want}`);
    mkdirSync(dirname(local), { recursive: true });
    writeFileSync(local, bytes);
  }
  const bytes = readFileSync(local);
  if (sha256(bytes) !== want) throw new Error(`${local}: sha256 ${sha256(bytes)}, expected ${want}`);
  return bytes;
}

/** Returns the text of a source file, downloading it into the cache first if needed. */
export async function source(path) {
  const want = FILES[path];
  if (want === undefined) throw new Error(`${path} is not a pinned source`);
  return (await cached(join(CACHE, path), BASE_URL + path, want)).toString("utf8");
}

// MakeHuman community asset packs (CC0 downloads), pinned by URL and SHA-256.
const PACK_URL = "https://files2.makehumancommunity.org/asset_packs";
export const PACKS = Object.fromEntries(Object.entries({
  makehuman_system_assets: "b542127a8e25547c7c29c19f2d1d2adb9a664c80396ecd694095dbc8028a0107",
  shirts01: "a5a723b0e84a109bb190fcfeac7f1de4138d875da3e30fe5b3340eac9f38bcd3",
  pants01: "e4e0ec60db34f279be291a83cfd7b342a7c5cf09bb7676682a5f39f4f6ac4ad9",
  skirts01: "293fa0c15e28e8dcea8dfff20cae31aa4b0d1268a6e6ba0a53a92ebb0f36c882",
  dress01: "f49ba54a3c93acd3c3307cc5a96cfc65daf8abfed9212a7e580791d821c9e93a",
  hats01: "97b70d7bd90e74ee87a49faeb7c4a1b2762b311902974db575851daaae05b50e",
  shoes01: "ded3f70428505eabbf1f6d7b5f61196a7366ef20757103d276ad0ed336c35ada",
}).map(([pack, sha]) => [pack, { url: `${PACK_URL}/${pack}/${pack}_cc0.zip`, sha256: sha }]));

const packs = new Map();

/** A pack's zip entries, downloading the pack into the cache first if needed. */
export async function pack(name) {
  if (!packs.has(name)) {
    const p = PACKS[name];
    if (!p) throw new Error(`${name} is not a pinned asset pack`);
    const buf = await cached(join(CACHE, "packs", `${name}_cc0.zip`), p.url, p.sha256);
    const entries = zipEntries(buf);
    packs.set(name, (path) => {
      const e = entries.get(path);
      if (!e) throw new Error(`${name}: no ${path}`);
      return zipRead(buf, e).toString("utf8");
    });
  }
  return packs.get(name);
}
