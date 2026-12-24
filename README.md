# Wardrobe

Plan outfits from clothes you already own, find your size at other brands, and replace worn-out pieces.
Your wardrobe and body measurements stay in your browser: there are no accounts.

**Status:** M2. Build your wardrobe (or try the example one), get today's outfit in one of 7 styles, and plan
a week with few repeats and a laundry day. Fit matching and replacement search arrive in M3 to M5.

Style modes live in `content/styles/*.json`: add a file to add a style, no code change needed.

## What it will do
- **Wardrobe:** each item with type, color, pattern, size and fit (e.g. "blue jeans, straight fit, 30W × 32L").
- **Outfits:** today's outfit and a 7-day plan, in a style you pick (street, old money, Korean, minimalist,
  baggy, athletic, old school), with few repeats and laundry taken into account.
- **Fit match:** your size at another brand, from its published size chart and your measurements, shown with a
  fit confidence (High / Medium / Low) and the reason. Not a guarantee.
- **Replacements:** in-size listings from the eBay Browse API, sorted by total price. "View on eBay" opens the
  listing on eBay; the app never buys anything or handles payment.

## Stack
Next.js 16, React 19, TypeScript, [Astryx](https://www.npmjs.com/package/@astryxdesign/core) with a custom
`wardrobe` theme (`themes/wardrobe`, made with the Astryx theme editor), IndexedDB for user data,
dbt + DuckDB for the size-chart dataset (`data/`), Vitest, Playwright + axe, GitHub Actions, Vercel.

## Run it
```bash
npm ci
npm run dev
```

Checks (the same ones CI runs):
```bash
npm run lint && npm run typecheck && npm test && npm run build
npm start & BASE_URL=http://localhost:3000 npm run axe && BASE_URL=http://localhost:3000 npm run flow
cd data && pip install -r requirements.txt && cp profiles.example.yml profiles.yml && dbt build --profiles-dir .
```

Interface animations live in `components/motion` and `app/motion.css`, and are off with `prefers-reduced-motion`.
`BASE_URL=http://localhost:3000 npm run motion` measures them in a browser.

## Data sources
- Size charts: entered by hand from brands' public size guides, each row with its source URL and date checked.
  Covered now: Adidas, Converse, Levi's, New Balance, Nike, Reebok, Vans (men's tops, bottoms and sneakers, read on 2026-12-05).
  Not yet: Gap (chart did not render), H&M and Uniqlo (per-product guides only), Puma (no public body-measurement chart found).
  After `dbt build`, `python export_json.py` writes `public/data/size_charts.json`; CI fails if the committed file differs.
- Sample photos: the author's own clothes (cut-outs only, made with the app's own on-device pipeline by `scripts/make-sample.mjs`; the original photos are not in the repo). The loafers and cap in the sample are illustrations, labelled "Example".
- Listings: eBay Browse API, called from `/api/listings` on the server only. No retailer site is scraped.
  The browser sends only garment type, size label, color, brand and a price cap; body measurements never leave the device.

### eBay keys
1. Create a free eBay Developers Program account and a production keyset (App ID and Cert ID).
2. Copy `.env.example` to `.env.local` and fill in `EBAY_CLIENT_ID` and `EBAY_CLIENT_SECRET`. On Vercel, set the same names as project env vars.
3. Without keys, or with `EBAY_SEARCH_ENABLED=false`, the app shows a plain "Search eBay" link instead of live listings.

Guardrails: 30 searches per IP per hour, a daily cap on eBay calls (`EBAY_DAILY_CAP`, default 2000), and a 15-minute cache.
These counters are in memory per server instance, so they are a backstop, not a global quota.
CI runs the flow check against `scripts/mock-ebay.mjs`, a local stand-in shaped like eBay's published spec.

## Photos
Add a photo when you add or edit an item. It is shrunk to 640 px and saved in your browser with the item; it is never uploaded.
The main color is read from the center of the photo on your device (a white background is ignored) and pre-fills the Color field.
No AI service is used.

### Add from photos
"Add from photos" on the wardrobe page cuts garments out of your own photos on the device, then lists them for review (type, color and size, with a touch-up for a bad cut). Only the cut-out is saved; the original photo is kept in memory during the review and never uploaded. "Use the whole photo" saves a downscaled copy of the photo instead, on this device only.
The first use downloads three models from huggingface.co (about 250 MB, cached in the browser). That is an ordinary request to huggingface.co, which sees your IP address and browser like any website, but no photo or wardrobe data is sent. After that it works offline. Each is pinned to a commit in `lib/cutout/models.ts`.
- Background removal: ormbg (`onnx-community/ormbg-ONNX`), Apache-2.0.
- Segmentation: SlimSAM (`Xenova/slimsam-77-uniform`), Apache-2.0.
- Clothing type: CLIP ViT-B/32 (`Xenova/clip-vit-base-patch32`), MIT.
Inference runs through Transformers.js and ONNX Runtime Web (both Apache-2.0 / MIT). `npm run build` copies the ONNX Runtime files into `public/ort/`.
`NEXT_PUBLIC_CUTOUT_MOCK=1` replaces the models with a stand-in for CI and the flow check. `scripts/cutout-check.mjs` scores the real models on a folder of test photos.

## Privacy
No cookies, no analytics, no session replay. Fonts are self-hosted. Measurements never leave the device.
