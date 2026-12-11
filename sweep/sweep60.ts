// Sweep: for every visited state, a hand card is tappable in the UI iff the engine has a legal play for it.
import * as G from "./grade_v60.ts";
import * as fs from "fs";
const page = fs.readFileSync(process.argv[2] || "page_v60.tsx", "utf8");
// read the UI's card->action mapping from the page source
const srcLine = page.split("\n").find((l: string) => l.includes("const SRC: { [k: string]: number } ="))!;
const SRC: { [k: string]: number } = {};
const names: { [n: string]: number } = { HILDA: 10, DAWN: 14, LILLIE: 9, JUDGE: 13, BOSS: 11, BLACKBELT: 12, DUSKBALL: 15, POFFIN: 18, STRETCHER: 20, JAMMING: 22, CANDY: 17, SWITCH: 21, DUSCLOPS: 1, TALON: 4, ULTRA: 16 };
for (const m of srcLine.matchAll(/(\w+): (\w+)/g)) if (m[1] !== "k") SRC[m[1]] = names[m[2]];
const uiSrc = (a: any): number => a.k === "bench" || a.k === "bench_nt" ? a.p : a.k === "attach" ? a.e : SRC[a.k] !== undefined ? SRC[a.k] : -1;
// engine truth: which hand card does a legal action play?
const engSrc = (a: any): number => a.k === "bench" || a.k === "bench_nt" ? a.p : a.k === "attach" ? a.e : a.k === "dive" ? 4 : a.k === "switch" ? 21 : SRC0[a.k] !== undefined ? SRC0[a.k] : -1;
const SRC0: { [k: string]: number } = { hilda: 10, dawn: 14, lillie: 9, judge: 13, boss: 11, blackbelt: 12, dusk: 15, poffin: 18, stretcher: 20, jamming: 22, candy: 17, evolve: 1 };
const ultraOk = (s: any) => s.hand[16] > 0 && s.hand.reduce((a: number, b: number) => a + b, 0) >= 3;
function rebuild(t: any): any { return { hand: t.hand.slice(), K: t.K.slice(), U: t.U.slice(), rev: t.rev, prz: t.prz ? t.prz.slice() : null, disc: t.disc.slice(), act: t.act ? t.act.slice() : null, bench: t.bench.map((e: any) => e.slice()), sup: t.sup, att: t.att, ret: t.ret, err: t.err, ldc: t.ldc, stp: t.stp, stad: t.stad, pend: t.pend ? JSON.parse(JSON.stringify(t.pend)) : null, done: false, hunted: t.hunted, picks: [], searched: t.searched, oppbench: true, first: t.first, turn: t.turn, old: t.old }; }
let states = 0, mism = 0; const byCard: any = {}; const ex: string[] = [];
function visit(s: any, tag: string) {
  if (s.done || s.pend) return;
  states++;
  const la: any[] = G.legalActions(s);
  for (let c = 0; c < 25; c++) {
    if (!(s.hand[c] > 0)) continue;
    const eng = la.some((a: any) => engSrc(a) === c) || (c === 16 && ultraOk(s));
    const ui = la.some((a: any) => uiSrc(a) === c) || (c === 16 && ultraOk(s));
    if (eng !== ui) { mism++; byCard[c] = (byCard[c] || 0) + 1; if (ex.length < 5) ex.push(tag + " card " + c + " engine " + eng + " ui " + ui); }
  }
}
// 1) logged audit states
const rows: any[] = []; for (const f of fs.readdirSync("overnight").filter((f: string) => /^audit_\d+\.jsonl$/.test(f)).sort()) for (const l of fs.readFileSync("overnight/" + f, "utf8").split("\n").filter(Boolean)) rows.push(JSON.parse(l));
for (const d of rows) visit(rebuild(d.st), "audit");
// 2) random playouts, both orders, exploring every branch of choices
let rnd = 12345; const R = () => { rnd = (rnd * 1664525 + 1013904223) % 4294967296; return rnd / 4294967296; };
for (let seed = 1; seed <= 1500; seed++) {
  const d: any = G.deal(new G.Rng(seed * 104729)); if (d.mull) continue;
  for (const first of [false, true]) {
    const basics = [0, 3, 4, 5, 6, 7, 8].filter(p => d.hand7[p] > 0 && [3, 4, 5, 6, 7, 8, 0].includes(p));
    const bs = basics.filter((p: number) => p !== 0); if (!bs.length) continue;
    const a0 = bs[Math.floor(R() * bs.length)];
    let s: any; try { s = G.newTurnState(d.hand7, a0, first); s = G.turnDraw(s, d.world); } catch (e) { console.log("start fail", seed, first, a0, JSON.stringify(d.hand7), d.mull); continue; }
    for (let step = 0; step < 25 && !s.done; step++) {
      visit(s, "rand");
      let acts: any[];
      if (s.pend) acts = G.choiceOptions(s).map((c: number[]) => ({ k: "choose", ch: c }));
      else { acts = G.legalActions(s).slice(); if (s.hand[16] > 0) { const h = s.hand.slice(); h[16]--; const ids: number[] = []; for (let i = 0; i < 25; i++) for (let k = 0; k < h[i]; k++) ids.push(i); for (let x = 0; x < ids.length; x++) for (let y = x + 1; y < ids.length; y++) { const a = { k: "ultra", d1: ids[x], d2: ids[y] }; if (G.check(s, a as any) === null) acts.push(a); } } }
      if (!acts.length) break;
      // bias away from ending immediately
      let a = acts[Math.floor(R() * acts.length)];
      if ((a.k === "end" || a.k === "hunt") && R() < 0.8 && acts.length > 1) a = acts[Math.floor(R() * acts.length)];
      try { s = G.apply(s, a, d.world); } catch (e) { break; }
    }
  }
}
// 3) Carlos's position
{
  const hand = new Array(25).fill(0); hand[4] = 1; hand[6] = 2; hand[10] = 1; hand[11] = 2; hand[13] = 1; hand[22] = 1;
  const s: any = G.newTurnState(new Array(25).fill(0), 3, false); s.hand = hand; s.bench = [[0, 0, 0], [0, 0, 0]];
  const before = mism; visit(s, "carlos"); console.log("Carlos position mismatch:", mism - before);
}
console.log(JSON.stringify({ page: process.argv[2], states, mismatches: mism, byCard }));
for (const e of ex) console.log("  ", e);
