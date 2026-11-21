// Bundles apps/web with esbuild → apps/web/dist (hashed assets, copied public files).
import * as esbuild from "esbuild";
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const web = join(dirname(fileURLToPath(import.meta.url)), "..", "apps", "web");
const out = join(web, "dist");
rmSync(out, { recursive: true, force: true }); mkdirSync(join(out, "assets"), { recursive: true });
const dev = process.argv.includes("--dev");
const r = await esbuild.build({
  entryPoints: [join(web, "src", "main.tsx")], bundle: true, outdir: join(out, "assets"), entryNames: "app-[hash]",
  format: "esm", target: ["es2020"], minify: !dev, sourcemap: dev ? "inline" : false, jsx: "automatic",
  define: { "process.env.NODE_ENV": JSON.stringify(dev ? "development" : "production") }, metafile: true, logLevel: "warning", legalComments: "none",
  loader: { ".woff": "file", ".svg": "file" }, external: ["/fonts/*", "/icons/*"],
});
cpSync(join(web, "public"), out, { recursive: true });
const files = readdirSync(join(out, "assets"));
const js = files.find((f) => f.endsWith(".js")), css = files.find((f) => f.endsWith(".css"));
let html = readFileSync(join(web, "index.html"), "utf8").replace("<!--JS-->", `<script type="module" src="/assets/${js}"></script>`).replace("<!--CSS-->", css ? `<link rel="stylesheet" href="/assets/${css}">` : "");
writeFileSync(join(out, "index.html"), html);
const size = Object.values(r.metafile.outputs).reduce((s, o) => s + o.bytes, 0);
console.log(`web built: ${js} ${css ?? ""} (${(size / 1024).toFixed(0)} KB)`);
