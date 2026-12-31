// PLAYWRIGHT_MODULE=… node startup.mjs BASE_DIST CANDIDATE_DIST [pairs]
// Local production builds only. Gzip, revalidation and CDP are a model, not a CDN measurement.
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {createServer} from "node:http";
import {readFile, readdir} from "node:fs/promises";
import {gzipSync} from "node:zlib";
import {extname, join} from "node:path";

const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE);
const [base,candidate,count="8"]=process.argv.slice(2);
assert(base && candidate && Number.isInteger(+count) && +count>0 && +count<=20);
const types={".html":"text/html",".js":"text/javascript",".css":"text/css",".webp":"image/webp"};
const files=new Map();
for(const [i,dir] of [base,candidate].entries()){
  for(const entry of await readdir(dir,{withFileTypes:true})){
    const name=entry.name, ext=extname(name);
    if(!entry.isFile() || !/^(index\.html|discovery\.css|(?:demos|land-50m|borders-50m|relief)-[\w-]+\.(js|css|webp))$/.test(name)) continue;
    const raw=await readFile(join(dir,name));
    const body=ext===".webp"?raw:gzipSync(raw);
    const headers={"Content-Type":types[ext],"Content-Length":body.length,
      "Cache-Control":"public, max-age=0, must-revalidate",ETag:'"'+i+name+'"'};
    if(ext!==".webp") headers["Content-Encoding"]="gzip";
    files.set(i+"/"+name,{headers,body});
  }
}
let variant;
const server=createServer((req,res)=>{
  const file=files.get(variant+req.url.split("?")[0].replace(/^\/(demos.html)?$/,"/index.html"));
  if(!file) return res.writeHead(404).end();
  if(req.headers["if-none-match"]===file.headers.ETag) return res.writeHead(304).end();
  res.writeHead(200,file.headers).end(file.body);
});
const browser=await chromium.launch();
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
const origin="http://127.0.0.1:"+server.address().port;
async function run(pair,index,mode){
  variant=index;
  const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
  const errors=[];
  page.setDefaultTimeout(12000);
  try{
    const cdp=await page.context().newCDPSession(page);
    await cdp.send("Network.enable");
    await cdp.send("Network.setBlockedURLs",{urls:["https://*"]});
    await cdp.send("Network.emulateNetworkConditions",{offline:false,latency:150,
      downloadThroughput:1875000,uploadThroughput:500000});
    await cdp.send("Emulation.setCPUThrottlingRate",{rate:4});
    page.on("pageerror",e=>errors.push(e.message));
    page.on("response",r=>{if(r.status()>=400) errors.push(r.url())});
    await page.addInitScript(()=>{
      window.marks={};
      new PerformanceObserver(list=>{
        for(const e of list.getEntries()) Object.assign(marks,{lcp:e.startTime,element:e.element?.tagName??e.url});
      }).observe({type:"largest-contentful-paint",buffered:true});
      function frame(t){
        if(document.querySelector(".events-open:enabled")) marks.shell??=t;
        if(document.querySelector(".story-map .events-star")) marks.map??=t;
        if(document.querySelector('svg image[href*="relief-"]')) requestAnimationFrame(time=>marks.detail=time);
        else requestAnimationFrame(frame);
      }
      requestAnimationFrame(frame);
    });
    if(mode==="failure") await page.route("**/relief-*.webp",r=>r.abort());
    await page.goto(origin,{waitUntil:"domcontentloaded"});
    for(const state of mode==="reload"?["cold","warm"]:[mode]){
      if(state==="warm") await page.reload({waitUntil:"domcontentloaded"});
      if(state==="failure" || state==="slow"){
        const map=page.locator(".story-map");
        const before=await map.getAttribute("aria-label");
        await map.press("]");
        await page.waitForFunction(old=>document.querySelector(".story-map").ariaLabel!==old,before);
        assert(await page.locator(".story-land").count());
        await page.evaluate(()=>{marks.input=performance.now();marks.beforeDetail=!marks.detail});
        assert(await page.evaluate(()=>marks.beforeDetail));
      }
      if(state!=="failure") await page.waitForFunction(()=>window.marks.detail);
      await page.waitForTimeout(180);
      const result=await page.evaluate(()=>({...marks,resources:performance.getEntriesByType("resource")
        .map(e=>[new URL(e.name).pathname,e.startTime,e.transferSize])}));
      console.log(JSON.stringify({pair,index,state,errors,...result}));
      assert.deepEqual(errors,[]);
      if(state==="failure"){
        assert(!result.detail);
        await page.unroute("**/relief-*.webp");
        await page.reload({waitUntil:"domcontentloaded"});
        await page.waitForFunction(()=>window.marks.detail);
      }
      if(process.env.SHOTS && pair===0) await page.screenshot({path:join(process.env.SHOTS,index+"-"+state+".png")});
    }
  }catch(error){
    console.error({pair,index,mode,errors,url:page.url()});
    throw error;
  }finally{await page.close()}
}
try{
  for(let pair=0;pair<+count;pair++) for(const i of pair%2?[1,0]:[0,1])
    await run(pair,i,process.env.MODE??"cold");
}finally{server.close();await browser.close()}
