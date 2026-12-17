/* ============================================================================
   SEIS build — bundle the multi-file ES-module source back into ONE
   self-contained index.html (inline JS + inlined WGSL shader strings) so the
   game still runs by just opening index.html, no server, no build on the user's
   side.

   How shaders + constant interpolation are handled: the WGSL shaders live in
   shaders/*.js as JS template literals that import the ART/T constant blocks and
   interpolate them with ${...} exactly as the single-file prototype did. esbuild
   bundles those template modules together with the game code, so the constant
   injection runs at bundle/runtime just like before — the final WGSL handed to
   the GPU is byte-identical to the baseline. No .wgsl text loader is needed.
   ========================================================================= */
import { build } from "esbuild";
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, "..");

const SHELL = resolve(ROOT, "src/shell.html");
const ENTRY = resolve(ROOT, "src/main.js");
const OUT   = resolve(ROOT, "index.html");
const PLACEHOLDER = "/*__SEIS_BUNDLE__*/";

// 1) bundle src/main.js (+ all imported shader/config/game modules) into one
//    IIFE string. format:iife keeps it a plain inline <script type="module">.
const result = await build({
  entryPoints: [ENTRY],
  bundle: true,
  format: "iife",
  platform: "browser",
  target: "es2022",
  write: false,
  // We keep it readable-but-compact. Minify identifiers/whitespace but NOT the
  // WGSL template strings (esbuild never touches string contents), so shader
  // source stays exactly as authored.
  minify: true,
  legalComments: "none",
});

const bundle = result.outputFiles[0].text;

// 2) inject the bundle into the HTML shell at the placeholder.
const shell = await readFile(SHELL, "utf8");
if (!shell.includes(PLACEHOLDER)) {
  throw new Error(`shell template is missing the ${PLACEHOLDER} placeholder`);
}
const html = shell.replace(PLACEHOLDER, () => "\n" + bundle + "\n");

await writeFile(OUT, html, "utf8");

const kb = (Buffer.byteLength(html, "utf8") / 1024).toFixed(1);
console.log(`built index.html  (${kb} KB, self-contained)`);
