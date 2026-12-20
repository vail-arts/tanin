// Browser sweep: every route at 360/390/768/1280/1440/1920/2560 px in light and dark. Fails on console errors,
// horizontal overflow or a theme that was not applied. Needs a running server (npm start) and Chrome.
// Usage: BASE_URL=http://localhost:3000 CHROME_PATH=/path/to/chrome npm run e2e:sweep
import { chromium } from "playwright-core";
const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const out = process.env.SHOTS_DIR ?? "test-results/screens";
import { mkdirSync } from "node:fs";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const pages = ["/", "/demo", "/demo/planner", "/demo/teams", "/demo/teams/team-physics", "/demo/teams/team-physics?preview=1", "/demo/classroom/class-11-sci-a", "/demo/calendar", "/demo/people", "/demo/messages", "/demo/teams/team-circuit", "/demo/opportunities", "/demo/settings", "/demo/notifications", "/onboarding", "/app"];
const widths = [360, 390, 768, 1280, 1440, 1920, 2560];
const problems = [];
// Set up one real local workspace via the public form, then reuse the isolated
// storage snapshot for every local viewport. Keep the missing-workspace check.
const setup = await browser.newPage({ reducedMotion: "reduce" });
await setup.goto(BASE + "/onboarding");
await setup.getByLabel("What should we call you?").fill("Meera");
const next = () => setup.getByRole("button", { name: "Continue" }).click();
await next();
await setup.getByRole("button", { name: "Physics", exact: true }).click();
await next();
await next();
await setup.getByRole("button", { name: "Weekday evenings" }).click();
await next();
await setup.getByRole("button", { name: "Create my workspace" }).click();
await setup.waitForFunction(() => localStorage.getItem("tanin:local:workspace"));
const snapshot = await setup.evaluate(() => localStorage.getItem("tanin:local:workspace"));
await setup.close();
const local = ["", "/planner", "/teams", "/calendar", "/people", "/messages", "/opportunities", "/settings", "/notifications"].map(s => "/app" + s);
let checked = 0;
for (const theme of (process.env.MATRIX_THEME ? [process.env.MATRIX_THEME] : ["light", "dark"])) {
  for (const w of widths) {
    const ctx = await browser.newContext({ viewport: { width: w, height: 900 }, timezoneId: "Asia/Kolkata" });
    await ctx.addInitScript((t) => localStorage.setItem("tanin:theme:v1", JSON.stringify({ mode: t, dayStart: "06:00", nightStart: "22:00" })), theme);
    const page = await ctx.newPage();
    // Chrome's own "GL Driver Message ... GPU stall due to ReadPixels" warning comes from full-page screenshots reading
    // back the opening shader canvas in headless software GL. It is not emitted by app code, so it is not counted.
    page.on("console", (m) => { if (m.text().includes("GL Driver Message")) return; if (m.type() === "error" || m.type() === "warning") problems.push(`${theme} ${w} ${page.url()} console.${m.type()}: ${m.text()}`); });
    page.on("pageerror", (e) => problems.push(`${theme} ${w} ${page.url()} pageerror: ${e.message}`));
    for (const [i,p] of [...pages, ...local].entries()) {
      if (i === pages.length) await page.evaluate(s => localStorage.setItem("tanin:local:workspace",s),snapshot);
      const res = await page.goto(BASE + p, { waitUntil: "load" });
      if (!res.ok()) problems.push(theme + " " + w + " " + p + " HTTP " + res.status());
      if (p === "/onboarding") await page.locator("#ob-name").waitFor();
      if (p.startsWith("/demo") || i >= pages.length) await page.getByTestId("bops").waitFor();
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(220);
      checked++;
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      if (overflow > 0) problems.push(`${theme} ${w} ${p}: horizontal overflow ${overflow}px`);
      const dt = await page.evaluate(() => document.documentElement.getAttribute("data-theme"));
      if (dt !== theme) problems.push(`${theme} ${w} ${p}: data-theme=${dt}`);
      if (!process.env.NO_SHOTS && ([360, 1440, 2560].includes(w) || p === "/demo")) await page.screenshot({ path: `${out}/${theme}-${w}${p.replace(/[/?=]/g, "_") || "_root"}.png`, fullPage: true });
    }
    console.log(theme, w, checked, "checks so far", problems.length, "issues");
    await ctx.close();
  }
}
await browser.close();
console.log(problems.length ? problems.join("\n") : "no console errors, no overflow, theme applied on every page");
process.exit(problems.length ? 1 : 0);
