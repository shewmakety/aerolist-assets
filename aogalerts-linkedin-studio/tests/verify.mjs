/* SETTINGS
   Formats, sizes, margin rules, logo-to-label gaps, and object-gap limits.
*/
const SETTINGS = {
  host: "127.0.0.1",
  port: 8765,
  formats: ["announcement", "statistic", "insight", "story", "educational"],
  sizes: {
    landscape: { w: 1200, h: 628 },
    square: { w: 1080, h: 1080 },
    portrait: { w: 1080, h: 1350 },
  },
  longHeadline: "Visibility across the network ".repeat(28).trim(),
  spacing: { def: null, min: 8, max: 960 },
  objectGaps: { def: null, min: 0, max: 960 },
  designedGaps: {
    announcement: { landscape: 26, square: 434.4, portrait: 575.28 },
    statistic: { landscape: 22, square: 28, portrait: 36 },
    insight: { landscape: 48, square: 60, portrait: 72 },
    story: { landscape: 138.6, square: 474.56, portrait: 734.2 },
    educational: { landscape: 20, square: 24, portrait: 28 },
  },
};

import { createServer } from "node:http";
import { readFile, mkdir, writeFile, readdir, access } from "node:fs/promises";
import { extname, join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import worker, { matchYouTubeThumb, fetchYouTubeThumb } from "../worker.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const sampleDir = join(root, "samples");
const types = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".woff2": "font/woff2",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".md": "text/plain; charset=utf-8",
  ".json": "application/json",
  ".txt": "text/plain; charset=utf-8",
};

function pngSize(buf) {
  return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, "http://127.0.0.1");
  if (url.pathname.startsWith("/yt-thumb/")) {
    const match = matchYouTubeThumb(url.pathname);
    const request = new Request(url, { method: req.method || "GET" });
    const response = match
      ? await fetchYouTubeThumb(request, match)
      : new Response("Not found", { status: 404, headers: { "content-type": "text/plain; charset=utf-8", "x-aog-thumb": "missing" } });
    const headers = {};
    response.headers.forEach((value, key) => { headers[key] = value; });
    const body = Buffer.from(await response.arrayBuffer());
    res.writeHead(response.status, headers);
    res.end(body);
    return;
  }
  const path = join(root, decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname));
  try {
    const body = await readFile(path);
    res.writeHead(200, { "content-type": types[extname(path)] || "application/octet-stream" });
    res.end(body);
  } catch (err) {
    res.writeHead(404);
    res.end("missing");
  }
});

await new Promise((resolve) => server.listen(SETTINGS.port, SETTINGS.host, resolve));

const failures = [];
const notes = [];
function check(cond, message) {
  if (!cond) failures.push(message);
}

check(matchYouTubeThumb("/yt-thumb/T3RRPQ_Csss/maxresdefault.jpg")?.file === "maxresdefault", "thumb route did not match maxres");
check(matchYouTubeThumb("/yt-thumb/T3RRPQ_Csss/hqdefault.jpg")?.id === "T3RRPQ_Csss", "thumb route did not match hq");
check(matchYouTubeThumb("/yt-thumb/short/maxresdefault.jpg") == null, "short id was accepted");
check(matchYouTubeThumb("/yt-thumb/T3RRPQ_CsssX/hqdefault.jpg") == null, "12-character id was accepted");
check(matchYouTubeThumb("/yt-thumb/T3RRPQ_Csss/sddefault.jpg") == null, "sddefault was accepted");
check(matchYouTubeThumb("/yt-thumb/%2e%2e/T3RRPQ_Csss/maxresdefault.jpg") == null, "encoded thumb path was accepted");
check(matchYouTubeThumb("/yt-thumb/T3RRPQ_Csss/maxresdefault.jpg/extra") == null, "extra thumb path was accepted");

const assetEnv = {
  ASSETS: {
    async fetch() {
      return new Response("asset", { status: 200, headers: { "content-type": "text/plain" } });
    },
  },
};
const staticHit = await worker.fetch(new Request("http://127.0.0.1/index.html"), assetEnv);
check(staticHit.status === 200 && await staticHit.text() === "asset", "static path did not reach the asset binding");
const badThumb = await worker.fetch(new Request("http://127.0.0.1/yt-thumb/not-an-id/maxresdefault.jpg"), assetEnv);
check(badThumb.status === 404 && badThumb.headers.get("x-aog-thumb") === "missing", `bad thumb path ${badThumb.status}`);
const missingMax = await worker.fetch(new Request("http://127.0.0.1/yt-thumb/jNQXAC9IVRw/maxresdefault.jpg"), assetEnv);
check(missingMax.status === 404 && missingMax.headers.get("x-aog-thumb") === "missing", `missing maxres ${missingMax.status} ${missingMax.headers.get("x-aog-thumb")}`);
const hqThumb = await worker.fetch(new Request("http://127.0.0.1/yt-thumb/jNQXAC9IVRw/hqdefault.jpg"), assetEnv);
const hqBytes = Buffer.from(await hqThumb.arrayBuffer());
check(hqThumb.status === 200 && hqThumb.headers.get("content-type") === "image/jpeg" && hqThumb.headers.get("x-aog-thumb") === "ok" && hqBytes.length > 1000 && hqBytes[0] === 0xff, "hq thumbnail was not a jpeg");
const maxThumb = await worker.fetch(new Request("http://127.0.0.1/yt-thumb/T3RRPQ_Csss/maxresdefault.jpg"), assetEnv);
const maxBytes = Buffer.from(await maxThumb.arrayBuffer());
check(maxThumb.status === 200 && maxThumb.headers.get("x-aog-thumb") === "ok" && maxBytes.length > 5000 && maxBytes[0] === 0xff, "maxres thumbnail was not a jpeg");

const browser = await chromium.launch({
  channel: "chrome",
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
const page = await browser.newPage({ viewport: { width: 1480, height: 1000 } });
const consoleErrors = [];
page.on("console", (msg) => {
  if (msg.type() !== "error") return;
  const text = msg.text();
  // Chrome logs a generic 404 line with no URL. The response listener records the URL.
  if (/^Failed to load resource: the server responded with a status of 404/.test(text)) return;
  consoleErrors.push(text);
});
page.on("pageerror", (err) => consoleErrors.push(String(err)));
page.on("response", (res) => {
  if (res.status() >= 400 && !(res.status() === 404 && res.url().includes("/yt-thumb/"))) {
    consoleErrors.push(`${res.status()} ${res.url()}`);
  }
});

await page.goto(`http://${SETTINGS.host}:${SETTINGS.port}/`, { waitUntil: "networkidle" });
await page.waitForFunction(() => window.AOG && window.AOG.ready, null, { timeout: 20000 });

const brandLeak = await page.evaluate(() => document.body.innerText.toLowerCase().includes("aerolist"));
check(!brandLeak, "Aerolist brand text appeared in the studio");

const jpegUi = await page.evaluate(async () => {
  const button = document.getElementById("downloadJpeg");
  const input = document.getElementById("jpegQuality");
  const formats = ["announcement", "statistic", "insight", "story", "educational", "video", "image", "youtube", "quote"];
  const hidden = [];
  formats.forEach((format) => {
    window.AOG.loadSample(format, format === "youtube" ? "youtube" : "landscape");
    if (button.hidden) hidden.push(format);
  });
  window.AOG.loadSample("announcement", "landscape");
  const sizes = await window.AOG.exportSizes();
  input.value = "0.7";
  input.dispatchEvent(new Event("input", { bubbles: true }));
  const saved = window.AOG.getState().jpegQuality;
  const probes = await window.AOG.jpegProbes();
  input.value = "0.85";
  input.dispatchEvent(new Event("input", { bubbles: true }));
  return {
    hidden,
    type: input.type,
    min: Number(input.min),
    max: Number(input.max),
    step: Number(input.step),
    readout: document.getElementById("jpegQualityOut").textContent,
    numberBox: Boolean(document.getElementById("jpegQualityNum")),
    sizes,
    saved,
    probes,
    pngName: window.AOG.pngName("announcement", "landscape"),
  };
});
check(jpegUi.hidden.length === 0, `JPEG button hidden on ${jpegUi.hidden.join(",")}`);
check(jpegUi.type === "range" && !jpegUi.numberBox, "JPEG quality is not a range slider");
check(jpegUi.min === 0.5 && jpegUi.max === 0.95 && jpegUi.step === 0.01, `JPEG range ${jpegUi.min}-${jpegUi.max} step ${jpegUi.step}`);
check(jpegUi.readout === "0.85" && !/px/.test(jpegUi.readout), `JPEG readout ${jpegUi.readout}`);
check(jpegUi.saved === 0.7, `saved JPEG quality ${jpegUi.saved}`);
check(jpegUi.sizes.quality === 0.85 && jpegUi.sizes.jpeg > 1000 && jpegUi.sizes.jpeg < jpegUi.sizes.png, `announcement jpeg ${jpegUi.sizes.jpeg} png ${jpegUi.sizes.png} q ${jpegUi.sizes.quality}`);
check(jpegUi.sizes.name === jpegUi.pngName.replace(/\.png$/, ".jpg"), `jpeg name ${jpegUi.sizes.name}`);
const navy = jpegUi.probes.corner;
const navyDistance = Math.abs(navy[0] - 9) + Math.abs(navy[1] - 29) + Math.abs(navy[2] - 59);
const blackDistance = navy[0] + navy[1] + navy[2];
check(navyDistance < 36 && navyDistance < blackDistance, `transparent JPEG pixel ${navy.join(",")}`);
check(jpegUi.probes.white[0] > 240 && jpegUi.probes.white[1] > 240 && jpegUi.probes.white[2] > 240, `white JPEG pixel ${jpegUi.probes.white.join(",")}`);
check(jpegUi.probes.stepRequested === 0.95 && jpegUi.probes.stepQuality < jpegUi.probes.stepRequested && jpegUi.probes.stepQuality >= jpegUi.probes.floor, `step-down ${jpegUi.probes.stepQuality} from ${jpegUi.probes.stepRequested} (${jpegUi.probes.stepBytes} bytes)`);
check(jpegUi.probes.stepBytes <= 800 || jpegUi.probes.stepQuality === jpegUi.probes.floor, `step-down stopped at ${jpegUi.probes.stepQuality} with ${jpegUi.probes.stepBytes} bytes`);
notes.push(`announcement 1200x628 png ${jpegUi.sizes.png} jpeg ${jpegUi.sizes.jpeg} q ${jpegUi.sizes.quality}`);
await page.waitForFunction(() => {
  const text = document.getElementById("exportSize").textContent;
  return text.includes("PNG ") && text.includes("JPEG ") && text.includes("0.85");
}, null, { timeout: 15000 });
await page.evaluate(() => document.getElementById("download").scrollIntoView({ block: "center" }));
await page.screenshot({ path: "/opt/cursor/artifacts/jpeg-controls.png" });

await mkdir(sampleDir, { recursive: true });
const saved = [];
const priorBytes = {};
for (const name of await readdir(sampleDir)) {
  const match = name.match(/^aogalerts_(.+)_(\d+x\d+)_\d+\.png$/);
  if (!match || priorBytes[`${match[1]}-${match[2]}`]) continue;
  priorBytes[`${match[1]}-${match[2]}`] = await readFile(join(sampleDir, name));
}
const designedObjectGaps = {};

for (const format of SETTINGS.formats) {
  for (const size of Object.keys(SETTINGS.sizes)) {
    const expected = SETTINGS.sizes[size];
    const result = await page.evaluate(async ({ format, size }) => {
      window.AOG.loadSample(format, size);
      const layout = window.AOG.getLayout();
      const canvas = document.getElementById("preview");
      const ctx = canvas.getContext("2d");
      const pixel = (x, y) => Array.from(ctx.getImageData(x, y, 1, 1).data.slice(0, 3));
      const mismatches = [];
      for (const box of layout.boxes) {
        const right = box.role === "signature"
          ? layout.signatureBottom + 0.75
          : layout.height - layout.rail - layout.marginBottom + 0.75;
        if (box.x < layout.marginX - 0.75) mismatches.push(`${box.id} left ${box.x.toFixed(1)}`);
        if (box.x + box.w > layout.width - layout.marginX + 0.75) mismatches.push(`${box.id} right ${(box.x + box.w).toFixed(1)}`);
        if (box.y < layout.marginTop - 0.75) mismatches.push(`${box.id} top ${box.y.toFixed(1)}`);
        if (box.y + box.h > right) mismatches.push(`${box.id} bottom ${(box.y + box.h).toFixed(1)} limit ${right.toFixed(1)}`);
        if (box.kind === "line") {
          const again = window.AOG.measureLine(box.text, box.weight, box.size, box.trackingEm);
          if (Math.abs(again - box.w) > 1.25) mismatches.push(`${box.id} measure ${again.toFixed(2)} vs ${box.w.toFixed(2)}`);
        }
      }
      const url = canvas.toDataURL("image/png");
      return {
        w: canvas.width,
        h: canvas.height,
        warnings: layout.warnings,
        mismatches,
        name: window.AOG.pngName(format, size),
        url,
        rail: pixel(Math.round(canvas.width / 2), canvas.height - 2),
        tag: layout.boxes.find((box) => box.id === "tag"),
        gap: layout.logoLabelGap,
        limit: layout.labelGapLimit,
        logoBottom: layout.logoBottom,
        spacing: window.AOG.getState().logoLabelSpacing,
        objectGaps: window.AOG.getState().objectGaps,
        measured: layout.measuredGaps,
      };
    }, { format, size });

    check(result.w === expected.w && result.h === expected.h, `${format} ${size} canvas ${result.w}x${result.h}`);
    const buf = Buffer.from(result.url.split(",")[1], "base64");
    const dim = pngSize(buf);
    check(dim.w === expected.w && dim.h === expected.h, `${format} ${size} png ${dim.w}x${dim.h}`);
    check(buf.length > 5000, `${format} ${size} png is tiny`);
    check(result.mismatches.length === 0, `${format} ${size} margins: ${result.mismatches.join("; ")}`);
    check(result.rail[0] > 210 && result.rail[1] < 50 && result.rail[2] < 55, `${format} ${size} rail ${result.rail.join(",")}`);
    check(result.tag, `${format} ${size} missing series tag`);
    const designedGap = SETTINGS.designedGaps[format][size];
    check(Math.abs(result.gap - designedGap) < 0.75, `${format} ${size} logo gap ${result.gap} designed ${designedGap}`);
    check(result.spacing.landscape == null && result.spacing.square == null && result.spacing.portrait == null, `${format} ${size} spacing was not the designed default`);
    const gapState = result.objectGaps || {};
    Object.keys(gapState).forEach((key) => {
      const slot = gapState[key];
      check(slot.landscape == null && slot.square == null && slot.portrait == null, `${format} ${size} ${key} was not the designed default`);
    });
    designedObjectGaps[`${format}-${size}`] = result.measured;
    const prior = priorBytes[`${format}-${expected.w}x${expected.h}`];
    check(prior && prior.equals(buf), `${format} ${size} default png changed`);
    check(result.tag.y >= result.logoBottom + SETTINGS.spacing.min - 0.75, `${format} ${size} label overlaps the logo`);
    if (result.warnings.length) notes.push(`${format} ${size}: ${result.warnings.join(" | ")}`);
    await writeFile(join(sampleDir, result.name), buf);
    saved.push(result.name);
  }
}

await page.evaluate((headline) => {
  const input = document.getElementById("headline");
  input.value = headline;
  input.dispatchEvent(new Event("input", { bubbles: true }));
}, SETTINGS.longHeadline);
const longResult = await page.evaluate(() => {
  const layout = window.AOG.getLayout();
  const bad = layout.boxes.filter((box) => {
    const right = box.role === "signature"
      ? layout.signatureBottom + 0.75
      : layout.height - layout.rail - layout.marginBottom + 0.75;
    return box.x < layout.marginX - 0.75
      || box.x + box.w > layout.width - layout.marginX + 0.75
      || box.y + box.h > right;
  });
  return {
    warnings: layout.warnings,
    drawn: layout.drawnHeadline,
    min: layout.minHeadline,
    bad: bad.map((box) => box.id),
  };
});
check(longResult.warnings.some((item) => /below the minimum/i.test(item)), "long headline did not warn");
check(longResult.drawn < longResult.min, `long headline drew at ${longResult.drawn}, min ${longResult.min}`);
check(longResult.bad.length === 0, `long headline crossed margins: ${longResult.bad.join(",")}`);

await page.fill("#designName", "QA Storage Design");
await page.fill("#headline", "Unique headline for storage check");
await page.click("#saveDesign");
await page.waitForFunction(() => [...document.getElementById("savedDesigns").options].some((option) => option.textContent === "QA Storage Design"));
await page.reload({ waitUntil: "networkidle" });
await page.waitForFunction(() => window.AOG && window.AOG.ready);
await page.selectOption("#savedDesigns", { label: "QA Storage Design" });
await page.click("#loadDesign");
await page.waitForFunction(() => document.getElementById("headline").value === "Unique headline for storage check");
const loaded = await page.inputValue("#headline");
check(loaded === "Unique headline for storage check", `loaded headline was "${loaded}"`);

await page.click('[data-format="statistic"]');
await page.fill("#source", "");
const emptySource = await page.textContent("#warnings");
check(/source line is required/i.test(emptySource || ""), "empty source did not warn");
await page.fill("#source", "Example data - placeholder figure for layout only");
const filled = await page.textContent("#warnings");
check(!/source line is required/i.test(filled || ""), "source warning stayed after filling the field");

const exported = await page.evaluate(() => window.AOG.exportDesignsJSON());
const parsed = JSON.parse(exported);
check(parsed.kind === "aogalerts-linkedin-designs" && parsed.designs.some((item) => item.name === "QA Storage Design"), "JSON export missed the saved design");

const spacingLimits = await page.evaluate(() => window.AOG.SETTINGS.logoLabelSpacing);
check(spacingLimits.def == null && spacingLimits.min === SETTINGS.spacing.min && spacingLimits.max === SETTINGS.spacing.max, "spacing min/max/default settings drifted");

for (const format of SETTINGS.formats) {
  for (const size of Object.keys(SETTINGS.sizes)) {
    const moved = await page.evaluate(async ({ format, size, min }) => {
      window.AOG.loadSample(format, size);
      const before = window.AOG.getLayout();
      const beforeTag = before.boxes.find((box) => box.id === "tag");
      const beforeSig = before.boxes.find((box) => box.id === "signature");
      const contentId = format === "statistic" ? "number" : "headline";
      const beforeContent = before.boxes.find((box) => box.id === contentId);
      const otherSize = size === "landscape" ? "square" : "landscape";
      const otherBefore = window.AOG.layoutFor(otherSize).boxes.find((box) => box.id === "tag").y;
      const room = Math.max(0, (before.labelGapLimit || 0) - before.logoLabelGap);
      const target = room > 36
        ? Math.round(before.logoLabelGap + Math.min(72, room - 4))
        : Math.max(min, Math.round(before.logoLabelGap - 72));
      const input = document.getElementById("logoLabelSpacing");
      input.value = String(target);
      input.dispatchEvent(new Event("input", { bubbles: true }));
      const after = window.AOG.getLayout();
      const afterTag = after.boxes.find((box) => box.id === "tag");
      const afterSig = after.boxes.find((box) => box.id === "signature");
      const afterContent = after.boxes.find((box) => box.id === contentId);
      const otherAfter = window.AOG.layoutFor(otherSize).boxes.find((box) => box.id === "tag").y;
      const png = await window.AOG.exportDataURL(size);
      return {
        target,
        beforeGap: before.logoLabelGap,
        afterGap: after.logoLabelGap,
        beforeTag: beforeTag.y,
        afterTag: afterTag.y,
        beforeContent: beforeContent && beforeContent.y,
        afterContent: afterContent && afterContent.y,
        sigSame: beforeSig.y === afterSig.y && beforeSig.x === afterSig.x,
        otherSame: otherBefore === otherAfter,
        stored: window.AOG.getState().logoLabelSpacing[size],
        otherStored: window.AOG.getState().logoLabelSpacing[otherSize],
        warnings: after.warnings,
        bad: (function problems(layout) {
          const bad = [];
          for (const box of layout.boxes) {
            const right = box.role === "signature"
              ? layout.signatureBottom + 0.75
              : layout.height - layout.rail - layout.marginBottom + 0.75;
            if (box.y + box.h > right) bad.push(`${box.id} bottom ${(box.y + box.h).toFixed(1)}`);
            if (box.id === "tag" && box.y < layout.logoBottom + min - 0.75) bad.push("tag overlaps logo");
          }
          return bad;
        })(after),
        png: png.startsWith("data:image/png"),
        label: document.querySelector("label[for='logoLabelSpacing']").childNodes[0].textContent.trim(),
        readout: document.getElementById("logoLabelSpacingOut").textContent,
        numberBox: Boolean(document.getElementById("logoLabelSpacingNum")),
      };
    }, { format, size, min: SETTINGS.spacing.min });

    check(moved.label === "Logo To Label Spacing", `${format} ${size} control label`);
    check(/px$/.test(moved.readout) && !moved.numberBox, `${format} ${size} spacing readout`);
    check(Math.abs(moved.afterGap - moved.beforeGap) > 12, `${format} ${size} spacing did not move the label (${moved.beforeGap} -> ${moved.afterGap}, target ${moved.target})`);
    check(Math.abs((moved.afterContent - moved.beforeContent) - (moved.afterTag - moved.beforeTag)) < 1.25, `${format} ${size} text did not move with the label`);
    check(moved.sigSame, `${format} ${size} signature moved`);
    check(moved.otherSame && moved.otherStored == null, `${format} ${size} changed a different size`);
    check(moved.bad.length === 0, `${format} ${size} spacing overflow: ${moved.bad.join("; ")}`);
    check(moved.png, `${format} ${size} export failed`);
    check(moved.stored == null || (moved.stored >= SETTINGS.spacing.min && moved.stored <= SETTINGS.spacing.max), `${format} ${size} stored ${moved.stored}`);
  }
}

await page.evaluate(() => {
  window.AOG.loadSample("insight", "square");
  const input = document.getElementById("logoLabelSpacing");
  input.value = "9999";
  input.dispatchEvent(new Event("input", { bubbles: true }));
});
const clampedHigh = await page.evaluate(() => window.AOG.getState().logoLabelSpacing.square);
check(clampedHigh <= SETTINGS.spacing.max, `high spacing stored ${clampedHigh}`);
await page.evaluate((min) => {
  const input = document.getElementById("logoLabelSpacing");
  input.value = "-40";
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.value = String(min);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}, SETTINGS.spacing.min);
const atMin = await page.evaluate(() => {
  const layout = window.AOG.getLayout();
  const tag = layout.boxes.find((box) => box.id === "tag");
  return { stored: window.AOG.getState().logoLabelSpacing.square, tag: tag.y, logo: layout.logoBottom, bad: layout.boxes.some((box) => box.role !== "signature" && box.y + box.h > layout.height - layout.rail - layout.marginBottom + 0.75) };
});
check(atMin.stored === SETTINGS.spacing.min, `min spacing stored ${atMin.stored}`);
check(atMin.tag >= atMin.logo + SETTINGS.spacing.min - 0.75, "min spacing overlaps the logo");
check(!atMin.bad, "min spacing crossed the bottom margin");

await page.evaluate(() => {
  const old = {
    kind: "aogalerts-linkedin-designs",
    version: 1,
    designs: [{
      id: "old-design",
      name: "Old Design",
      design: {
        format: "insight",
        size: "landscape",
        seriesPreset: "the-aog-view",
        series: "The AOG View",
        headline: "Old headline stays at the designed gap",
        support: "Old support line",
        background: "white",
        headlineSize: 58,
        supportSize: 23,
      },
    }],
  };
  window.AOG.importDesignsJSON(JSON.stringify(old));
});
await page.selectOption("#savedDesigns", { label: "Old Design" });
await page.evaluate(() => {
  const input = document.getElementById("jpegQuality");
  input.value = "0.62";
  input.dispatchEvent(new Event("input", { bubbles: true }));
});
await page.click("#loadDesign");
await page.waitForFunction(() => document.getElementById("headline").value === "Old headline stays at the designed gap");
const oldLoaded = await page.evaluate(() => {
  const state = window.AOG.getState();
  const layout = window.AOG.getLayout();
  return { spacing: state.logoLabelSpacing, gap: layout.logoLabelGap, jpegQuality: state.jpegQuality, readout: document.getElementById("jpegQualityOut").textContent };
});
check(oldLoaded.jpegQuality === 0.85 && oldLoaded.readout === "0.85", `old JSON jpeg quality ${oldLoaded.jpegQuality} readout ${oldLoaded.readout}`);
check(oldLoaded.spacing.landscape == null && oldLoaded.spacing.square == null && oldLoaded.spacing.portrait == null, "old JSON did not load the designed spacing");
const oldGaps = await page.evaluate(() => window.AOG.getState().objectGaps);
Object.keys(oldGaps).forEach((key) => {
  check(oldGaps[key].landscape == null && oldGaps[key].square == null && oldGaps[key].portrait == null, `old JSON set ${key}`);
});
check(Math.abs(oldLoaded.gap - SETTINGS.designedGaps.insight.landscape) < 0.75, `old JSON gap ${oldLoaded.gap}`);

await page.evaluate(() => {
  window.AOG.loadSample("statistic", "portrait");
  const input = document.getElementById("logoLabelSpacing");
  input.value = "120";
  input.dispatchEvent(new Event("input", { bubbles: true }));
});
await page.fill("#designName", "Spacing Save");
await page.click("#saveDesign");
await page.reload({ waitUntil: "networkidle" });
await page.waitForFunction(() => window.AOG && window.AOG.ready);
await page.selectOption("#savedDesigns", { label: "Spacing Save" });
await page.click("#loadDesign");
await page.waitForFunction(() => document.getElementById("logoLabelSpacingOut").textContent === "120 px");
const savedSpacing = await page.evaluate(() => window.AOG.getState().logoLabelSpacing);
check(savedSpacing.portrait === 120 && savedSpacing.landscape == null && savedSpacing.square == null, `saved spacing ${JSON.stringify(savedSpacing)}`);
const savedGap = await page.evaluate(() => window.AOG.getLayout().logoLabelGap);
check(Math.abs(savedGap - 120) < 1.25, `loaded portrait gap ${savedGap}`);
const squareKept = await page.evaluate(() => window.AOG.layoutFor("square").logoLabelGap);
check(Math.abs(squareKept - SETTINGS.designedGaps.statistic.square) < 0.75, `square export gap ${squareKept}`);

const objectLimits = await page.evaluate(() => window.AOG.SETTINGS.objectGaps);
check(objectLimits.def == null && objectLimits.min === SETTINGS.objectGaps.min && objectLimits.max === SETTINGS.objectGaps.max, "object gap min/max/default drifted");

const gapMoves = await page.evaluate(() => {
  const topOf = (layout, id) => {
    const parts = layout.boxes.filter((box) => box.id === id);
    if (!parts.length) return null;
    return Math.min(...parts.map((box) => box.y));
  };
  const problems = (layout) => {
    const bad = [];
    for (const box of layout.boxes) {
      const right = box.role === "signature"
        ? layout.signatureBottom + 0.75
        : layout.height - layout.rail - layout.marginBottom + 0.75;
      if (box.y + box.h > right) bad.push(`${box.id} bottom ${(box.y + box.h).toFixed(1)}`);
    }
    return bad;
  };
  const rows = [];
  for (const format of ["announcement", "statistic", "insight", "story", "educational", "video", "image"]) {
    for (const size of ["landscape", "square", "portrait"]) {
      window.AOG.loadSample(format, size);
      const catalog = window.AOG.SETTINGS.gapCatalog.filter((item) => item.formats.includes(format) && (!item.sizes || item.sizes.includes(size)));
      const shown = [...document.querySelectorAll("[data-gap-wrap]")].filter((el) => !el.hidden).map((el) => el.dataset.gapWrap);
      rows.push({
        format,
        size,
        kind: "visibility",
        shown,
        expected: catalog.map((item) => item.key),
        labels: catalog.map((item) => {
          const node = document.querySelector(`label[for="gap-${item.key}"]`);
          return {
            key: item.key,
            label: node.childNodes[0].textContent.trim(),
            expected: item.label,
            readout: document.getElementById(`gap-${item.key}-out`).textContent,
            numberBox: Boolean(document.getElementById(`gap-${item.key}Num`)),
          };
        }),
      });
      catalog.forEach((item) => {
        window.AOG.loadSample(format, size);
        const before = window.AOG.getLayout();
        const measured = before.measuredGaps[item.key];
        const limit = before.gapLimits[item.key];
        const room = Number.isFinite(limit) && Number.isFinite(measured) ? limit - measured : 0;
        const target = room > 28
          ? Math.round(measured + Math.min(40, room - 2))
          : Math.max(0, Math.round(measured - 18));
        const otherSize = size === "landscape" ? "square" : "landscape";
        const otherBefore = topOf(window.AOG.layoutFor(otherSize), "tag");
        const input = document.getElementById("gap-" + item.key);
        input.value = String(target);
        input.dispatchEvent(new Event("input", { bubbles: true }));
        const after = window.AOG.getLayout();
        const state = window.AOG.getState();
        rows.push({
          format,
          size,
          kind: "move",
          key: item.key,
          target,
          measured,
          beforeAbove: topOf(before, item.above),
          afterAbove: topOf(after, item.above),
          beforeBelow: topOf(before, item.below),
          afterBelow: topOf(after, item.below),
          beforeTag: topOf(before, "tag"),
          afterTag: topOf(after, "tag"),
          beforeSig: topOf(before, "signature"),
          afterSig: topOf(after, "signature"),
          beforeCard: topOf(before, "card-1"),
          afterCard: topOf(after, "card-1"),
          otherBefore,
          otherAfter: topOf(window.AOG.layoutFor(otherSize), "tag"),
          stored: state.objectGaps[item.key][size],
          otherStored: state.objectGaps[item.key][otherSize],
          bad: problems(after),
          warnings: after.warnings,
        });
      });
    }
  }
  return rows;
});

gapMoves.forEach((row) => {
  if (row.kind === "visibility") {
    check(JSON.stringify(row.shown) === JSON.stringify(row.expected), `${row.format} ${row.size} sliders ${row.shown.join(",")} expected ${row.expected.join(",")}`);
    row.labels.forEach((item) => {
      check(item.label === item.expected, `${row.format} ${row.size} label ${item.label}`);
      check(/^\d+ px$/.test(item.readout) && !item.numberBox, `${row.format} ${row.size} ${item.key} readout ${item.readout}`);
    });
    return;
  }
  const name = `${row.format} ${row.size} ${row.key}`;
  check(row.beforeAbove != null && Math.abs(row.afterAbove - row.beforeAbove) < 1.25, `${name} moved the object above (${row.beforeAbove} -> ${row.afterAbove})`);
  check(row.beforeBelow != null && Math.abs(row.afterBelow - row.beforeBelow) > 6, `${name} did not move the object below (${row.beforeBelow} -> ${row.afterBelow}, target ${row.target}, designed ${row.measured})`);
  check(Math.abs(row.afterTag - row.beforeTag) < 1.25, `${name} moved the series label`);
  check(row.beforeSig === row.afterSig, `${name} moved the signature`);
  check(row.otherBefore === row.otherAfter && row.otherStored == null, `${name} changed another size`);
  check(row.bad.length === 0, `${name} overflow: ${row.bad.join("; ")}`);
  check(row.stored == null || (row.stored >= SETTINGS.objectGaps.min && row.stored <= SETTINGS.objectGaps.max), `${name} stored ${row.stored}`);
  if (row.key === "stepLineSpacing") {
    check(Math.abs(row.afterCard - row.beforeCard) < 1.25, `${name} moved the step card`);
  }
});

await page.evaluate(() => {
  window.AOG.loadSample("educational", "portrait");
  const input = document.getElementById("gap-stepSpacing");
  input.value = "80";
  input.dispatchEvent(new Event("input", { bubbles: true }));
});
await page.click("#resetSpacing");
const resetGaps = await page.evaluate(() => {
  const state = window.AOG.getState();
  const layout = window.AOG.getLayout();
  return {
    logo: state.logoLabelSpacing,
    step: state.objectGaps.stepSpacing,
    gap: layout.measuredGaps.stepSpacing,
  };
});
check(resetGaps.logo.portrait == null && resetGaps.step.portrait == null, `reset left spacing ${JSON.stringify(resetGaps)}`);

await page.evaluate(() => {
  window.AOG.loadSample("statistic", "square");
  const input = document.getElementById("gap-statementToContext");
  input.value = "40";
  input.dispatchEvent(new Event("input", { bubbles: true }));
});
await page.fill("#designName", "Gap Save");
await page.click("#saveDesign");
const exportedGaps = JSON.parse(await page.evaluate(() => window.AOG.exportDesignsJSON()));
const savedGapDesign = exportedGaps.designs.find((item) => item.name === "Gap Save");
check(savedGapDesign && savedGapDesign.design.objectGaps.statementToContext.square === 40, "JSON export missed statement spacing");
await page.reload({ waitUntil: "networkidle" });
await page.waitForFunction(() => window.AOG && window.AOG.ready);
await page.selectOption("#savedDesigns", { label: "Gap Save" });
await page.click("#loadDesign");
await page.waitForFunction(() => document.getElementById("gap-statementToContext-out").textContent === "40 px");
const loadedGap = await page.evaluate(() => window.AOG.getLayout().measuredGaps.statementToContext);
check(Math.abs(loadedGap - 40) < 1.25, `loaded statement gap ${loadedGap}`);

await page.setViewportSize({ width: 1480, height: 1280 });
const panelShots = [
  ["announcement", "landscape"],
  ["statistic", "landscape"],
  ["statistic", "portrait"],
  ["insight", "landscape"],
  ["story", "landscape"],
  ["educational", "landscape"],
  ["educational", "portrait"],
];
for (const [format, size] of panelShots) {
  await page.evaluate(({ format, size }) => {
    window.AOG.loadSample(format, size);
    document.querySelector(".panel").scrollTop = 220;
  }, { format, size });
  await page.locator(".panel").screenshot({ path: `/opt/cursor/artifacts/panel-${format}-${size}.png` });
}

const sheetPairs = await page.evaluate(async () => {
  const shots = [];
  const take = async (format, size, gaps) => {
    window.AOG.loadSample(format, size);
    const before = document.getElementById("preview").toDataURL("image/png");
    Object.entries(gaps).forEach(([key, value]) => {
      const input = document.getElementById("gap-" + key);
      input.value = String(value);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const after = document.getElementById("preview").toDataURL("image/png");
    const readouts = Object.keys(gaps).map((key) => {
      const label = document.querySelector(`label[for="gap-${key}"]`).childNodes[0].textContent.trim();
      return `${label} ${document.getElementById("gap-" + key + "-out").textContent}`;
    });
    return { format, size, before, after, readouts };
  };
  shots.push(await take("announcement", "landscape", { labelToHeadline: 48, headlineToSupport: 40, supportToCta: 48 }));
  shots.push(await take("statistic", "portrait", { labelToFigure: 56, figureToStatement: 64, statementToContext: 40 }));
  shots.push(await take("insight", "landscape", { labelToHeadline: 90, headlineToSupport: 48 }));
  shots.push(await take("story", "landscape", { labelToHeadline: 8, headlineToSupport: 8 }));
  shots.push(await take("educational", "portrait", { headlineToSteps: 48, stepSpacing: 72, stepLineSpacing: 28 }));
  return shots;
});

await mkdir("/opt/cursor/artifacts", { recursive: true });
const sheetCards = [];
for (const shot of sheetPairs) {
  const beforePath = `/opt/cursor/artifacts/before-${shot.format}-${shot.size}.png`;
  const afterPath = `/opt/cursor/artifacts/after-${shot.format}-${shot.size}.png`;
  await writeFile(beforePath, Buffer.from(shot.before.split(",")[1], "base64"));
  await writeFile(afterPath, Buffer.from(shot.after.split(",")[1], "base64"));
  sheetCards.push({ ...shot, beforePath, afterPath });
}
const sheetHtml = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
  body { margin: 0; background: #F4F6FA; color: #091D3B; font: 600 16px/1.4 Inter, sans-serif; }
  h1 { margin: 0; font-size: 22px; }
  header { padding: 22px 24px 8px; }
  .grid { display: grid; gap: 18px; padding: 8px 24px 28px; }
  .row { display: grid; grid-template-columns: 180px 1fr 1fr; gap: 12px; align-items: start; background: #fff; border: 1px solid #E2E8F0; border-radius: 10px; padding: 12px; }
  h2 { margin: 0 0 8px; font-size: 15px; }
  p { margin: 0; color: #475569; font-size: 12px; font-weight: 500; }
  img { width: 100%; height: auto; display: block; border: 1px solid #E2E8F0; }
  .cap { margin: 6px 0 0; font-size: 12px; font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase; }
</style></head><body>
<header><h1>AOG Alerts spacing, before and after</h1><p>Left is the designed layout. Right uses the gap values under each image. The logo stays fixed.</p></header>
<div class="grid">
${sheetCards.map((card) => `<section class="row"><div><h2>${card.format}</h2><p>${card.size}</p><p>${card.readouts.join("<br>")}</p></div><div><img src="${card.beforePath}"><p class="cap">Designed</p></div><div><img src="${card.afterPath}"><p class="cap">Gaps changed</p></div></section>`).join("")}
</div></body></html>`;
await writeFile("/tmp/aog-spacing-sheet.html", sheetHtml);
await page.setViewportSize({ width: 1400, height: 900 });
await page.goto("file:///tmp/aog-spacing-sheet.html", { waitUntil: "networkidle" });
await page.screenshot({ path: "/opt/cursor/artifacts/spacing-before-after.png", fullPage: true });
await page.goto(`http://${SETTINGS.host}:${SETTINGS.port}/`, { waitUntil: "networkidle" });
await page.waitForFunction(() => window.AOG && window.AOG.ready);

await page.evaluate(() => {
  window.AOG.loadSample("announcement", "landscape");
  document.querySelector(".panel").scrollTop = 0;
});
await page.screenshot({ path: "/opt/cursor/artifacts/aogalerts-studio-ui.png" });

const parsedLinks = await page.evaluate(() => {
  const parse = window.AOG.parseYouTubeLink;
  const cases = [
    ["", ""],
    ["https://www.youtube.com/watch?v=T3RRPQ_Csss", "T3RRPQ_Csss"],
    ["https://www.youtube.com/watch?v=T3RRPQ_Csss&t=30s", "T3RRPQ_Csss"],
    ["https://youtu.be/T3RRPQ_Csss", "T3RRPQ_Csss"],
    ["https://youtu.be/T3RRPQ_Csss?t=12", "T3RRPQ_Csss"],
    ["https://www.youtube.com/shorts/T3RRPQ_Csss/", "T3RRPQ_Csss"],
    ["https://www.youtube.com/embed/T3RRPQ_Csss", "T3RRPQ_Csss"],
    ["https://www.youtube-nocookie.com/embed/T3RRPQ_Csss?start=4", "T3RRPQ_Csss"],
    ["https://m.youtube.com/watch?v=T3RRPQ_Csss", "T3RRPQ_Csss"],
    ["youtube.com/watch?v=T3RRPQ_Csss", "T3RRPQ_Csss"],
    ["https://vimeo.com/123456789", ""],
    ["https://www.youtube.com/playlist?list=PL1234567890", ""],
    ["https://www.youtube.com/watch?v=short", ""],
    ["https://www.youtube.com/watch?v=T3RRPQ_CsssX", ""],
  ];
  return cases.map(([input, id]) => {
    const parsed = parse(input);
    return { input, id, got: parsed.id, message: parsed.message, url: parsed.url };
  });
});
parsedLinks.forEach((row) => {
  check(row.got === row.id, `parse "${row.input}" -> "${row.got}" ${row.message}`);
  if (row.id) check(row.url === `https://www.youtube.com/watch?v=${row.id}` && !row.message, `canonical "${row.input}"`);
  if (!row.id && row.input) check(row.message.length > 12, `missing message for "${row.input}"`);
});

await page.evaluate(() => {
  window.AOG.loadSample("video", "landscape");
  const orig = window.fetch;
  window.__origFetch = orig;
  window.fetch = (input, init) => {
    const url = String(input);
    if (url.includes("/yt-thumb/")) {
      return Promise.resolve(new Response("no", {
        status: 502,
        headers: { "content-type": "text/plain", "x-aog-thumb": "unavailable" },
      }));
    }
    return orig(input, init);
  };
  const input = document.getElementById("youtubeUrl");
  input.value = "https://youtu.be/T3RRPQ_Csss";
  input.dispatchEvent(new Event("input", { bubbles: true }));
});
await page.waitForFunction(() => window.AOG.getState().youtubeStatus === "error", null, { timeout: 10000 });
const routeNote = await page.textContent("#photoNote");
const routeStatus = await page.textContent("#status");
check(/upload a photo/i.test(routeNote || ""), `route failure note was "${routeNote}"`);
check(/upload a photo/i.test(routeStatus || ""), `route failure status was "${routeStatus}"`);
const routeExport = await page.evaluate(() => {
  try {
    const url = document.getElementById("preview").toDataURL("image/png");
    return url.startsWith("data:image/png");
  } catch (err) {
    return String(err);
  }
});
check(routeExport === true, `route failure export ${routeExport}`);
await page.evaluate(() => { window.fetch = window.__origFetch; });

await page.evaluate(() => window.AOG.loadSample("video", "landscape"));
await page.waitForFunction(() => {
  const state = window.AOG.getState();
  return state.youtubeStatus === "ready" || state.youtubeStatus === "error";
}, null, { timeout: 20000 });
const loadedVideo = await page.evaluate(() => window.AOG.getState());
check(loadedVideo.youtubeStatus === "ready", `thumbnail ${loadedVideo.youtubeStatus} ${loadedVideo.youtubeMessage}`);
check(loadedVideo.youtubeId === "T3RRPQ_Csss", `video id ${loadedVideo.youtubeId}`);
check(loadedVideo.series === "Watch", `series label ${loadedVideo.series}`);
const caption = await page.inputValue("#caption");
check((caption.split("https://www.youtube.com/watch?v=T3RRPQ_Csss").length - 1) === 1, `caption link count in "${caption}"`);
check(caption.endsWith("https://www.youtube.com/watch?v=T3RRPQ_Csss"), "caption did not end with the YouTube link");
const captionCount = (await page.textContent("#captionCount")).replace(/,/g, "");
check(captionCount.startsWith(String(caption.length) + " /"), `counter "${captionCount}" for ${caption.length} characters`);

await page.fill("#youtubeUrl", "https://www.youtube.com/shorts/T3RRPQ_Csss");
const sameCaption = await page.inputValue("#caption");
check(sameCaption === caption, "another form of the same link duplicated the caption");

await page.fill("#caption", "Post copy\nhttps://www.youtube.com/watch?v=T3RRPQ_Csss");
await page.fill("#youtubeUrl", "https://www.youtube.com/embed/jNQXAC9IVRw");
await page.waitForFunction(() => {
  const state = window.AOG.getState();
  return state.youtubeId === "jNQXAC9IVRw" && (state.youtubeStatus === "ready" || state.youtubeStatus === "error");
}, null, { timeout: 20000 });
const fallback = await page.evaluate(() => window.AOG.getState());
check(fallback.youtubeStatus === "ready", `hq fallback ${fallback.youtubeStatus} ${fallback.youtubeMessage}`);
const fallbackCaption = await page.inputValue("#caption");
check((fallbackCaption.match(/https:\/\/www\.youtube\.com\/watch\?v=jNQXAC9IVRw/g) || []).length === 1, `fallback caption "${fallbackCaption}"`);
check(!fallbackCaption.includes("T3RRPQ_Csss"), "old link stayed in the caption");

await page.fill("#youtubeUrl", "https://vimeo.com/123456789");
const vimeoError = await page.textContent("#youtubeError");
check(/not a YouTube URL/i.test(vimeoError || ""), `vimeo message "${vimeoError}"`);
await page.fill("#youtubeUrl", "https://www.youtube.com/watch?v=short");
const shortError = await page.textContent("#youtubeError");
check(/11 characters/i.test(shortError || ""), `short id message "${shortError}"`);

await page.fill("#youtubeUrl", "https://www.youtube.com/watch?v=T3RRPQ_Csss");
await page.waitForFunction(() => window.AOG.getState().youtubeStatus === "ready" && window.AOG.getState().youtubeId === "T3RRPQ_Csss", null, { timeout: 20000 });
await page.evaluate(() => window.AOG.loadSample("video", "landscape"));
const restoredCaption = await page.inputValue("#caption");
check((restoredCaption.match(/watch\?v=T3RRPQ_Csss/g) || []).length === 1, `restored caption "${restoredCaption}"`);

await mkdir("/opt/cursor/artifacts", { recursive: true });
const videoShots = [];
for (const size of ["landscape", "square", "portrait"]) {
  await page.evaluate((size) => window.AOG.loadSample("video", size), size);
  await page.waitForFunction(() => window.AOG.getState().youtubeStatus === "ready", null, { timeout: 20000 });
  const shot = await page.evaluate(() => {
    const canvas = document.getElementById("preview");
    const ctx = canvas.getContext("2d");
    const layout = window.AOG.getLayout();
    const play = layout.boxes.find((box) => box.id === "play");
    const thumb = layout.boxes.find((box) => box.id === "thumb");
    const pixel = (x, y) => Array.from(ctx.getImageData(Math.round(x), Math.round(y), 1, 1).data);
    let exportError = "";
    try { canvas.toDataURL("image/png"); } catch (err) { exportError = String(err); }
    const textRight = Math.max(...layout.boxes.filter((box) => box.id === "tag" || box.id === "headline" || box.id === "support").map((box) => box.x + box.w));
    return {
      url: canvas.toDataURL("image/png"),
      w: canvas.width,
      h: canvas.height,
      exportError,
      play,
      thumb,
      textRight,
      tag: layout.boxes.find((box) => box.id === "tag"),
      white: pixel(play.x + 12, play.y + play.h / 2),
      red: pixel(play.x + play.w / 2, play.y + play.h / 2),
      rail: pixel(canvas.width / 2, canvas.height - 2),
      photo: pixel(thumb.x + 18, thumb.y + 18),
      gutter: pixel(thumb.x - 8, thumb.y + thumb.h / 2),
      gap: layout.logoLabelGap,
      measured: layout.measuredGaps,
      warnings: layout.warnings,
    };
  });
  videoShots.push({ size, ...shot, url: undefined });
  const buf = Buffer.from(shot.url.split(",")[1], "base64");
  const dim = pngSize(buf);
  const expected = SETTINGS.sizes[size];
  check(dim.w === expected.w && dim.h === expected.h, `video ${size} png ${dim.w}x${dim.h}`);
  check(!shot.exportError, `video ${size} export ${shot.exportError}`);
  check(shot.tag, `video ${size} missing series tag`);
  check(shot.play && shot.thumb, `video ${size} missing play button or thumbnail`);
  check(Math.abs(shot.thumb.w / shot.thumb.h - 16 / 9) < 0.03, `video ${size} thumb ratio ${shot.thumb.w}x${shot.thumb.h}`);
  check(shot.thumb.w <= expected.w * 0.52, `video ${size} thumb is too wide (${shot.thumb.w})`);
  check(shot.thumb.w >= expected.w * 0.36, `video ${size} thumb is too small (${shot.thumb.w})`);
  check(shot.textRight < shot.thumb.x - 8, `video ${size} text overlaps the thumbnail (${shot.textRight} vs ${shot.thumb.x})`);
  check(shot.play.x >= shot.thumb.x && shot.play.x + shot.play.w <= shot.thumb.x + shot.thumb.w + 1, `video ${size} play button is outside the thumbnail`);
  check(shot.white[0] > 220 && shot.white[1] > 220 && shot.white[2] > 220, `video ${size} play circle ${shot.white.join(",")}`);
  check(shot.red[0] > 180 && shot.red[1] < 80 && shot.red[2] < 80, `video ${size} play triangle ${shot.red.join(",")}`);
  check(shot.rail[0] > 210 && shot.rail[1] < 50 && shot.rail[2] < 55, `video ${size} rail ${shot.rail.join(",")}`);
  check(!(shot.photo[0] === 9 && shot.photo[1] === 29 && shot.photo[2] === 59), `video ${size} thumbnail did not draw`);
  check(shot.gutter[0] < 40 && shot.gutter[1] < 60 && shot.gutter[2] < 80, `video ${size} photo bleeds past the card ${shot.gutter.join(",")}`);
  check(!shot.warnings.some((item) => /below the minimum/i.test(item)), `video ${size} sample text shrank: ${shot.warnings.join(" | ")}`);
  const fileName = size === "landscape" ? "video-1200x628.png" : size === "square" ? "video-1080x1080.png" : "video-1080x1350.png";
  await writeFile(`/opt/cursor/artifacts/${fileName}`, buf);
  const expectedGap = { landscape: 26, square: 32, portrait: 40 }[size];
  const expectedTag = { landscape: 14, square: 16, portrait: 18 }[size];
  check(Math.abs(shot.gap - expectedGap) < 0.75, `video ${size} logo gap ${shot.gap}`);
  check(Math.abs(shot.measured.labelToHeadline - expectedTag) < 0.75, `video ${size} label gap ${shot.measured.labelToHeadline}`);
  check(Math.abs(shot.measured.headlineToSupport - expectedTag) < 0.75, `video ${size} support gap ${shot.measured.headlineToSupport}`);
  notes.push(`video ${size} logo gap ${shot.gap} object ${JSON.stringify(shot.measured)}`);
}

await page.evaluate(() => window.AOG.loadSample("video", "landscape"));
await page.waitForFunction(() => window.AOG.getState().youtubeStatus === "ready", null, { timeout: 20000 });
await page.check("#showDuration");
const durationOn = await page.evaluate(() => {
  const box = window.AOG.getLayout().boxes.find((item) => item.id === "duration");
  const canvas = document.getElementById("preview");
  return { text: box ? box.text : "", url: canvas.toDataURL("image/png") };
});
check(durationOn.text === "1:58", `duration badge "${durationOn.text}"`);
await writeFile("/opt/cursor/artifacts/video-duration-1200x628.png", Buffer.from(durationOn.url.split(",")[1], "base64"));
await page.uncheck("#showDuration");
const durationOff = await page.evaluate(() => window.AOG.getLayout().boxes.some((item) => item.id === "duration"));
check(durationOff === false, "duration badge stayed on after uncheck");

await page.setViewportSize({ width: 1680, height: 1100 });
await page.evaluate(() => {
  window.AOG.loadSample("video", "landscape");
  document.querySelector(".panel").scrollTop = 0;
});
await page.waitForFunction(() => window.AOG.getState().youtubeStatus === "ready", null, { timeout: 20000 });
await page.screenshot({ path: "/opt/cursor/artifacts/video-studio.png" });
await page.evaluate(() => {
  const panel = document.querySelector(".panel");
  const field = document.getElementById("youtubeUrl");
  if (field && panel) panel.scrollTop = Math.max(0, field.offsetTop - 80);
});
await page.locator(".panel").screenshot({ path: "/opt/cursor/artifacts/video-panel.png" });

await page.setViewportSize({ width: 1680, height: 1100 });
await page.evaluate(() => window.AOG.loadSample("image", "landscape"));
const imageLimits = {};
await page.setInputFiles("#photoFile", join(root, "photos/engine-cfm56.jpg"));
await page.waitForFunction(() => window.AOG.getState().useDefaultPhoto === false && window.AOG.getState().format === "image", null, { timeout: 20000 });
for (const size of ["landscape", "square", "portrait"]) {
  await page.evaluate((size) => window.AOG.loadSample("image", size), size);
  await page.setInputFiles("#photoFile", join(root, "photos/engine-cfm56.jpg"));
  await page.waitForFunction(() => window.AOG.getState().useDefaultPhoto === false, null, { timeout: 20000 });
  if (size === "landscape") {
    const imageFile = await page.evaluate(() => window.AOG.exportSizes());
    notes.push(`image engine 1200x628 png ${imageFile.png} jpeg ${imageFile.jpeg} q ${imageFile.quality}`);
    check(imageFile.width === 1200 && imageFile.height === 628, `image export ${imageFile.width}x${imageFile.height}`);
    check(imageFile.quality === 0.85 && imageFile.jpeg > 1000 && imageFile.jpeg < imageFile.png, `image jpeg ${imageFile.jpeg} png ${imageFile.png}`);
    check(imageFile.name.endsWith(".jpg") && imageFile.name.includes("1200x628"), `image jpeg name ${imageFile.name}`);
  }
  const bounds = await page.evaluate(() => {
    const input = document.getElementById("imageWidth");
    const readout = document.getElementById("imageWidthOut").textContent;
    return {
      min: Number(input.min),
      max: Number(input.max),
      value: Number(input.value),
      readout,
      numberBox: Boolean(document.getElementById("imageWidthNum")),
      label: document.querySelector("label[for='imageWidth']").childNodes[0].textContent.trim(),
    };
  });
  imageLimits[size] = bounds;
  check(bounds.label === "Image size", `${size} image slider label`);
  check(/^\d+ px$/.test(bounds.readout) && !bounds.numberBox, `${size} image readout ${bounds.readout}`);
  check(bounds.min === 180 && bounds.max > bounds.min, `${size} image range ${bounds.min}-${bounds.max}`);
  for (const edge of ["min", "max"]) {
    await page.evaluate((value) => {
      const input = document.getElementById("imageWidth");
      input.value = String(value);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    }, bounds[edge]);
    const shot = await page.evaluate(() => {
      const canvas = document.getElementById("preview");
      const layout = window.AOG.getLayout();
      const card = layout.imageCard;
      const textRight = Math.max(...layout.boxes.filter((box) => box.id === "tag" || box.id === "headline" || box.id === "support").map((box) => box.x + box.w));
      let exportError = "";
      try { canvas.toDataURL("image/png"); } catch (err) { exportError = String(err); }
      const state = window.AOG.getState();
      return {
        url: canvas.toDataURL("image/png"),
        exportError,
        card,
        textRight,
        play: layout.boxes.some((box) => box.id === "play" || box.id === "duration"),
        width: state.imageWidth,
        aspect: card ? card.w / card.h : 0,
      };
    });
    check(!shot.exportError, `${size} ${edge} export ${shot.exportError}`);
    check(shot.card && !shot.play, `${size} ${edge} card or play button`);
    check(Math.abs(shot.aspect - 3200 / 2133) < 0.04, `${size} ${edge} aspect ${shot.aspect}`);
    check(shot.textRight < shot.card.x - 8, `${size} ${edge} text overlaps the image`);
    check(shot.card.w >= 180 && shot.card.w <= bounds.max + 1, `${size} ${edge} width ${shot.card.w}`);
    const fileName = `image-${size}-${edge}.png`;
    await writeFile(`/opt/cursor/artifacts/${fileName}`, Buffer.from(shot.url.split(",")[1], "base64"));
  }
}
notes.push(`image slider ${JSON.stringify(imageLimits)}`);
await page.click('[data-size="landscape"]');
await page.evaluate(() => {
  const input = document.getElementById("imageWidth");
  input.value = "180";
  input.dispatchEvent(new Event("input", { bubbles: true }));
});
await page.click('[data-size="square"]');
const perSize = await page.evaluate(() => window.AOG.getState().imageWidth);
check(perSize.landscape === 180 && perSize.square == null, `image width per size ${JSON.stringify(perSize)}`);
const exportedImage = JSON.parse(await page.evaluate(() => {
  const design = window.AOG.getState();
  window.AOG.importDesignsJSON(JSON.stringify({
    kind: "aogalerts-linkedin-designs",
    version: 1,
    designs: [{ id: "image-size", name: "Image Size", design }],
  }));
  return window.AOG.exportDesignsJSON();
}));
const savedImage = exportedImage.designs.find((item) => item.name === "Image Size");
check(savedImage && savedImage.design.imageWidth.landscape === 180 && savedImage.design.imageWidth.square == null, "JSON missed the image size");
await page.evaluate(() => {
  document.querySelector(".panel").scrollTop = 0;
});
await page.screenshot({ path: "/opt/cursor/artifacts/image-studio.png" });

await page.click('[data-size="portrait"]');
await page.click('[data-format="youtube"]');
await page.waitForFunction(() => {
  const canvas = document.getElementById("preview");
  return window.AOG && canvas.width === 3840 && canvas.height === 2160;
}, null, { timeout: 20000 });
const locked = await page.evaluate(() => ({
  youtubeShown: !document.querySelector('[data-size="youtube"]').hidden,
  landscapeHidden: document.querySelector('[data-size="landscape"]').hidden,
  spec: document.getElementById("specLine").textContent,
  jpegHidden: document.getElementById("downloadJpeg").hidden,
  allHidden: document.getElementById("downloadAll").hidden,
}));
check(locked.youtubeShown && locked.landscapeHidden, "YouTube size lock did not replace the LinkedIn sizes");
check(locked.spec.startsWith("3840 × 2160"), `spec line ${locked.spec}`);
check(!locked.jpegHidden && locked.allHidden, "JPEG export was not the YouTube action");
const thumbLayout = await page.evaluate(() => {
  const layout = window.AOG.getLayout();
  const clearRight = window.AOG.SETTINGS.youtube.clearRight;
  const clearBottom = window.AOG.SETTINGS.youtube.clearBottom;
  const blocked = layout.boxes.filter((box) => box.x + box.w > layout.width - clearRight && box.y + box.h > layout.height - clearBottom);
  return {
    w: layout.width,
    h: layout.height,
    warnings: layout.warnings,
    blocked: blocked.map((box) => box.id),
    headline: layout.drawnHeadline,
  };
});
check(thumbLayout.w === 3840 && thumbLayout.h === 2160, `youtube canvas ${thumbLayout.w}x${thumbLayout.h}`);
check(thumbLayout.blocked.length === 0, `duration corner has ${thumbLayout.blocked.join(",")}`);
check(!thumbLayout.warnings.some((item) => /below the minimum/i.test(item)), `youtube type shrank: ${thumbLayout.warnings.join(" | ")}`);
check(thumbLayout.headline >= 220, `youtube headline ${thumbLayout.headline}`);
const youtubeSpacing = await page.evaluate(() => {
  const move = (id, value) => {
    const input = document.getElementById(id);
    input.value = String(value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  };
  const place = () => {
    const layout = window.AOG.getLayout();
    const tag = layout.boxes.find((box) => box.id === "tag");
    const head = layout.boxes.find((box) => box.id === "headline");
    const support = layout.boxes.find((box) => box.id === "support");
    const clearRight = window.AOG.SETTINGS.youtube.clearRight;
    const clearBottom = window.AOG.SETTINGS.youtube.clearBottom;
    const blocked = layout.boxes.filter((box) => box.x + box.w > layout.width - clearRight && box.y + box.h > layout.height - clearBottom);
    return { gap: layout.logoLabelGap, tag: tag.y, head: head.y, support: support.y, blocked: blocked.map((box) => box.id), max: Number(document.getElementById("logoLabelSpacing").max) };
  };
  window.AOG.loadSample("youtube", "youtube");
  const designed = place();
  move("logoLabelSpacing", 8);
  const atMin = place();
  window.AOG.loadSample("youtube", "youtube");
  move("logoLabelSpacing", designed.max);
  const atMax = place();
  window.AOG.loadSample("youtube", "youtube");
  const headBefore = place().head;
  move("gap-labelToHeadline", 120);
  const label = place();
  window.AOG.loadSample("youtube", "youtube");
  const supportBefore = place().support;
  move("gap-headlineToSupport", 100);
  const supporting = place();
  window.AOG.loadSample("youtube", "youtube");
  return { designed, atMin, atMax, headBefore, label, supportBefore, supporting };
});
check(Math.abs(youtubeSpacing.designed.gap - 56) < 0.75, `youtube designed logo gap ${youtubeSpacing.designed.gap}`);
check(youtubeSpacing.designed.max - youtubeSpacing.designed.gap > 200, `youtube logo slider max ${youtubeSpacing.designed.max}`);
check(Math.abs(youtubeSpacing.atMin.gap - 8) < 0.75 && youtubeSpacing.atMin.tag < youtubeSpacing.designed.tag, "youtube logo spacing did not move to the minimum");
check(Math.abs(youtubeSpacing.atMax.gap - youtubeSpacing.designed.max) < 1.5 && youtubeSpacing.atMax.tag > youtubeSpacing.designed.tag + 200, `youtube logo spacing did not reach ${youtubeSpacing.designed.max}`);
check(youtubeSpacing.atMax.head - youtubeSpacing.atMax.tag === youtubeSpacing.designed.head - youtubeSpacing.designed.tag || Math.abs((youtubeSpacing.atMax.head - youtubeSpacing.atMax.tag) - (youtubeSpacing.designed.head - youtubeSpacing.designed.tag)) < 1.5, "headline did not travel with the label");
check(youtubeSpacing.atMin.blocked.length === 0 && youtubeSpacing.atMax.blocked.length === 0, "spacing pushed content into the duration corner");
check(youtubeSpacing.label.head > youtubeSpacing.headBefore + 40 && Math.abs(youtubeSpacing.label.tag - youtubeSpacing.designed.tag) < 1, `label-to-headline did not move (${youtubeSpacing.headBefore} -> ${youtubeSpacing.label.head})`);
check(youtubeSpacing.supporting.support > youtubeSpacing.supportBefore + 40 && Math.abs(youtubeSpacing.supporting.head - youtubeSpacing.designed.head) < 1, "headline-to-supporting did not move");
const plainSizes = await page.evaluate(() => window.AOG.exportSizes());
check(plainSizes.jpeg <= plainSizes.limit && plainSizes.png > 1000, `plain export png ${plainSizes.png} jpeg ${plainSizes.jpeg}`);
check(plainSizes.quality === 0.85 && plainSizes.name.endsWith(".jpg"), `plain jpeg q ${plainSizes.quality} name ${plainSizes.name}`);
const plainPreview = await page.evaluate(() => {
  const src = document.getElementById("preview");
  const copy = document.createElement("canvas");
  copy.width = 960;
  copy.height = 540;
  copy.getContext("2d").drawImage(src, 0, 0, 960, 540);
  return copy.toDataURL("image/png");
});
await writeFile("/opt/cursor/artifacts/youtube-3840x2160.png", Buffer.from(plainPreview.split(",")[1], "base64"));
await page.setInputFiles("#photoFile", join(root, "photos/engine-cfm56.jpg"));
await page.waitForFunction(() => window.AOG.getState().useDefaultPhoto === false, null, { timeout: 20000 });
const photoSizes = await page.evaluate(() => window.AOG.exportSizes());
check(photoSizes.jpeg <= photoSizes.limit, `photo jpeg ${photoSizes.jpeg} over ${photoSizes.limit}`);
check(photoSizes.quality === 0.85 && photoSizes.width === 3840 && photoSizes.height === 2160, `photo jpeg q ${photoSizes.quality} ${photoSizes.width}x${photoSizes.height}`);
const photoPreview = await page.evaluate(() => {
  const src = document.getElementById("preview");
  const copy = document.createElement("canvas");
  copy.width = 960;
  copy.height = 540;
  copy.getContext("2d").drawImage(src, 0, 0, 960, 540);
  return copy.toDataURL("image/png");
});
await writeFile("/opt/cursor/artifacts/youtube-photo-3840x2160.png", Buffer.from(photoPreview.split(",")[1], "base64"));
await page.screenshot({ path: "/opt/cursor/artifacts/youtube-studio.png" });
await page.click('[data-format="insight"]');
const restoredSize = await page.evaluate(() => window.AOG.getState().size);
check(restoredSize === "portrait", `size after leaving YouTube was ${restoredSize}`);
notes.push(`youtube plain png ${plainSizes.png} jpeg ${plainSizes.jpeg} q ${plainSizes.quality}`);
notes.push(`youtube photo png ${photoSizes.png} jpeg ${photoSizes.jpeg} q ${photoSizes.quality} limit ${photoSizes.limit}`);

await page.setViewportSize({ width: 1480, height: 1000 });
const quoteBase = await page.evaluate(() => {
  const rows = {};
  for (const size of ["landscape", "square", "portrait"]) {
    window.AOG.loadSample("quote", size);
    const layout = window.AOG.getLayout();
    const canvas = document.getElementById("preview");
    const quote = layout.boxes.filter((box) => box.id === "quote");
    const attr = layout.boxes.find((box) => box.id === "attribution");
    const safe = layout.height - layout.rail - layout.marginBottom;
    const state = window.AOG.getState();
    const bottom = Math.max(...quote.map((box) => box.y + box.h), attr ? attr.y + attr.h : 0);
    rows[size] = {
      drawn: layout.drawnHeadline,
      chars: state.quote.length,
      safe,
      bottom,
      overflow: bottom > safe + 0.75,
      headshot: layout.boxes.some((box) => box.id === "headshot"),
      signature: layout.boxes.some((box) => box.id === "signature"),
      rail: Array.from(canvas.getContext("2d").getImageData(8, canvas.height - 2, 1, 1).data.slice(0, 3)),
      label: document.querySelector("label[for='logoLabelSpacing']").childNodes[0].textContent.trim(),
      gap: document.querySelector("label[for='gap-quoteToAttribution']").childNodes[0].textContent.trim(),
      jpeg: document.getElementById("downloadJpeg").hidden,
      png: canvas.toDataURL("image/png"),
    };
  }
  return rows;
});
for (const size of ["landscape", "square", "portrait"]) {
  const row = quoteBase[size];
  check(row.chars >= 350 && row.chars <= 500, `${size} sample quote length ${row.chars}`);
  check(!row.overflow, `${size} quote overflows ${row.bottom} past ${row.safe}`);
  check(!row.headshot && !row.signature, `${size} quote drew a headshot or signature`);
  check(row.rail[0] === 9 && row.rail[1] === 29 && row.rail[2] === 59, `${size} quote rail ${row.rail.join(",")}`);
  check(row.label === "Logo To Quote" && row.gap === "Quote To Attribution", `${size} quote labels`);
  check(row.jpeg === false, `${size} JPEG button hidden`);
  const dims = { landscape: [1200, 628], square: [1080, 1080], portrait: [1080, 1350] }[size];
  await writeFile(`/opt/cursor/artifacts/quote-${dims[0]}x${dims[1]}.png`, Buffer.from(row.png.split(",")[1], "base64"));
}
const quoteMoved = await page.evaluate(() => {
  window.AOG.loadSample("quote", "landscape");
  const before = window.AOG.getLayout();
  const quoteTop = (layout) => Math.min(...layout.boxes.filter((box) => box.id === "quote").map((box) => box.y));
  const attrTop = (layout) => layout.boxes.find((box) => box.id === "attribution").y;
  const startQuote = quoteTop(before);
  const startAttr = attrTop(before);
  const logo = document.getElementById("logoLabelSpacing");
  logo.value = String(Math.max(8, Math.round(before.logoLabelGap - 16)));
  logo.dispatchEvent(new Event("input", { bubbles: true }));
  const afterLogo = window.AOG.getLayout();
  logo.value = "400";
  logo.dispatchEvent(new Event("input", { bubbles: true }));
  const clamped = window.AOG.getLayout();
  const safe = clamped.height - clamped.rail - clamped.marginBottom;
  const clampedBottom = Math.max(...clamped.boxes.filter((box) => box.id === "quote" || box.id === "attribution").map((box) => box.y + box.h));
  window.AOG.loadSample("quote", "landscape");
  const gap = document.getElementById("gap-quoteToAttribution");
  const base = window.AOG.getLayout();
  gap.value = String(Math.max(0, Math.round(base.measuredGaps.quoteToAttribution - 10)));
  gap.dispatchEvent(new Event("input", { bubbles: true }));
  const afterGap = window.AOG.getLayout();
  return {
    quoteShift: startQuote - quoteTop(afterLogo),
    attrWithQuote: startAttr - attrTop(afterLogo),
    quoteStay: Math.abs(quoteTop(afterGap) - quoteTop(base)),
    attrShift: attrTop(base) - attrTop(afterGap),
    overflow: clampedBottom > safe + 0.75,
  };
});
check(quoteMoved.quoteShift > 10 && Math.abs(quoteMoved.attrWithQuote - quoteMoved.quoteShift) < 1.5, `logo spacing did not move the quote (${quoteMoved.quoteShift})`);
check(!quoteMoved.overflow, "logo spacing pushed the quote out of the frame");
check(quoteMoved.quoteStay < 1.5 && quoteMoved.attrShift > 6, `attribution spacing did not move (${quoteMoved.attrShift})`);
const longQuote = await page.evaluate(() => {
  window.AOG.loadSample("quote", "landscape");
  const sizeInput = document.getElementById("headlineSize");
  sizeInput.value = sizeInput.max;
  sizeInput.dispatchEvent(new Event("input", { bubbles: true }));
  const before = window.AOG.getLayout().drawnHeadline;
  const input = document.getElementById("quote");
  const extra = " The next call still has to find the person who has the part, the approval, and the time to move the aircraft tonight.";
  let text = input.value;
  while (text.length < 600) text += extra;
  input.value = text;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  const layout = window.AOG.getLayout();
  const canvas = document.getElementById("preview");
  const quote = layout.boxes.filter((box) => box.id === "quote");
  const attr = layout.boxes.find((box) => box.id === "attribution");
  const safe = layout.height - layout.rail - layout.marginBottom;
  const bottom = Math.max(...quote.map((box) => box.y + box.h), attr.y + attr.h);
  return {
    before,
    drawn: layout.drawnHeadline,
    chars: input.value.length,
    overflow: bottom > safe + 0.75,
    warnings: layout.warnings,
    png: canvas.toDataURL("image/png"),
  };
});
check(longQuote.chars >= 590 && longQuote.chars <= 820, `long quote length ${longQuote.chars}`);
check(longQuote.drawn < longQuote.before, `long quote did not shrink (${longQuote.before} -> ${longQuote.drawn})`);
check(!longQuote.overflow && !longQuote.warnings.some((item) => /shortened/i.test(item)), "long quote overflowed the frame");
await writeFile("/opt/cursor/artifacts/quote-600-1200x628.png", Buffer.from(longQuote.png.split(",")[1], "base64"));
const quoteBreaks = await page.evaluate(() => {
  const setQuote = (value) => {
    const input = document.getElementById("quote");
    input.value = value;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    return window.AOG.getLayout();
  };
  const textLines = (layout) => layout.boxes.filter((box) => box.id === "quote" && box.kind === "line");
  window.AOG.loadSample("quote", "landscape");
  const sample = window.AOG.getLayout();
  const sampleClose = sample.quoteClose;
  const sampleOpen = sample.quoteOpen;
  const sampleLines = textLines(sample).filter((box) => box.text);
  const sampleLast = sampleLines[sampleLines.length - 1];
  const columnRight = sample.width - sample.marginX;
  const crlf = setQuote("Hello\r\n\r\nWorld");
  const stored = window.AOG.getState().quote;
  const paragraphs = setQuote("Alpha\n\nBeta\n\nGamma");
  const lines = textLines(paragraphs);
  const alpha = lines.findIndex((box) => box.text.startsWith("Alpha"));
  const beta = lines.findIndex((box) => box.text.startsWith("Beta"));
  const gamma = lines.findIndex((box) => box.text.startsWith("Gamma"));
  const blanks = lines.slice(alpha + 1, beta).filter((box) => box.text === "").length;
  const second = lines.slice(beta + 1, gamma).filter((box) => box.text === "").length;
  const cappedLines = textLines(setQuote("Alpha\n\n\n\n\nBeta"));
  const cappedAlpha = cappedLines.findIndex((box) => box.text.startsWith("Alpha"));
  const cappedBeta = cappedLines.findIndex((box) => box.text.startsWith("Beta"));
  const cappedBlanks = cappedLines.slice(cappedAlpha + 1, cappedBeta).filter((box) => box.text === "").length;
  const trimmedLines = textLines(setQuote("  \nHello\n\nWorld\n  "));
  const trimmedText = trimmedLines.filter((box) => box.text).map((box) => box.text);
  const trimmedBlanks = trimmedLines.filter((box) => box.text === "").length;
  let wrapped = null;
  for (let n = 8; n < 90 && !wrapped; n += 1) {
    const layout = setQuote(("Aviation ").repeat(n).trim());
    if (layout.quoteClose && layout.quoteClose.inline === false) wrapped = layout.quoteClose;
  }
  const paragraph = "The aircraft was ready before the part was.\n\nSomewhere between the hangar and the ramp, a crew is still waiting on one component.\n\nGetting that aircraft moving again starts with knowing who can help.";
  const sized = {};
  for (const size of ["landscape", "square", "portrait"]) {
    window.AOG.loadSample("quote", size);
    const layout = setQuote(paragraph);
    const quote = layout.boxes.filter((box) => box.id === "quote");
    const attr = layout.boxes.find((box) => box.id === "attribution");
    const bottom = Math.max(...quote.map((box) => box.y + box.h));
    const safe = layout.height - layout.rail - layout.marginBottom;
    const close = layout.quoteClose;
    const textLinesHere = textLines(layout).filter((box) => box.text);
    const lastLine = textLinesHere[textLinesHere.length - 1];
    const lastRight = lastLine ? lastLine.x + lastLine.w : 0;
    sized[size] = {
      overflow: bottom > safe + 0.75 || (attr && close && close.y + close.h > attr.y + 0.75),
      outside: close && (close.x < layout.marginX - 0.5 || close.x + close.w > layout.width - layout.marginX + 0.5),
      lines: textLinesHere.map((box) => box.text),
      closeGap: close && lastLine ? close.x - lastRight : null,
      gap: close && close.gap,
      inline: close && close.inline,
      png: document.getElementById("preview").toDataURL("image/png"),
    };
  }
  const savedInset = window.AOG.SETTINGS.quoteText.hangInset;
  window.AOG.SETTINGS.quoteText.hangInset = 10000;
  window.AOG.loadSample("quote", "landscape");
  const fallback = window.AOG.getLayout();
  const fallbackLines = textLines(fallback).filter((box) => box.text);
  window.AOG.SETTINGS.quoteText.hangInset = savedInset;
  const marksOff = (() => {
    window.AOG.loadSample("quote", "landscape");
    const box = document.getElementById("showQuoteMarks");
    box.checked = false;
    box.dispatchEvent(new Event("input", { bubbles: true }));
    return window.AOG.getLayout();
  })();
  window.AOG.loadSample("quote", "landscape");
  return {
    stored,
    crlfLines: textLines(crlf).map((box) => box.text),
    blanks,
    second,
    cappedBlanks,
    trimmedText,
    trimmedBlanks,
    sampleClose,
    sampleOpen,
    sampleLineX: sampleLines.map((box) => box.x),
    firstLine: sampleLines[0],
    sampleLastRight: sampleLast ? sampleLast.x + sampleLast.w : 0,
    columnRight,
    marginX: sample.marginX,
    wrapped,
    sized,
    afterPng: document.getElementById("preview").toDataURL("image/png"),
    fallback: {
      hanging: fallback.quoteOpen && fallback.quoteOpen.hanging,
      openX: fallback.quoteOpen && fallback.quoteOpen.x,
      openW: fallback.quoteOpen && fallback.quoteOpen.w,
      gap: fallback.quoteOpen && fallback.quoteOpen.gap,
      firstX: fallbackLines[0] && fallbackLines[0].x,
      secondX: fallbackLines[1] && fallbackLines[1].x,
    },
    marksOff: { open: Boolean(marksOff.quoteOpen), close: Boolean(marksOff.quoteClose) },
  };
});
check(!quoteBreaks.stored.includes("\r") && quoteBreaks.stored.includes("\n\n"), `CRLF was not normalized (${JSON.stringify(quoteBreaks.stored)})`);
check(quoteBreaks.crlfLines[0] === "Hello" && quoteBreaks.crlfLines.filter((text) => text === "").length === 1 && quoteBreaks.crlfLines[quoteBreaks.crlfLines.length - 1] === "World", `CRLF lines ${quoteBreaks.crlfLines.join("|")}`);
check(quoteBreaks.blanks === 1 && quoteBreaks.second === 1, `paragraph gap ${quoteBreaks.blanks}/${quoteBreaks.second}`);
check(quoteBreaks.cappedBlanks === 2, `blank lines were not capped at 2 (${quoteBreaks.cappedBlanks})`);
check(quoteBreaks.trimmedText[0] === "Hello" && quoteBreaks.trimmedText[quoteBreaks.trimmedText.length - 1] === "World" && quoteBreaks.trimmedBlanks === 1, `trim changed an internal blank line (${quoteBreaks.trimmedText.join("|")})`);
check(quoteBreaks.sampleOpen && quoteBreaks.sampleOpen.hanging, "opening mark did not hang in the margin");
check(quoteBreaks.sampleOpen.x >= 8 && quoteBreaks.sampleOpen.x + quoteBreaks.sampleOpen.w + quoteBreaks.sampleOpen.gap < quoteBreaks.marginX + 1.5, "opening mark is not hanging just before the text");
check(Math.abs((quoteBreaks.sampleOpen.x + quoteBreaks.sampleOpen.w + quoteBreaks.sampleOpen.gap) - quoteBreaks.marginX) < 1.5, "opening mark gap does not meet the text column");
check(quoteBreaks.sampleLineX.every((x) => Math.abs(x - quoteBreaks.marginX) < 1.5), "quote lines are not left aligned");
check(quoteBreaks.sampleOpen.y < quoteBreaks.firstLine.y + quoteBreaks.firstLine.h && quoteBreaks.sampleOpen.y + quoteBreaks.sampleOpen.h > quoteBreaks.firstLine.y, "opening mark is not on the first line");
check(quoteBreaks.fallback.hanging === false && Math.abs(quoteBreaks.fallback.openX - quoteBreaks.marginX) < 1.5, "a crowded opening mark did not fall back inline");
check(Math.abs(quoteBreaks.fallback.firstX - (quoteBreaks.marginX + quoteBreaks.fallback.openW + quoteBreaks.fallback.gap)) < 1.5, "the first line was not indented for the opening mark");
check(Math.abs(quoteBreaks.fallback.secondX - quoteBreaks.marginX) < 1.5, "the second line did not stay at the text column");
check(quoteBreaks.marksOff.open === false && quoteBreaks.marksOff.close === false, "turning quotation marks off still drew them");
check(quoteBreaks.sampleClose && quoteBreaks.sampleClose.inline, "closing mark did not sit on the last line");
check(Math.abs(quoteBreaks.sampleClose.x - (quoteBreaks.sampleLastRight + quoteBreaks.sampleClose.gap)) < 1.5, `closing mark is ${quoteBreaks.sampleClose.x - quoteBreaks.sampleLastRight}px after the last line, gap is ${quoteBreaks.sampleClose.gap}`);
check(quoteBreaks.sampleClose.x + quoteBreaks.sampleClose.w <= quoteBreaks.columnRight + 0.5, "closing mark crosses the text column");
check(quoteBreaks.wrapped && Math.abs(quoteBreaks.wrapped.x - quoteBreaks.marginX) < 1.5 && quoteBreaks.wrapped.inline === false, "a full last line did not wrap the closing mark to the left");
for (const size of ["landscape", "square", "portrait"]) {
  const row = quoteBreaks.sized[size];
  check(!row.overflow && !row.outside, `${size} broken quote overflows`);
  if (size === "landscape") {
    const sentence = "Getting that aircraft moving again starts with knowing who can help.";
    check(row.lines.includes(sentence), `1200x628 paragraph wrapped early: ${row.lines.join(" / ")}`);
  }
  if (row.inline) check(Math.abs(row.closeGap - row.gap) < 1.5, `${size} closing mark is ${row.closeGap}px after the last line, gap is ${row.gap}`);
  else check(row.closeGap < 0, `${size} closing mark did not wrap to the next line`);
}
await writeFile("/opt/cursor/artifacts/quote-close-after-1200x628.png", Buffer.from(quoteBreaks.afterPng.split(",")[1], "base64"));
await writeFile("/opt/cursor/artifacts/quote-breaks-1200x628.png", Buffer.from(quoteBreaks.sized.landscape.png.split(",")[1], "base64"));
await writeFile("/opt/cursor/artifacts/quote-breaks-1080x1350.png", Buffer.from(quoteBreaks.sized.portrait.png.split(",")[1], "base64"));
await page.evaluate(() => {
  window.AOG.loadSample("quote", "landscape");
  const input = document.getElementById("quote");
  input.focus();
  input.setSelectionRange(input.value.length, input.value.length);
});
const beforeEnter = await page.inputValue("#quote");
await page.keyboard.press("Enter");
const afterEnter = await page.inputValue("#quote");
check(afterEnter === beforeEnter + "\n", "Enter did not insert a line break");
await page.evaluate(() => window.AOG.loadSample("quote", "square"));
let headshotFile = "/opt/cursor/artifacts/assets/quote-headshot-placeholder.jpg";
try {
  await access(headshotFile);
} catch (err) {
  const drawn = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 480;
    canvas.height = 480;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#d7d2cb";
    ctx.fillRect(0, 0, 480, 480);
    ctx.fillStyle = "#1f3b64";
    ctx.fillRect(80, 300, 320, 180);
    ctx.fillStyle = "#e0b080";
    ctx.beginPath();
    ctx.arc(240, 200, 90, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#3a2a22";
    ctx.beginPath();
    ctx.arc(240, 150, 96, Math.PI, 0);
    ctx.fill();
    return canvas.toDataURL("image/png");
  });
  headshotFile = "/tmp/quote-headshot-placeholder.png";
  await writeFile(headshotFile, Buffer.from(drawn.split(",")[1], "base64"));
}
const bare = await page.evaluate(() => {
  window.AOG.loadSample("quote", "square");
  return document.getElementById("preview").toDataURL("image/png");
});
await page.setInputFiles("#headshotFile", headshotFile);
await page.waitForFunction(() => window.AOG.getState().headshotData, null, { timeout: 20000 });
const withShot = await page.evaluate(() => {
  const rows = {};
  for (const size of ["landscape", "square", "portrait"]) {
    const button = document.querySelector(`[data-size="${size}"]`);
    button.click();
    const quoteInput = document.getElementById("quote");
    const sampleQuote = quoteInput.value;
    quoteInput.value = "The aircraft was ready before the part was.\n\nSomewhere between the hangar and the ramp, a crew is still waiting on one component.\n\nGetting that aircraft moving again starts with knowing who can help.";
    quoteInput.dispatchEvent(new Event("input", { bubbles: true }));
    const broken = window.AOG.getLayout();
    const brokenQuote = broken.boxes.filter((box) => box.id === "quote");
    const brokenAttr = broken.boxes.find((box) => box.id === "attribution");
    const brokenShot = broken.boxes.find((box) => box.id === "headshot");
    const brokenBottom = Math.max(...brokenQuote.map((box) => box.y + box.h));
    const brokenSafe = broken.height - broken.rail - broken.marginBottom;
    const brokenOverlap = brokenBottom > brokenSafe + 0.75 || (brokenAttr && brokenBottom > brokenAttr.y + 0.75) || (brokenShot && brokenBottom > brokenShot.y + 0.75);
    quoteInput.value = sampleQuote;
    quoteInput.dispatchEvent(new Event("input", { bubbles: true }));
    const layout = window.AOG.getLayout();
    const canvas = document.getElementById("preview");
    const quote = layout.boxes.filter((box) => box.id === "quote");
    const attr = layout.boxes.find((box) => box.id === "attribution");
    const line = layout.boxes.find((box) => box.id === "attributionLine");
    const shot = layout.boxes.find((box) => box.id === "headshot");
    const safe = layout.height - layout.rail - layout.marginBottom;
    const quoteBottom = Math.max(...quote.map((box) => box.y + box.h));
    const limits = window.AOG.SETTINGS.quoteHeadshot[size];
    rows[size] = {
      shot: shot && { x: shot.x, y: shot.y, w: shot.w, h: shot.h },
      attr: attr && { x: attr.x, y: attr.y, h: attr.h },
      quoteBottom,
      safe,
      overflow: Math.max(quoteBottom, attr.y + attr.h, shot.y + shot.h) > safe + 0.75,
      overlap: shot.y < quoteBottom - 0.75,
      beside: Boolean(line) && shot.x + shot.w <= line.x + 1,
      range: shot.w >= limits.min - 0.5 && shot.w <= limits.max + 0.5,
      brokenOverlap,
      png: canvas.toDataURL("image/png"),
      slider: document.getElementById("headshotSizeOut").textContent,
    };
  }
  return rows;
});
for (const size of ["landscape", "square", "portrait"]) {
  const row = withShot[size];
  check(row.shot && row.range, `${size} headshot size ${row.shot && row.shot.w}`);
  check(!row.overflow && !row.overlap && !row.brokenOverlap, `${size} headshot overlaps or overflows`);
  check(row.beside, `${size} headshot is not left of the attribution`);
  const dims = { landscape: [1200, 628], square: [1080, 1080], portrait: [1080, 1350] }[size];
  await writeFile(`/opt/cursor/artifacts/quote-headshot-${dims[0]}x${dims[1]}.png`, Buffer.from(row.png.split(",")[1], "base64"));
  notes.push(`quote ${size} headshot ${row.shot.w}px slider ${row.slider}`);
}
await page.click("#removeHeadshot");
await page.click('[data-size="square"]');
const removed = await page.evaluate(() => ({
  png: document.getElementById("preview").toDataURL("image/png"),
  head: window.AOG.getLayout().boxes.some((box) => box.id === "headshot"),
}));
check(removed.png === bare && removed.head === false, "removing the headshot did not restore the quote");
await page.evaluate(() => window.AOG.loadSample("announcement", "landscape"));

check(consoleErrors.length === 0, `console errors: ${consoleErrors.join(" | ")}`);
check(saved.length === 15, `saved ${saved.length} samples`);

await browser.close();
await new Promise((resolve) => server.close(resolve));

const report = { failures, notes, saved, designedObjectGaps };
await writeFile("/tmp/aog-studio-report.json", JSON.stringify(report, null, 2));
if (failures.length) {
  console.error(JSON.stringify(report, null, 2));
  process.exit(1);
}
const roundedGaps = {};
Object.entries(designedObjectGaps).forEach(([key, gaps]) => {
  roundedGaps[key] = {};
  Object.entries(gaps).forEach(([name, value]) => {
    if (value == null || !Number.isFinite(value) || value < 0) return;
    roundedGaps[key][name] = Math.round(value * 100) / 100;
  });
});
console.log(JSON.stringify({ ok: true, samples: saved.length, notes, designedObjectGaps: roundedGaps }, null, 2));
