# M6 Photos, Occasions and Missing Pieces Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Users add clothes from their own photos (cut out on the device), get outfits for six occasions from a cited rulebook, and see a purchase suggestion only when a required piece is missing.

**Architecture:**
- **Cut-outs:** a Web Worker runs ormbg + SlimSAM + CLIP through Transformers.js. Pure mask functions live in `lib/cutout/mask.ts` so they can be unit-tested without models.
- **Occasion rules:** zod-validated JSON in `content/occasions/`. The outfit engine becomes slot-driven and reads those rules.
- **Missing pieces:** reuse the M4 replacement flow.
- **Delivery:** four PRs (M6a–M6d), each green in CI on its own.

**Tech Stack:** Next.js 16.4.6, React 19.3, TypeScript, Astryx 0.7.17, zod 3, idb-keyval, vitest, Playwright + axe, `@huggingface/transformers` (pin the exact version installed in Task 3; the test used 4.3.2).

**Spec:** `docs/superpowers/specs/2026-12-05-photos-occasions-design.md` (approved 2026-12-05). Read it before any task.

## Global Constraints

- **Privacy:**
  - Photos and body measurements never leave the device.
  - Only item labels (type, size, color, brand, maxPrice) go to `/api/listings`.
  - No AI provider. Models run in the browser.
- **Models (pin by commit hash):**
  - `onnx-community/ormbg-ONNX` (Apache-2.0)
  - `Xenova/slimsam-77-uniform` (Apache-2.0)
  - `Xenova/clip-vit-base-patch32` (MIT)
  - No segformer.
- **Mask:** final = SAM ∧ (ormbg alpha > 100). Keep components ≥ 25% of the largest. Crop with 4% padding. WebP q0.85, ≤ 600 KB binary. Schema cap: 800,000 characters of data URL.
- **Downscale:** longest side 640 px (`PHOTO_MAX`).
- **Wording:**
  - "fit confidence", never "guaranteed fit".
  - Rules are paraphrased, one sentence each, never quoted at length.
- **Rulebook sources:**
  - Each occasion × line file has ≥ 2 independent publishers.
  - Each source is published or updated ≤ 24 months before its `checked_on`.
  - No retailer blogs. No scraping; stop at any bot wall.
- **UI:**
  - Astryx components and tokens only: no raw div/span, no hex or px literals.
  - Keyboard first. axe reports 0 violations.
  - Number inputs accept typing and −/+.
- **Process:**
  - Branch + PR per milestone (m6a-photos, m6b-occasions, m6c-missing, m6d-sample).
  - Never push to main; never force-push.
  - $0 budget.
  - No deploy, account or portfolio change without the user's OK.
- **Commits:** end every commit message with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **A photo with no garment** (a blank wall, a pet), or the remover returns an empty mask. Expected: the card says "No clothing found in this photo" and offers "Use the whole photo"; nothing crashes. *Task 2, Task 4.*
2. **Two different garments in one photo** (shirt and jeans side by side). Expected: one cut-out, with the hint "This looks like more than one piece. Tap the background to remove the extra one." Shoes are exempt, since a pair is normal. *Task 2, Task 4.*
3. **A tiny or huge image** (under 160 px on the long side, or over 15 MB). Expected: a clear rejection message on that card only; the other cards keep processing. *Task 3.*
4. **A required piece exists but is in the laundry, or the wardrobe is empty.** Expected: "Your loafers are in the laundry" or "Add clothes to get outfits"; never a purchase suggestion for something owned. *Task 10.*
5. **Importing a v2 backup whose plan has a style id that no longer exists** (or a hand-edited file). Expected: it migrates to Casual and the import succeeds. *Task 8.*

---

## M6a — Photo pipeline and review list (branch `m6a-photos`)

### Task 1: Data model for new types, dress category, photos and profile line

**Files:**
- Modify: `lib/model.ts` (CATEGORIES, TYPES, itemSchema, profileSchema), `lib/garments.ts` (generic tile kinds)
- Test: `lib/model.test.ts`

**Interfaces:**
- Produces:
  - `Category` gains `"dress"`.
  - `TYPES` gains these entries: `blouse, tank, turtleneck, quarter-zip, dress-shirt, graphic-tee` (top); `skirt, sweatpants, leggings` (bottom); `dress, jumpsuit` (dress); `suit-jacket, cardigan` (outer); `oxfords, derbies, chelsea-boots, heels, flats, sandals, running-shoes, high-top-sneakers` (shoes); `tie, bag` (accessory).
  - `itemSchema.photo` accepts `^data:image/(jpeg|webp);base64,…$` up to 800,000 chars, or `^/sample/[a-z0-9-]+\.webp$`.
  - `itemSchema.photoSource?: "upload" | "cutout"`.
  - `profileSchema.outfitsFor: "menswear" | "womenswear" | "both"`, default `"both"`.

- [ ] **Step 1: Write failing tests** in `lib/model.test.ts`:
  - `"accepts a webp cut-out photo"`: `itemSchema.safeParse({...base, photo: "data:image/webp;base64,AAAA"}).success === true`.
  - `"accepts a sample photo path"`: `photo: "/sample/white-tee.webp"` → success.
  - `"rejects other photo urls"`: `"https://x.com/a.webp"` → failure.
  - `"dress type belongs to dress category"`: `{category:"dress", type:"dress"}` → success; `{category:"top", type:"dress"}` → failure.
  - `"profile defaults outfitsFor to both"`: `profileSchema.parse({}).outfitsFor === "both"`.
  - `"every type has a garment kind"`: `TYPES.every(t => typeof t.kind === "string")`.
- [ ] **Step 2: Run** `npx vitest run lib/model.test.ts`. Expected: the 5 new tests FAIL.
- [ ] **Step 3: Implement** in `lib/model.ts` and `lib/garments.ts`:
  - New types without their own artwork reuse the nearest existing `GarmentKind`: blouse→shirt, dress→shirt, skirt→shorts, heels/flats/sandals→loafer, running-shoes/high-top-sneakers→sneaker, tie/bag→belt.
  - `formality` defaults per new type go in the form defaults, not the schema.
- [ ] **Step 4: Run** `npm test && npm run typecheck`. Expected: PASS.
- [ ] **Step 5: Commit** `git commit -am "M6a: new clothing types, dress category, cut-out photos, outfitsFor"`

### Task 2: Pure mask functions

**Files:**
- Create: `lib/cutout/mask.ts`
- Test: `lib/cutout/mask.test.ts`

**Interfaces:**
- Produces (all on `Uint8Array` masks of length `w*h`, values 0/1, except `alpha` which is 0–255):
  - `pickPoints(alpha: Uint8Array, w: number, h: number): [number, number][]`: up to 4 points, each the pixel with alpha > 200 nearest one of the bbox quadrant centres (30%/70% across, 25%/75% down). Returns `[]` when no pixel has alpha > 200.
  - `combine(sam: Uint8Array, alpha: Uint8Array, threshold = 100): Uint8Array`
  - `keepLargePieces(mask: Uint8Array, w: number, h: number, ratio = 0.25): { mask: Uint8Array; pieces: number }`: 4-connected; keeps components ≥ ratio × largest; `pieces` = number kept.
  - `cropBox(mask: Uint8Array, w: number, h: number, pad = 0.04): { x: number; y: number; w: number; h: number } | null`: `null` when the mask is empty.

- [ ] **Step 1: Write failing tests** with synthetic 20×20 masks:
  - `"pickPoints returns [] for an empty mask"`.
  - `"pickPoints puts 4 points inside a filled square"`: every returned point has alpha > 200.
  - `"pickPoints avoids the hole between trouser legs"`: an inverted-V shape; no point lands on a 0 pixel.
  - `"combine keeps only pixels both masks agree on"`.
  - `"keepLargePieces drops a 3-pixel speck and keeps two equal shoes"`: pieces === 2, speck pixels are 0.
  - `"keepLargePieces on an empty mask returns pieces 0"`.
  - `"cropBox pads by 4% and clamps to the image"`; `"cropBox returns null for an empty mask"`.
- [ ] **Step 2: Run** `npx vitest run lib/cutout/mask.test.ts`. Expected: FAIL (module not found).
- [ ] **Step 3: Implement** the four functions in `lib/cutout/mask.ts`. Labelling uses an explicit stack, not recursion (images reach 640×640).
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `git add lib/cutout && git commit -m "M6a: mask helpers for cut-outs"`

### Task 3: Cut-out worker, client and model hosting

**Files:**
- Create:
  - `lib/cutout/models.ts`: ids, pinned revisions, CLIP labels
  - `lib/cutout/worker.ts`: Web Worker
  - `lib/cutout/client.ts`: main-thread API
  - `lib/cutout/clip.test.ts`
  - `scripts/copy-ort.mjs`
  - `scripts/cutout-check.mjs`: local only, not CI
- Modify:
  - `package.json`: add `@huggingface/transformers` pinned exactly; add a `"prebuild": "node scripts/copy-ort.mjs"` step and an equivalent `predev`
  - `next.config.ts`: CSP
  - `.gitignore`: `public/ort/`
  - `lib/photo.ts`: export the decode and downscale helper for reuse

**Interfaces:**
- Consumes: Task 2 functions; `dominantColor(px)` and `PHOTO_MAX`/`PHOTO_MAX_BYTES` from `lib/photo.ts`; `TYPES` from Task 1.
- Produces:
  - `type Guess = { type: string; score: number }`
  - `type CutoutResult = { ok: true; dataUrl: string; guesses: Guess[]; color: string; pieces: number } | { ok: false; reason: "no-garment" | "too-small" | "too-large" | "unsupported" | "model-failed"; fallbackDataUrl?: string }`
  - `cutOut(file: File, onStage?: (s: "loading-models" | "cutting" | "naming") => void): Promise<CutoutResult>`
  - `refine(id: string, points: { x: number; y: number; positive: boolean }[]): Promise<CutoutResult>`. The worker keeps the last 8 photos' embeddings, keyed by id, so touch-up doesn't re-run ormbg.
  - `clipLabels(): { type: string; prompt: string }[]`: one per TYPES entry; prompt `"a photo of {label lowercase}"`, with overrides where the test showed confusion: `chinos` → "a photo of khaki chino trousers", `sweatpants` → "a photo of fleece sweatpants with a drawstring", `t-shirt` → "a photo of a short-sleeve t-shirt".
  - `modelsCached(): Promise<boolean>`, used by Task 4 to skip the first-use notice.
- `NEXT_PUBLIC_CUTOUT_MOCK=1` makes `client.ts` return a fixed result: the input downscaled, `guesses=[{type:"t-shirt",score:.9}]`, color from `dominantColor`. This is for CI and flow checks.

- [ ] **Step 1: Write failing tests** in `lib/cutout/clip.test.ts`:
  - `"clipLabels covers every type exactly once"`: the set of types equals the set of `TYPES` values.
  - `"chinos prompt is overridden"`.
- [ ] **Step 2: Run** `npx vitest run lib/cutout/clip.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `models.ts` and `client.ts`.
  - The client posts `{id, bitmap}` to the worker and resolves on `{id, result}`.
  - Reject before posting when the file is over `PHOTO_MAX_BYTES` (`too-large`), when the decoded long side is under 160 px (`too-small`), or when the decode fails on HEIC (`unsupported`).
- [ ] **Step 4: Implement** `worker.ts`, following spec §5.2 exactly:
  1. Downscale.
  2. ormbg → alpha.
  3. `pickPoints`. If it returns `[]`, return `no-garment` with `fallbackDataUrl`.
  4. SlimSAM with the points; pick the best IoU mask.
  5. `combine`, then `keepLargePieces`, then `cropBox`.
  6. Encode WebP, stepping quality down from 0.85 by 0.1 until ≤ 600 KB.
  7. CLIP top 3 over `clipLabels()`.
  8. Color = `dominantColor` of the masked pixels only.
  - Device: try `webgpu`, fall back to `wasm`.
  - Any model load error returns `model-failed` with `fallbackDataUrl`.
- [ ] **Step 5: Hosting:**
  - `scripts/copy-ort.mjs` copies `node_modules/@huggingface/transformers/dist/*.wasm` and `ort-wasm*.mjs` into `public/ort/`.
  - The worker sets `env.backends.onnx.wasm.wasmPaths = "/ort/"`.
  - CSP: add `connect-src https://huggingface.co https://cdn-lfs.huggingface.co https://*.hf.co` and `'wasm-unsafe-eval'` to `script-src`; add `worker-src 'self' blob:`.
- [ ] **Step 6: Run** `npm test && npm run typecheck && npm run build`. Expected: PASS, and `public/ort/` exists after the build.
- [ ] **Step 7: Accuracy check (local).** `scripts/cutout-check.mjs <photosDir> <outDir>` runs the real worker in Playwright against `next start` and prints each file's top guess and piece count.
  - Run: `node scripts/cutout-check.mjs ~/Desktop/wardrobe-spike-photos /tmp/cutout-out`
  - Expected: the right group (top, bottom, outer or shoes) on 14/14, exact type on ≥ 11/14, and visual cut-outs no worse than the test sheets.
  - If exact type is below 11, adjust only the prompt overrides in `models.ts`, then rerun.
- [ ] **Step 8: Commit** `git commit -am "M6a: on-device cut-out worker (ormbg + SlimSAM + CLIP)"`

### Task 4: "Add from photos" review list with touch-up

**Files:**
- Create:
  - `components/photos/AddFromPhotos.tsx`: dialog, first-use notice, file pick, queue
  - `components/photos/ReviewCard.tsx`
  - `components/photos/TouchUp.tsx`
  - `lib/storage.ts`: `storageUsage(): Promise<{ used: number; quota: number } | null>`
- Modify:
  - `components/wardrobe/WardrobeView.tsx`: "Add from photos" button next to "Add an item", plus a storage warning above 80%
  - `components/ItemVisual.tsx`: render WebP or `/sample/` photos on a neutral token background, not a colored tile
  - `scripts/flow-check.mjs`: step 11
  - `scripts/axe-check.mjs`: open the review dialog
  - `app/privacy/page.tsx`: the models download from huggingface.co; photos are still processed on the device
  - `README.md`: "## Photos" section with model licenses

**Interfaces:**
- Consumes: `cutOut`, `refine` and `modelsCached` (Task 3); `itemSchema`, `TYPES` and `typeInfo` (Task 1); the existing `addItem` from `WardrobeProvider`.

**Copy fixed by the spec:**
- **First-use notice:** "Getting the photo tools ready: a one-time download of about 250 MB, saved in this browser. Your photos never leave this device." Buttons: "Continue", "Cancel".
- **Progress:** "Photo {n} of {total}…"
- **Card states:**
  - no-garment: "No clothing found in this photo."
  - unsupported: "This browser can't open HEIC photos. Export as JPEG and try again."
  - too-small: "This photo is too small. Use one at least 160 pixels wide."
  - too-large: "This photo is over 15 MB."
  - model-failed: "The photo tools couldn't load on this device."
  - Every failure state except unsupported, too-small and too-large offers "Use the whole photo".
- **Pieces hint** (`pieces > 1` and category ≠ shoes): "This looks like more than one piece. Tap the background to remove the extra one."
- **Touch-up mode switch:** "Tap the garment" / "Tap the background"; buttons "Undo", "Reset".
- **Save:** "Add {n} to wardrobe" adds only valid cards. Cards without a size show "Enter a size" and stay.

- [ ] **Step 1: Flow-check step 11**, run against `NEXT_PUBLIC_CUTOUT_MOCK=1 next start`:
  - Pick 2 in-page-drawn PNGs.
  - Expect 2 review cards, each with type preset "T-shirt" and color set.
  - Leave one card's size empty and fill the other with "M".
  - Click "Add 2 to wardrobe" → 1 item added, 1 card remains with "Enter a size".
  - After reload the grid shows a `data:image/webp` or `jpeg` image.
  - No non-GET requests.
- [ ] **Step 2: Run** `npm run build && NEXT_PUBLIC_CUTOUT_MOCK=1 npx next start -p 3000 & npm run flow`. Expected: step 11 FAILS (no button).
- [ ] **Step 3: Implement** the components:
  - **Type choice:** the top guess pre-fills the Select; guesses 2 and 3 render as one-tap chip buttons.
  - **Touch-up:** clicking the image maps pointer coordinates back to the 640-px space and calls `refine`. Keyboard users get the "Use the whole photo" button.
- [ ] **Step 4: Run** the flow check and `npm run axe`. Expected: all steps pass; 0 violations including the review dialog.
- [ ] **Step 5: Manual real-model check:** with `next dev` (no mock), add the 14 test photos through the UI and confirm the cards match `cutout-check`. Record the result in the PR description.
- [ ] **Step 6: Commit** `git commit -am "M6a: add clothes from photos with review and touch-up"`, push `m6a-photos`, open a PR, and wait for CI green and the user's merge OK.

---

## M6b — Occasions and rulebook (branch `m6b-occasions`)

### Task 5: Occasion rule schema and loader

**Files:**
- Create:
  - `lib/occasions.ts`
  - `lib/occasions.test.ts`
  - `content/occasions/_fixture.casual.menswear.json`: a test-only fixture, excluded from `OCCASIONS`

**Interfaces:**
- Produces:
  - `OCCASION_IDS = ["casual","business","formal","date","athletic","streetwear"] as const`; `type OccasionId = (typeof OCCASION_IDS)[number]`
  - `type Line = "menswear" | "womenswear"`
  - `type Slot = "top" | "bottom" | "dress" | "outer" | "shoes" | "accessory"`
  - `occasionSchema` (zod, the exact shape in spec §6.2)
  - `type OccasionRules`
  - `OCCASIONS: OccasionRules[]`
  - `rulesFor(occasion, line): OccasionRules`
  - `rulesLastChecked(): string` (max `checked_on`)
  - `validateRulebook(files: unknown[]): string[]` (problem list, empty = OK)
  - Slot semantics: a rule may require `"dress"` *or* `top`+`bottom` via `slots[].oneOf?: Slot[][]`. Example: womenswear formal = `oneOf: [["dress"], ["top","bottom"]]`.

- [ ] **Step 1: Write failing tests:**
  - `"fixture parses"`.
  - `validateRulebook` returns an error for each of these:
    - a `why` pointing at a missing rule id
    - a rule pointing at a missing source id
    - fewer than 2 distinct `publisher` values
    - `published` more than 24 months before `checked_on`
    - an unknown type
    - a source url that isn't https
  - `"rulebook is complete"`: every `OCCASION_IDS` × Line pair has exactly one file and `validateRulebook(all) === []`. This test is marked `.todo` until Task 6 lands, then switched on in Task 6.
- [ ] **Step 2: Run** `npx vitest run lib/occasions.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `lib/occasions.ts`. JSON imports work like `lib/styles.ts`.
- [ ] **Step 4: Run** the same command. Expected: PASS (completeness is still todo).
- [ ] **Step 5: Commit.**

### Task 6: Curate the rulebook (research)

**Files:**
- Create: `content/occasions/{casual,business,formal,date,athletic,streetwear}.{menswear,womenswear}.json` (12 files)
- Modify: `lib/occasions.test.ts`: turn on `"rulebook is complete"`

**Interfaces:**
- Consumes: `occasionSchema` (Task 5); type values (Task 1).

- [ ] **Step 1: Read sources.** For each of the 12 files, read ≥ 2 independent specialist sources in the built-in browser (spec §6.4 lists acceptable publishers).
  - Record publisher, author if named, title, url, published or updated date, and `checked_on` = today.
  - Stop and report if a site shows a bot wall or a paywall that hides the guidance. Don't work around it.
- [ ] **Step 2: Write the rules** in our own words (one sentence each) and map them to slots, types, palette, patterns and formality.
  - Slot types may only use values from `TYPES`.
- [ ] **Step 3: Run** `npx vitest run lib/occasions.test.ts`. Expected: PASS, including `"rulebook is complete"`.
- [ ] **Step 4: Self-check against copyright:** no sentence copies more than 8 consecutive words from its source. Spot-check 2 rules per file against the source page.
- [ ] **Step 5: Commit** `git commit -am "M6b: cited occasion rulebook (12 files)"`

### Task 7: Slot-driven outfit engine

**Files:**
- Modify:
  - `lib/outfits.ts`
  - `lib/outfits.test.ts`
- Create:
  - `lib/outfits.golden.test.ts`
  - `lib/fixtures/test-wardrobe.ts`: the 14 sample items as plain data, without photos

**Interfaces:**
- Consumes:
  - `OccasionRules`, `Slot` (Task 5)
  - `StyleMode` (existing, now optional refinement)
- Produces:
  - `interface OutfitContext { rules: OccasionRules; style?: StyleMode; date; wearLog; exclude?; seed?; offset? }`
  - `interface Outfit { slots: Partial<Record<Slot, Item>>; items: Item[] /* derived, slot order top,bottom,dress,shoes,outer,accessory */; score; parts; reason; ruleIds: string[] }`
  - `interface MissingSlot { slot: Slot; types: string[]; ruleId: string; inLaundry: Item | null }`
  - `interface Suggestion { best: Outfit | null; alternatives: Outfit[]; missing: MissingSlot[] }`
  - `suggest(wardrobe: Item[], ctx: OutfitContext): Suggestion`
  - `itemOccasionFit(item: Item, rules: OccasionRules): number`: replaces `itemStyleFit` as the "style" part. When `ctx.style` is set, add `0.2 × itemStyleFit(item, style)` capped at 1.
  - `breaksHardRules(items, rules)`: uses `rules.patterns.max_bold` and `avoid`.
- Keep `WEIGHTS` unchanged.

- [ ] **Step 1: Write failing golden tests** on `test-wardrobe`:
  - `business/menswear` best outfit uses chinos (or trousers) and not sweatpants/hoodie. Shoes missing → `missing[0].slot === "shoes"`, since the wardrobe has only sneakers and running shoes and business requires leather shoes.
  - `athletic/menswear` uses running shoes and sweatpants.
  - `streetwear/menswear` includes a hoodie or the varsity jacket.
  - `formal/menswear`: missing includes `shoes` and `outer` (suit jacket).
  - Women's rules on a wardrobe with only a `dress` + `heels`: `formal/womenswear` best outfit has `slots.dress` and no `top`.
  - `"an item in the laundry is reported, not missing"`: mark the only allowed shoes `laundry` → `missing[0].inLaundry?.id` equals that item.
  - `"empty wardrobe gives missing for every required slot and no best"`.
  - `"differsEnough compares slots"`: two outfits sharing a top but with different bottoms are both kept.
- [ ] **Step 2: Run** `npx vitest run lib/outfits`. Expected: FAIL.
- [ ] **Step 3: Implement the generator:**
  - Build candidate lists per slot (clean items, type in slot types, not in `avoid`).
  - Enumerate combinations of required slots, honouring `oneOf`.
  - Add optional outer by season as today, then the accessory pass.
  - Score, jitter, and sort as today.
  - `differsEnough` uses the slot map.
  - Missing slots are computed before enumeration. `inLaundry` is the first laundry item that would qualify.
- [ ] **Step 4: Run** `npm test`. Expected: PASS. Old style-only tests are rewritten against the casual rules, not deleted.
- [ ] **Step 5: Commit.**

### Task 8: Plan v3, export v3 and style → occasion migration

**Files:**
- Modify:
  - `lib/model.ts`: `planSchema`, `EXPORT_VERSION = 3`, `exportV3`, v2 → v3 transform
  - `lib/planner.ts`
  - `lib/store.ts`: migrate a saved plan on load
- Create: `lib/migrate.ts`, `lib/migrate.test.ts`

**Interfaces:**
- Produces:
  - `planSchema = { weekStart, days: { occasion: OccasionId; line: Line; style?: string }[7], locked, laundryDay, seed }`
  - `STYLE_TO_OCCASION: Record<string, { occasion: OccasionId; style?: string }>`, with the mapping from spec §6.6. Unknown styles map to `{ occasion: "casual" }`.
  - `migratePlan(old: { styles: string[] } & Rest, line: Line): Plan`
  - `planWeek(wardrobe, input: PlanInput, wearLog)` where `PlanInput.days` replaces `styles`
  - `PlanDay` gains `occasion`, `line`, `missing: MissingSlot[]`
- Default line when migrating:
  - `profile.outfitsFor` if it's menswear or womenswear
  - otherwise `"menswear"`

- [ ] **Step 1: Write failing tests:**
  - `"street → streetwear, old-money → business + style old-money, korean → casual + style korean"`.
  - `"unknown style id → casual"`.
  - `"v2 export with plan imports as v3"`: `parseImport(JSON.stringify(v2File))` returns ok, version 3, and `plan.days[0].occasion` is set.
  - `"v1 export still imports"`.
  - `"saved v2 plan in IndexedDB is migrated on load"`: uses the existing store test harness.
  - The planner test is updated: 7 days of `{occasion:"athletic",line:"menswear"}` with laundry day 2 brings sweatpants back later.
- [ ] **Step 2: Run** `npx vitest run lib/migrate.test.ts lib/store.test.ts lib/planner.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the migration and the planner changes.
- [ ] **Step 4: Run** `npm test && npm run typecheck`. Expected: PASS.
- [ ] **Step 5: Commit.**

### Task 9: Occasion UI, line switch, "Why this works", freshness check

**Files:**
- Create:
  - `components/outfits/OccasionPicker.tsx`: Astryx segmented control of the 6 occasions
  - `components/outfits/LineSwitch.tsx`: shown only when `outfitsFor === "both"`
  - `components/outfits/WhyThisWorks.tsx`
  - `scripts/rules-stale.mjs`, `scripts/rules-stale.test.ts`
  - `.github/workflows/rules-freshness.yml`
- Modify:
  - `components/outfits/TodayView.tsx`, `components/outfits/WeekView.tsx`: "What's it for?" heading; `StylePicker` becomes an optional "Style" select filtered to styles mapped to the chosen occasion
  - `components/ProfileView.tsx`: "Outfits for" radio
  - `app/page.tsx`, `app/privacy/page.tsx`: "Rules last checked: {rulesLastChecked()}" in long date form
  - `scripts/flow-check.mjs`: steps 6–7 updated, plus new step 12
  - `scripts/axe-check.mjs`

**Interfaces:**
- Consumes:
  - `suggest`, `MissingSlot` (Task 7)
  - `planWeek` (Task 8)
  - `rulesFor`, `rulesLastChecked` (Task 5)
- `scripts/rules-stale.mjs` exports `staleSources(rulebook, today, maxDays = 120): { file; sourceId; checked_on }[]`. The CLI prints them and exits 0 always.
- The workflow runs monthly (`cron: "0 9 1 * *"`) plus `workflow_dispatch`. When the list isn't empty it opens or updates an issue titled "Rulebook sources need re-checking" via `gh issue`. It never fails CI.

**Flow step 12:**
- On Today, pick "Business".
- The outfit has no hoodie or sweatpants.
- "Why this works" lists ≥ 2 rules, each with a source link opening in a new tab (`rel="noopener"`).
- Switching to "Athletic" changes the shoes to running shoes.
- With profile "Both", the line switch is visible; with "Menswear", it's hidden.

- [ ] **Step 1: Write failing tests:**
  - `staleSources` returns a source checked 121 days ago and skips one checked 119 days ago.
  - Add flow step 12.
- [ ] **Step 2: Run** `npx vitest run scripts/rules-stale.test.ts` and the flow check. Expected: FAIL.
- [ ] **Step 3: Implement** the components, script and workflow.
- [ ] **Step 4: Run** `npm test && npm run lint && npm run build && npm run axe && npm run flow`. Expected: all PASS, 0 axe violations.
- [ ] **Step 5: Commit**, push `m6b-occasions`, open a PR, and wait for CI green and the user's merge OK.

---

## M6c — Missing pieces (branch `m6c-missing`)

### Task 10: Missing-piece card and wardrobe gaps

**Files:**
- Create:
  - `components/outfits/MissingPiece.tsx`
  - `components/wardrobe/WardrobeGaps.tsx`
  - `lib/gaps.ts`, `lib/gaps.test.ts`
- Modify:
  - `lib/listings.ts`: add `queryForSlot`
  - `components/listings/Replacements.tsx`: accept a `ListingQuery` prop as well as an item
  - `components/outfits/OutfitFan.tsx`, `TodayView.tsx`, `WeekView.tsx`: render `MissingPiece` in the empty slot
  - `scripts/flow-check.mjs`: step 13

**Interfaces:**
- Consumes:
  - `MissingSlot`, `suggest` (Task 7)
  - `rulesFor`, `OCCASIONS` (Task 5)
  - `listingQuerySchema`, `ebaySearchUrl` (M4)
  - `Profile`
- Produces:
  - `queryForSlot(m: MissingSlot, wardrobe: Item[], profile: Profile, line: Line): ListingQuery`
    - type = `m.types[0]`
    - size from the most similar owned item's `sizeLabel`: same category, else shoes→any shoes
    - no size → omit the size, and the UI shows "Size matching isn't available for this piece yet."
    - `brand` omitted
    - `maxPrice` default
  - `wardrobeGaps(wardrobe: Item[], line: Line | "both"): { occasion: OccasionId; line: Line; slot: Slot; types: string[] }[]`: for each occasion whose `suggest` returns no best, the first missing slot.

**Copy:**
- **Missing:** "Missing: {type label plural-safe, e.g. dress shoes}". Rule line: "{rule text} — {publisher}" (linked). Button: "Find {label} in your size" (or "Search eBay for {label}" when no size).
- **Laundry:** "Your {item name} is in the laundry." No button.
- **Gaps section** (collapsed Astryx disclosure, title "What your wardrobe can't dress for yet"): one row per gap, "{Occasion} ({line}): add {label}".

- [ ] **Step 1: Write failing tests:**
  - `wardrobeGaps(testWardrobe, "menswear")` includes `{occasion:"formal", slot:"shoes"}` and `{occasion:"business", slot:"shoes"}`, and doesn't include `casual`.
  - `queryForSlot` for shoes takes `sizeLabel` from the owned running shoes.
  - `"query sends only allowed keys"`: keys ⊆ {type,size,color,brand,maxPrice}.
  - `"laundry slot produces no query"`: callers guard on `inLaundry`; assert `MissingPiece` renders no button.
  - **Flow step 13:**
    - Sample wardrobe → Today → Formal shows "Missing:" for shoes and a suit jacket.
    - Clicking "Find…" calls `/api/listings` with `type=oxfords` (or the rule's first type) and only allowed keys.
    - Marking a pair of shoes as laundry on Athletic shows the laundry line and no button.
- [ ] **Step 2: Run** `npx vitest run lib/gaps.test.ts` and the flow check. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test && npm run build && npm run axe && npm run flow`. Expected: PASS.
- [ ] **Step 5: Commit**, push `m6c-missing`, open a PR, and wait for CI green and the user's merge OK.

---

## M6d — Sample wardrobe from the user's photos (branch `m6d-sample`)

### Task 11: Export the 14 sample cut-outs and switch the sample wardrobe

**Files:**
- Create:
  - `scripts/make-sample.mjs`: runs the real worker on `~/Desktop/wardrobe-spike-photos`, writes candidates to `/tmp/sample-candidates/`
  - `public/sample/*.webp` (14 files)
  - `lib/sample.test.ts`
- Modify:
  - `lib/sample.ts`: 14 rows from the photos, with type, color, fit, formality and size labels the user confirms; plus illustrated "Example" rows for loafers and a cap so missing-piece demos stay honest
  - `components/ItemVisual.tsx`: "Example" badge on illustrated sample items
  - `README.md`: credit "Sample photos: the author's own clothes"

**Interfaces:**
- Consumes: `cutOut`, `refine` (Task 3); `itemSchema.photo` `/sample/` paths (Task 1).
- File names: `white-tee, purple-tee, blue-sweater, navy-quarter-zip, black-hoodie, red-hoodie, varsity-jacket, lee-jeans, light-jeans, khaki-chinos, brown-sweatpants, orange-running-shoes, adidas-sneakers, converse-high-tops` (`.webp`).

- [ ] **Step 1: Write failing tests** in `lib/sample.test.ts`:
  - `"14 photo samples, each file exists in public/sample"`.
  - `"sample webp files carry no EXIF"`: the buffer has no `EXIF` chunk.
  - `"every sample item parses with itemSchema"`.
- [ ] **Step 2: Run** `npx vitest run lib/sample.test.ts`. Expected: FAIL.
- [ ] **Step 3: Make the cut-outs.**
  - Run `node scripts/make-sample.mjs`.
  - Fix the chinos, quarter-zip and Adidas cut-outs with the touch-up tool in the running app, then export.
  - Copy the final files into `public/sample/`.
  - **Never commit originals.**
- [ ] **Step 4: User sign-off gate.** Send the 14 cut-outs to the user as one contact sheet and wait for an explicit OK before continuing.
- [ ] **Step 5: Implement** the `sample.ts` rows, then run `npm test && npm run build && npm run axe && npm run flow`. Expected: PASS. Flow steps that name sample items are updated to the new names.
- [ ] **Step 6: Commit**, push `m6d-sample`, open a PR, and wait for CI green and the user's merge OK.

### Task 12: Re-record the walkthrough (only with the user's OK)

**Files:**
- Modify (portfolio repo, branch `update-wardrobe-walkthrough`): `scripts/record-wardrobe.mjs`, `walkthroughs/wardrobe-assistant.{mp4,jpg}`, card text in `index.html`

- [ ] **Step 1: Ask the user** before touching the portfolio.
- [ ] **Step 2: Update the script scenes:**
  - add from photos (mock off, models cached)
  - review card
  - occasion switch
  - "Why this works"
  - missing piece
- [ ] **Step 3: Record and check.** Record against the live site after M6d is deployed. Check frames with a contact sheet, convert with `ffmpeg -c:v libx264 -crf 23 -pix_fmt yuv420p -movflags +faststart`, then PR.
