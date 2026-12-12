// Runs sweep60.ts against the trainer source and fails when any card is
// tappable in the UI but illegal in the engine, or the reverse; then runs the
// engine fuzz (sweep/fuzz_engine.ts) that guards against crashes and deck drift.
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

// Regression fuzz: random legal move sequences (every search, both play orders, every drill mode, save/restore and double taps)
// must never throw, and the player's known deck (s.K) must always agree with the hidden deck (w.deck).
const fuzz = spawnSync(
  process.execPath,
  ["--experimental-strip-types", "sweep/fuzz_engine.ts", "src/page_v61_pushed.tsx", "3000"],
  { encoding: "utf8" },
);
if (fuzz.stdout) process.stdout.write(fuzz.stdout);
if (fuzz.stderr) process.stderr.write(fuzz.stderr);
if (fuzz.error || fuzz.status !== 0) {
  console.error("fuzz failed");
  process.exit(1);
}
console.log("fuzz ok");

// Saved-state regressions: a finished hand is recorded once (also after reloads), the drill mode, picker selection and
// Ultra Ball discard prompt are restored, and Undo treats a whole search (Ultra Ball included) as one step.
const state = spawnSync(
  process.execPath,
  ["--experimental-strip-types", "sweep/state_tests.ts", "src/page_v61_pushed.tsx"],
  { encoding: "utf8" },
);
if (state.stdout) process.stdout.write(state.stdout);
if (state.stderr) process.stderr.write(state.stderr);
if (state.error || state.status !== 0) {
  console.error("state tests failed");
  process.exit(1);
}
console.log("state tests ok");
