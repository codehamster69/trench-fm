// Records the Trench FM demo video automatically (macOS).
// Visuals: Playwright screen recording of ?demo=1&record=1 (title cards, captions, auto-scroll).
// Audio: the station's real generative music (captured from the page via MediaRecorder)
//        + the DJ's lines voiced with macOS `say`, placed at the exact times they were shown.
// Usage: node scripts/record-demo.mjs [url] [seconds]
// Needs: playwright (npx playwright install chromium) and ffmpeg (or FFMPEG=/path/to/ffmpeg).
import { chromium } from "playwright";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const URL_BASE = process.argv[2] || "https://trenchfm.hokora.xyz";
const SECONDS = Number(process.argv[3] || 170);
const OUT = path.resolve("demo-out");
const FFMPEG = process.env.FFMPEG || "ffmpeg";
const VOICE = process.env.VOICE || "Daniel"; // a British male voice that ships with macOS
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await chromium.launch({
  headless: false,
  args: ["--autoplay-policy=no-user-gesture-required", "--window-size=1280,860"],
});
const context = await browser.newContext({
  viewport: { width: 1280, height: 800 },
  recordVideo: { dir: OUT, size: { width: 1280, height: 800 } },
});
const videoStart = Date.now();
const page = await context.newPage();
await page.goto(`${URL_BASE}/?demo=1&record=1`, { waitUntil: "networkidle" });
await sleep(3500);
await page.getByRole("button", { name: /tune in/i }).click();

// start capturing the music once the engine exists
await page.waitForFunction(() => window.__trenchEngine && window.__trenchEngine.stream, null, { timeout: 20000 });
const musicStart = await page.evaluate(() => {
  const chunks = [];
  const mr = new MediaRecorder(window.__trenchEngine.stream, { mimeType: "audio/webm" });
  mr.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  mr.start(1000);
  window.__rec = { mr, chunks };
  return Date.now();
});

// request-line moment, timed to the demo card at ~72s after tune-in
const tuneIn = Date.now();
await sleep(Math.max(0, 74_000 - (Date.now() - tuneIn)));
try {
  await page.locator("#request").scrollIntoViewIfNeeded();
  const chip = page.locator("#request button", { hasText: "$" }).first();
  await chip.click({ timeout: 3000 });
  await sleep(1200);
  await page.locator("#request button", { hasText: /devnet test/i }).click({ timeout: 3000 });
  console.log("test request sent");
} catch (e) {
  console.log("request step skipped:", e.message);
}

await sleep(Math.max(0, SECONDS * 1000 - (Date.now() - videoStart)));

const { b64, log, origin } = await page.evaluate(async () => {
  const { mr, chunks } = window.__rec;
  await new Promise((r) => {
    mr.onstop = r;
    mr.stop();
  });
  const blob = new Blob(chunks, { type: "audio/webm" });
  const buf = new Uint8Array(await blob.arrayBuffer());
  let s = "";
  for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return { b64: btoa(s), log: window.__trenchLog || [], origin: performance.timeOrigin };
});
fs.writeFileSync(path.join(OUT, "music.webm"), Buffer.from(b64, "base64"));
const video = page.video();
await context.close();
await browser.close();
const videoPath = await video.path();

// voice each DJ line with `say`
const lines = log.map((l, i) => {
  const at = origin + l.t - videoStart; // ms from video start
  const file = path.join(OUT, `line${i}.aiff`);
  execFileSync("say", ["-v", VOICE, "-r", "175", "-o", file, l.text]);
  return { at, file };
});
fs.writeFileSync(path.join(OUT, "log.json"), JSON.stringify({ videoStart, musicStart, lines: log }, null, 2));
console.log(`${lines.length} DJ lines voiced`);

// mix: music (ducked under voice by level) + voice lines, then mux with the video
const inputs = ["-i", videoPath, "-i", path.join(OUT, "music.webm"), ...lines.flatMap((l) => ["-i", l.file])];
const musicDelay = Math.max(0, musicStart - videoStart);
const parts = [`[1:a]adelay=${musicDelay}|${musicDelay},volume=0.55[m]`];
lines.forEach((l, i) => parts.push(`[${i + 2}:a]aresample=48000,adelay=${Math.round(l.at)}|${Math.round(l.at)},volume=1.6[v${i}]`));
const mixIns = ["[m]", ...lines.map((_, i) => `[v${i}]`)].join("");
parts.push(`${mixIns}amix=inputs=${lines.length + 1}:normalize=0:dropout_transition=0,alimiter=limit=0.95[a]`);
const outFile = path.resolve("trench-fm-demo.mp4");
execFileSync(
  FFMPEG,
  [
    "-y",
    ...inputs,
    "-filter_complex",
    parts.join(";"),
    "-map", "0:v", "-map", "[a]",
    "-c:v", "libx264", "-preset", "veryfast", "-crf", "22", "-pix_fmt", "yuv420p",
    "-c:a", "aac", "-b:a", "160k",
    "-t", String(Math.min(SECONDS, 178)),
    "-movflags", "+faststart",
    outFile,
  ],
  { stdio: "inherit" },
);
console.log("wrote", outFile);
