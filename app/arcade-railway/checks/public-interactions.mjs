// Run against a local preview with PLAYWRIGHT_MODULE pointing at playwright-core.
import {createRequire} from "node:module";
import assert from "node:assert/strict";
const pw=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE);
const base=process.argv[2] ?? "http://127.0.0.1:4173";
assert(["127.0.0.1","localhost","[::1]"].includes(new URL(base).hostname));
const event="official20110311054624120_30";
// Use MOBILE_ENGINE=chromium for touch emulation when WebKit is unavailable.
const mobile=process.env.MOBILE_ENGINE ?? "webkit";
assert(["webkit","chromium"].includes(mobile));
const second="us6000qw60";
for(const [engine,width,height] of [["chromium",1440,900],[mobile,390,844],[mobile,320,568]]){
  const browser=await pw[engine].launch(engine==="webkit" && process.env.WEBKIT_PATH ? {executablePath:process.env.WEBKIT_PATH}:{});
  try{
    const p=await browser.newPage({viewport:{width,height},hasTouch:width<500,isMobile:width<500,serviceWorkers:"block"});
    const errors=[];
    p.on("pageerror",e=>errors.push(e.message));
    const click=async name=>{
      const button=p.getByRole("button",{name,exact:true}).first();
      await (width<500?button.tap():button.click());
    };
    p.setDefaultTimeout(12000);
    await p.route("**/*",r=>{
      if(new URL(r.request().url()).origin===new URL(base).origin)return r.continue();
      errors.push("Unmocked external request "+r.request().url());
      return r.abort();
    });
    let hits=0;
    await p.route("https://api.tidesandcurrents.noaa.gov/**",r=>{
      hits++;
      if(hits===1)return r.fulfill({status:503,body:"Station outage"});
      const id=new URL(r.request().url()).searchParams.get("station");
      return r.fulfill({json:{metadata:{id},data:[{t:"2011-03-11 06:00",v:"0"},{t:"2011-03-11 06:01",v:"1"}]}});
    });
    await p.route("https://www.ngdc.noaa.gov/**",r=>{
      const q=new URL(r.request().url()).searchParams;
      const page=Number(q.get("page"));
      const item={id:page,tsunamiEventId:Number(q.get("tsunamiEventId")),typeMeasurementId:2,publish:true,
        locationName:page===1?"Test harbor":"Second gauge",maxWaveArrMin:42,maxWaveArrDay:11,maxWaveArrHour:5};
      return r.fulfill({json:{page,totalPages:2,totalItems:2,items:[item]}});
    });
    await p.goto(base+"/");
    const dialog=p.locator("dialog.duel");
    const clock=dialog.locator('input[type="range"]');
    const images=dialog.locator('svg image[href^="blob:"]');
    const ready=async (pair,level,previous=[])=>{
      const urls=await p.waitForFunction(({pair,level,previous})=>{
        const d=document.querySelector("dialog.duel[open]");
        if(!d)return false;
        const ids=Array.from(d.querySelectorAll("select"),s=>s.value);
        const frames=Array.from(d.querySelectorAll('svg image[href^="blob:"]'),i=>i.getAttribute("href"));
        const time= Math.floor(level/6)+" h "+String(level%6*10).padStart(2,"0")+" min";
        return ids.join()===pair.join() && d.querySelector("input").valueAsNumber===level &&
          d.querySelector("output").textContent===time && frames.length===2 &&
          frames.every(url=>!previous.includes(url)) && frames;
      },{pair,level,previous});
      const frames=await urls.jsonValue();
      await p.evaluate(async sources=>{
        await Promise.all(sources.map(src=>{
          const image=new Image();
          image.src=src;
          return image.decode();
        }));
        await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      },frames);
      assert.deepEqual(await images.evaluateAll(nodes=>nodes.map(n=>n.getAttribute("href"))),frames);
      return frames;
    };
    const closeComparison=async key=>{
      if(key)await p.keyboard.press("Escape");
      else await click("Close");
      await dialog.waitFor({state:"hidden"});
      await p.waitForFunction(()=>document.activeElement.textContent==="Compare events");
    };
    const pair=[event,second];
    for(const repeat of [false,true]){
      await click("Compare events");
      await dialog.waitFor();
      assert(await dialog.evaluate(d=>d.clientWidth===innerWidth && d.clientHeight===innerHeight && d.scrollWidth<=innerWidth));
      const initial=await ready(pair,6);
      assert.deepEqual(await dialog.locator("select").evaluateAll(ss=>ss.map(s=>s.options.length)),[97,97]);
      for(let step=6;step<12;step++)await clock.press("ArrowRight");
      await ready(pair,12,initial);
      await closeComparison(repeat);
    }
    assert.equal(hits,0);
    await p.goto(base+"/demos.html?view=explore&event="+event);
    await p.getByRole("button",{name:"Retry NOAA record"}).first().waitFor();
    await p.locator(".lens-tiles").waitFor({state:"attached"});
    await click("Compare grids");
    await click("Fine grids 2′");
    await click("Difference");
    await p.locator('.story-grid-compare button[aria-pressed="true"]').filter({hasText:"Difference"}).waitFor();
    await p.locator(".story-grid-compare [role=status]").waitFor({state:"detached"});
    assert.equal(await p.locator(".story-grid-compare [role=alert]").count(),0);
    await p.keyboard.press("Escape");
    await p.waitForFunction(()=>document.activeElement.matches(".story-grid-trigger"));
    if(width<500){
      await p.keyboard.press("Tab");
      await p.waitForFunction(()=>document.activeElement.getAttribute("aria-label")==="Event");
    }
    await p.locator(".lens-data .lens-tiles").waitFor({state:"attached"});
    await click("Retry NOAA record");
    await p.locator(".lens-data .record-chart").waitFor();
    // The chart and the local map grid finish loading independently.
    assert.equal(await p.locator(".lens-tiles i").count(),81);
    assert.equal(await p.locator(".lens-data .lens-bins span").count(),60);
    assert.deepEqual(await p.locator(".story-views>button").allTextContents(),
      ["Map","Compare records","Compare events","Reported times","Help","Share"]);
    assert(await p.locator(".story-views>button").evaluateAll(bs=>bs.every(b=>b.scrollWidth<=b.clientWidth+1)));
    if(width===1440){
      await p.mouse.move(420,135);
      await p.locator(".lens-data h2").filter({hasText:"Pointer"}).first().waitFor();
      await p.mouse.move(120,80);
    }
    await click("Compare events");
    await ready(pair,6);
    assert(await dialog.evaluate(d=>d.scrollWidth<=d.clientWidth+1));
    await click("Zoom in A");
    await click("Play");
    await p.waitForFunction(()=>document.querySelector(".duel input").value>6);
    await click("Pause");
    const selectB=dialog.locator("select").last();
    const alternate=await selectB.evaluate(s=>Array.from(s.options).find(o=>!o.disabled&&!o.selected).value);
    let misses=0;
    await p.route("**/"+alternate+".*.bin",r=>{
      misses++;
      return r.fulfill({status:404,body:"Missing map"});
    });
    await selectB.selectOption(alternate);
    await dialog.getByRole("button",{name:"Retry map B"}).waitFor();
    assert.equal(misses,1);
    assert.equal(await images.count(),0);
    await click("Zoom in B");
    await p.unroute("**/"+alternate+".*.bin");
    await click("Retry map B");
    await ready([event,alternate],Number(await clock.inputValue()));
    await closeComparison(true);
    assert.equal(hits,2);
    if(await p.getByRole("button",{name:"Expand panel"}).isVisible())await click("Expand panel");
    await click("Add lens B");
    await p.locator(".lens-data .record-chart").nth(1).waitFor();
    await click("Make primary");
    await p.locator(".lens-data").first().getByText(/Crescent City/).first().waitFor();
    await click("Station records");
    await p.locator(".story-card .record-chart").nth(1).waitFor();
    await click("Compare records");
    await p.locator(".story--paired .story-card .record-chart").nth(1).waitFor();
    await p.reload();
    await p.locator(".story--paired .story-card .record-chart").nth(1).waitFor();
    await click("Reported times");
    await p.locator(".ladder-row").nth(1).waitFor();
    await p.getByRole("searchbox").fill("harbor");
    assert.equal(await p.locator(".ladder-row").count(),1);
    assert.match(await p.locator(".ladder-row").innerText(),/Initial time incomplete/);
    await click("Map");
    await p.locator(".story-views").first().waitFor();
    await p.goto(base+"/");
    await click("Take the tour");
    await p.getByRole("link",{name:/Start guided story/}).click();
    for(let stop=1;stop<=6;stop++){
      const guide=p.locator(".guided-story[open]");
      await guide.waitFor();
      assert.match(await guide.innerText(),new RegExp("STOP "+stop+" / 6"));
      await click("Explore this stop");
      if(stop===4)await p.locator(".story--paired .record-chart").nth(1).waitFor();
      if(stop===5)await p.locator(".ladder-row").first().waitFor();
      await click("Story "+stop+"/6");
      if(stop<6)await guide.getByRole("link",{name:/Next stop/}).click();
      else await click("End tour");
    }
    assert.deepEqual(errors,[]);
    console.log(engine,width,"passed");
  }finally{await browser.close();}
}
