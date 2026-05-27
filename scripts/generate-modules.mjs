// Generates N trivial Solid component modules into src/generated/.
// Each is a one-liner with no third-party imports — the COUNT is the variable.
//
//   MODULES=160 node scripts/generate-modules.mjs   (default 160 -> hangs)
//   MODULES=50  node scripts/generate-modules.mjs   (does NOT hang)
import { mkdirSync, writeFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const N = Number(process.env.MODULES ?? 160);
const dir = join(dirname(fileURLToPath(import.meta.url)), "..", "src", "generated");

rmSync(dir, { recursive: true, force: true });
mkdirSync(dir, { recursive: true });
for (let i = 0; i < N; i++) {
  writeFileSync(join(dir, `c${i}.tsx`), `export default function C${i}() { return <span>${i} </span>; }\n`);
}
console.log(`generated ${N} trivial modules in src/generated/`);
