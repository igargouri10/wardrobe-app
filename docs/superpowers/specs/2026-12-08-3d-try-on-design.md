# M7 — 3D try-on: design

Status: draft for user approval (2026-12-08).

## 1. Intent

The user picks an outfit every day and wants to *see* it on a body before getting dressed, not as a fan of flat cut-outs. They also want to see how a piece they don't own yet would look with what they have before buying it.

Who it's for, in order: the user's own daily use first, then the portfolio (recruiters watching the walkthrough video). User decision (2026-12-08): use the free, on-device approach ("A"), accepting that garment shapes are standard rather than the exact piece.

What exists today (M6): real photo cut-outs per item (stored on the device), outfits by occasion and style, a missing-piece flow, and live eBay listings (working since 2026-12-08 with production keys). Items without a photo show an SVG illustration.

## 2. Goals, non-goals, anti-goals

**Goals**
- A plain 3D mannequin with a blank white face, male and female, that the user can turn 360°.
- It wears the current outfit: top, outer layer, bottom or dress, shoes (cap and belt if present).
- Each worn piece shows the user's own photo on its front, so the user recognises *their* item.
- Swap any slot from the wardrobe in one or two clicks, filtered to what is clean (in stock).
- Swap a slot with an online item:
  - **Suggested:** the site proposes pieces from the chosen style/occasion rules and from missing pieces.
  - **Search:** the user picks type, colour, size and max price freely.
- "Wear this today" saves the outfit the user settled on.

**Non-goals**
- Photo-real try-on, cloth simulation, or the exact cut and drape of each piece.
- A body scan or a face. The face stays blank on purpose.
- Buying inside the app. Checkout stays on eBay (as today).
- Accessories beyond cap and belt.

**Anti-goals** (a failure even if it technically works)
- Any photo, measurement or render leaving the device. No AI or try-on service.
- Any paid service or asset.
- Wording that promises fit. The mannequin is "an approximate preview", never "how it will fit you". Keep "fit confidence".
- A heavy 3D bundle that slows the rest of the app. Only the try-on page pays for 3D.

## 3. Constraints carried over

All M6 constraints in `2026-12-05-photos-occasions-design.md` §3 still bind: $0, eBay Browse API only, on-device photos and measurements, Astryx UI, keyboard first, axe 0 violations, number inputs that accept typing and −/+, branch + PR per milestone with CI green, never push to main.

New ones:
- **Asset licences:** every 3D model shipped must be CC0 or CC-BY (credited). Each source and licence is recorded in `public/models/LICENSES.md`.
- **Budget:** the 3D assets total at most 6 MB compressed, loaded only on the try-on page.

## 4. Approaches considered (picked: A)

- **A. 3D mannequin with standard garment shapes (picked).** three.js mannequin; one ready-made mesh per garment kind; the item's cut-out photo is projected onto the front, and its colour and pattern fill the rest. Truly 3D at any angle; fit and folds are generic.
- **B. Flat paper doll.** Real cut-outs warped onto a front-facing figure. Closest to the real piece and quickest, but it can't turn, and the user asked for 3D.
- **C. Hybrid.** 3D body with the photos bent around it as curved planes. Very real from the front, but the illusion breaks past about 45°.
- **Rejected early:** paid virtual try-on APIs (break $0 and on-device privacy).

## 5. The mannequin (decided)

- **Tech:** three.js through `@react-three/fiber` and `@react-three/drei`, in a client component loaded with `next/dynamic` (`ssr: false`) only on the try-on page.
- **Bodies:** two neutral base meshes, male and female, in an A-pose, with a smooth, featureless face and a plain off-white matte material. The line switch (menswear / womenswear, existing `LineSwitch`) picks the body.
- **Size from the profile:** height scales the body uniformly. If the base mesh has shape keys (chest, waist, hips), use the profile's measurements to set them; otherwise height only. Labelled "Approximate shape from your measurements."
- **Controls:**
  - Drag rotates the mannequin (no zoom past head-to-toe framing).
  - The ← and → keys rotate 30°.
  - A "Front" button resets the view.
  - No auto-spin when `prefers-reduced-motion` is set.

## 6. Garment shapes (decided in principle)

- **One mesh per garment kind**, fitted to each body:
  - Current kinds: `tee`, `shirt`, `sweater`, `hoodie`, `jacket`, `jeans`, `shorts`, `sneaker`, `boot`, `loafer`, `cap`, `belt`.
  - Plus whatever dress and womenswear kinds exist in `TYPES`; the builder lists them.
  - Several types share a kind (polo uses `tee`). That is already in `TYPES`.
- **Trousers:** chinos and sweatpants use the `jeans` shape. Fit (`slim` / `regular` / `relaxed`) widens or narrows it by a small scale on the leg and torso axes, never by separate meshes.
- **Layering order:** a fixed layering order avoids clipping: body → bottom → top → outer → shoes → cap/belt. Outer layers are slightly inflated meshes. A tucked or untucked look is out of scope.

## 7. Putting the user's item on a shape (decided)

- **Front projection:**
  - Each garment mesh carries a second UV set: a planar front projection.
  - The item's cut-out photo (already WebP with alpha, background removed) is fitted to the mesh's front bounding box, preserving aspect ratio and centred.
  - Shoes: the photo is usually a side view, so it is projected on the outer side of each shoe.
- **Everything else:** back, sides, sleeves and areas the photo doesn't cover use the item's dominant colour. It is sampled from the photo, falling back to the item's `color` field. Its `pattern` (stripes, check…) is drawn as a simple procedural texture.
- **Items with no photo:** colour and pattern only.
- **A photo that isn't a cut-out** (`photoSource: "upload"`, still has its background): colour and pattern only, plus a hint, "Cut this photo out to see it on the mannequin."

## 8. The try-on page (decided)

- **Route and entry points:** a new route `/try-on` with a nav entry "Try on". Today's outfit and each planned day get a "Try on" button that opens the page with that outfit.
- **Layout:**
  - The mannequin is in the middle.
  - Beside it (below it on phones), one row per slot: Top, Outer, Bottom/Dress, Shoes, plus Cap and Belt when present.
- **Each slot row:**
  - Three tabs: **Mine** (the default), **Suggested** and **Search**.
  - The "Remove" option is offered only for optional slots.
- **Mine tab:**
  - A strip of the user's items for that slot. Clean items come first.
  - Laundry items are shown but marked "In the laundry"; worn-out items are hidden.
  - Choosing one dresses the mannequin at once.
- **Wear this today:** writes the outfit to the existing wear log (`wearLog`), the same as wearing Today's outfit. It is disabled while an online item is on the mannequin: "You don't own this yet."
- **No WebGL** (old device, disabled GPU): the page falls back to the existing flat outfit view (`OutfitFan`) with the same slot controls, and a one-line notice.
- **Accessibility:**
  - The canvas has a text alternative listing what is worn ("White tee, Lee jeans, Converse high-tops").
  - All controls are Astryx buttons and tabs, so they work from the keyboard.

## 9. Online items on the mannequin

- **Suggested:**
  - For the chosen occasion and style, the site builds queries from the style and occasion rules (`content/styles`, `content/occasions`) and the missing-piece logic (`queryForSlot`).
  - For example, "old money" plus a top slot gives a cream or navy knit polo in the user's size.
  - Up to 6 listings show per slot, each with the rule it came from.
- **Search:** pickers for type, colour, brand (optional) and max price; the size comes from the profile or a similar owned item. Only these labels go to `/api/listings` (unchanged privacy rule).
- **Listing photos:** `Listing` gains `imageUrl` (from the Browse API `image.imageUrl`).
- **Putting a listing on the mannequin:**
  - The listing is shown on the mannequin by colour and pattern on the standard shape.
  - The listing's own photo, unmodified, sits beside the mannequin with the price and the "View on eBay" link.
  - Rationale: cutting out and re-projecting a seller's photo may count as modifying eBay content under the eBay API License Agreement. Colour and pattern on our own mesh doesn't. **Open:** if the builder confirms from the licence text that a background cut-out for a preview is allowed, the listing photo may be projected like the user's own (§7). Either way, the listing photo shown beside the mannequin is never altered.
- **Colour of a listing:**
  - Taken from the query's colour when the user or a rule chose one.
  - Otherwise, the dominant colour is sampled from the listing image's centre area. That needs the image's pixels: load it through a same-origin proxy limited to `i.ebayimg.com`, or skip sampling and use grey if CORS blocks it. Builder's call.
- **Caching:** online items are not saved to the wardrobe. A "Save to wish list" is out of scope for M7.

## 10. Privacy

Everything renders in the browser. Photos, measurements and the rendered mannequin are never uploaded. The only network calls are the existing `/api/listings` (labels only) and eBay's image host for listing photos. The privacy page gets one line about the try-on.

## 11. Left to the builder

- **Sourcing the base bodies and the garment meshes:**
  - MakeHuman / MPFB exports (CC0) are the first place to look, then other CC0 libraries.
  - Fitting them to both bodies, adding the front-projection UV set, and compressing (Draco or meshopt).
  - **Ask the user before installing desktop tools** (Blender, MakeHuman) on their machine.
- **Pattern textures:** exact look of the procedural patterns, and the colour-sampling method.
- **Layout on phones:** the exact arrangement.
- **Tests:**
  - Unit tests for slot logic, projection fitting and query building.
  - A Playwright smoke test that the page renders a canvas and swaps an item.
  - An axe check.
- **Walkthrough video:** re-record the wardrobe walkthrough to show the try-on, for the portfolio. That needs the user's OK before merging the portfolio change.

## 11a. Calls made after the builder check (designer's calls, user may overrule)

- **Accessories stay one slot.** The model keeps a single `accessory` slot: no `Slot` type change, no migration. The try-on page picks the mesh from the item's kind: a cap goes on the head, a belt at the waist. A tie or bag is not modelled: it is listed beside the mannequin with its photo.
- **Try-on mesh map.** The try-on uses its own type → mesh map, separate from `GarmentKind`, so the SVG illustrations don't change.
  - It adds `dress` and `skirt` meshes (womenswear needs them). A jumpsuit uses the dress mesh. Leggings use the jeans mesh at its slimmest fit. A cardigan uses the jacket mesh, open-front look not required.
- **Default outfit from the nav:** today's first suggestion, for the occasion and style last chosen on Today (or casual / the first style when none). The page shows the same occasion and style pickers, which feed the Suggested tab.
- **Opened from a planned day:**
  - On today, the button reads "Wear this today" and writes the wear log.
  - On another day, it reads "Save to <day>" and updates that day's plan with the swapped items locked. Nothing is logged.
  - The outfit is passed by item ids in the query string (`/try-on?day=2026-12-09&items=…`). Unknown ids are ignored.
- **Slot rules for any item, owned or online:**
  - A dress (or jumpsuit) takes the place of top and bottom: they are hidden, not deleted from the choice. Removing the dress brings them back.
  - An outer layer always goes over the top.

## 12. Decisions log

- 2026-12-08: free on-device approach A chosen by the user; mainly for daily outfit choice, also for the portfolio.
- 2026-12-08: projection bar is "good enough" (user decision): from the front, the item's colour and print/logo sit in the right place. Sleeves, hems, sides and back use the item's colour and pattern. A front-panel fit per kind is enough; no per-part alignment.
- 2026-12-08: blank white face, male and female bodies (user's request).
- 2026-12-08: online items come from both site suggestions (styles, trends, rules) and free search (user's request).
