import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/chromium", args: ["--no-sandbox"] });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, timezoneId: "Asia/Kolkata" });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Performance.enable");
  const metrics = async () => Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map(m => [m.name, m.value]));
  await page.goto((process.env.BASE_URL ?? "http://localhost:3000") + "/demo");
  const b = page.getByTestId("bops");
  await b.waitFor();
  await page.waitForTimeout(1200);
  const samples = [];
  for (let i = 0; i < 5; i++) {
    const box = await b.boundingBox();
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    const right = x < 720;
    await page.mouse.move(x, y);
    const before = await metrics();
    await page.mouse.down();
    await page.mouse.move(right ? 1160 : 490, right ? 650 : 310, { steps: 28 });
    await page.mouse.up();
    await page.waitForTimeout(900);
    const after = await metrics();
    assert.equal(await b.getAttribute("data-corner"), right ? "bottom-right" : "top-left");
    await b.click();
    await page.locator("#bops-input").fill("What is due today?");
    const response = await page.evaluate(async () => {
      const start = performance.now();
      document.querySelector("#bops-card form").requestSubmit();
      do { await new Promise(requestAnimationFrame); } while (!document.querySelector('[data-phase="answer"]') && performance.now()-start < 3000);
      return performance.now()-start;
    });
    assert(response < 3000);
    samples.push({ layouts: after.LayoutCount-before.LayoutCount, layoutMs: +(1000*(after.LayoutDuration-before.LayoutDuration)).toFixed(2), scriptMs: +(1000*(after.ScriptDuration-before.ScriptDuration)).toFixed(2), responseMs: Math.round(response) });
    await page.keyboard.press("Escape");
    await page.waitForTimeout(450);
  }
  console.log(JSON.stringify({ chromium: browser.version(), samples }, null, 2));
} finally { await browser.close(); }
