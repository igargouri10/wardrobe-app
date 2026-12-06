# M6: Real clothing photos, occasion outfits, missing-piece suggestions

Status: draft for approval · 2026-12-05 · extends `designs/wardrobe_app_design.md` v1.1 (M0–M5 shipped, live at https://wardrobe-drawer-assistant.vercel.app)

## 1. Intent

The app currently shows flat illustrations of clothes. The user wants it to work from **real photos of the user's own clothes**:

1. The user uploads photos of their clothes.
2. The app detects each garment, removes the background, and adds it to the wardrobe as its own item, with a cut-out photo.
3. The app builds outfits from those items for an occasion: **casual, business, formal, date, athletic, streetwear**. Outfits work for menswear and womenswear.
4. A purchase suggestion appears **only when an outfit is really missing a piece**, for example a formal outfit with no dress shoes in the wardrobe.
5. The styling rules come from **real fashion specialists**, are current, and cite their sources.

Why: the app should organise the user's actual wardrobe. Illustrations make it feel like a demo.

## 2. Goals, non-goals, anti-goals

**Goals**
- Photo to item in a few taps: upload one or many photos, review the cut-outs, confirm, done.
- Clean cut-outs on ordinary home photos: a garment on a bed, the floor, or a hanger.
- Six occasions, each with men's and women's rules.
- Every rule cites a named specialist source and a checked-on date.
- Missing-piece suggestions are shown only for required pieces the wardrobe lacks.

**Non-goals (this milestone)**
- Splitting a photo of a person wearing an outfit into pieces. That needs testing on worn photos first; it can come later.
- Virtual try-on, body photos, or skin-tone analysis.
- Trend feeds, scraping fashion sites, or an AI stylist that writes advice live.
- Buying inside the app. Checkout stays on the seller's own site.

**Anti-goals (a failure even if it works)**
- Photos leave the device, or any AI provider sees them.
- A purchase is suggested when an owned item would do.
- A rule the app can't trace to a source.
- Copying a publication's text. Rules are written in our own words.

## 3. Constraints carried over

- $0 budget. Free, permissively licensed models only.
- Retailer data: eBay Browse API only (M4).
- Wording: "fit confidence", never "guaranteed fit".
- **Privacy:** body measurements and photos stay on the device (IndexedDB). Only item labels go to `/api/listings`.
- **UI rules:** Astryx components and tokens. Keyboard first. axe reports 0 violations. Number inputs accept typing and −/+.
- **Process:** a branch and PR per milestone with CI green; never push to main.

## 4. Approaches considered (picked: D)

The test ran on 11 of the user's own flat-lay photos (white bed, some pyjama legs in frame), in headless Chromium using WASM, as the app would run.

| | Approach | Result | Verdict |
|---|---|---|---|
| A | Clothing segmenter only (`Xenova/segformer_b2_clothes`) | Correct group (top, bottom or outer) on 7/11; 3 of 4 trousers called "top"; bed left in cut-outs; white tee on white sheet broken | Rejected |
| B/C | Background remover (`onnx-community/ormbg-ONNX`) + CLIP namer | Dark and coloured tops clean; trousers keep the bed between the legs; white tee fails. BiRefNet-lite ran out of memory (WASM) and hit WebGPU shader limits | Not enough alone |
| **D** | **Remover + SlimSAM (`Xenova/slimsam-77-uniform`) prompted with points inside the remover's mask, keep pixels both agree on, keep the largest connected piece; CLIP (`Xenova/clip-vit-base-patch32`) names the garment** | **Clean cut-outs 9/11; group correct 11/11; exact type 6/11.** The two flaws: a strip missing along one chino leg, and a gap at the quarter-zip's zipper | **Picked** |

The rules have two possible sources. The user picked a **curated, cited rulebook** over a live AI stylist, which would cost money, send data off the device, and give answers that can't be traced to a source.

The test code is throwaway; the pipeline gets rebuilt properly in the app.

## 5. Photo pipeline (decided)

### 5.1 Flow
1. **Add from photos** (new button next to "Add an item"): pick one or many images (JPEG, PNG, WebP, HEIC where the browser can decode it).
2. **First-use notice**, shown once before any download:
   - The models download once (about 220–300 MB) and stay cached in the browser.
   - Photos never leave the device.
   - The user chooses Continue or Cancel.
3. **Processing:** each photo runs in a Web Worker so the page stays responsive. A progress line reads "Photo 3 of 8…". Speed is about 6.5 s per photo on the CPU (WASM); use WebGPU when available and fall back to WASM.
4. **Review list:** one card per photo, showing:
   - the cut-out on a neutral background
   - a type picker pre-filled with CLIP's top guess, the next two guesses offered as one-tap chips, and the full type list behind them
   - the category, derived from the type
   - the color, from the cut-out pixels using the existing `dominantColor`, with the background now excluded by the mask
   - fields the user fills in: size (required), brand (optional) and fit
5. **Touch-up** (per card, optional), for when the cut-out is wrong:
   - "Tap the garment" adds a positive SAM point; "Tap the background" adds a negative point.
   - The cut-out redraws after each tap.
   - "Reset" returns to the automatic result.
   - Keyboard users get a "Use the whole photo" fallback (keep the uncut image).
6. **Add all / Add selected** saves the items. Cards with errors (no size) stay in the list with a message.

### 5.2 Algorithm (from the test, to be productionised)
1. Downscale to max 640 px (existing `PHOTO_MAX`).
2. Run ormbg to get an alpha mask A.
3. Pick 4 positive points inside A, each the mask pixel nearest one of the quadrant centres (30%/70% across, 25%/75% down) of A's bounding box.
4. Run SlimSAM with those points and take the mask M with the best IoU score.
5. Final mask = M ∧ (A > 100). Keep every 4-connected component at least 25% the size of the largest, so both shoes of a pair survive and specks are dropped.
6. Crop to the mask's bounding box plus 4% padding. Encode as WebP with alpha, quality 0.85, max 600 KB.
7. Run CLIP zero-shot over the app's type list as "a photo of {label}". Keep the top 3.

**The clothing segmenter is dropped from the pipeline.** In the test it only guarded where the points went. Its Hugging Face page now lists the license as "other", so the app doesn't depend on it. Builder: check that point picking from A alone still works on the white tee (the risky case). If it doesn't, try eroding A before picking points.

### 5.3 Model hosting
- Models (about 220–300 MB) load from huggingface.co through Transformers.js, with its default caching in the browser Cache API. They're too large to self-host on Vercel.
- The ONNX Runtime WASM files are **self-hosted** from `public/ort/`, copied from `node_modules` at build time, so no third-party script origin is needed.
- The CSP adds `connect-src https://huggingface.co https://cdn-lfs.huggingface.co https://*.hf.co` and `script-src 'wasm-unsafe-eval'`. *(builder-check call)*
- Pin exact model revisions (commit hashes) so a model update can't silently change results.

### 5.4 Data model changes
- `Item.photo`: allow `data:image/webp;base64,…` (alpha) as well as JPEG. The encoder targets ≤600 KB of binary WebP; the schema caps the data URL at 800 KB of base64, which is that binary plus base64 overhead. The wardrobe page shows `navigator.storage.estimate()` usage and warns above 80%. *(builder-check call)*
- New optional `Item.photoSource: "upload" | "cutout"`.
- New types for womenswear and formalwear (§6.3).
- The backup file and "Delete all my data" already cover photos.
- `EXPORT_VERSION` becomes 3. Importing a v2 backup migrates it: items unchanged, `profile.outfitsFor` defaults to `"both"`, and plans are migrated as in §6.6. *(builder-check call)*
- **Licenses (checked 2026-12-05 on Hugging Face):** `schirrmacher/ormbg` and its ONNX port are Apache-2.0; `Xenova/slimsam-77-uniform` is Apache-2.0; `Xenova/clip-vit-base-patch32` is MIT. The README credits each one.
- **Unsupported devices:** if a model fails to load (memory, no WASM SIMD), the review list offers "Use the whole photo". The item is saved with the uncut photo, so nothing blocks adding clothes.
- **HEIC:** iOS converts HEIC to JPEG when you pick from Photos. On desktop Chrome or Firefox a HEIC file gets a clear message: "This browser can't open HEIC photos. Export as JPEG and try again." No converter dependency is added. *(builder-check call)*

## 6. Occasions and the rulebook (decided)

### 6.1 Occasions replace style modes as the main choice
- Today, Week and the outfit engine ask **"What's it for?"**: Casual · Business · Formal · Date · Athletic · Streetwear.
- The existing 7 style modes (street, old money, Korean, …) become an optional **"Style"** refinement within an occasion, where compatible. Streetwear and Athletic overlap with the old street and athletic modes; those two modes merge into the occasions.
- The profile gets **"Outfits for: Menswear / Womenswear / Both"**, stored as `profile.outfitsFor` (default `"both"`). It decides which rules and types are offered, not who may wear an item: any item can go in any outfit if the rule allows its type.
- **With "Both":** Today and Week show a Menswear | Womenswear switch next to the occasion picker. It remembers the last choice and defaults to Menswear. Each outfit uses one line's rules; the two rule sets are never mixed. *(builder-check call)*
- **Women's size charts:** out of scope for M6, since the M3 charts are men's only. Womenswear missing-piece suggestions search by the size label on the user's own similar item, or show a plain eBay search link, and the panel says size matching isn't available yet. Women's charts are a follow-up. *(builder-check call)*

### 6.2 Rule format
Rules live in `content/occasions/<occasion>.<menswear|womenswear>.json`, validated by zod at build time like the current style files.

```jsonc
{
  "occasion": "business",
  "line": "menswear",
  "label": "Business",
  "blurb": "Office-ready: tailored trousers or chinos, a collared shirt, leather shoes.",
  "slots": [
    { "slot": "top",    "required": true,  "types": ["shirt", "polo", "sweater", "quarter-zip"], "why": "R1" },
    { "slot": "bottom", "required": true,  "types": ["trousers", "chinos"], "why": "R2" },
    { "slot": "outer",  "required": false, "types": ["blazer", "coat"], "why": "R3" },
    { "slot": "shoes",  "required": true,  "types": ["loafers", "derbies", "oxfords", "chelsea-boots"], "why": "R4" }
  ],
  "avoid": [{ "types": ["hoodie", "joggers", "sweatpants", "graphic-tee"], "why": "R5" }],
  "palette": { "prefer": ["navy", "grey", "charcoal", "white", "light-blue", "brown"], "why": "R6" },
  "patterns": { "max_bold": 1, "why": "R7" },
  "formality": [3, 4],
  "rules": {
    "R1": { "text": "Our own one-sentence summary.", "source": "S1" }
  },
  "sources": {
    "S1": { "publisher": "…", "author": "… (if named)", "title": "…", "url": "https://…", "published": "YYYY-MM-DD", "checked_on": "YYYY-MM-DD" }
  }
}
```

### 6.3 Type list additions
- **Tops:** blouse, tank/cami, turtleneck, quarter-zip, dress shirt, graphic tee (as a pattern of tee).
- **Bottoms:** skirt (mini/midi/maxi as fit), tailored trousers, sweatpants, leggings.
- **One-piece (new category `dress`):** dress, jumpsuit. A dress fills both the top and bottom slots.
- **Outer:** suit jacket, cardigan.
- **Shoes:** oxfords, derbies, chelsea boots, heels, flats, sandals, running shoes.
- **No duplicates** *(builder-check call)*:
  - Existing `shirt` stays the casual button-up; `dress-shirt` is a new type for formal and business wear.
  - Existing `trousers` *are* the tailored trousers (no separate type).
  - `suit-jacket` is new and distinct from `blazer`: formal needs a suit jacket, business accepts either.
  - Existing `jacket` (bomber, varsity, denim) is casual and streetwear only. That's intended, not a bug.
  - The CLIP label list is the full type list, about 40 labels.
- **Accessory:** tie, bag.
- Illustrations stay as the fallback when an item has no photo. New types get a generic tile for their category, so no new artwork is needed.

### 6.4 Sourcing rules (the curation task)
- **Who does it:** Claude does the curation as part of M6b, the way it entered the size charts. The rulebook ships in the same PR as the occasion engine; no placeholder or unsourced rule is ever merged. *(builder-check call)*
- **Acceptable sources:** named fashion editors or stylists at established publications (for example GQ, Esquire, Vogue, Harper's Bazaar, Who What Wear, InStyle, Highsnobiety for streetwear, Runner's World or brand-agnostic sports-medicine guidance for athletic), and etiquette authorities (Emily Post Institute, Debrett's) for business and formal dress codes. Retailer blogs that sell the items they recommend don't count. *(builder-check call)*
- **Sources:** at least 2 independent specialist sources per occasion and line, published or updated within the last 24 months. They come from named fashion editors, stylists or etiquette authorities: major fashion publications' style and dress-code guides, and etiquette institutes for formal codes.
- **Reading:** done in a normal browser, the way the size charts were read. No scraping; stop at any bot wall.
- **Writing:** rules are paraphrased in our own words, one sentence each, never quoted at length.
- **In the app:** each outfit has a **"Why this works"** link listing the rules it used, with source links and dates. The About and Privacy pages say: "Rules last checked: {latest checked_on}".
- **Freshness:** a scheduled GitHub Action runs monthly. It opens an issue listing any source with `checked_on` older than 120 days. CI never fails on age; it only flags it.

### 6.5 Outfit engine changes
The engine is the existing scorer (`lib/outfits.ts`) with the occasion rules applied first:
1. **Hard filter:** only clean items whose type is in a slot's `types` and not in `avoid`.
2. **Fill the required slots.** A dress fills top and bottom.
3. **Score** with the existing weights (style fit, color harmony, freshness, weather). "Style fit" now means the occasion's palette, pattern and formality.
4. If the user picked a style refinement, add the style's palette and fit preferences as a bonus. It never overrides the occasion's hard rules.
5. **The engine becomes slot-driven** *(builder-check call)*:
   - `suggest()` builds an outfit as a map of slot → item from the rule's `slots`, not a fixed `[top, bottom, shoes, outer?]` array.
   - `differsEnough` compares by slot, not by array index.
   - A `dress` item fills the `top` and `bottom` slots, and is scored once for color and formality, using its own color.
   - Outer layers can go over a dress. Top-slot items never layer with a dress in M6.
   - New category `dress` in `itemSchema`; the v3 backup covers it.

### 6.6 Plans and the style migration *(builder-check call)*
- **Plan format:** `plan.styles[7]` becomes `plan.days[7] = { occasion, line, style? }`. Saved plans migrate silently on load and on v2 import.
- **Style mapping:**
  - street → streetwear
  - athletic → athletic
  - old money → business, keeping style "old money"
  - minimalist, Korean, baggy and old school → casual, each keeping its style
- Golden tests cover the migration.

## 7. Missing-piece suggestions (decided)
- **When a slot is missing:** if a required slot can't be filled from clean or laundry items, the outfit shows "Missing: dress shoes" in place of that piece.
  - It shows the rule that requires it, linked to its source.
  - It offers **"Find dress shoes in your size"**, using the M4 replacement flow: eBay listings or a plain eBay search link, with size from the profile or from a similar owned item.
- **When it's only in the laundry:** the outfit says "Your loafers are in the laundry" and makes no suggestion.
- Optional slots never trigger a suggestion.
- **Wardrobe gaps:** the Wardrobe page gets a section, collapsed by default. It lists the occasions the wardrobe can't dress for and the single piece that would unlock each one.

## 8. Sample wardrobe
First visitors see real photos, not illustrations. **User decision (2026-12-05): use the user's own 14 photos** (white tee, purple tee, blue sweater, navy quarter-zip, black hoodie, red hoodie, varsity jacket, Lee jeans, light jeans, khaki chinos, brown sweatpants, orange running shoes, Adidas low-top sneakers, white Converse high-tops).
- **Only the cut-outs ship**, as WebP files with alpha in `public/sample/`, produced by the app's own pipeline. The original photos are never committed: they show the room and the user's legs.
- Re-encoding drops all EXIF and location data. A test asserts the sample files have no EXIF.
- **Fix-ups:** any cut-out with a visible flaw (in the test, the chinos' leg strip, the quarter-zip's zipper gap, and the Adidas pair: one heel cut off, the other's black stripes dropped) is fixed with the touch-up tool before export, and the user signs off on the final 14.
- **Gaps:** the sample has no dress shoes, accessories or womenswear. Those slots keep their illustrations, labelled "Example", until the user adds photos. The missing-piece feature shows on the sample: for example, formal is missing dress shoes and a suit jacket.

## 9. Left to the builder
- Worker and message protocol, the progress UI and the Astryx component choice for the review list.
- The CLIP prompt wording per type. Measure on the 11 test photos, aiming for exact type ≥8/11 without hurting the group result.
- Mask erosion and point-picking details, and the WebP quality setting within the size cap.
- How style modes map to occasions (§6.1), as long as no existing user data breaks. Old `style_mode` values migrate to the nearest occasion.
- Test plan. At minimum:
  - unit tests for the rule schema and slot filling
  - golden tests: occasion × line × a fixed wardrobe gives an expected outfit
  - the flow check gains a photo-upload step, running the pipeline on one committed CC0 test photo; skip the model download in CI if it's too slow, behind a flag, with a mocked worker
  - axe on the review list
- Milestone split. Suggested:
  - M6a: pipeline and review list
  - M6b: types, occasions and rulebook
  - M6c: missing pieces and wardrobe gaps
  - M6d: sample photos and walkthrough re-record

## 10. Decisions log
- Rules: a curated, cited rulebook (not a live AI stylist). User, 2026-12-05.
- Photo pipeline: on-device; approach D picked after testing on the user's photos. User, 2026-12-05.
- Sample wardrobe: the user's 14 photos (11 clothes + 3 pairs of shoes), as cut-outs only. User, 2026-12-05.
- Shoe test (3 pairs on a wood floor): running shoes and Converse clean; Adidas needs touch-up. All 3 types were right once shoe labels were added to CLIP's list.
- The items marked *(builder-check call)* are Claude's calls, open to change at approval.
