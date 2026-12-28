// Run after building the atlas. No HTTP unless explicitly requested.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { extname } from "node:path";
import { catalog, paths, publicFiles, site } from "../app/scripts/check-build.mjs";
import { checkHead, checkResponse, checkSitemap } from "../app/scripts/publication.mjs";

const live = process.argv.includes("--live");
assert.deepEqual(process.argv.slice(2), live ? ["--live"] : [], "Usage: node scripts/check-release.mjs [--live]");
const guide = "https://sardorsob.github.io/Tsunami-Propagation/";
const field = new URL("../site/", import.meta.url);
const atlas = new URL("../app/dist-arcade/", import.meta.url);
const guides = ["", "data/", "mcp/"].map(path => guide + path);
const guideFiles = new Set(["sitemap.xml", "assets/wave.svg", "assets/guide.css"]);
const image = "assets/tohoku-6.jpg";
const mapLinks = new Set(catalog.events.map(e => e.map_url));
const eventLinks = new Set();
const readGuide = name => readFile(new URL(name, field), "utf8");

checkSitemap(await readGuide("sitemap.xml"), guides);
for (const url of guides) {
  const name = url.slice(guide.length) + "index.html";
  const page = await readGuide(name);
  checkHead(page, url, guide + image);
  guideFiles.add(name);
  for (const [, raw] of page.matchAll(/(?:href|src)="([^"]+)"/g)) {
    const link = new URL(raw.replaceAll("&amp;", "&"), url);
    if (link.origin === site) {
      assert(paths.includes(link.pathname + link.search) || mapLinks.has(link.href), raw);
      if (url === guide && /^\/events\/[^/]+\/$/.test(link.pathname)) eventLinks.add(link.href);
    } else if (link.origin === new URL(guide).origin) {
      if (link.hash) {
        assert.equal(link.href.split("#")[0], url, raw);
        assert(page.includes('id="' + link.hash.slice(1) + '"'), raw);
      } else if (!guides.includes(link.href)) {
        assert(link.href.startsWith(guide + "assets/"), raw);
        const asset = link.href.slice(guide.length);
        assert(/^assets\/[\w-]+\.(jpg|css|svg)$/.test(asset), raw);
        await readFile(new URL(asset, field));
        guideFiles.add(asset);
      }
    }
  }
}
assert(guideFiles.has(image));
assert.deepEqual(eventLinks, new Set(catalog.events.map(e => e.guide_url)));
console.log("Verified field guide metadata, sitemap, links to every event and local assets.");

if (live) {
  // Only request files from the validated build and the three known guide pages.
  const requests = [];
  function add(origin, root, name) {
    const path = name.replace(/(^|\/)index\.html$/, "$1");
    requests.push({url: origin + path, root, name});
  }
  for (const name of publicFiles) add(site + "/", atlas, name);
  for (const name of guideFiles) add(guide, field, name);
  for (const url of mapLinks) requests.push({url, root: atlas, name: "demos.html"});
  for (const path of ["/events/unknown/", "/missing.bin", "/data/events.json", "/api/mcp", "/mcp/tools"]) {
    // Vercel supplies its own error body and MIME type for /api and missing binaries.
    requests.push({url: site + path, status: 404});
  }
  const types = {
    ".html":"text/html", ".json":"application/json", ".bin":"application/octet-stream",
    ".css":"text/css", ".js":"application/javascript", ".txt":"text/plain", ".xml":"application/xml",
    ".jpg":"image/jpeg", ".webp":"image/webp", ".png":"image/png", ".svg":"image/svg+xml",
  };
  const pending = requests.values();
  async function verify() {
    for (const {url, root, name, status = 200} of pending) {
      const response = await fetch(url, {redirect:"manual", signal:AbortSignal.timeout(20000)});
      if (status === 404) {
        await response.body?.cancel();
        assert.equal(response.status, status, url);
      } else {
        const expected = await readFile(new URL(name, root));
        await checkResponse(response, url, types[extname(name)], expected);
      }
    }
  }
  await Promise.all(Array.from({length:4}, verify));
  console.log(`Matched ${publicFiles.length} atlas and ${guideFiles.size} guide files, ${mapLinks.size} share links and five 404 responses in production.`);
}
