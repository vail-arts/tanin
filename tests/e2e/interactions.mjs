// Interaction checks: demo entry, keyboard skip link, notifications read state + deep link, sidebar
// persistence, theme persistence without flash, reset dialog, filters, search, mobile drawer,
// reduced motion and blocked storage. Usage: BASE_URL=... CHROME_PATH=... npm run e2e:interactions
import { chromium } from "playwright-core";
const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const results = [];
const check = (name, cond, detail = "") => results.push(`${cond ? "PASS" : "FAIL"} ${name}${detail ? ` (${detail})` : ""}`);
const errors = [];
const visible = async (loc) => { try { await loc.first().waitFor({ state: "visible", timeout: 5000 }); return true; } catch { return false; } };
const countIs = async (loc, n) => { for (let i = 0; i < 50; i++) { if ((await loc.count()) === n) return true; await new Promise((r) => setTimeout(r, 100)); } return false; };

// Desktop flows
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, timezoneId: "Asia/Kolkata" });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));

  // The seeded task is due at 21:00 IST and auto mode is dark after 22:00.
  // Exercise both the upcoming reminder and the light-to-dark transition at any host time.
  await page.clock.setFixedTime(new Date("2026-12-19T09:00:00Z"));
  await page.goto(BASE + "/");
  await page.getByRole("link", { name: "Try demo" }).click();
  await page.waitForURL("**/demo");
  check("Try demo opens the workspace without login", await visible(page.getByText("Demo · sample data")));
  check("Home shows real seeded data", await visible(page.getByText(/Good (morning|afternoon|evening), Riya/)));
  // Regression: the sliding nav marker measured before its list existed and stayed hidden on first load.
  await page.waitForTimeout(300);
  const marker = await page.evaluate(() => { const m = document.querySelector(".tn-nav-indicator"); const a = document.querySelector('nav[aria-label="Primary"] a[aria-current="page"]'); if (!m || !a) return null; const r = m.getBoundingClientRect(), q = a.getBoundingClientRect(); return { o: getComputedStyle(m).opacity, dy: Math.abs(r.top - q.top), dh: Math.abs(r.height - q.height) }; });
  check("Active nav marker is drawn on first load", marker !== null && marker.o === "1" && marker.dy < 1 && marker.dh < 1, JSON.stringify(marker));

  // Keyboard: skip link is first tab stop
  await page.keyboard.press("Tab");
  check("Skip link is the first tab stop", (await page.evaluate(() => document.activeElement?.textContent)) === "Skip to content");

  // Notifications: mark read persists across reload
  // The seed has one unread notification; processDue adds a task_due one for the task due tonight.
  await page.getByRole("link", { name: /Notifications, \d+ unread/ }).click();
  check("Due-task notification was generated on load", await visible(page.getByText(/is due/)));
  await page.getByRole("button", { name: "Mark all as read" }).click();
  await countIs(page.getByRole("button", { name: "Mark as read" }), 0);
  await page.reload();
  check("Mark as read persists after reload", await countIs(page.getByRole("button", { name: "Mark as read" }), 0));
  check("Unread badge cleared", await countIs(page.getByRole("link", { name: "Notifications", exact: true }), 1));

  // Deep link: notification Open goes to classroom announcement
  await page.getByRole("listitem").filter({ hasText: "Chemistry practical" }).getByRole("link", { name: "Open" }).click();
  await page.waitForURL("**/demo/classroom/**");
  check("Notification deep link opens the classroom announcement", page.url().includes("announcement=ann-chem-practical"));
  check("Unconfirmed announcement is labelled", await visible(page.getByText("Student submitted, not confirmed")));

  // Sidebar collapse persists
  await page.getByRole("button", { name: "Collapse sidebar" }).click();
  await page.reload();
  check("Sidebar collapse persists", await countIs(page.getByRole("button", { name: "Expand sidebar" }), 1));
  await page.getByRole("button", { name: "Expand sidebar" }).click();

  // Theme: switch to dark, persists, applied before hydration on reload
  await page.goto(BASE + "/demo/settings");
  await page.getByRole("radio", { name: /^Dark/ }).check();
  check("Theme switch plays the pixel wipe", (await page.locator(".tn-wipe").count()) === 1);
  await page.waitForTimeout(700);
  check("Dark theme applies within 0.7 s", (await page.evaluate(() => document.documentElement.dataset.theme)) === "dark");
  check("Wipe overlay is removed afterwards", (await page.locator(".tn-wipe").count()) === 0);
  await page.reload({ waitUntil: "commit" });
  const early = await page.evaluate(() => document.documentElement.dataset.theme);
  check("Theme is set before first paint on reload (no flash)", early === "dark", `data-theme at commit: ${early}`);
  await page.getByRole("radio", { name: /^Scheduled/ }).check();

  // Reset dialog: Escape cancels, confirm resets
  await page.goto(BASE + "/demo/settings");
  await page.getByRole("button", { name: "Reset demo data" }).click();
  check("Reset asks for confirmation", await visible(page.getByRole("dialog", { name: "Reset demo data?" })));
  check("Cancel has focus in the dialog", (await page.evaluate(() => document.activeElement?.textContent)) === "Cancel");
  await page.keyboard.press("Escape");
  check("Escape closes the dialog", !(await page.waitForTimeout(300), await visible(page.getByRole("dialog"))));
  await page.getByRole("button", { name: "Reset demo data" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Reset demo data" }).click();
  check("Reset reports success", await visible(page.getByText("Sample data restored.")));
  check("Reset restored the unread notifications", await countIs(page.getByRole("link", { name: /Notifications, \d+ unread/ }), 1));

  // Planner filters work
  await page.goto(BASE + "/demo/planner");
  await page.getByRole("button", { name: /^Done/ }).click();
  check("Planner Completed filter shows done task", await visible(page.getByText("Revise Structure of atom notes")));

  // People search
  await page.goto(BASE + "/demo/people");
  await page.getByRole("button", { name: "List" }).click();
  await page.getByLabel("Search by name, skill or interest").fill("presentation");
  await page.waitForTimeout(200);
  const names = await page.locator("ul li p.font-medium").allTextContents();
  check("People search filters by skill", JSON.stringify(names) === JSON.stringify(["Kabir", "Nisha"]), names.join(","));

  // Unknown team -> not found state
  await page.goto(BASE + "/demo/teams/nope");
  check("Unknown team shows a not-found state", await visible(page.getByRole("heading", { name: "Team not found" })));

  // Widget desk: drag from the sidebar library, drag to reorder, corner resize, all persisted.
  await page.goto(BASE + "/demo");
  const ids = () => page.$$eval("[data-widget-id]", (els) => els.map((e) => e.dataset.widgetId));
  await page.locator("[data-widget-id]").first().waitFor();
  const dragTo = async (from, to) => {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + 20, from.y + 10, { steps: 3 });
    await page.mouse.move(to.x, to.y, { steps: 12 });
    await page.waitForTimeout(120);
    const slot = await page.locator(".tn-drop-slot").count();
    await page.mouse.up();
    await page.waitForTimeout(350);
    return slot;
  };
  const libItem = page.getByRole("button", { name: "Add Timer to your desk" });
  await libItem.scrollIntoViewIfNeeded();
  const lb = await libItem.boundingBox();
  const fb = await page.locator("[data-widget-id]").first().boundingBox();
  const slotShown = await dragTo({ x: lb.x + 30, y: lb.y + 12 }, { x: fb.x + 20, y: fb.y + 20 });
  check("Library drag shows a drop slot on the desk", slotShown === 1);
  check("Library drag places the widget where it was dropped", (await ids())[0] === "w-timer", (await ids()).join(","));
  check("Library lists the placed widget under On your desk", await visible(page.getByRole("button", { name: "Take Timer off your desk" })));
  const grips = page.getByRole("button", { name: /^Move .* Drag, or use arrow keys\.$/ });
  const gb = await grips.nth((await grips.count()) - 1).boundingBox();
  const lastId = (await ids()).at(-1);
  const top = await page.locator("[data-widget-id]").first().boundingBox();
  await dragTo({ x: gb.x + 10, y: gb.y + 10 }, { x: top.x + 10, y: top.y + 10 });
  check("Dragging a widget handle reorders the desk", (await ids())[0] === lastId, (await ids()).join(","));
  const first = page.locator("[data-widget-id]").first();
  const cb = await first.locator('span[title="Drag to resize"]').boundingBox();
  const w = (await first.boundingBox()).width;
  await page.mouse.move(cb.x + 8, cb.y + 8);
  await page.mouse.down();
  await page.mouse.move(cb.x + 8 + w * 0.7, cb.y + 8 + 130, { steps: 10 });
  await page.mouse.up();
  await page.waitForTimeout(350);
  await page.reload();
  await page.locator("[data-widget-id]").first().waitFor();
  const after = page.locator("[data-widget-id]").first();
  check("Corner resize changes width and height together and persists", /md:col-span-2/.test((await after.getAttribute("class")) ?? "") && /px/.test(await after.locator("div.overflow-y-auto").evaluate((e) => e.style.height)));
  check("Drawer stays closed on desktop", !(await page.evaluate(() => document.querySelector("dialog[aria-label=Menu]")?.open)));
  await page.getByRole("complementary", { name: "Workspace" }).getByRole("button", { name: "Take Timer off your desk" }).click();
  check("Taking a widget off from the library removes it", await countIs(page.locator('[data-widget-id="w-timer"]'), 0));
  await ctx.close();
}

// Mobile drawer
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: "Asia/Kolkata", hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(BASE + "/demo");
  await page.getByRole("button", { name: "Open menu" }).click();
  check("Mobile drawer opens", await visible(page.getByRole("dialog", { name: "Menu" })));
  await page.keyboard.press("Escape");
  check("Escape closes the drawer", !(await page.waitForTimeout(300), await visible(page.getByRole("dialog", { name: "Menu" }))));
  await page.getByRole("button", { name: "Open menu" }).click();
  await page.getByRole("dialog").getByRole("link", { name: "People" }).click();
  await page.waitForURL("**/demo/people");
  check("Drawer link navigates and closes", !(await page.waitForTimeout(300), await visible(page.getByRole("dialog", { name: "Menu" }))));
  await ctx.close();
}

// Reduced motion + storage blocked
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: "reduce" });
  const page = await ctx.newPage();
  await page.goto(BASE + "/demo");
  const dur = await page.evaluate(() => getComputedStyle(document.querySelector("a[aria-current=page]")).transitionDuration);
  check("Reduced motion removes transitions", dur.split(",").every((d) => parseFloat(d) <= 0.0001), dur);
  await ctx.close();
}
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await ctx.addInitScript(() => {
    Object.defineProperty(window, "localStorage", { get() { throw new Error("blocked"); } });
  });
  const page = await ctx.newPage();
  const errs = [];
  page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "/demo");
  check("Demo still works when browser storage is blocked", await visible(page.getByText(/Good (morning|afternoon|evening), Riya/)), errs.join("; "));
  check("Blocked storage is disclosed", await visible(page.getByText("Changes last until you close this tab")));
  await ctx.close();
}

await browser.close();
console.log(results.join("\n"));
console.log(errors.length ? "Console/page errors:\n" + errors.join("\n") : "No console or page errors");
process.exit(results.some((r) => r.startsWith("FAIL")) || errors.length ? 1 : 0);
