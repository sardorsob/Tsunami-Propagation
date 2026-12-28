import assert from "node:assert/strict";

// These checks target the project's static templates, before any JS runs.
export function checkHead(page, url, image, dimensions) {
  const head = page.match(/<head>([\s\S]*?)<\/head>/i)?.[1];
  assert(head, url);
  assert.doesNotMatch(head, /\bnoindex\b/i, url);
  const titles = [...head.matchAll(/<title>([^<]+)<\/title>/gi)];
  assert.equal(titles.length, 1, url);
  const links = [...head.matchAll(/<link\b[^>]*\brel=["']canonical["'][^>]*>/gi)];
  assert.equal(links.length, 1, url);
  assert.equal(links[0][0].match(/\bhref=["']([^"']+)["']/i)?.[1], url, url);

  const meta = new Map();
  for (const [tag] of head.matchAll(/<meta\b[^>]+>/gi)) {
    const key = tag.match(/\b(?:name|property)=["']([^"']+)["']/i)?.[1].toLowerCase();
    if (!key) continue;
    assert(!meta.has(key), url + " duplicate " + key);
    const content = tag.match(/\bcontent="([^"]+)"/i)?.[1];
    assert(content?.trim(), url + " empty " + key);
    meta.set(key, content);
  }
  assert.equal(meta.get("og:url"), url, url);
  assert.equal(meta.get("og:image"), image, url);
  assert(meta.has("og:image:alt"), url);
  assert.equal(meta.get("twitter:card"), "summary_large_image", url);
  if (dimensions) {
    assert.equal(meta.get("og:image:width"), String(dimensions.width), url);
    assert.equal(meta.get("og:image:height"), String(dimensions.height), url);
  }
  const scripts = [...head.matchAll(/<script type="application\/ld\+json">([\s\S]+?)<\/script>/g)];
  assert.equal(scripts.length, 1, url);
  const schema = JSON.parse(scripts[0][1]);
  assert.equal(schema["@context"], "https://schema.org", url);
  assert.equal(schema.url, url, url);
  const title = schema.name ?? schema.headline;
  assert(title && meta.has("description"), url);
  const escape = value => value.replaceAll("&", "&amp;").replaceAll('"', "&quot;")
    .replaceAll("'", "&#x27;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  assert.equal(meta.get("og:title"), escape(title), url);
  if (schema.description) {
    assert.equal(meta.get("description"), escape(schema.description), url);
    assert.equal(meta.get("og:description"), meta.get("description"), url);
  } else {
    // The field guide's Article has a separate social summary.
    assert(schema.headline && meta.has("og:description"), url);
    assert.equal(schema.image, image, url);
  }
  return titles[0][1];
}

export function checkSitemap(xml, urls) {
  const entries = /<url>\s*<loc>([^<]+)<\/loc>\s*<\/url>/g;
  assert.equal(xml.replace(/^<\?xml[^>]+>\s*/, "").replace(entries, "").replace(/>\s+</g, "><").trim(),
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"></urlset>');
  assert.deepEqual([...xml.matchAll(entries)].map(m => m[1]).sort(), [...urls].sort());
}

export async function checkResponse(response, url, type, expected) {
  assert.equal(response.status, 200, url);
  assert.equal(response.headers.get("content-type")?.split(";")[0], type, url);
  assert.doesNotMatch(response.headers.get("x-robots-tag") ?? "", /\b(noindex|none)\b/i, url);
  assert(Buffer.from(await response.arrayBuffer()).equals(expected), url + " differs from the local build");
}
