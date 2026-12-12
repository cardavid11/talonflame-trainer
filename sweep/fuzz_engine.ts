// Regression fuzz for the opening trainer's engine.
// It plays random legal move sequences through the page's OWN engine code (cut out of the page source), the way the UI does
// (doAct: run the move on a copy of the hidden deck, keep it only on success; save/restore through JSON like a reloaded phone tab),
// across every deal mode and both play orders, and checks that
//   - no step throws,
//   - what the player knows of the deck (s.K, s.U) always agrees with the hidden deck order (w.deck) and prizes (w.prizes),
//   - every search option the UI would offer can really be taken from the hidden deck,
//   - a double tap (the same move applied twice from the same state) gives the same result,
//   - a saved hand always comes back from JSON with a working shuffler.
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { pathToFileURL } from "url";

const pageFile = process.argv[2] || "src/page_v61_pushed.tsx";
const hands = Number(process.argv[3] || 1500);
const lines = fs.readFileSync(pageFile, "utf8").split("\n");
const start = lines.findIndex((l: string) => l.startsWith("// ===================== ENGINE"));
const end = lines.findIndex((l: string) => l.startsWith("function badgeOf"));
if (start < 0 || end < 0) throw new Error("could not locate the engine in " + pageFile);
const src = lines.slice(start, end).join("\n") +
  "\nexport { N, COUNTS, IS_BASIC, ULTRA, Rng, dealMode, newTurnState, turnDraw, startTurn2, legalActions, choiceOptions, check, apply, countsOf, sum, ultraDiscards, NAMES, actKey, cloneWorld, reviveWorld, restoreGame, worldMatches };\n";
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "engine-"));
const file = path.join(dir, "engine.ts");
fs.writeFileSync(file, src);
const E: any = await import(pathToFileURL(file).href);

let rnd = 987654321; const R = (): number => { rnd = (rnd * 1664525 + 1013904223) % 4294967296; return rnd / 4294967296; };
const pick = <T,>(a: T[]): T => a[Math.floor(R() * a.length)];

// w.prizes is a count vector (one number per card), w.deck a list of card ids
function consistent(s: any, w: any, where: string): void {
  const dc = E.countsOf(w.deck);
  for (let i = 0; i < E.N; i++) {
    if (s.K[i] < 0 || s.U[i] < 0) throw new Error(where + ": negative K/U for " + E.NAMES[i]);
    if (s.K[i] > dc[i]) throw new Error(where + ": K says " + s.K[i] + " x " + E.NAMES[i] + " in deck, hidden deck has " + dc[i]);
    if (s.rev) { if (s.K[i] !== dc[i]) throw new Error(where + ": revealed K != hidden deck for " + E.NAMES[i]); }
    else if (s.K[i] + s.U[i] !== dc[i] + w.prizes[i]) throw new Error(where + ": K+U != deck+prizes for " + E.NAMES[i]);
  }
  if (!E.worldMatches(s, w)) throw new Error(where + ": worldMatches disagrees with the invariant");
}
function offersTakeable(s: any, w: any, where: string): void {
  if (!s.pend || s.pend.kind === "dusk") return;
  const dc = E.countsOf(w.deck);
  for (const o of E.choiceOptions(s)) { const need = E.countsOf(o); for (let i = 0; i < E.N; i++) if (need[i] > dc[i]) throw new Error(where + ": option offers " + need[i] + " x " + E.NAMES[i] + " but the hidden deck has " + dc[i]); }
}

const modes = ["random", "nokanga", "noenergy", "nosup", "hunt", "thin"];
let games = 0, steps = 0, restores = 0; const searches: { [k: string]: number } = {}; const taken: { [k: string]: number } = {};
for (let h = 0; h < hands; h++) {
  const mode = modes[h % modes.length]; const first = (h >> 1) % 2 === 0;
  const seed = Math.floor(R() * 1e9);
  const d = E.dealMode(mode, seed);
  const basics = [0, 3, 4, 5, 6, 7, 8].filter((p: number) => d.hand7[p] > 0 && E.IS_BASIC[p]);
  if (!basics.length) throw new Error("dealt a hand with no Basic");
  let s: any, w: any = d.world;
  if (mode === "hunt") {
    // the UI's constructed Talon Hunt drill position
    if (!(d.hand7[3] > 0 && d.hand7[4] > 0)) continue;
    const s0 = E.newTurnState(d.hand7, 3, false); const e = s0.hand[23] > 0 ? 23 : 24; s0.hand[4]--; s0.hand[e]--;
    s0.act = [4, e === 23 ? 1 : 0, e === 24 ? 1 : 0]; s0.bench = [[3, 0, 0]]; s0.att = true; s = E.turnDraw(s0, w);
  } else s = E.turnDraw(E.newTurnState(d.hand7, pick(basics), first), w);
  games++; consistent(s, w, "start");
  const log: string[] = [];
  const doAct = (a: any): void => {
    const why = E.check(s, a); if (why) throw new Error("illegal move offered: " + E.actKey(a) + " (" + why + ")");
    log.push(E.actKey(a));
    if (["ultra", "poffin", "hunt", "hilda", "dawn", "dusk"].indexOf(a.k) >= 0) searches[a.k] = (searches[a.k] || 0) + 1;
    const w2 = E.cloneWorld(w);
    let s2 = E.apply(s, a, w2);
    // double tap: the same move again from the same (stale) state and world must work and give the same result
    const w3 = E.cloneWorld(w); const s3 = E.apply(s, a, w3);
    if (JSON.stringify([s2, w2.deck, w2.rng.s]) !== JSON.stringify([s3, w3.deck, w3.rng.s])) throw new Error("the same move from the same state gave a different result");
    if (s2.done && s2.first && s2.turn === 1) s2 = E.startTurn2(s2, w2);
    s = s2; w = w2; steps++;
    consistent(s, w, "after " + log.join(" > ")); offersTakeable(s, w, "after " + log.join(" > "));
  };
  try {
    for (let step = 0; step < 40; step++) {
      if (s.done && !(s.first && s.turn === 1)) break;
      let a: any;
      if (s.pend) { const opts = E.choiceOptions(s); if (!opts.length) throw new Error("no options for " + s.pend.kind); a = { k: "choose", ch: pick(opts) }; const key = s.pend.kind + ":" + a.ch.length; taken[key] = (taken[key] || 0) + 1; }
      else {
        const acts: any[] = E.legalActions(s).slice();
        if (s.hand[E.ULTRA] > 0 && E.sum(s.hand) >= 3) for (const dd of E.ultraDiscards(s)) acts.push({ k: "ultra", d1: dd[0], d2: dd[1] });
        const real = acts.filter((x: any) => E.check(s, x) === null);
        if (!real.length) break;
        a = pick(real); if ((a.k === "end" || a.k === "hunt") && real.length > 1 && R() < 0.85) a = pick(real);
      }
      doAct(a);
      // the phone reloads the tab: the saved game goes through JSON and comes back through the page's own restoreGame
      if (R() < 0.2) {
        const g = JSON.parse(JSON.stringify({ phase: s.done ? "done" : "play", mode, first: s.first, seed, hand7: d.hand7, mull: d.mull, mullHands: [], drew: -1, s, w, steps: [] }));
        const back = E.restoreGame(g); if (!back) throw new Error("a consistent saved hand was refused on restore (after " + log.join(" > ") + ")");
        if (typeof back.w.rng.shuffle !== "function") throw new Error("restored world has no working Rng");
        s = back.s; w = back.w; restores++; consistent(s, w, "after save/restore"); offersTakeable(s, w, "after save/restore");
      }
    }
  } catch (e) { console.log("FAIL hand " + h + " mode " + mode + " first " + first + " seed " + seed + ": " + String(e) + "\n  moves: " + log.join(" > ")); process.exit(1); }
}
// a corrupted saved hand must be dropped, not resumed
{
  const d = E.dealMode("random", 7); const basics = [0, 3, 4, 5, 6, 7, 8].filter((p: number) => d.hand7[p] > 0 && E.IS_BASIC[p]);
  const s = E.turnDraw(E.newTurnState(d.hand7, basics[0], false), d.world);
  const g = JSON.parse(JSON.stringify({ phase: "play", mode: "random", first: false, seed: 7, hand7: d.hand7, mull: 0, mullHands: [], drew: -1, s, w: d.world, steps: [] }));
  if (!E.restoreGame(g)) throw new Error("good saved hand refused");
  const bad = JSON.parse(JSON.stringify(g)); bad.w.deck.pop(); if (E.restoreGame(bad)) throw new Error("a saved hand whose deck disagrees with the player's knowledge was resumed");
  const bad2 = JSON.parse(JSON.stringify(g)); bad2.w = null; if (E.restoreGame(bad2)) throw new Error("a saved hand with no deck was resumed");
}
console.log(JSON.stringify({ fuzzHands: games, steps, restores, searches, optionsTaken: taken, drift: 0 }));
