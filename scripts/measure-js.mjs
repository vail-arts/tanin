// Measures the JavaScript a route actually loads: every <script src> in the served HTML, raw and gzip.
// Usage: BASE_URL=http://localhost:3000 node scripts/measure-js.mjs / /demo
import { gzipSync } from "node:zlib";
const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const routes = process.argv.slice(2).length ? process.argv.slice(2) : ["/", "/demo"];
for (const route of routes) {
  const html = await (await fetch(BASE + route)).text();
  const srcs = [...new Set([...html.matchAll(/<script[^>]+src="([^"]+)"/g)].map((m) => m[1]))];
  let raw = 0, gz = 0;
  for (const src of srcs) {
    const buf = Buffer.from(await (await fetch(new URL(src, BASE))).arrayBuffer());
    raw += buf.length;
    gz += gzipSync(buf, { level: 9 }).length;
  }
  console.log(`${route.padEnd(8)} ${srcs.length} scripts, ${(raw / 1024).toFixed(1)} KB raw, ${(gz / 1024).toFixed(1)} KB gzip`);
}
