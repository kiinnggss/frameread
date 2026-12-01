#!/usr/bin/env bash
set -euo pipefail

if [ -f package-lock.json ]; then
  npm ci --no-audit --no-fund
else
  npm install --no-audit --no-fund
fi

echo "::group::TypeScript (app + service worker)"
npx tsc --noEmit
npx tsc -p tsconfig.sw.json --noEmit
echo "::endgroup::"

echo "::group::Production build"
npm run build
echo "::endgroup::"

echo "::group::Verify PWA manifest, service worker, and bundle"
node -e '
const fs = require("fs");
const path = require("path");

const distDir = path.resolve("dist");
const manifestPath = path.join(distDir, "manifest.webmanifest");
const swPath = path.join(distDir, "sw.js");
const indexPath = path.join(distDir, "index.html");

for (const p of [manifestPath, swPath, indexPath]) {
  if (!fs.existsSync(p)) {
    throw new Error(`Missing expected build output: ${p}`);
  }
}

const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
if (!manifest.share_target || manifest.share_target.action !== "/share-target" || manifest.share_target.method !== "POST") {
  throw new Error("manifest.webmanifest missing POST /share-target registration");
}
if (!Array.isArray(manifest.file_handlers) || manifest.file_handlers.length === 0) {
  throw new Error("manifest.webmanifest missing file_handlers registration");
}
const accept = manifest.file_handlers[0].accept || {};
if (!accept["application/epub+zip"] || !accept["application/pdf"]) {
  throw new Error("file_handlers missing .epub or .pdf MIME mappings");
}

for (const icon of manifest.icons || []) {
  const iconFile = path.join(distDir, icon.src.replace(/^\//, ""));
  if (!fs.existsSync(iconFile)) {
    throw new Error(`Manifest icon missing from dist: ${icon.src}`);
  }
}

const swContent = fs.readFileSync(swPath, "utf8");
if (!swContent.includes("/share-target") || !swContent.includes("sharedInbox")) {
  throw new Error("Generated sw.js missing offline /share-target IndexedDB handler");
}

const html = fs.readFileSync(indexPath, "utf8");
if (!html.includes("manifest.webmanifest")) {
  throw new Error("dist/index.html missing manifest.webmanifest link");
}
if (!html.includes("viewport-fit=cover")) {
  throw new Error("dist/index.html missing mobile viewport-fit=cover");
}

console.log("PWA manifest, custom Service Worker, icons, and HTML viewport checks passed.");
'
echo "::endgroup::"

echo "::group::Preview server + mobile viewport check"
npx vite preview --host 127.0.0.1 --port 4173 --strictPort >/tmp/frameread-preview.log 2>&1 &
PREVIEW_PID=$!
trap 'kill "$PREVIEW_PID" 2>/dev/null || true' EXIT

for _ in $(seq 1 20); do
  if curl -fsS http://127.0.0.1:4173/ >/dev/null 2>&1; then
    break
  fi
  sleep 0.5
done

curl -fsS http://127.0.0.1:4173/ >/dev/null
curl -fsS http://127.0.0.1:4173/manifest.webmanifest | grep -q '"/share-target"'
curl -fsS http://127.0.0.1:4173/sw.js | grep -q 'sharedInbox'

if command -v google-chrome >/dev/null 2>&1; then
  DOM_SNAPSHOT="$(google-chrome --headless=new --disable-gpu --no-sandbox --window-size=390,844 --virtual-time-budget=6000 --dump-dom http://127.0.0.1:4173/ 2>/dev/null || true)"
  echo "$DOM_SNAPSHOT" | grep -q "FrameRead"
  echo "$DOM_SNAPSHOT" | grep -q "The Hound of the Baskervilles"
  echo "Headless Chrome mobile (390x844) rendered FrameRead and pre-loaded starter book."
fi
echo "::endgroup::"
