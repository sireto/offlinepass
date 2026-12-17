// Moves inline <script> blocks in the static export into external files.
//
// Manifest V3 extension pages enforce `script-src 'self'` and do not accept
// 'unsafe-inline' or script hashes, so any inline script (such as the chunk
// loader Turbopack emits since Next 16.5) is blocked and the popup renders
// blank. JSON data blocks (e.g. __NEXT_DATA__) are not executed and are left
// in place. External scripts without async/defer keep the same parser-blocking
// execution order as the inline ones they replace.
//
// usage: node scripts/externalize-inline-scripts.mjs <outDir>
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";

const outDir = process.argv[2];
if (!outDir) {
  console.error("usage: externalize-inline-scripts.mjs <outDir>");
  process.exit(1);
}

const assetDir = join(outDir, "_next", "static", "inline");
const INLINE_SCRIPT = /<script(?![^>]*\bsrc=)([^>]*)>([\s\S]*?)<\/script>/g;
const NON_JS_TYPE = /\btype=["']?(?!text\/javascript|module|application\/javascript)[^"'\s>]+/i;

const htmlFiles = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return path === join(outDir, "_next") ? [] : htmlFiles(path);
    return entry.name.endsWith(".html") ? [path] : [];
  });

let moved = 0;
for (const file of htmlFiles(outDir)) {
  const html = readFileSync(file, "utf8");
  const rewritten = html.replace(INLINE_SCRIPT, (tag, attrs, body) => {
    if (NON_JS_TYPE.test(attrs) || body.trim() === "") return tag;
    const name = `${createHash("sha256").update(body).digest("hex").slice(0, 16)}.js`;
    mkdirSync(assetDir, { recursive: true });
    writeFileSync(join(assetDir, name), body);
    moved++;
    return `<script${attrs} src="/_next/static/inline/${name}"></script>`;
  });
  if (rewritten !== html) {
    writeFileSync(file, rewritten);
    console.log(`externalized inline scripts in ${relative(outDir, file)}`);
  }
}
console.log(`${moved} inline script(s) moved to ${relative(outDir, assetDir)}`);
