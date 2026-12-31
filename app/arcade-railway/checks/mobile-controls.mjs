// Run after npm run build with PLAYWRIGHT_MODULE pointing to local playwright-core.
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {fileURLToPath} from "node:url";

const pw = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE);
const origin = "http://127.0.0.1:4789";
const root = fileURLToPath(new URL("../../dist-arcade", import.meta.url));
const sizes = [[320,451], [320,568], [390,844]];

async function checkTargets(page) {
  const sheet = page.locator(".story-sheet");
  assert(await sheet.evaluate(el => el.scrollWidth <= el.clientWidth && document.documentElement.scrollWidth <= innerWidth));
  const controls = page.locator(".story-sim-bar button, .story-sim-bar input");
  assert.equal(await controls.count(), 3);
  await controls.evaluateAll(elements => {
    for (const el of elements) {
      const {left, right, top, bottom, width, height} = el.getBoundingClientRect();
      const label = el.getAttribute("aria-label") || el.textContent;
      if (width < 44 || height < 44 || top < 0 || bottom > innerHeight || left < 0 || right > innerWidth)
        throw new Error(`${label} clipped or too small at ${left},${top} (${width}×${height})`);
      for (const x of [left+3, left+width/2, right-3]) {
        for (const y of [top+3, top+height/2, bottom-3]) {
          if (!el.contains(document.elementFromPoint(x,y))) throw new Error(`${label} covered at ${x},${y}`);
        }
      }
    }
  });
}

async function exercise(page) {
  page.setDefaultTimeout(10000);
  // Fulfill even the preview from disk so this check needs no server or provider.
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.origin === origin) return route.fulfill({path:root + url.pathname});
    if (url.hostname === "api.tidesandcurrents.noaa.gov")
      return route.fulfill({json:{metadata:{id:url.searchParams.get("station")},data:[{t:"2011-03-11 06:00",v:"1"}]}});
    return route.abort();
  });
  const tap = name => page.getByRole("button", {name, exact:true}).tap();
  await page.goto(origin + "/demos.html?view=explore&event=official20110311054624120_30");
  const seek = page.locator(".story-sim-bar input[type=range]");
  const scrollToPlayback = () => page.locator(".story-sheet").evaluate(el => el.scrollTo(0,100));
  await seek.waitFor();
  await page.locator(".story-grid-trigger").waitFor();
  // The shortest sheet fits the two rows of views first. A swipe reveals the clock.
  if (page.viewportSize().height > 451) await checkTargets(page);
  await scrollToPlayback();
  await checkTargets(page);
  await tap("Play travel estimates");
  await tap("Pause travel estimates");
  const {x,y,width,height} = await seek.boundingBox();
  await page.mouse.move(x+width/2,y+height/2);
  await page.mouse.down();
  await page.mouse.move(x+width-1,y+height/2);
  assert.equal(await seek.inputValue(), await seek.getAttribute("max"));
  await page.mouse.move(x+1,y+height/2);
  await page.mouse.up();
  assert.equal(await seek.inputValue(), await seek.getAttribute("min"));
  await page.keyboard.press("ArrowRight");
  assert(Number(await seek.inputValue()) > 0);
  await tap("Compare grids");
  await tap("Fine grids 2′");
  await tap("Difference");
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => document.activeElement.matches(".story-grid-trigger"));
  if (page.viewportSize().height > 451) await checkTargets(page);
  await scrollToPlayback();
  await checkTargets(page);
  await page.keyboard.press("Tab");
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute("aria-label")), "Event");
  await tap("Expand panel");
  await tap("Collapse panel");
  await scrollToPlayback();
  await checkTargets(page);
}

for (const engine of process.env.WEBKIT_PATH ? ["chromium","webkit"] : ["chromium"]) {
  const browser = await pw[engine].launch(engine === "webkit" ? {executablePath:process.env.WEBKIT_PATH} : {});
  try {
    for (const [width,height] of sizes) {
      const page = await browser.newPage({viewport:{width,height},hasTouch:true,isMobile:true});
      await exercise(page);
      console.log(engine, width, height, "playback, grids, focus and panel passed");
      await page.close();
    }
  } finally {
    await browser.close();
  }
}
