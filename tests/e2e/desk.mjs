import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const browser = await chromium.launch({executablePath: process.env.CHROME_PATH ?? "/usr/bin/chromium",args:["--no-sandbox"]});
const base = process.env.BASE_URL ?? "http://localhost:3000";
const errors = [];
try {
  for (const width of [1440,768,390]) {
    const touch = width === 390;
    const p = await browser.newPage({viewport:{width,height:930}, hasTouch:touch, isMobile:touch, timezoneId:"Asia/Kolkata"});
    p.setDefaultTimeout(4500);
    p.on("pageerror", e=>errors.push(e.message));
    p.on("console", m=>{if (["error","warning"].includes(m.type())) errors.push(m.text());});
    const cdp = await p.context().newCDPSession(p);
    const send = (type, x, y) => cdp.send("Input.dispatchTouchEvent",{type,touchPoints:x===undefined?[]:[{x,y}]});
    const frames = p.locator("[data-widget-id]");
    const first = frames.first();
    const ids = () => frames.evaluateAll(els=>els.map(e=>e.dataset.widgetId));
    const settle = async () => {await first.waitFor(); await p.waitForTimeout(420);};
    const menu = async (item, name) => {
      await item.locator("button[aria-haspopup=menu]").click();
      await item.getByRole("menuitem",{name,exact:true}).click();
      await settle();
    };
    const drag = async (handle, x, y, cancel=false) => {
      const a = await handle.boundingBox();
      const sx=a.x+a.width/2, sy=a.y+a.height/2;
      if(touch){
        await send("touchStart",sx,sy);
        for(let i=1;i<=8;i++) await send("touchMove",sx+(x-sx)*i/8,sy+(y-sy)*i/8);
        await p.waitForTimeout(80);
        await send(cancel?"touchCancel":"touchEnd");
      } else {
        await p.mouse.move(sx,sy); await p.mouse.down();
        await p.mouse.move(x,y,{steps:10});
        await p.waitForTimeout(80);
        if(cancel) await p.keyboard.press("Escape");
        await p.mouse.up();
      }
      await settle();
      assert.equal(await p.locator(".tn-drag-ghost,.tn-drop-slot,html.tn-dragging").count(),0);
    };
    await p.goto(base+"/demo"); await settle();
    const original = await ids();
    const grip = () => first.locator('[title="Drag to move"]');
    const dest = await frames.nth(1).boundingBox();
    await drag(grip(),dest.x+16,dest.y+20,true);
    assert.deepEqual(await ids(),original);
    await drag(grip(),dest.x+16,dest.y+20);
    assert.deepEqual(await ids(),[original[1],original[0],...original.slice(2)], "dropping on the adjacent card should move it");
    console.log("PASS",width,touch?"touch":"pointer","adjacent move and cancel");
    if(!touch) {
      await grip().press("ArrowRight"); await settle();
      assert.deepEqual(await ids(),original);
      await menu(first,"Move later");
      assert.equal((await ids())[1],original[0]);
      await menu(frames.nth(1),"Move earlier");
      assert.deepEqual(await ids(),original);
      await menu(frames.nth(1),"Pin to top");
      assert.equal((await ids())[0],original[1]);
      await menu(first,"Unpin");
      await p.evaluate(()=>window.scrollTo({top:0,behavior:"instant"})); await settle();
      const grid = await p.locator(".tn-desk").boundingBox();
      if (grid.y + grid.height < 880) {
        const prev = await ids();
        await drag(grip(), grid.x+50,grid.y+grid.height+12);
        assert.equal((await ids()).at(-1),prev[0]);
        console.log("PASS",width,"move to end");
      }
      console.log("PASS",width,"keyboard, menu and pinning");
    }
    const resize = first.locator('[title="Drag to resize"]');
    const initial = await resize.boundingBox();
    const bodyHeight = () => first.locator("div.overflow-y-auto").evaluate(e=>e.style.height);
    await drag(resize,initial.x+10,initial.y+101,true);
    assert.equal(await bodyHeight(),"");
    await drag(resize,initial.x+10,initial.y+101);
    const h=parseInt(await bodyHeight());
    assert(h>=160 && h%40===0);
    const saved = await ids();
    await p.reload(); await settle();
    assert.deepEqual(await ids(),saved);
    assert.equal(await bodyHeight(),h+"px");
    await menu(first,"Fit height to content");
    assert.equal(await bodyHeight(),"");
    await first.locator('button[aria-label^="Collapse"]').click();
    await settle(); assert.equal(await resize.count(),0);
    await first.locator('button[aria-label^="Expand"]').click();
    await settle(); assert.equal(await resize.count(),1);
    console.log("PASS",width,"cancel resize, snap, reload, auto-height, collapse, expand");
    await p.getByRole("button",{name:"Add widget",exact:true}).click();
    const add = p.locator("#add-widget");
    await p.waitForTimeout(300);
    const rect = await add.boundingBox();
    assert(rect.x>=0 && rect.x+rect.width<=width);
    await add.getByRole("menuitem",{name:/Timer/}).click(); await settle();
    assert.equal((await ids()).filter(id=>id==="w-timer").length,1);
    const timer = p.locator('[data-widget-id="w-timer"]');
    for (const bad of ["","-1","1.5","1441"]) {
      await timer.getByRole("spinbutton").fill(bad);
      await timer.getByRole("button",{name:"Start",exact:true}).click();
      await timer.getByRole("alert").waitFor();
    }
    await menu(timer,"Remove widget");
    assert.deepEqual(await ids(),saved);
    await p.getByRole("button",{name:"Reset layout"}).click();
    await settle(); assert.deepEqual(await ids(),original);
    console.log("PASS",width,"add, invalid timer values, remove, reset");
    await p.close();
  }
  assert.deepEqual(errors,[]);
} finally {await browser.close();}
