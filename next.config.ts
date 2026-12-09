import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV !== "production";

// Strict CSP. Fonts are self-hosted (@fontsource via the Astryx theme), so no font hosts are allowed.
// script-src keeps 'unsafe-inline' because Next injects inline bootstrap scripts and a nonce needs
// dynamic rendering on every page. The eBay API is called from the server only (M4).
// Per-item shoe models (GLB with embedded textures): three.js reads the textures through blob: URLs it makes itself, so connect-src allows blob:.
// M6 cut-outs: the worker downloads its models from Hugging Face (connect-src) and runs ONNX Runtime
// as WebAssembly ('wasm-unsafe-eval'). The ORT .wasm files are self-hosted under /ort/, so no third-party
// script origin is needed. worker-src allows the module worker and ORT's blob: helper workers.
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'${isDev ? " 'unsafe-eval'" : ""}`,
  "worker-src 'self' blob:",
  "style-src 'self' 'unsafe-inline'",
  // Try on (M7): listing photos load from eBay's image host, and are read for their colour when CORS allows.
  "img-src 'self' data: blob: https://i.ebayimg.com",
  "font-src 'self'",
  `connect-src 'self' blob: https://huggingface.co https://cdn-lfs.huggingface.co https://*.hf.co${isDev ? " ws:" : ""}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  ...(isDev ? [] : ["upgrade-insecure-requests"]),
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(), payment=(), interest-cohort=()" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
