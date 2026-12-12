// Regression tests for the saved-state logic of the opening trainer: recording a finished hand once (idempotent across reloads),
// restoring the drill mode, the picker's selection and the Ultra Ball discard prompt, and Undo treating a search as one unit.
// The functions are the page's own code, cut out of the page source.
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { pathToFileURL } from "url";

const pageFile = process.argv[2] || "src/page_v61_pushed.tsx";
const lines = fs.readFileSync(pageFile, "utf8").split("\n");
const start = lines.findIndex((l: string) => l.startsWith("// ===================== ENGINE"));
const end = lines.findIndex((l: string) => l.startsWith("function badgeOf"));
const src = lines.slice(start, end).join("\n") +
  "\nexport { dealMode, newTurnState, turnDraw, apply, legalActions, choiceOptions, check, cloneWorld, snap, fmtAction, ultraDiscards, sum, handId, recordHand, restoreUi, undoIndex, ULTRA };\n";
const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "state-")), "engine.ts");
fs.writeFileSync(file, src);
const E: any = await import(pathToFileURL(file).href);

let fails = 0;
const ok = (cond: boolean, what: string): void => { if (!cond) { fails++; console.log("FAIL: " + what); } };
const rec = (score: number) => ({ date: "2026-12-12 01:00", mode: "hunt", score, tags: [], order: "second" });

// 1) recording a finished hand is idempotent
{
  const id = E.handId({ seed: 42, steps: [1, 2] });
  ok(id === E.handId({ seed: 42, steps: [{}, {}] }), "hand id depends only on seed and step count");
  let hist: any[] = [];
  let r = E.recordHand(hist, rec(80), id, null); ok(r.added && r.hist.length === 1, "first finish records the hand"); hist = r.hist;
  // reload: the in-memory guard is gone, but the saved recordedId and the id stored in history remain
  r = E.recordHand(hist, rec(80), id, id); ok(!r.added && r.hist.length === 1, "reload after recording does not count the hand again (recordedId)");
  r = E.recordHand(hist, rec(80), id, null); ok(!r.added && r.hist.length === 1, "reload does not count the hand again (id found in history)");
  r = E.recordHand(hist, rec(80), id, id); ok(r.hist.length === 1, "later reloads still do not add");
  // a different hand is recorded
  const id2 = E.handId({ seed: 43, steps: [1] });
  r = E.recordHand(hist, rec(50), id2, id); ok(r.added && r.hist.length === 2, "a new hand is recorded");
  // old records without an id never block a new hand
  r = E.recordHand([rec(10), rec(20)], rec(30), id2, null); ok(r.added && r.hist.length === 3, "records saved before ids existed do not block recording");
  // after Clear all, the same finished hand is not re-added by a reload (recordedId survives), but history stays empty
  r = E.recordHand([], rec(80), id, id); ok(!r.added && r.hist.length === 0, "cleared progress is not refilled by reloading the finished hand");
}

// build a hand and play moves the way the UI does, collecting steps
function play(seed: number, mode: string, first: boolean) {
  const d = E.dealMode(mode, seed);
  const basics = [0, 3, 4, 5, 6, 7, 8].filter((p: number) => d.hand7[p] > 0);
  let s: any, w: any = d.world;
  if (mode === "hunt") {
    if (!(d.hand7[3] > 0 && d.hand7[4] > 0)) return null;
    const s0 = E.newTurnState(d.hand7, 3, false); const e = s0.hand[23] > 0 ? 23 : 24; s0.hand[4]--; s0.hand[e]--;
    s0.act = [4, e === 23 ? 1 : 0, e === 24 ? 1 : 0]; s0.bench = [[3, 0, 0]]; s0.att = true; s = E.turnDraw(s0, w);
  } else s = E.turnDraw(E.newTurnState(d.hand7, basics[0], first), w);
  const steps: any[] = [];
  const doAct = (a: any): void => { const before = E.snap(s, w); const w2 = E.cloneWorld(w); let s2 = E.apply(s, a, w2); steps.push({ before, act: a, text: E.fmtAction(a, before.s) }); s = s2; w = w2; };
  return { d, get s() { return s; }, steps, doAct };
}

// 2) restore of drill mode, picker selection and Ultra Ball prompt (through JSON, like localStorage)
{
  const h = play(11, "hunt", false);
  ok(!!h, "hunt drill dealt");
  if (h) {
    h.doAct({ k: "hunt" });
    ok(h.s.pend && h.s.pend.kind === "hunt", "Talon Hunt opens the picker");
    const game = { phase: "play", mode: "hunt", first: false, seed: 11, hand7: h.d.hand7, mull: 0, mullHands: [], drew: 0, s: h.s, w: null, steps: h.steps };
    const saved = JSON.parse(JSON.stringify({ v: 2, hist: [], game, mode: "hunt", pick: [2], ultraOpen: false, ultraSel: [] }));
    const ui = E.restoreUi(saved, saved.game);
    ok(ui.mode === "hunt", "reload keeps the Talon Hunt drill mode (got " + ui.mode + ")");
    ok(JSON.stringify(ui.pick) === "[2]", "reload keeps the picker's selection Dusknoir (got " + JSON.stringify(ui.pick) + ")");
    // a save written before the mode was stored still recovers the mode from the hand
    const old = JSON.parse(JSON.stringify({ v: 2, hist: [], game }));
    ok(E.restoreUi(old, old.game).mode === "hunt", "old save without mode: mode recovered from the hand");
    // a selection is not restored when no picker that uses it is open
    const g2 = { ...game, s: { ...h.s, pend: null } };
    ok(E.restoreUi({ pick: [2] }, g2).pick.length === 0, "selection is dropped when no picker is open");
  }
  // Ultra Ball discard prompt
  let found = false;
  for (let seed = 1; seed < 500 && !found; seed++) {
    const h = play(seed, "random", false); if (!h) continue;
    for (let k = 0; k < 6 && !h.s.pend && !(h.s.hand[16] > 0 && E.sum(h.s.hand) >= 3); k++) {
      const acts = E.legalActions(h.s).filter((x: any) => x.k !== "end" && x.k !== "hunt" && E.check(h.s, x) === null); if (!acts.length) break; h.doAct(acts[0]);
    }
    if (h.s.pend || !(h.s.hand[16] > 0 && E.sum(h.s.hand) >= 3)) continue;
    found = true;
    const game = { phase: "play", mode: "random", first: false, seed, hand7: h.d.hand7, mull: 0, mullHands: [], drew: 0, s: h.s, w: null, steps: h.steps };
    const saved = JSON.parse(JSON.stringify({ game, mode: "random", ultraOpen: true, ultraSel: [1, 3] }));
    const ui = E.restoreUi(saved, saved.game);
    ok(ui.ultraOpen === true, "reload restores the open Ultra Ball discard prompt");
    ok(JSON.stringify(ui.ultraSel) === "[1,3]", "reload restores the cards tapped for the discard");
    ok(E.restoreUi({ ultraOpen: false }, game).ultraOpen === false, "a closed prompt stays closed");
    const done = { ...game, phase: "done" };
    ok(E.restoreUi({ ultraOpen: true }, done).ultraOpen === false, "prompt is not restored on a finished hand");
    const noUltra = { ...game, s: { ...h.s, hand: h.s.hand.map((x: number, i: number) => (i === 16 ? 0 : x)) } };
    ok(E.restoreUi({ ultraOpen: true }, noUltra).ultraOpen === false, "prompt is not restored without Ultra Ball in hand");
  }
  ok(found, "found a hand where Ultra Ball can be played");
}

// 3) Undo: a whole Ultra Ball (play, discard, result) is one step, whether it finds a card or nothing
{
  let foundCard = 0, foundNothing = 0;
  for (let seed = 1; seed < 3000 && (foundCard < 3 || foundNothing < 3); seed++) {
    const h = play(seed, "random", seed % 2 === 0); if (!h) continue;
    for (let k = 0; k < 6; k++) {
      if (h.s.pend) { h.doAct({ k: "choose", ch: E.choiceOptions(h.s)[0] }); continue; }
      if (h.s.hand[16] > 0 && E.sum(h.s.hand) >= 3 && E.ultraDiscards(h.s).length) break;
      const acts = E.legalActions(h.s).filter((x: any) => x.k !== "end" && x.k !== "hunt" && E.check(h.s, x) === null); if (!acts.length) break; h.doAct(acts[Math.floor(k % acts.length)]);
    }
    if (h.s.pend || !(h.s.hand[16] > 0 && E.sum(h.s.hand) >= 3) || !E.ultraDiscards(h.s).length) continue;
    const dd = E.ultraDiscards(h.s)[0];
    const ultraAt = h.steps.length;
    h.doAct({ k: "ultra", d1: dd[0], d2: dd[1] });
    // while the search prompt is open, Undo cancels the Ultra Ball
    ok(E.undoIndex(h.steps, true) === ultraAt, "Undo while the Ultra Ball search is open goes back to before Ultra Ball");
    const opts = E.choiceOptions(h.s);
    const nothing = seed % 3 === 0 || opts.length === 1;
    if (nothing && foundNothing >= 3) continue;
    if (!nothing && foundCard >= 3) continue;
    h.doAct({ k: "choose", ch: nothing ? [] : opts[1] });
    const target = E.undoIndex(h.steps, false);
    ok(target === ultraAt, "Undo after Ultra Ball " + (nothing ? "finds nothing" : "finds " + h.steps[h.steps.length - 1].text) + " goes back to before Ultra Ball (target " + target + ", expected " + ultraAt + ")");
    if (nothing) foundNothing++; else foundCard++;
  }
  ok(foundCard >= 3 && foundNothing >= 3, "covered Ultra Ball finding a card and finding nothing (" + foundCard + ", " + foundNothing + ")");
  // plain moves: Undo removes one step; a step that ends a search is grouped with its search, other searches too (Poffin)
  const plain = [{ act: { k: "attach" }, before: { s: { pend: null } } }, { act: { k: "bench" }, before: { s: { pend: null } } }];
  ok(E.undoIndex(plain as any, false) === 1, "Undo of a plain move removes one step");
  const pof = [{ act: { k: "attach" }, before: { s: { pend: null } } }, { act: { k: "poffin" }, before: { s: { pend: null } } }, { act: { k: "choose", ch: [0] }, before: { s: { pend: { kind: "poffin" } } } }];
  ok(E.undoIndex(pof as any, false) === 1, "Undo after Poffin benches goes back to before Poffin");
}
if (fails) { console.log("state tests failed: " + fails); process.exit(1); }
console.log(JSON.stringify({ stateTests: "ok" }));
