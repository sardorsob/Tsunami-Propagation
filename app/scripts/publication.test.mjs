import assert from "node:assert/strict";
import { test } from "vitest";
import { checkHead, checkResponse, checkSitemap } from "./publication.mjs";

const url = "https://example.org/events/";
const image = "https://example.org/card.png";
const canonical = `<link rel="canonical" href="${url}">`;
const page = `<head>
<title>Earthquakes</title>
${canonical}
<meta name="description" content="Browse the atlas">
<meta property="og:title" content="Earthquakes">
<meta property="og:description" content="Browse the atlas">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${image}">
<meta property="og:image:alt" content="Earthquake locations">
<meta name="twitter:card" content="summary_large_image">
<script type="application/ld+json">{"@context":"https://schema.org","name":"Earthquakes","url":"${url}","description":"Browse the atlas"}</script>
</head>`;

test("a single indexable canonical agrees with the preview and structured data", () => {
  assert.equal(checkHead(page, url, image), "Earthquakes");
  for (const broken of [
    page.replace(canonical, ""),
    page.replace(canonical, canonical + '<link href="/" rel="canonical">'),
    page.replace("</head>", '<meta name="robots" content="NOINDEX"></head>'),
    page.replace(image, "/broken.png"),
    page.replace("og:image:alt", "alt"),
    page.replace(`og:url" content="${url}`, 'og:url" content="/'),
    page.replace('og:description" content="Browse', 'og:description" content="Stale'),
    page.replace(`"url":"${url}"`, '"url":"/"'),
  ]) assert.throws(() => checkHead(broken, url, image));
});

test("a duplicate or missing URL fails even with the right sitemap length", () => {
  const entry = `<url><loc>${url}</loc></url>`;
  const xml = `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${entry}</urlset>`;
  checkSitemap(xml, [url]);
  assert.throws(() => checkSitemap(xml, [url, url + "one/"]));
  assert.throws(() => checkSitemap(xml.replace(entry, entry + entry), [url, url + "one/"]));
});

test("production requires the intended bytes, status, media type and indexability", async () => {
  const check = (body, status = 200, headers = {}) => checkResponse(
    new Response(body, {status, headers:{"Content-Type":"text/html; charset=utf-8", ...headers}}),
    url, "text/html", Buffer.from(page));
  await check(page);
  await assert.rejects(check("app shell"));
  await assert.rejects(check(page, 308));
  await assert.rejects(check(page, 200, {"X-Robots-Tag":"noindex"}));
  await assert.rejects(check(page, 200, {"Content-Type":"text/plain"}));
});
