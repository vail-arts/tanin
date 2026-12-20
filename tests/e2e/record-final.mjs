// Records the silent final walkthrough (motion on): opening, onboarding, BOPS intro and dock, demo workspace,
// workload preview and apply, BOPS command, and the light/dark pixel wipe. A cursor dot is injected for the
// recording only. Usage: BASE_URL=... VIDEO_DIR=... node tests/e2e/record-final.mjs
import { chromium } from "playwright-core";
const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const ctx = await browser.newContext({
  viewport: { width: 1280, height: 800 },
  timezoneId: "Asia/Kolkata",
  recordVideo: { dir: process.env.VIDEO_DIR ?? "test-results/video", size: { width: 1280, height: 800 } },
});
await ctx.addInitScript(() => {
  if (!localStorage.getItem("tanin:theme:v1")) localStorage.setItem("tanin:theme:v1", JSON.stringify({ mode: "light", dayStart: "06:00", nightStart: "22:00" }));
  addEventListener("DOMContentLoaded", () => {
    const c = document.createElement("div");
    c.style.cssText = "position:fixed;z-index:2147483647;width:18px;height:18px;margin:-9px 0 0 -9px;border-radius:50%;background:rgba(128,128,128,.45);border:2px solid #fff;box-shadow:0 0 0 1px #101010;pointer-events:none;left:-40px;top:-40px;transition:transform .1s";
    document.body.appendChild(c);
    addEventListener("mousemove", (e) => { c.style.left = e.clientX + "px"; c.style.top = e.clientY + "px"; }, true);
    addEventListener("mousedown", () => (c.style.transform = "scale(.7)"), true);
    addEventListener("mouseup", () => (c.style.transform = ""), true);
  });
});
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const wait = (ms) => page.waitForTimeout(ms);
async function moveTo(loc) {
  const el = loc.first();
  await el.waitFor({ state: "visible", timeout: 8000 });
  await el.scrollIntoViewIfNeeded();
  const b = await el.boundingBox();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 16 });
}
async function click(loc, pause = 900) {
  await moveTo(loc);
  await wait(200);
  await page.mouse.down();
  await page.mouse.up();
  await wait(pause);
}
async function type(loc, text, pause = 500) {
  await click(loc, 150);
  await page.keyboard.type(text, { delay: 60 });
  await wait(pause);
}
async function scroll(dy, ms = 1000) {
  for (let i = 0; i < 10; i++) { await page.mouse.wheel(0, dy / 10); await wait(ms / 10); }
}

// Opening screen and onboarding
await page.goto(BASE + "/");
await page.mouse.move(640, 600);
await wait(3500);
await click(page.getByRole("link", { name: "Get started" }), 1600);
await type(page.getByLabel("What should we call you?"), "Meera");
await click(page.getByRole("button", { name: "Class 12" }), 500);
await click(page.getByRole("button", { name: "Continue" }), 1000);
await click(page.getByRole("group", { name: "Subjects" }).getByRole("button", { name: "Physics" }), 300);
await click(page.getByRole("group", { name: "Subjects" }).getByRole("button", { name: "Mathematics" }), 300);
await page.locator("#ob-ch-subj").selectOption("Physics");
await type(page.locator("#ob-ch"), "Kinematics", 200);
await page.keyboard.press("Enter");
await wait(700);
await click(page.getByRole("button", { name: "Continue" }), 1000);
await click(page.getByRole("group", { name: "Skills" }).getByRole("button", { name: "Python" }), 400);
await click(page.getByRole("radiogroup", { name: "Python level" }).getByRole("radio", { name: "Level 4" }), 600);
await click(page.getByRole("button", { name: "Continue" }), 1200);
await click(page.getByRole("button", { name: "Continue" }), 1500);
await click(page.getByRole("button", { name: "Create my workspace" }), 2800);
await click(page.getByRole("button", { name: "Show me" }), 1000);
await click(page.getByRole("button", { name: "What's my next deadline?" }), 3200);
await click(page.getByRole("button", { name: "Next", exact: true }), 1000);
await click(page.getByRole("button", { name: "Glasses" }), 1200);
await click(page.getByRole("button", { name: "Hat" }), 1200);
await click(page.getByRole("button", { name: "Go to my desk" }), 200);
await page.waitForURL("**/app", { timeout: 15000 });
await wait(3500);

// Demo workspace
await page.goto(BASE + "/demo");
await wait(2500);
await scroll(500); await wait(800); await scroll(-500, 600);
await click(page.getByRole("link", { name: "Teams" }), 1500);
await click(page.getByRole("link", { name: /Open team|Physics Project/ }), 2200);
await click(page.getByRole("button", { name: "Preview a rebalance" }), 2500);
await scroll(600, 1500); await wait(1500);
await click(page.getByRole("button", { name: "Apply plan" }), 2500);
await click(page.getByRole("link", { name: "Planner" }), 2200);
await click(page.getByRole("link", { name: "Calendar" }), 2200);
await click(page.getByRole("link", { name: "People" }), 1500);
const carousel = page.getByRole("region", { name: "Classmates" });
await carousel.focus();
for (let i = 0; i < 3; i++) { await page.keyboard.press("ArrowRight"); await wait(900); }
await click(page.getByRole("link", { name: "Classroom" }), 2200);

// BOPS command
await click(page.getByRole("button", { name: /BOPS companion/ }), 1000);
await type(page.locator("#bops-input"), "what's due today", 200);
await click(page.getByRole("button", { name: "Send" }), 3200);
await page.keyboard.press("Escape");
await wait(800);

// Theme: pixel wipe light -> dark -> light
await click(page.getByRole("link", { name: "Settings" }), 1200);
await moveTo(page.getByRole("radio", { name: /^Dark/ }));
await wait(500);
await click(page.getByRole("radio", { name: /^Dark/ }), 2000);
await click(page.getByRole("link", { name: "Home" }), 2500);
await click(page.getByRole("link", { name: "Settings" }), 1000);
await click(page.getByRole("radio", { name: /^Light/ }), 2000);
await click(page.getByRole("radio", { name: /^Dark/ }), 2000);
await click(page.getByRole("radio", { name: /^Scheduled/ }), 2500);

const video = page.video();
await ctx.close();
await browser.close();
console.log(await video.path());
console.log(errors.length ? "page errors:\n" + errors.join("\n") : "no page errors");
