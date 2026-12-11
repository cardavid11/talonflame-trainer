// Runs sweep60.ts against the trainer source and fails when any card is
// tappable in the UI but illegal in the engine, or the reverse.
import { spawnSync } from "node:child_process";
import fs from "node:fs";

if (!fs.existsSync("overnight")) fs.mkdirSync("overnight");

const result = spawnSync(
  process.execPath,
  ["--experimental-strip-types", "sweep/sweep60.ts", "src/page_v61_pushed.tsx"],
  { encoding: "utf8" },
);

if (result.stdout) process.stdout.write(result.stdout);
if (result.stderr) process.stderr.write(result.stderr);

if (result.error) {
  console.error(result.error);
  process.exit(1);
}

const match = (result.stdout || "").match(/"mismatches":\s*(\d+)/);
const mismatches = match ? Number(match[1]) : NaN;
if (result.status !== 0 || !Number.isFinite(mismatches) || mismatches !== 0) {
  console.error(
    Number.isFinite(mismatches)
      ? `sweep failed: ${mismatches} mismatch(es)`
      : "sweep failed: could not read mismatch count",
  );
  process.exit(1);
}

console.log(`sweep ok: ${mismatches} mismatches`);
