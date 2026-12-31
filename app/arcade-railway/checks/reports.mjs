// PLAYWRIGHT_MODULE=/path/to/playwright-core node reports.mjs http://127.0.0.1:4173
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {setTimeout as delay} from "node:timers/promises";

const pw=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE);
const base=new URL(process.argv[2] ?? "http://127.0.0.1:4173");
assert(base.protocol==="http:" && ["127.0.0.1","localhost","[::1]"].includes(base.hostname));
const japan="official20110311054624120_30", kamchatka="us6000qw60";
const second=r=>r.url().includes("ngdc.noaa.gov") && new URL(r.url()).searchParams.get("page")==="2";

for(const [engine,width,height] of [["chromium",1440,900],[process.env.MOBILE_ENGINE??"webkit",390,844]]){
  const browser=await pw[engine].launch(engine==="webkit" && process.env.WEBKIT_PATH ? {executablePath:process.env.WEBKIT_PATH}:{});
  try{
    const p=await browser.newPage({viewport:{width,height},hasTouch:width<500,serviceWorkers:"block"});
    p.setDefaultTimeout(12000);
    const errors=[],calls=[];
    p.on("pageerror",e=>errors.push(e.message));
    const button=name=>p.getByRole("button",{name,exact:true}).first();
    const click=async name=>width<500?button(name).tap():button(name).click();
    const rows=p.locator(".ladder-row");
    const start=Date.now();
    const advance=ms=>p.clock.setFixedTime(new Date(start+ms));
    await advance(0);
    let mode="ok",batch=0;
    await p.route(/^https?:/,async r=>{
      const url=new URL(r.request().url());
      if(url.origin===base.origin)return r.continue();
      if(url.hostname==="api.tidesandcurrents.noaa.gov"){
        const id=url.searchParams.get("station");
        return r.fulfill({json:{metadata:{id},data:[{t:"2011-03-11 06:00",v:"0"},{t:"2011-03-11 06:01",v:"1"}]}});
      }
      if(url.hostname!=="www.ngdc.noaa.gov"){
        errors.push("Unexpected external request "+url.origin);
        return r.abort();
      }
      const page=Number(url.searchParams.get("page"));
      const id=Number(url.searchParams.get("tsunamiEventId"));
      calls.push([id,page]);
      if(page===1)batch++;
      const item={id:page,tsunamiEventId:id,typeMeasurementId:2,publish:true,
        locationName:"Fixture "+id+" run "+batch+" page "+page,distFromSource:3-page};
      if(page===2 && mode==="hold")return;
      await delay(45);
      if(page===2 && mode==="fail")return r.fulfill({status:503});
      if(page===2 && mode==="invalid")item.tsunamiEventId++;
      return r.fulfill({json:{page,totalPages:2,totalItems:2,items:[item]}});
    });
    const expected=[];
    function check(newEvent){
      if(newEvent)expected.push([newEvent,1],[newEvent,2]);
      assert.deepEqual(calls,expected);
      assert.deepEqual(errors,[]);
    }
    async function ready(id,run){
      await rows.nth(1).waitFor();
      assert.deepEqual(await rows.locator("b").allTextContents(),[1,2].map(n=>"Fixture "+id+" run "+run+" page "+n));
    }
    async function map(){
      await click("Map");
      await button("Reported times").waitFor();
    }
    await p.goto(new URL("/demos.html?view=times&event="+japan,base).href);
    await ready(5413,1);
    check(5413);
    await click("Distance");
    assert.match(await rows.first().innerText(),/page 2/);
    await p.getByRole("searchbox").fill("page 1");
    assert.equal(await rows.count(),1);
    check();

    await map();
    await advance(59_999);
    await click("Reported times");
    await ready(5413,1);
    check();
    await map();
    await p.goBack();
    await ready(5413,1);
    check();

    await map();
    await advance(60_000);
    mode="fail";
    await click("Reported times");
    await button("Retry reports").waitFor();
    assert.equal(await rows.count(),0);
    check(5413);
    mode="invalid";
    await map();
    await click("Reported times");
    await button("Retry reports").waitFor();
    assert.equal(await rows.count(),0);
    check(5413);
    mode="ok";
    await click("Retry reports");
    await ready(5413,4);
    check(5413);

    await p.reload();
    await ready(5413,5);
    check(5413);
    await map();
    await advance(120_000);
    mode="hold";
    const pending=p.waitForRequest(second);
    await click("Reported times");
    await pending;
    assert.equal(await rows.count(),0);
    const aborted=p.waitForEvent("requestfailed",{predicate:second});
    await click("Map");
    await aborted;
    check(5413);
    mode="ok";
    await p.goBack();
    await ready(5413,7);
    check(5413);

    await map();
    const picker=p.getByRole("combobox",{name:"Event",exact:true}).first();
    if(await button("Expand panel").isVisible())await click("Expand panel");
    await picker.selectOption(kamchatka);
    await p.waitForURL(url=>url.searchParams.get("event")===kamchatka);
    await click("Reported times");
    await ready(6044,8);
    check(6044);
    await map();
    await picker.selectOption(japan);
    await p.waitForURL(url=>url.searchParams.get("event")!==kamchatka);
    await click("Reported times");
    await ready(5413,9);
    check(5413);
    console.log(engine,width,"mocked reports passed",calls.length,"page requests");
  }finally{await browser.close();}
}
