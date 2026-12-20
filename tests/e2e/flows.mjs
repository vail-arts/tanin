// End-to-end feature flows on a production build: onboarding into a local workspace, the BOPS intro and dock,
// planner, calendar, teams, invitation acceptance, teacher review, people coverflow, opportunities, BOPS commands
// and settings. Usage: BASE_URL=... CHROME_PATH=... npm run e2e:flows
import { chromium } from "playwright-core";
const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const results = [];
const errors = [];
const check = (name, cond, detail = "") => results.push(`${cond ? "PASS" : "FAIL"} ${name}${detail ? ` (${detail})` : ""}`);
const visible = async (loc, timeout = 5000) => { try { await loc.first().waitFor({ state: "visible", timeout }); return true; } catch { return false; } };
const countIs = async (loc, n) => { for (let i = 0; i < 50; i++) { if ((await loc.count()) === n) return true; await new Promise((r) => setTimeout(r, 100)); } return false; };
const watch = (page) => {
  page.on("pageerror", (e) => errors.push(`${page.url()}: ${e.message}`));
  page.on("console", (m) => m.type() === "error" && errors.push(`${page.url()}: ${m.text()}`));
};

const section = async (name, fn) => {
  try {
    await fn();
  } catch (e) {
    check(`${name} ran to the end`, false, String(e.message).split("\n").slice(0, 3).join(" "));
  }
};

await section("Workspace tour", async () => {
  const page = await browser.newPage({ viewport: { width: 1600, height: 800 } });
  watch(page);
  await page.goto(BASE + "/demo");
  const offer = page.getByRole("button", { name: "New here? Take the tour" });
  await offer.waitFor();
  const background = () => offer.evaluate(el => getComputedStyle(el).backgroundColor);
  const before = await background();
  await offer.hover();
  await page.waitForTimeout(240);
  check("Tour offer highlights on hover", before !== await background());
  await offer.click();
  const card = page.locator('[role="dialog"][aria-label^="Tour:"]');
  const action = name => card.getByRole("button", { name, exact: true }).click();
  const inside = async step => {
    await card.getByText(step + " of 6").waitFor({timeout: 4500});
    await card.evaluate(el => Promise.all(el.getAnimations().map(animation => animation.finished)));
    check("Tour step " + step + " fits viewport", await card.evaluate(el => {
      const r = el.getBoundingClientRect();
      return r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth;
    }));
  };
  await inside(1);
  await action("Next");
  await inside(2);
  await action("Back");
  await inside(1);
  for (let step = 2; step <= 6; step++) {
    await action("Next");
    await inside(step);
  }
  await action("Done");
  check("Done closes the tour", await card.count() === 0);
  await page.keyboard.press("Control+k");
  await page.getByRole("button", {name:"Take the tour", exact:true}).click();
  await page.setViewportSize({width:360,height:540});
  await inside(1);
  await action("End tour");
  check("End tour closes the narrow card", await card.count() === 0);
  await page.close();
});

await section("Mobile landing without WebGL", async () => {
  const page = await browser.newPage({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true, reducedMotion: "no-preference" });
  watch(page);
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      return type.includes("webgl") ? null : getContext.call(this, type, ...args);
    };
  });
  await page.goto(BASE + "/");
  const mesh = page.locator(".tn-mesh-backup");
  await mesh.waitFor();
  check("Fallback mesh loads and moves", await mesh.evaluate(async el => {
    const image = new Image();
    image.src = getComputedStyle(el).backgroundImage.slice(5, -2);
    await image.decode();
    return image.naturalWidth > 0 && el.getAnimations().some(a => a.playState === "running");
  }));
  await page.emulateMedia({ reducedMotion: "reduce" });
  check("Reduced motion keeps a still mesh", await mesh.isVisible() && await mesh.evaluate(el => !el.getAnimations().length));
  await page.getByRole("link", { name: "Get started" }).tap();
  check("Mobile setup opens without WebGL", await visible(page.getByLabel("What should we call you?")));
  await page.close();
});

// ---------------------------------------------------------------- onboarding, BOPS intro, local workspace
await section("Onboarding", async () => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, timezoneId: "Asia/Kolkata", reducedMotion: "reduce" });
  const page = await ctx.newPage();
  watch(page);
  await page.goto(BASE + "/");
  check("Opening offers Get started for a first visit", await visible(page.getByRole("link", { name: "Get started" })));
  await page.getByRole("link", { name: "Get started" }).click();
  await page.waitForURL("**/onboarding");
  await page.getByLabel("What should we call you?").fill("Meera");
  await page.getByRole("button", { name: "Class 12" }).click();
  await page.getByRole("button", { name: "Continue" }).click();

  await page.getByRole("button", { name: "Continue" }).click();
  check("Onboarding requires a subject", await visible(page.getByRole("alert").filter({ hasText: "Pick at least one subject" })));
  await page.getByRole("group", { name: "Subjects" }).getByRole("button", { name: "Physics" }).click();
  await page.getByRole("group", { name: "Subjects" }).getByRole("button", { name: "Mathematics" }).click();
  await page.locator("#ob-ch-subj").selectOption("Physics");
  await page.locator("#ob-ch").fill("Kinematics");
  await page.locator("#ob-ch").press("Enter");
  await page.getByRole("button", { name: "Continue" }).click();

  await page.getByRole("group", { name: "Skills" }).getByRole("button", { name: "Python" }).click();
  await page.getByRole("radiogroup", { name: "Python level" }).getByRole("radio", { name: "Level 4" }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  check("Onboarding asks for free time instead of assuming it", await visible(page.getByRole("alert").filter({ hasText: "Add when you can work on projects" })));
  await page.getByRole("button", { name: "Weekday evenings" }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  check("Review lists the answers", await visible(page.getByText("Python 4/5")));
  await page.getByRole("button", { name: "Create my workspace" }).click();

  check("BOPS introduces itself by name", await visible(page.getByRole("heading", { name: "Hi Meera. I'm BOPS." })));
  await page.getByRole("button", { name: "Show me" }).click();
  await page.getByRole("button", { name: "What's my next deadline?" }).click();
  check("BOPS answers from the new workspace", await visible(page.getByTestId("bops-intro-answer")));
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await page.getByRole("button", { name: "Glasses" }).click();
  await page.getByRole("button", { name: "Go to my desk" }).click();
  await page.waitForURL("**/app");
  check("Desk opens in the local workspace", await visible(page.getByText(/Good (morning|afternoon|evening), Meera/)));
  check("Local mode is labelled", await visible(page.getByText("Saved in this browser only")));
  check("BOPS is docked on the desk", await visible(page.getByRole("button", { name: /BOPS companion/ })));
  const glasses = await page.evaluate(() => JSON.parse(localStorage.getItem("tanin:local:workspace")).snapshot.bopsSettings.accessory);
  check("BOPS customisation was saved", glasses === "glasses", glasses);

  await page.goto(BASE + "/app/planner");
  check("Chapter from onboarding is tracked", await visible(page.getByText("Kinematics")));
  await page.goto(BASE + "/app/people");
  check("Local mode explains there is no class list", await visible(page.getByText(/no class list yet/)));

  await page.goto(BASE + "/");
  check("Returning visitor sees Open your workspace", await visible(page.getByRole("link", { name: "Open your workspace" })));
  await page.goto(BASE + "/onboarding");
  check("Onboarding recognises a returning visitor", await visible(page.getByRole("heading", { name: "Welcome back" })));
  await ctx.close();
});

// Regression: with motion on, the BOPS intro answer used to fade out with its pixel cover.
await section("BOPS intro answer stays (motion on)", async () => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, timezoneId: "Asia/Kolkata" });
  const page = await ctx.newPage();
  watch(page);
  await page.goto(BASE + "/onboarding");
  await page.getByLabel("What should we call you?").fill("Ira", { timeout: 6000 });
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("group", { name: "Subjects" }).getByRole("button", { name: "Physics" }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Skip" }).click();
  await page.getByRole("button", { name: "Weekday evenings" }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Create my workspace" }).click();
  await page.getByRole("button", { name: "Show me" }).click({ timeout: 8000 });
  await page.getByRole("button", { name: "What's my next deadline?" }).click();
  await page.waitForTimeout(1500);
  const answer = page.getByTestId("bops-intro-answer");
  const shown = (await answer.count()) === 1 && (await answer.evaluate((el) => getComputedStyle(el).opacity)) === "1" && ((await answer.innerText()).trim().length > 0);
  check("BOPS intro answer is still visible 1.5 s later", shown);
  await ctx.close();
});

// Collaboration in the labelled demo: team chat, task comments, ideas, shared notes, direct messages
await section("Collaboration", async () => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, timezoneId: "Asia/Kolkata", reducedMotion: "reduce" });
  const page = await ctx.newPage();
  watch(page);
  await page.goto(BASE + "/demo/teams/team-physics");
  const box = page.getByRole("textbox", { name: "Message" });
  await box.fill("Readings done for 50 cm");
  await box.press("Enter");
  check("Team chat posts a message", await visible(page.getByRole("log", { name: "Team chat" }).getByText("Readings done for 50 cm")));
  check("Demo chat says nothing is delivered", await visible(page.getByText(/nobody receives it/)));
  await page.getByRole("button", { name: /1 comment/ }).first().click();
  await page.getByPlaceholder("Add a comment").fill("Sources added");
  await page.getByPlaceholder("Add a comment").press("Enter");
  check("Task comment is posted", await visible(page.getByRole("log", { name: /Comments on/ }).getByText("Sources added")));
  await page.getByRole("tab", { name: /Ideas/ }).click();
  await page.getByLabel("Share an idea").fill("Film at 240 fps");
  await page.getByRole("button", { name: "Share idea" }).click();
  await page.getByRole("button", { name: "Vote for Film at 240 fps" }).click();
  check("Ideas can be shared and voted on", await visible(page.getByRole("button", { name: "Remove your vote for Film at 240 fps" })));
  await page.getByRole("tab", { name: /Shared notes/ }).click();
  check("Shared notes show who edited last", await visible(page.getByText(/Last edited by/)));
  check("Unread direct message shows on Messages", await visible(page.getByRole("link", { name: /Messages.*1.*unread/ })));
  await page.goto(BASE + "/demo/messages");
  await page.getByRole("button", { name: /Aarav/ }).first().click();
  check("Direct thread opens with its history", await visible(page.getByText("Can we swap the slides task?")));
  check("Opening the thread clears the unread badge", await countIs(page.getByRole("link", { name: /Messages.*unread/ }), 0));
  await page.getByRole("combobox", { name: /view as/i }).selectOption({ label: "Kabir" }).catch(() => {});
  await page.goto(BASE + "/demo/teams/team-physics");
  check("Non-members cannot open the team space", !(await visible(page.getByRole("heading", { name: "Team space" }), 1500)));
  await ctx.close();
});

// Pixel-grid transition runs with motion on and hands over to the form
await section("Pixel transition", async () => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  watch(page);
  await page.goto(BASE + "/onboarding");
  const canvas = page.locator("canvas.tn-intro-wipe");
  await canvas.waitFor();
  const active = await page.waitForFunction(() => {
    const el = document.querySelector("canvas.tn-intro-wipe");
    if (!el || el.width > 640 || el.height > 640) return false;
    const ctx = el.getContext("2d");
    const covered = ctx.getImageData(8, 8, 1, 1).data[3];
    const pending = ctx.getImageData(el.width - 8, el.height - 8, 1, 1).data[3];
    return covered > 0 && pending === 0;
  }, null, { timeout: 2000 });
  check("Pixel transition draws the diagonal wipe on one bounded canvas", await active.jsonValue() && await canvas.count() === 1);
  check("Form appears after the transition", await visible(page.getByLabel("What should we call you?"), 4000));
  check("Transition canvas is released after onboarding opens", await canvas.count() === 0);
  await ctx.close();
});

// ---------------------------------------------------------------- demo features
await section("Demo features", async () => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, timezoneId: "Asia/Kolkata", reducedMotion: "reduce" });
  const page = await ctx.newPage();
  watch(page);

  // Planner: add, complete, delete
  await page.goto(BASE + "/demo/planner");
  await page.getByRole("button", { name: "Add task" }).click();
  await page.getByLabel("What needs doing?").fill("Practise integrals");
  await page.locator("form").getByRole("button", { name: "Add task" }).click();
  await page.getByRole("button", { name: /^Later/ }).click();
  check("Planner adds a task without a date", await visible(page.getByText("Practise integrals")));
  await page.getByRole("checkbox", { name: "Mark done: Practise integrals" }).click();
  await page.getByRole("button", { name: /^Done/ }).click();
  check("Completing moves it to Done", await visible(page.getByText("Practise integrals")));
  await page.getByRole("button", { name: "Delete Practise integrals" }).click();
  check("Deleting removes it", !(await visible(page.getByText("Practise integrals"), 1000)));
  await page.getByRole("button", { name: /Laws of motion: Not started/ }).click();
  check("Chapter status cycles", await visible(page.getByRole("button", { name: /Laws of motion: In progress/ })));
  await page.getByRole("button", { name: "Add exam" }).click();
  await page.getByLabel("Exam").fill("Maths unit test");
  await page.locator("form").getByRole("button", { name: "Add exam" }).click();
  check("Student-added exam is tentative", await visible(page.getByRole("listitem").filter({ hasText: "Maths unit test" }).getByText("Tentative")));

  // Calendar: views and a personal event
  await page.goto(BASE + "/demo/calendar");
  await page.getByRole("button", { name: "Week", exact: true }).click();
  check("Calendar week view renders seven days", (await page.locator("ol > li").count()) === 7);
  await page.getByRole("button", { name: "Month", exact: true }).click();
  await page.getByRole("button", { name: "Event" }).click();
  await page.getByLabel("Event", { exact: true }).fill("Robotics club");
  await page.getByRole("button", { name: "Add to calendar" }).click();
  check("Personal event appears on the selected day", await visible(page.getByRole("link", { name: "Robotics club" }).or(page.getByText("Robotics club"))));
  await page.getByRole("grid", { name: "Month" }).getByRole("gridcell", { selected: true }).press("ArrowRight");
  check("Arrow keys move the selected day", (await page.getByRole("gridcell", { selected: true }).count()) === 1);

  // Teams: create
  await page.goto(BASE + "/demo/teams");
  await page.getByRole("button", { name: "New team" }).click();
  await page.getByLabel("Team name").fill("Science fair");
  await page.getByRole("button", { name: "Create team" }).click();
  check("Team is created with the student as owner", await visible(page.getByRole("dialog", { name: "Team created" })));
  await page.getByRole("link", { name: "Open the team" }).click();
  await page.waitForURL("**/demo/teams/team-science-fair");
  check("New team page opens", await visible(page.getByRole("heading", { name: "Science fair" })));

  // People: coverflow keyboard + invite
  await page.goto(BASE + "/demo/people");
  const carousel = page.getByRole("region", { name: "Classmates" });
  await carousel.focus();
  await page.keyboard.press("ArrowRight");
  check("Coverflow moves with the keyboard", await visible(page.getByText("2 / 4")));
  await page.keyboard.press("End");
  check("End jumps to the last card", await visible(page.getByText("4 / 4")));
  await page.getByRole("button", { name: "Invite to a team" }).filter({ visible: true }).first().click();
  check("Invite dialog opens from a profile", await visible(page.getByRole("dialog", { name: /^Invite / })));
  await page.getByLabel("What is it for?").fill("Help with the poster");
  await page.getByRole("button", { name: "Send invitation" }).click();
  check("Invitation is sent", await visible(page.getByRole("dialog", { name: "Invitation sent" })));
  await page.getByRole("button", { name: "Done" }).click();

  // Invitation acceptance as the recipient (demo user switch)
  await page.goto(BASE + "/demo/teams");
  await page.getByLabel("Demo: view as another sample person").first().selectOption({ label: "Kabir" });
  check("Recipient sees the invitation with its expiry", await visible(page.getByText(/Expires in/)));
  await page.getByRole("button", { name: "Accept and join" }).first().click();
  check("Accepting joins the team", await visible(page.getByText("You joined the team.")));

  // Teacher review
  await page.getByLabel("Demo: view as another sample person").first().selectOption({ label: "Ms. Mehta (demo teacher) (teacher)" });
  await page.goto(BASE + "/demo/classroom/class-11-sci-a");
  const chem = page.getByRole("listitem").filter({ hasText: "Chemistry practical" });
  await chem.getByRole("button", { name: "Confirm" }).click();
  check("Teacher confirms a student-submitted date", await visible(chem.getByText("Teacher confirmed")));
  await page.getByLabel("Demo: view as another sample person").first().selectOption({ label: "Riya" });

  // Student post is labelled as unconfirmed
  await page.goto(BASE + "/demo/classroom/class-11-sci-a");
  await page.getByRole("button", { name: "Post" }).click();
  await page.getByLabel("Title").fill("Maths quiz");
  await page.getByRole("dialog").getByRole("button", { name: "Post" }).click();
  check("Student post shows as not confirmed", await visible(page.getByRole("listitem").filter({ hasText: "Maths quiz" }).getByText("Student submitted, not confirmed")));

  // Opportunities
  await page.goto(BASE + "/demo/opportunities");
  await page.getByRole("button", { name: "Save one" }).click();
  await page.getByLabel("Name").fill("City robotics hackathon");
  await page.getByLabel("Official link").fill("http://insecure.example");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  check("Non-https links are refused", await visible(page.getByText(/https:\/\/ link/)));
  await page.getByLabel("Official link").fill("https://example.org/hack");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  check("Saved opportunity is marked as added by you", await visible(page.getByRole("listitem").filter({ hasText: "City robotics hackathon" }).getByText("Added by you")));

  // BOPS typed command creates a real timer
  await page.goto(BASE + "/demo");
  await page.getByRole("button", { name: /BOPS companion/ }).click();
  await page.locator("#bops-input").fill("start a 5 minute timer");
  await page.getByRole("button", { name: "Send" }).click();
  const timers = async () => page.evaluate(() => JSON.parse(localStorage.getItem("tanin:demo:workspace")).snapshot.timers.filter((t) => t.state === "running").length);
  let running = 0;
  for (let i = 0; i < 20 && running === 0; i++) { running = await timers(); await page.waitForTimeout(100); }
  check("BOPS starts a real timer", running === 1, `${running} running`);
  await page.keyboard.press("Escape");

  // Settings: hide and show BOPS
  await page.goto(BASE + "/demo/settings");
  await page.getByRole("button", { name: "Hide BOPS everywhere" }).click();
  check("BOPS can be hidden", !(await visible(page.getByRole("button", { name: /BOPS companion/ }), 1000)));
  await page.getByRole("button", { name: "Show BOPS" }).click();
  check("BOPS can be shown again", await visible(page.getByRole("button", { name: /BOPS companion/ })));
  await ctx.close();
});

await browser.close();
console.log(results.join("\n"));
console.log(errors.length ? "Console/page errors:\n" + errors.join("\n") : "No console or page errors");
process.exit(results.some((r) => r.startsWith("FAIL")) || errors.length ? 1 : 0);
