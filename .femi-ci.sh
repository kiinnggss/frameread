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

echo "::group::Unit tests (Vitest)"
npx vitest run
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
if (html.includes("fonts.googleapis.com")) {
  throw new Error("dist/index.html still references remote fonts.googleapis.com");
}
if (!fs.existsSync(path.join(distDir, "fonts.css")) || !fs.existsSync(path.join(distDir, "fonts", "newsreader-latin.woff2"))) {
  throw new Error("Self-hosted fonts.css or WOFF2 assets missing from dist");
}

for (const mood of ["warm", "mystery", "dread", "action", "melancholy", "wonder"]) {
  const audioFile = path.join(distDir, "audio", `mood-${mood}.mp3`);
  if (!fs.existsSync(audioFile) || fs.statSync(audioFile).size < 10000) {
    throw new Error(`Missing or empty mood audio loop in dist: ${audioFile}`);
  }
}

console.log("PWA manifest, custom Service Worker, icons, mood audio loops, and HTML viewport checks passed.");
'
echo "::endgroup::"

echo "::group::Preview server + mobile viewport E2E check"
npx vite preview --host 127.0.0.1 --port 4173 --strictPort >/tmp/frameread-preview.log 2>&1 &
PREVIEW_PID=$!
CHROME_PID=""
cleanup() {
  [ -n "$CHROME_PID" ] && kill "$CHROME_PID" 2>/dev/null || true
  kill "$PREVIEW_PID" 2>/dev/null || true
}
trap cleanup EXIT

for _ in $(seq 1 25); do
  if curl -fsS http://127.0.0.1:4173/ >/dev/null 2>&1; then
    break
  fi
  sleep 0.4
done

curl -fsS http://127.0.0.1:4173/ >/dev/null
curl -fsS http://127.0.0.1:4173/manifest.webmanifest | grep -q '"/share-target"'
curl -fsS http://127.0.0.1:4173/sw.js | grep -q 'sharedInbox'

if command -v google-chrome >/dev/null 2>&1; then
  CHROME_PROFILE="$(mktemp -d /tmp/frameread-chrome.XXXXXX)"
  google-chrome \
    --headless=new \
    --disable-gpu \
    --no-sandbox \
    --disable-dev-shm-usage \
    --remote-debugging-port=9229 \
    --user-data-dir="$CHROME_PROFILE" \
    --window-size=390,844 \
    about:blank >/tmp/frameread-chrome.log 2>&1 &
  CHROME_PID=$!

  CHROME_READY=false
  for _ in $(seq 1 60); do
    if curl -fsS http://127.0.0.1:9229/json/list >/dev/null 2>&1; then
      CHROME_READY=true
      break
    fi
    sleep 0.5
  done

  if [ "$CHROME_READY" != true ]; then
    echo "Headless Chrome did not open debugging port 9229 in time:"
    cat /tmp/frameread-chrome.log || true
    exit 1
  fi

  node --input-type=module -e '
    const targets = await (await fetch("http://127.0.0.1:9229/json/list")).json();
    const page = targets.find((t) => t.type === "page");
    if (!page?.webSocketDebuggerUrl) throw new Error("No Chrome page target found");

    const ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });

    let seq = 0;
    const pending = new Map();
    const errors = [];

    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && pending.has(msg.id)) {
        const { resolve, reject } = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      } else if (msg.method === "Runtime.exceptionThrown") {
        errors.push(`Exception: ${msg.params?.exceptionDetails?.text || ""} ${msg.params?.exceptionDetails?.exception?.description || ""}`);
      } else if (msg.method === "Runtime.consoleAPICalled" && msg.params?.type === "error") {
        const text = (msg.params.args || []).map((a) => a.value || a.description || "").join(" ");
        errors.push(`Console error: ${text}`);
      }
    };

    const send = (method, params = {}) => new Promise((resolve, reject) => {
      const id = ++seq;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });

    const evalJs = async (expression) => {
      const res = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
      if (res.exceptionDetails) throw new Error(res.exceptionDetails.text || "Eval exception");
      return res.result?.value;
    };

    await send("Page.enable");
    await send("Runtime.enable");
    await send("Emulation.setDeviceMetricsOverride", {
      width: 390,
      height: 844,
      deviceScaleFactor: 2,
      mobile: true,
    });

    await send("Page.navigate", { url: "http://127.0.0.1:4173/" });

    // Wait up to 8s for starter book to seed into IndexedDB and render
    let libraryState = null;
    for (let i = 0; i < 32; i++) {
      await new Promise((r) => setTimeout(r, 250));
      libraryState = await evalJs(`(() => ({
        text: document.body.innerText || "",
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        theme: document.documentElement.getAttribute("data-theme")
      }))()`);
      if (libraryState.text.includes("The Hound of the Baskervilles")) break;
    }

    console.log("Mobile 390x844 library state:", {
      theme: libraryState.theme,
      scrollWidth: libraryState.scrollWidth,
      innerWidth: libraryState.innerWidth,
      hasStarter: libraryState.text.includes("The Hound of the Baskervilles"),
    });

    if (!libraryState.text.toUpperCase().includes("FRAMEREAD")) {
      throw new Error("FrameRead masthead did not render. Body: " + libraryState.text.slice(0, 400));
    }
    if (!libraryState.text.includes("The Hound of the Baskervilles")) {
      throw new Error("Starter book did not seed/render. Errors: " + JSON.stringify(errors));
    }
    if (libraryState.scrollWidth > libraryState.innerWidth + 1) {
      throw new Error(`Mobile horizontal overflow detected: scrollWidth=${libraryState.scrollWidth} > innerWidth=${libraryState.innerWidth}`);
    }

    // Open Book Dossier and verify About + Cast & World Story Bible
    await evalJs(`(() => {
      const btn = Array.from(document.querySelectorAll("button")).find((b) => b.textContent?.includes("Cast & World"));
      if (!btn) throw new Error("Cast & World button not found");
      btn.click();
    })()`);

    let dossierOk = false;
    for (let i = 0; i < 24; i++) {
      await new Promise((r) => setTimeout(r, 250));
      const text = await evalJs(`(() => document.body.innerText || "")()`);
      if (text.includes("Sherlock Holmes") && text.toUpperCase().includes("BASKERVILLES")) {
        dossierOk = true;
        break;
      }
    }
    if (!dossierOk) {
      throw new Error("Book Dossier did not render title and Story Bible entities.");
    }
    console.log("Mobile 390x844 Book Dossier + Story Bible verified.");

    // Launch Reader from Dossier and verify epubjs iframe renders cleanly with X-Ray underlines OFF by default
    await evalJs(`(() => {
      const btn = Array.from(document.querySelectorAll("button")).find((b) => b.textContent?.includes("Start Reading") || b.textContent?.includes("Resume Reading"));
      if (!btn) throw new Error("Start Reading button not found in Dossier");
      btn.click();
    })()`);

    let readerState = null;
    for (let i = 0; i < 36; i++) {
      await new Promise((r) => setTimeout(r, 250));
      readerState = await evalJs(`(() => {
        const iframe = document.querySelector("iframe");
        const iframeText = iframe?.contentDocument?.body?.innerText || "";
        const entityLinks = iframe?.contentDocument?.querySelectorAll(".fr-entity-link")?.length || 0;
        return {
          hasIframe: Boolean(iframe),
          iframeHasChapter: iframeText.includes("Sherlock Holmes"),
          entityLinks,
          scrollWidth: document.documentElement.scrollWidth,
          innerWidth: window.innerWidth,
        };
      })()`);
      if (readerState.iframeHasChapter) break;
    }

    console.log("Mobile 390x844 EPUB reader state:", readerState);
    if (!readerState.hasIframe || !readerState.iframeHasChapter) {
      throw new Error("EPUB engine did not render Chapter I inside iframe. Errors: " + JSON.stringify(errors));
    }
    if (readerState.entityLinks !== 0) {
      throw new Error("X-Ray underlines should be OFF by default.");
    }
    if (readerState.scrollWidth > readerState.innerWidth + 1) {
      throw new Error(`Reader mobile overflow: scrollWidth=${readerState.scrollWidth} > innerWidth=${readerState.innerWidth}`);
    }

    // Open Audiobook dock from More reader tools (since no API keys are configured) and verify controls
    await evalJs(`(() => {
      const moreBtn = Array.from(document.querySelectorAll("button")).find((b) => b.getAttribute("aria-label") === "More reader tools");
      if (!moreBtn) throw new Error("More reader tools button not found");
      moreBtn.click();
    })()`);
    await new Promise((r) => setTimeout(r, 200));
    await evalJs(`(() => {
      const audioBtn = Array.from(document.querySelectorAll("button")).find((b) => b.textContent?.includes("Audiobook Player"));
      if (!audioBtn) throw new Error("Audiobook Player menu item not found");
      audioBtn.click();
    })()`);

    let audioDockOk = false;
    for (let i = 0; i < 16; i++) {
      await new Promise((r) => setTimeout(r, 200));
      const text = await evalJs(`(() => document.body.innerText || "")()`);
      if (text.includes("Listen") && text.includes("Auto") && text.includes("Open Settings")) {
        audioDockOk = true;
        break;
      }
    }
    if (!audioDockOk) {
      throw new Error("Story Audiobook dock did not open with Listen + Auto + Open Settings controls.");
    }
    await evalJs(`(() => {
      const closeBtn = Array.from(document.querySelectorAll("button")).find((b) => b.getAttribute("aria-label") === "Close audiobook player");
      if (closeBtn) closeBtn.click();
    })()`);
    console.log("Story Audiobook + Soundtrack dock verified.");

    // Opt in to Character Underlines via More reader tools, then single-tap an entity link
    await evalJs(`(() => {
      const moreBtn = Array.from(document.querySelectorAll("button")).find((b) => b.getAttribute("aria-label") === "More reader tools");
      if (!moreBtn) throw new Error("More reader tools button not found");
      moreBtn.click();
    })()`);
    await new Promise((r) => setTimeout(r, 200));
    await evalJs(`(() => {
      const toggleBtn = Array.from(document.querySelectorAll("button")).find((b) => b.textContent?.includes("Character Underlines"));
      if (!toggleBtn) throw new Error("Character Underlines toggle not found");
      toggleBtn.click();
    })()`);

    let hasLinksAfterToggle = false;
    for (let i = 0; i < 20; i++) {
      await new Promise((r) => setTimeout(r, 200));
      const count = await evalJs(`(() => document.querySelector("iframe")?.contentDocument?.querySelectorAll(".fr-entity-link")?.length || 0)()`);
      if (count > 0) {
        hasLinksAfterToggle = true;
        break;
      }
    }
    if (!hasLinksAfterToggle) {
      throw new Error("Toggling Character Underlines ON did not annotate .fr-entity-link spans.");
    }

    await evalJs(`(() => {
      const iframe = document.querySelector("iframe");
      const link = iframe?.contentDocument?.querySelector(".fr-entity-link");
      if (!link) throw new Error("No .fr-entity-link found to tap");
      link.click();
    })()`);

    let xrayOpened = false;
    let lastBody = "";
    for (let i = 0; i < 20; i++) {
      await new Promise((r) => setTimeout(r, 200));
      lastBody = await evalJs(`(() => document.body.innerText || "")()`);
      if (lastBody.toUpperCase().includes("IN STORY")) {
        xrayOpened = true;
        break;
      }
    }
    if (!xrayOpened) {
      throw new Error("Tapping .fr-entity-link did not open Entity X-Ray Sheet. Body: " + lastBody.slice(0, 400));
    }
    console.log("Opt-in Character Underlines + Entity X-Ray Sheet verified.");

    // Verify Back closes X-Ray sheet -> Back returns to Dossier -> Back returns to Library
    await evalJs(`(() => { window.history.back(); })()`);
    await new Promise((r) => setTimeout(r, 300));
    await evalJs(`(() => { window.history.back(); })()`);
    await new Promise((r) => setTimeout(r, 300));
    await evalJs(`(() => { window.history.back(); })()`);
    let backToLibrary = false;
    for (let i = 0; i < 20; i++) {
      await new Promise((r) => setTimeout(r, 150));
      const bodyText = await evalJs(`(() => document.body.innerText || "")()`);
      if (bodyText.includes("Library Shelf")) {
        backToLibrary = true;
        break;
      }
    }
    if (!backToLibrary) {
      throw new Error("Back navigation stack (X-Ray -> Reader -> Dossier -> Library) did not return to Library Shelf.");
    }
    console.log("Full 4-level Android Back stack verified.");

    if (errors.length > 0) {
      throw new Error("Runtime/console errors encountered: " + JSON.stringify(errors));
    }

    ws.close();
    console.log("Headless Chrome 390x844 mobile E2E check PASSED.");
  '
fi
echo "::endgroup::"
