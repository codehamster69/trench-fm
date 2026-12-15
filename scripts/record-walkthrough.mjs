// Narrated walkthrough recorder (macOS): Playwright drives the live site on a timeline while a
// narrator voice (macOS `say`) explains it; the station's own music sits low underneath and
// only the DJ's wallet alerts and request segments are mixed in.
// Usage: node scripts/record-walkthrough.mjs <url> <sampleWallet>
// Env: VOICE (narrator, default "Ava (Premium)" falling back to Samantha), DJVOICE (default Daniel),
//      FFMPEG, HEADED=1 to watch.
import { chromium } from "playwright";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const URL_BASE = process.argv[2] || "https://trenchfm.hokora.xyz";
const WALLET = process.argv[3] || "";
const OUT = path.resolve("walkthrough-out");
const FFMPEG = process.env.FFMPEG || "ffmpeg";
const TOTAL = 172;
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function pickVoice(pref, fallback) {
  const list = execFileSync("say", ["-v", "?"]).toString();
  for (const v of pref) if (list.split("\n").some((l) => l.startsWith(v + " ") || l.startsWith(v + "  "))) return v;
  return fallback;
}
const NARRATOR = process.env.VOICE || pickVoice(["Ava (Premium)", "Ava (Enhanced)", "Zoe (Premium)", "Evan (Enhanced)", "Allison (Enhanced)", "Samantha (Enhanced)"], "Samantha");
const DJ = process.env.DJVOICE || pickVoice(["Daniel (Enhanced)", "Daniel"], "Daniel");
console.log("narrator:", NARRATOR, "dj:", DJ);

// [seconds from start, narration]
const NARRATION = [
  [1, "Solana's long tail moves faster than anyone can watch. Hundreds of tokens, new pools every minute, and the one you hold can rug while you're in a meeting."],
  [13, "Trench FM turns that into sound. Every note you hear is a real buy or sell on a Solana DEX pool, pulled live from the CoinGecko onchain API. Buys ring high, sells thud low, and trading volume sets the tempo."],
  [32, "But the real point is your own wallet. Paste an address, or connect Phantom."],
  [40, "Trench FM reads the holdings straight from Solana, prices every token through CoinGecko's multi-token endpoint, and now plays only your bags."],
  [52, "Then it stays quiet. The voice only cuts in when something you hold pumps, dumps, gets hit by sellers, or its exit liquidity gets thin. Every alert links to the pool it came from."],
  [75, "And you don't have to keep watching. Tap alert me, and the same alerts land as notifications on your phone or desktop, even with the tab in the background. Install it like an app, and share your station. Every wallet gets its own link, with a live preview card."],
  [101, "Anyone can also put a token on air. A request is a real Solana payment, with the token's mint in the memo. The station reads it back onchain, and the DJ covers it."],
  [141, "Under the hood: CoinGecko's trending, new pool, token and multi-token endpoints, Solana RPC for holdings and payments, and Tone dot j s for the music. Leave it on while you work. Trench FM. Your bags, on air."],
];

const browser = await chromium.launch({
  headless: !process.env.HEADED,
  args: ["--autoplay-policy=no-user-gesture-required"],
});
const context = await browser.newContext({ permissions: ["notifications"], viewport: { width: 1280, height: 800 }, recordVideo: { dir: OUT, size: { width: 1280, height: 800 } } });
const t0 = Date.now();
const at = async (s) => {
  const wait = s * 1000 - (Date.now() - t0);
  if (wait > 0) await sleep(wait);
};
const page = await context.newPage();
await page.goto(`${URL_BASE}/?record=1`, { waitUntil: "networkidle" });

await at(9);
await page.getByRole("button", { name: "Tune in", exact: true }).first().click({ force: true });
await page.waitForFunction(() => window.__trenchEngine && window.__trenchEngine.stream, null, { timeout: 20000 });
const musicStart = await page.evaluate(() => {
  const chunks = [];
  const mr = new MediaRecorder(window.__trenchEngine.stream, { mimeType: "audio/webm" });
  mr.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  mr.start(1000);
  window.__rec = { mr, chunks };
  return Date.now();
});

// tune to the sample wallet
await at(33);
try {
  await page.locator("#tune").scrollIntoViewIfNeeded();
  const input = page.locator("#tune input").first();
  await input.click({ force: true });
  await input.fill("");
  await input.type(WALLET, { delay: 12 });
  await at(39);
  await page.locator("#tune button", { hasText: /tune in to my wallet/i }).click({ force: true });
} catch (e) {
  console.log("wallet step failed:", e.message);
}
await at(46);
await page.evaluate(() => window.scrollTo({ top: 0, behavior: "smooth" }));
await at(58);
await page.locator("#dial").scrollIntoViewIfNeeded().catch(() => {});
await at(72);
await page.locator("#captions").scrollIntoViewIfNeeded().catch(() => {});

// pocket radio: alerts on this device, share card
await at(74);
await page.locator("#pocket").scrollIntoViewIfNeeded().catch(() => {});
await page.evaluate(() => document.getElementById("pocket")?.scrollIntoView({ behavior: "smooth", block: "start" }));
await at(80);
await page.getByRole("switch").click({ force: true }).catch((e) => console.log("alert step failed:", e.message));
await at(90);
await page.evaluate((w) => {
  const d = document.createElement("div");
  d.id = "__card";
  d.style.cssText = "position:fixed;inset:0;z-index:9999;display:flex;align-items:center;justify-content:center;background:rgba(5,7,18,.82);opacity:0;transition:opacity .4s";
  const img = document.createElement("img");
  img.src = `/api/card?wallet=${w}`;
  img.style.cssText = "width:880px;border-radius:14px;border:1px solid #2a2f55";
  d.appendChild(img);
  document.body.appendChild(d);
  requestAnimationFrame(() => (d.style.opacity = "1"));
}, WALLET);
await at(98);
await page.evaluate(() => document.getElementById("__card")?.remove());

// request line
await at(100);
try {
  await page.locator("#request").scrollIntoViewIfNeeded();
  await at(107);
  await page.locator("#request button", { hasText: "$" }).first().click({ force: true });
  await sleep(800);
  await page.locator("#request button", { hasText: /devnet test/i }).click({ force: true });
} catch (e) {
  console.log("request step failed:", e.message);
}
await at(123);
await page.evaluate(() => window.scrollTo({ top: 0, behavior: "smooth" }));
await at(141);
await page.locator("#how-it-works").scrollIntoViewIfNeeded().catch(() => {});
await at(TOTAL);

const { b64, log, origin } = await page.evaluate(async () => {
  const { mr, chunks } = window.__rec;
  await new Promise((r) => {
    mr.onstop = r;
    mr.stop();
  });
  const buf = new Uint8Array(await new Blob(chunks, { type: "audio/webm" }).arrayBuffer());
  let s = "";
  for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return { b64: btoa(s), log: window.__trenchLog || [], origin: performance.timeOrigin };
});
fs.writeFileSync(path.join(OUT, "music.webm"), Buffer.from(b64, "base64"));
const video = page.video();
await context.close();
await browser.close();
const videoPath = await video.path();

// audio clips: narration + DJ alert/request lines that don't overlap narration
const clips = [];
const narrEnds = [];
NARRATION.forEach(([s, text], i) => {
  const f = path.join(OUT, `n${i}.aiff`);
  execFileSync("say", ["-v", NARRATOR, "-r", "178", "-o", f, text]);
  const dur = Number(execFileSync("afinfo", [f]).toString().match(/estimated duration: ([\d.]+)/)?.[1] || 8);
  clips.push({ at: s * 1000, file: f, vol: 1.7 });
  narrEnds.push([s * 1000, s * 1000 + dur * 1000]);
});
const isDjWorthy = (t) => /^(Heads up|Sell pressure|Exit check|Request line|Tuned to wallet|Biggest mover|.*paid in SOL|Verdict)/.test(t) || /request/i.test(t);
log.forEach((l, i) => {
  const ms = origin + l.t - t0;
  if (!isDjWorthy(l.text)) return;
  if (narrEnds.some(([a, b]) => ms < b + 300 && ms + 4000 > a)) return; // keep the narrator clear
  const f = path.join(OUT, `d${i}.aiff`);
  execFileSync("say", ["-v", DJ, "-r", "180", "-o", f, l.text]);
  clips.push({ at: ms, file: f, vol: 1.1 });
});
console.log(`${clips.length} voice clips`);

const inputs = ["-i", videoPath, "-i", path.join(OUT, "music.webm"), ...clips.flatMap((c) => ["-i", c.file])];
const md = Math.max(0, musicStart - t0);
const parts = [`[1:a]adelay=${md}|${md},volume=0.22[m]`];
clips.forEach((c, i) => parts.push(`[${i + 2}:a]aresample=48000,adelay=${Math.round(c.at)}|${Math.round(c.at)},volume=${c.vol}[v${i}]`));
parts.push(`[m]${clips.map((_, i) => `[v${i}]`).join("")}amix=inputs=${clips.length + 1}:normalize=0:dropout_transition=0,alimiter=limit=0.95[a]`);
const outFile = path.resolve("trench-fm-walkthrough.mp4");
execFileSync(FFMPEG, ["-y", ...inputs, "-filter_complex", parts.join(";"), "-map", "0:v", "-map", "[a]", "-c:v", "libx264", "-preset", "veryfast", "-crf", "21", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "160k", "-t", String(TOTAL), "-movflags", "+faststart", outFile], { stdio: "inherit" });
console.log("wrote", outFile);
