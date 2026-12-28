import { eventPath, mapPath } from "../arcade-railway/app/src/demos/catalog.js";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import { checkHead, checkSitemap } from "./publication.mjs";

const root = new URL("../dist-arcade/", import.meta.url);
const read = name => readFile(new URL(name, root));
const sha = data => createHash("sha256").update(data).digest("hex");
const index = await readFile(new URL("../atlas/screened.json", import.meta.url));
assert.equal(sha(index), "317551d76817a2ad2d610ad6f2a3261f6130f3059c48f061dff8f8c5a96e8704");
const { events, pins } = JSON.parse(index);
const reportIds = JSON.parse(await readFile(new URL("../atlas/reportIds.json", import.meta.url)));
assert.deepEqual(Object.keys(reportIds).sort(),events.filter(e=>!e.noaa).map(e=>e.id).sort());
for(const e of events)assert(Number.isSafeInteger(e.noaa??reportIds[e.id]));
assert.equal(reportIds.official20110311054624120_30,5413);
const gauges = JSON.parse(await readFile(new URL("../atlas/gauges.json", import.meta.url)));
assert.equal(Object.keys(gauges).length, 14);
assert.equal(Object.values(gauges).flat().length, 233);
for (const [event, list] of Object.entries(gauges)) {
  assert(events.some(e => e.id === event));
  assert(list.length >= 2 && new Set(list.map(g => g.id)).size === list.length);
  for (const g of list) {
    assert.deepEqual(Object.keys(g).sort(), ["id","lat","lon","minutes","name","x","y"]);
    assert(/^\d{7}$/.test(g.id) && [1,6].includes(g.minutes));
    assert(Math.abs(g.lat) <= 90 && Math.abs(g.lon) <= 180 && [g.x,g.y].every(Number.isFinite));
  }
}
const maps = events.flatMap(e => e.modes.map(mode => e.id + "." + mode + ".bin"));
assert.equal(new Set(events.map(e => e.id)).size, 106);
assert.equal(maps.length, 469);
assert.deepEqual(maps.sort(), Object.keys(pins).sort());

const site = "https://tsunami-propagation-explorer.vercel.app";
const text = async name => (await read(name)).toString();
const listing = await text("events/index.html");
const guides = [...listing.matchAll(/href="(\/events\/[a-z0-9-]+\/)"/g)].map(m => m[1]);
assert.equal(new Set(guides).size, events.length);
assert.deepEqual(guides, events.map(eventPath));
const paths = ["/", "/credits.html", "/mcp/", "/methods/", "/data/", "/developers/", "/events/", ...guides];
const metadata = ["developers/events.json", "developers/mcp-tools.json"];
const catalog = JSON.parse(await text(metadata[0]));
assert.deepEqual(catalog, {
  schema_version: 1,
  events: events.map(e => ({
    event_id: e.id, label: e.label, origin_time_utc: e.utc,
    map_type: e.family === "depth" ? "depth" : "travel",
    guide_url: site + eventPath(e), map_url: site + mapPath(e.id),
  })),
}, "Event metadata must project only the approved public fields");
const schemas = await read(metadata[1]);
assert.equal(sha(schemas), "38f79f5ca53f4edec1496122eb047bcaa93ead374d809f7028132f0ce159d6a0");
assert.deepEqual(schemas, await readFile(new URL("./mcp-tools.json", import.meta.url)));
const names = paths.map(path => path.slice(1) + (path.endsWith("/") ? "index.html" : ""));
const sitemap = await text("sitemap.xml");
checkSitemap(sitemap, paths.map(path => site + path));
assert.equal((await text("robots.txt")).trim(), `User-agent: *\nAllow: /\nSitemap: ${site}/sitemap.xml`);
assert((await text("404.html")).includes('<meta name="robots" content="noindex">'));
const card = await read("atlas-card.png");
assert.equal(sha(card), "43ca4ee3a0ba18d5aabbbd58cea751fa946ff017547d5017aab60582afa069fe");
const dimensions = {width: card.readUInt32BE(16), height: card.readUInt32BE(20)};
const titles = new Set();
for (const [i, path] of paths.entries()) {
  const page = await text(names[i]);
  titles.add(checkHead(page, site + path, site + "/atlas-card.png", dimensions));
  assert(page.includes("https://github.com/sardorsob/Tsunami-Propagation"));
  assert(page.includes('href="https://sardorsob.github.io/Tsunami-Propagation/"'), path);
  assert(page.includes("<h1>"), path);
  for (const link of page.matchAll(/<a [^>]*href="([^"]+)"/g)) {
    const [href, fragment] = link[1].split("#");
    const target = href.split("?")[0] || path;
    if (!target.startsWith("/")) continue;
    assert(paths.includes(target) || target === "/demos.html" || metadata.includes(target.slice(1)),
      path + " → " + target);
    if (fragment) {
      const body = target === path ? page : await text(names[paths.indexOf(target)]);
      assert(body.includes('id="' + fragment + '"'), path + " → " + link[1]);
    }
  }
}
assert.equal(titles.size, paths.length);
for (const [i, event] of events.entries()) {
  const guide = await text(guides[i].slice(1) + "index.html");
  assert(guide.includes('href="' + mapPath(event.id).replace("&", "&amp;") + '"'));
  assert.equal(guide.includes("Open travel time map"), event.family !== "depth");
  assert(guide.includes('/eventpage/' + event.id + '/'));
  assert(guide.includes(event.utc));
  if (event.noaa) {
    assert(guide.includes("/tsunami/event-more-info/" + event.noaa + '"'));
    assert(guide.includes("NOAA lists " + event.reports + " report"));
  }
  assert.equal(guide.includes("Compare offshore depths"), event.family === "depth");
  assert.equal(guide.match(/<li>/g).length, event.modes.length);
}
const entries = await readdir(root, { withFileTypes: true, recursive: true });
const expected = new Set([...maps, ...names, ...metadata, "developers/copy.js", "404.html", "catalog.js", "discovery.css", "event-search.js", "demos.html", "atlas-card.png", "robots.txt", "sitemap.xml"]);
const generated = ["demos.js", "demos.css", "land-50m.js", "borders-50m.js", "relief.webp"];
export const publicFiles = [];
export { catalog, paths, site };
for (const file of entries) {
  const path = relative(fileURLToPath(root), join(file.parentPath, file.name)).split(sep).join("/");
  if (file.isDirectory() && paths.includes("/" + path + "/")) continue;
  assert(file.isFile(), path);
  publicFiles.push(path);
  if (expected.delete(path)) continue;
  assert.equal(file.name, path);
  const key = file.name.replace(/-[\w-]{8}(?=\.(js|css|webp)$)/, "");
  const pos = generated.indexOf(key);
  assert(pos >= 0, "Unexpected output: " + file.name);
  generated.splice(pos, 1);
}
assert.deepEqual([...expected, ...generated], []);
assert.deepEqual(await read("index.html"), await read("demos.html"));
for (const name of maps) {
  const size = name.endsWith(".depth.bin") ? 600 * 420 * 5 : 860 * 425 * 9;
  const decoded = gunzipSync(await read(name), { maxOutputLength: size });
  assert.equal(decoded.length, size, name);
  assert.equal(sha(decoded), pins[name], name);
}
console.log(`Verified public-only output, ${paths.length} pages, ${events.length} events and ${maps.length} map checksums.`);
