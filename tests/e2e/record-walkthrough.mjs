// Records the silent walkthrough video used as Phase 1 evidence (a visible cursor dot is injected for the
// recording only). Playwright needs an ffmpeg binary for video; see docs/DEV_LOG.md for how it was provided.
import { chromium } from "playwright-core";
const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const ctx = await browser.newContext({
  viewport: { width: 1280, height: 800 },
  timezoneId: "Asia/Kolkata",
  recordVideo: { dir: process.env.VIDEO_DIR ?? "test-results/video", size: { width: 1280, height: 800 } },
});
// Visible cursor for the recording only (headless capture has no pointer).
await ctx.addInitScript(() => {
  localStorage.setItem("tanin:theme:v1", JSON.stringify({ mode: "light", dayStart: "06:00", nightStart: "22:00" }));
  addEventListener("DOMContentLoaded", () => {
    const c = document.createElement("div");
    c.style.cssText = "position:fixed;z-index:2147483647;width:18px;height:18px;margin:-9px 0 0 -9px;border-radius:50%;background:rgba(16,16,16,.35);border:2px solid #fff;box-shadow:0 0 0 1px #101010;pointer-events:none;left:-40px;top:-40px;transition:transform .1s";
    document.body.appendChild(c);
    addEventListener("mousemove", (e) => { c.style.left = e.clientX + "px"; c.style.top = e.clientY + "px"; }, true);
    addEventListener("mousedown", () => (c.style.transform = "scale(.7)"), true);
    addEventListener("mouseup", () => (c.style.transform = ""), true);
  });
});
const page = await ctx.newPage();
let pos = { x: 640, y: 400 };
const wait = (ms) => page.waitForTimeout(ms);
async function moveTo(loc) {
  const el = loc.first();
  await el.scrollIntoViewIfNeeded();
  const b = await el.boundingBox();
  const to = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  await page.mouse.move(to.x, to.y, { steps: 18 });
  pos = to;
}
async function click(loc, pause = 900) {
  await moveTo(loc);
  await wait(250);
  await page.mouse.down();
  await page.mouse.up();
  await wait(pause);
}
async function scroll(dy, ms = 1200) {
  for (let i = 0; i < 12; i++) { await page.mouse.wheel(0, dy / 12); await wait(ms / 12); }
}

await page.goto(BASE + "/");
await page.mouse.move(pos.x, pos.y);
await wait(2500);
await click(page.getByRole("link", { name: "Try demo" }), 2600);
await moveTo(page.getByRole("heading", { name: "Physics Project" })); await wait(1500);
await moveTo(page.getByText("Workload balancing isn't built yet")); await wait(1800);
await click(page.getByRole("link", { name: "Open team" }), 2500);
await moveTo(page.getByText("Process the experiment data")); await wait(1500);
await moveTo(page.getByText("Pending")); await wait(1800);
await click(page.getByRole("link", { name: "Classroom" }), 2200);
await moveTo(page.getByText("Student submitted, not confirmed")); await wait(1800);
await click(page.getByRole("link", { name: "Calendar" }), 1500);
await scroll(700); await wait(600);
await scroll(-700, 600);
await click(page.getByText("Project", { exact: true }), 1400);
await click(page.getByText("Project", { exact: true }), 1000);
await click(page.getByRole("link", { name: "Planner" }), 1200);
await click(page.getByRole("button", { name: "Upcoming" }), 1500);
await click(page.getByRole("link", { name: "People" }), 900);
await click(page.getByLabel("Search by name or skill"), 300);
await page.keyboard.type("presentation", { delay: 90 });
await wait(1600);
await click(page.getByRole("link", { name: /Notifications/ }), 1300);
await click(page.getByRole("button", { name: "Mark as read" }), 1500);
await click(page.getByRole("link", { name: "Settings" }), 1200);
await click(page.getByRole("radio", { name: /^Dark/ }), 1500);
await click(page.getByRole("link", { name: "Home" }), 2500);
await click(page.getByRole("button", { name: "Collapse sidebar" }), 1500);
await click(page.getByRole("button", { name: "Expand sidebar" }), 800);
await click(page.getByRole("link", { name: "Settings" }), 900);
await click(page.getByRole("button", { name: "Reset demo data" }), 1500);
await click(page.getByRole("dialog").getByRole("button", { name: "Reset demo data" }), 1800);
await click(page.getByRole("radio", { name: /^Light/ }), 1500);
await scroll(500, 900); await wait(2000);
await page.goto(BASE + "/"); await wait(2500);
const video = page.video();
await ctx.close();
console.log(await video.path());
await browser.close();
