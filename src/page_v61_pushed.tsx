import { Page, Section, Text, Button, Segmented, Select, Image, Table, LineChart, Bars, Callout, Status, Input, useState, useEffect, useRef, useGrokTheme } from "grok/canvas";

// ===================== ENGINE (port of opening-sim engine.py / evaluate.py / greedy.py / solver.py, going second) =====================
const N = 25;
const DUSKULL = 0, DUSCLOPS = 1, DUSKNOIR = 2, KANGA = 3, TALON = 4, LATIAS = 5, MEOWTH = 6, FEZ = 7, URSA = 8,
  LILLIE = 9, HILDA = 10, BOSS = 11, BLACKBELT = 12, JUDGE = 13, DAWN = 14, DUSKBALL = 15, ULTRA = 16, CANDY = 17,
  POFFIN = 18, REDCARD = 19, STRETCHER = 20, SWITCH = 21, JAMMING = 22, IGNITION = 23, NEO = 24;
const NAMES: string[] = ["Duskull", "Dusclops", "Dusknoir", "Mega Kangaskhan ex", "Talonflame ex", "Latias ex",
  "Meowth ex", "Fezandipiti ex", "Bloodmoon Ursaluna ex", "Lillie's Determination", "Hilda", "Boss's Orders",
  "Black Belt's Training", "Judge", "Dawn", "Dusk Ball", "Ultra Ball", "Rare Candy", "Buddy-Buddy Poffin",
  "Special Red Card", "Night Stretcher", "Switch", "Jamming Tower", "Ignition Energy", "Neo Upper Energy"];
const SHORT: string[] = ["Duskull", "Dusclops", "Dusknoir", "Kangaskhan", "Talonflame", "Latias", "Meowth", "Fez",
  "Ursaluna", "Lillie", "Hilda", "Boss", "BlackBelt", "Judge", "Dawn", "DuskBall", "UltraBall", "RareCandy", "Poffin",
  "RedCard", "Stretcher", "Switch", "Jamming", "Ignition", "NeoUpper"];
const COUNTS: number[] = [4, 3, 3, 4, 3, 2, 2, 1, 1, 3, 3, 3, 2, 1, 1, 4, 4, 3, 2, 2, 1, 1, 2, 4, 1];
const mk = (xs: number[]): boolean[] => { const a: boolean[] = new Array(N).fill(false); for (const x of xs) a[x] = true; return a; };
const IS_POKEMON = mk([0, 1, 2, 3, 4, 5, 6, 7, 8]);
const IS_BASIC = mk([DUSKULL, KANGA, LATIAS, MEOWTH, FEZ, URSA]);
const IS_STAGE2 = mk([DUSKNOIR, TALON]);
const IS_EVO = mk([DUSCLOPS, DUSKNOIR, TALON]);
const IS_ENERGY = mk([IGNITION, NEO]);
const RETREAT: number[] = [1, 2, 3, 3, 0, 2, 1, 1, 3];
const POKEMON_L = [0, 1, 2, 3, 4, 5, 6, 7, 8];
const BASIC_L = [DUSKULL, KANGA, LATIAS, MEOWTH, FEZ, URSA];
const EVO_L = [DUSCLOPS, DUSKNOIR, TALON];
const SUP_L = [LILLIE, HILDA, BOSS, BLACKBELT, JUDGE, DAWN];

const W = {
  hunt: 1000, dn_ready: 300, dn_candy_and_search: 130, dn_candy_only: 70, dn_noir_only: 40, dusclops_t2: 25,
  t2_hunt_setup_if_no_hunt: 150, t2_hunt_partial_if_no_hunt: 50, energy_for_t2_attack: 40, kanga_first: 40,
  kanga_extra: 10, talon_backup_first: 40, talon_backup_extra: 5, talon_in_hand_divable: 15, latias_first: 40,
  latias_extra: -10, duskull_by_count: [0, 40, 65, 40, -10], meowth_in_play: -10, fez_in_play: -15,
  ursaluna_in_play: -10, bench_over: 4, bench_over_penalty: -20, energy_available_each: 12, boss_in_hand: 20,
  boss_in_deck_each: 4, supporter_in_hand_for_t2: 20, hand_card: 4, hand_cap: 10, key_card_discarded: -8,
};

class Rng {
  s: number;
  constructor(seed: number) { this.s = seed >>> 0; if (this.s === 0) this.s = 0x9e3779b9; }
  next(): number {
    this.s = (this.s + 0x6D2B79F5) >>> 0; let t = this.s;
    t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  shuffle<T>(a: T[]): void { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(this.next() * (i + 1)); const x = a[i]; a[i] = a[j]; a[j] = x; } }
}
function hashStr(str: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}

type Entry = [number, number, number];
type Tgt = Entry | "A";
interface Act { k: string; p?: number; e?: number; t?: Tgt; d1?: number; d2?: number; ch?: number[]; lz?: number[] }
interface Pend { kind: string; seen?: number[] }
interface S {
  hand: number[]; K: number[]; U: number[]; rev: boolean; prz: number[] | null; disc: number[];
  act: Entry | null; bench: Entry[]; sup: boolean; att: boolean; ret: boolean; err: boolean; ldc: boolean;
  stp: boolean; stad: number; pend: Pend | null; done: boolean; hunted: boolean; picks: number[];
  searched: boolean; oppbench: boolean; first: boolean; turn: number; old: number;
}
interface World { deck: number[]; prizes: number[]; rng: Rng }
type Val = number[];

const zeros = (): number[] => new Array(N).fill(0);
function countsOf(xs: number[]): number[] { const c = zeros(); for (const x of xs) c[x]++; return c; }
function expand(c: number[]): number[] { const o: number[] = []; for (let i = 0; i < N; i++) for (let k = 0; k < c[i]; k++) o.push(i); return o; }
const sum = (a: number[]): number => { let t = 0; for (const x of a) t += x; return t; };
function entryCmp(a: Entry, b: Entry): number { return a[0] - b[0] || a[1] - b[1] || a[2] - b[2]; }
const entryEq = (a: Entry, b: Entry): boolean => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
function setBench(s: S, l: Entry[]): void { s.bench = l.slice().sort(entryCmp); }
function removeEntry(l: Entry[], t: Entry): Entry[] { const i = l.findIndex((e: Entry) => entryEq(e, t)); const r = l.slice(); if (i >= 0) r.splice(i, 1); return r; }

function copyS(s: S): S {
  return { hand: s.hand.slice(), K: s.K.slice(), U: s.U.slice(), rev: s.rev, prz: s.prz ? s.prz.slice() : null,
    disc: s.disc.slice(), act: s.act ? [s.act[0], s.act[1], s.act[2]] : null,
    bench: s.bench.map((e: Entry): Entry => [e[0], e[1], e[2]]), sup: s.sup, att: s.att, ret: s.ret, err: s.err,
    ldc: s.ldc, stp: s.stp, stad: s.stad, pend: s.pend ? { kind: s.pend.kind, seen: s.pend.seen ? s.pend.seen.slice() : undefined } : null,
    done: s.done, hunted: s.hunted, picks: s.picks.slice(), searched: s.searched, oppbench: s.oppbench, first: s.first, turn: s.turn, old: s.old };
}
function skey(s: S): string {
  const e = (x: Entry): string => x[0] + "." + x[1] + "." + x[2];
  return s.hand.join(",") + "|" + s.K.join(",") + "|" + s.U.join(",") + "|" + (s.rev ? 1 : 0) + "|" +
    (s.prz ? s.prz.join(",") : "") + "|" + s.disc.join(",") + "|" + (s.act ? e(s.act) : "") + "|" +
    s.bench.map(e).join(";") + "|" + [s.sup, s.att, s.ret, s.err, s.ldc, s.stp, s.done, s.hunted, s.searched].map((b: boolean) => (b ? 1 : 0)).join("") +
    s.stad + "|" + (s.pend ? s.pend.kind + (s.pend.seen ? ":" + s.pend.seen.join(",") : "") : "") + "|" + s.picks.join(",") + "|" + (s.first ? 1 : 0) + s.turn + "." + s.old;
}
function actKey(a: Act): string {
  let r = a.k;
  if (a.p !== undefined) r += ":" + a.p;
  if (a.e !== undefined) r += ":e" + a.e;
  if (a.t !== undefined) r += ":t" + (a.t === "A" ? "A" : a.t.join("."));
  if (a.d1 !== undefined) r += ":d" + a.d1 + "," + a.d2;
  if (a.ch !== undefined) r += ":c" + a.ch.join(",");
  if (a.lz !== undefined) r += ":l" + a.lz.join(",");
  return r;
}

function inplay(s: S): Entry[] { return (s.act ? [s.act] : []).concat(s.bench); }
function energyUnits(e: Entry): number { return e[1] * (IS_EVO[e[0]] ? 3 : 1) + e[2] * (IS_STAGE2[e[0]] ? 2 : 1); }
function canTalonHunt(e: Entry | null): boolean { return e !== null && e[0] === TALON && energyUnits(e) >= 2; }
const latias = (s: S): boolean => inplay(s).some((e: Entry) => e[0] === LATIAS);
function retreatCost(s: S): number { const p = (s.act as Entry)[0]; if (IS_BASIC[p] && latias(s)) return 0; return RETREAT[p]; }
const maybeInDeck = (s: S, i: number): boolean => s.K[i] > 0 || s.U[i] > 0;
const watchtower = (s: S): boolean => s.stad === 1;
const meowthTrig = (s: S): boolean => !s.ldc && !watchtower(s);
const deckSize = (s: S): number => sum(s.K) + sum(s.U) - (s.rev ? 0 : 6);
// attack costs from the card text (Limitless card pages, re-checked Dec 10, 2026); the trainer only plays Talon Hunt
const ATK: { [p: number]: [string, string] } = { [DUSKULL]: ["Come and Get You", "P"], [DUSCLOPS]: ["Will-O-Wisp", "PP"], [DUSKNOIR]: ["Shadow Bind", "PPC"], [KANGA]: ["Rapid-Fire Combo", "CCC"], [TALON]: ["Talon Hunt", "CC"], [LATIAS]: ["Eon Blade", "PPC"], [MEOWTH]: ["Tuck Tail", "CCC"], [FEZ]: ["Cruel Arrow", "CCC"], [URSA]: ["Blood Moon", "CCCCC"] };
const costStr = (c: string): string => c.split("").map((x: string) => "[" + x + "]").join("");
function attackLine(s: S): string {
  if (!s.act) return "no Active Pok\u00e9mon";
  if (s.hunted) return "used";
  if (s.first && s.turn === 1) return "not allowed (going first, turn 1)";
  const e = s.act as Entry; const a = ATK[e[0]]; if (!a) return "none";
  const u = energyUnits(e); const nP = a[1].split("").filter((x: string) => x === "P").length;
  const pOk = nP === 0 || (IS_STAGE2[e[0]] && e[2] > 0 && nP <= 2);
  const att = "attached: " + (u === 0 ? "no Energy" : u + " Energy");
  if (u >= a[1].length && pOk) return e[0] === TALON ? a[0] + " available" : a[0] + " " + costStr(a[1]) + " payable, but this trainer only grades Talon Hunt";
  if (nP > 0 && !pOk && e[0] === DUSKULL) return "Come and Get You needs [P]: Neo Upper on a Stage 2";
  const why = nP > 0 && !pOk ? " ([P] needs Neo Upper Energy on a Stage 2; Ignition and Neo Upper give only [C] otherwise)" : "";
  return a[0] + " needs " + costStr(a[1]) + " (" + att + ")" + why;
}
function retreatLine(s: S): string {
  if (!s.act) return "no Active Pok\u00e9mon";
  if (s.ret) return "used";
  const c = retreatCost(s); const u = energyUnits(s.act as Entry);
  const free = c === 0 ? (RETREAT[(s.act as Entry)[0]] > 0 ? "free (Latias ex Skyliner)" : "free (Retreat Cost 0)") : "";
  if (s.bench.length === 0) return (free || "needs " + c + " Energy") + "; no Benched Pok\u00e9mon to switch to";
  if (free) return free;
  return u >= c ? "available (costs " + c + " Energy, attached " + u + ")" : "needs " + c + " Energy (attached " + u + ")";
}
const supBlocked = (s: S): boolean => s.sup || (s.first && s.turn === 1);
const attackOk = (s: S): boolean => !(s.first && s.turn === 1);

function sampleWorld(s: S, rng: Rng): World {
  if (s.rev) { const d = expand(s.K); rng.shuffle(d); return { deck: d, prizes: (s.prz as number[]).slice(), rng }; }
  const pool = expand(s.U); rng.shuffle(pool);
  const prizes = countsOf(pool.slice(0, 6));
  const deck = expand(s.K).concat(pool.slice(6)); rng.shuffle(deck);
  return { deck, prizes, rng };
}
function draw(s: S, w: World, n: number): number[] {
  n = Math.min(n, w.deck.length);
  const drawn = w.deck.splice(0, n);
  for (const x of drawn) {
    if (s.K[x] > 0) s.K[x]--; else { s.U[x]--; if (s.U[x] < 0) throw new Error("world inconsistent with knowledge"); }
    s.hand[x]++;
  }
  return drawn;
}
function reveal(s: S, w: World): void {
  if (s.rev) return;
  const dc = countsOf(w.deck);
  for (let i = 0; i < N; i++) if (dc[i] + w.prizes[i] !== s.K[i] + s.U[i] || dc[i] < s.K[i]) throw new Error("world inconsistent (reveal)");
  s.K = dc; s.U = zeros(); s.prz = w.prizes.slice(); s.rev = true;
}
function shuffleHandIntoDeck(s: S, w: World | null): void {
  for (let i = 0; i < N; i++) s.K[i] += s.hand[i];
  if (w) { for (const x of expand(s.hand)) w.deck.push(x); w.rng.shuffle(w.deck); }
  s.hand = zeros();
}
function takeFromDeck(s: S, w: World | null, i: number): void {
  s.K[i]--; if (s.K[i] < 0) throw new Error("take: not in deck");
  if (w) { const j = w.deck.indexOf(i); if (j < 0) throw new Error("take: world"); w.deck.splice(j, 1); }
}
const SEARCH_ACTIONS = ["ultra", "hilda", "dawn", "poffin", "hunt"];
function needsWorld(s: S, a: Act): boolean {
  const k = a.k;
  if (k === "errand" || k === "lillie" || k === "judge" || k === "dusk") return true;
  if (SEARCH_ACTIONS.indexOf(k) >= 0 && !s.rev) return true;
  if (k === "bench" && a.p === MEOWTH && meowthTrig(s) && !s.rev) return true;
  return false;
}

const SUPK: { [k: string]: number } = { hilda: HILDA, dawn: DAWN, lillie: LILLIE, judge: JUDGE, boss: BOSS, blackbelt: BLACKBELT };
function check(s: S, a: Act): string | null {
  if (s.done) return "the turn is already over";
  const k = a.k;
  if (s.pend) { if (k !== "choose") return "finish resolving " + s.pend.kind + " first (choose its cards)"; return checkChoice(s, a.ch as number[]); }
  if (k === "choose") return "nothing to choose right now";
  const H = s.hand; const space = 5 - s.bench.length;
  if (k === "end") return null;
  if (k === "hunt") {
    if (!attackOk(s)) return "the player who goes first can't attack during their first turn";
    if (!s.act || s.act[0] !== TALON) return "Talon Hunt needs Talonflame ex in the Active Spot";
    if (!canTalonHunt(s.act)) return "Talon Hunt costs [C][C]: not enough Energy on Talonflame ex";
    return null;
  }
  if (k === "bench" || k === "bench_nt") {
    const p = a.p as number;
    if (!IS_BASIC[p]) return NAMES[p] + " is not a Basic Pokémon";
    if (H[p] < 1) return "no " + NAMES[p] + " in hand";
    if (space < 1) return "Bench is full (5)";
    return null;
  }
  if (k === "dive") {
    if (H[TALON] < 1) return "no Talonflame ex in hand";
    if (!inplay(s).some((e: Entry) => e[0] === KANGA)) return "Excited Dive needs a [C] Mega Evolution Pokémon ex (Mega Kangaskhan ex) in play";
    if (space < 1) return "Bench is full (5)";
    return null;
  }
  if (k === "errand") {
    if (!s.act || s.act[0] !== KANGA) return "Run Errand only works while Mega Kangaskhan ex is in the Active Spot";
    if (s.err) return "only 1 Run Errand Ability per turn";
    if (watchtower(s)) return "Team Rocket's Watchtower: Colorless Pokémon have no Abilities";
    return null;
  }
  if (k === "retreat" || k === "switch") {
    const t = a.t as Entry;
    if (!s.bench.some((e: Entry) => entryEq(e, t))) return "that Pokémon is not on the Bench";
    if (k === "switch") return H[SWITCH] >= 1 ? null : "no Switch in hand";
    if (s.ret) return "you already retreated this turn";
    if (energyUnits(s.act as Entry) < retreatCost(s)) return "Retreat Cost " + retreatCost(s) + " not payable (attached: " + energyUnits(s.act as Entry) + ")";
    return null;
  }
  if (k === "attach") {
    const e = a.e as number; const t = a.t as Tgt;
    if (!IS_ENERGY[e]) return NAMES[e] + " is not an Energy";
    if (H[e] < 1) return "no " + NAMES[e] + " in hand";
    if (s.att) return "only one Energy attachment per turn";
    if (t !== "A" && !s.bench.some((x: Entry) => entryEq(x, t))) return "attach target not in play";
    return null;
  }
  if (k === "ultra") {
    if (H[ULTRA] < 1) return "no Ultra Ball in hand";
    const h = H.slice(); h[ULTRA]--; h[a.d1 as number]--; h[a.d2 as number]--;
    if (h.some((x: number) => x < 0)) return "Ultra Ball: you must discard 2 OTHER cards from your hand";
    return null;
  }
  if (k === "dusk") return H[DUSKBALL] >= 1 ? null : "no Dusk Ball in hand";
  if (k === "poffin") { if (H[POFFIN] < 1) return "no Buddy-Buddy Poffin in hand"; if (space < 1) return "Bench is full: Poffin has no effect"; return null; }
  if (k === "stretcher") {
    if (H[STRETCHER] < 1) return "no Night Stretcher in hand";
    const t = a.p as number;
    if (!IS_POKEMON[t]) return "Night Stretcher takes a Pokémon or a Basic Energy (Ignition/Neo Upper are Special Energy)";
    if (s.disc[t] < 1) return "no " + NAMES[t] + " in the discard pile";
    return null;
  }
  if (k === "jamming") { if (H[JAMMING] < 1) return "no Jamming Tower in hand"; if (s.stp) return "only one Stadium per turn"; if (s.stad === 2) return "Jamming Tower is already in play"; return null; }
  if (k in SUPK) {
    const idx = SUPK[k];
    if (H[idx] < 1) return "no " + NAMES[idx] + " in hand";
    if (s.first && s.turn === 1) return "the player who goes first can't play a Supporter during their first turn";
    if (s.sup) return "only one Supporter per turn";
    if (k === "boss" && !s.oppbench) return "Boss's Orders needs an opponent's Benched Pokémon";
    return null;
  }
  if (k === "candy") {
    if (s.turn === 1) return "Rare Candy: \"You can't use this card during your first turn\"";
    if (H[CANDY] < 1) return "no Rare Candy in hand";
    if (H[DUSKNOIR] < 1) return "Rare Candy needs Dusknoir (the Stage 2) in hand";
    if (s.old < 1) return "Rare Candy needs a Duskull that has been in play since your previous turn";
    return null;
  }
  if (k === "evolve") {
    if (s.turn === 1) return "no player can evolve on their first turn";
    if (H[DUSCLOPS] < 1) return "no Dusclops in hand";
    if (s.old < 1) return "Dusclops evolves from a Duskull that has been in play since your previous turn";
    return null;
  }
  if (k === "redcard") return "Special Red Card needs the opponent to have 3 or fewer Prize cards (they have 6)";
  return "unknown action";
}
function choiceOptions(s: S): number[][] {
  const kind = (s.pend as Pend).kind; const D = s.K;
  const out: number[][] = [];
  if (kind === "ultra") { out.push([]); for (const i of POKEMON_L) if (D[i] > 0) out.push([i]); return out; }
  if (kind === "meowth") { out.push([]); for (const i of SUP_L.slice().sort((x: number, y: number) => x - y)) if (D[i] > 0) out.push([i]); return out; }
  if (kind === "hilda") {
    const evo = [-1].concat(EVO_L.filter((i: number) => D[i] > 0)); const en = [-1].concat([NEO, IGNITION].filter((i: number) => D[i] > 0));
    for (const e of evo) for (const g of en) out.push([e, g].filter((x: number) => x >= 0));
    return out;
  }
  if (kind === "dawn") {
    const b = [-1].concat(BASIC_L.slice().sort((x: number, y: number) => x - y).filter((i: number) => D[i] > 0));
    const s1 = [-1].concat([DUSCLOPS].filter((i: number) => D[i] > 0)); const s2 = [-1].concat([DUSKNOIR, TALON].filter((i: number) => D[i] > 0));
    for (const x1 of b) for (const x2 of s1) for (const x3 of s2) out.push([x1, x2, x3].filter((x: number) => x >= 0));
    return out;
  }
  if (kind === "poffin") { const m = Math.min(2, D[DUSKULL], 5 - s.bench.length); for (let n = 0; n <= m; n++) out.push(new Array(n).fill(DUSKULL)); return out; }
  if (kind === "dusk") { const seen = (s.pend as Pend).seen as number[]; out.push([]); for (const i of POKEMON_L) if (seen[i] > 0) out.push([i]); return out; }
  if (kind === "hunt") {
    const types: number[] = []; for (let i = 0; i < N; i++) if (D[i] > 0) types.push(i);
    out.push([]); for (const i of types) out.push([i]);
    for (let x = 0; x < types.length; x++) for (let y = x; y < types.length; y++) { const i = types[x], j = types[y]; if (i === j && D[i] < 2) continue; out.push([i, j]); }
    return out;
  }
  throw new Error(kind);
}
const normCh = (c: number[]): string => c.slice().sort((a: number, b: number) => a - b).join(",");
function checkChoice(s: S, ch: number[]): string | null {
  const opts = choiceOptions(s); const n = normCh(ch);
  if (opts.some((o: number[]) => normCh(o) === n)) return null;
  return (s.pend as Pend).kind + ": that choice is not available in " + ((s.pend as Pend).kind === "dusk" ? "the bottom 7 cards" : "the deck") + " (prized or not a valid target)";
}

function apply(s0: S, a: Act, w: World | null = null): S {
  if (needsWorld(s0, a) && !w) throw new Error("world required for " + actKey(a));
  const s = copyS(s0); const k = a.k; const H = s.hand;
  if (k === "choose") return resolveChoice(s, a.ch as number[], w);
  if (k === "end") { endTurn(s); return s; }
  if (k === "hunt") { s.searched = true; if (!s.rev) reveal(s, w as World); s.pend = { kind: "hunt" }; return s; }
  if (k === "bench" || k === "bench_nt") {
    const p = a.p as number; H[p]--; setBench(s, s.bench.concat([[p, 0, 0]]));
    if (p === MEOWTH && k === "bench" && meowthTrig(s)) { s.ldc = true; s.searched = true; if (!s.rev) reveal(s, w as World); s.pend = { kind: "meowth" }; }
    return s;
  }
  if (k === "dive") { H[TALON]--; setBench(s, s.bench.concat([[TALON, 0, 0]])); return s; }
  if (k === "errand") { s.err = true; draw(s, w as World, 2); return s; }
  if (k === "retreat" || k === "switch") {
    const t = a.t as Entry; let old = s.act as Entry;
    if (k === "switch") { H[SWITCH]--; s.disc[SWITCH]++; }
    else {
      s.ret = true; let cost = retreatCost(s); const p = old[0]; let ign = old[1], neo = old[2];
      while (cost > 0) {
        if (ign) { ign--; s.disc[IGNITION]++; cost -= IS_EVO[p] ? 3 : 1; }
        else if (neo) { neo--; s.disc[NEO]++; cost -= IS_STAGE2[p] ? 2 : 1; }
        else throw new Error("cannot pay retreat");
      }
      old = [p, ign, neo];
    }
    const b = removeEntry(s.bench, t); b.push(old); s.act = [t[0], t[1], t[2]]; setBench(s, b); return s;
  }
  if (k === "attach") {
    const e = a.e as number; const t = a.t as Tgt; H[e]--; s.att = true;
    if (t === "A") { const x = s.act as Entry; s.act = [x[0], x[1] + (e === IGNITION ? 1 : 0), x[2] + (e === NEO ? 1 : 0)]; }
    else { const b = removeEntry(s.bench, t); b.push([t[0], t[1] + (e === IGNITION ? 1 : 0), t[2] + (e === NEO ? 1 : 0)]); setBench(s, b); }
    return s;
  }
  if (k === "ultra") {
    H[ULTRA]--; H[a.d1 as number]--; H[a.d2 as number]--; s.disc[ULTRA]++; s.disc[a.d1 as number]++; s.disc[a.d2 as number]++;
    s.searched = true; if (!s.rev) reveal(s, w as World); s.pend = { kind: "ultra" }; return s;
  }
  if (k === "dusk") {
    H[DUSKBALL]--; s.disc[DUSKBALL]++; s.searched = true;
    const ww = w as World; const seen = countsOf(ww.deck.slice(Math.max(0, ww.deck.length - 7)));
    for (let i = 0; i < N; i++) { const k2 = Math.max(s.K[i], seen[i]); s.U[i] -= k2 - s.K[i]; s.K[i] = k2; }
    s.pend = { kind: "dusk", seen }; return s;
  }
  if (k === "poffin") { H[POFFIN]--; s.disc[POFFIN]++; s.searched = true; if (!s.rev) reveal(s, w as World); s.pend = { kind: "poffin" }; return s; }
  if (k === "stretcher") { H[STRETCHER]--; H[a.p as number]++; s.disc[STRETCHER]++; s.disc[a.p as number]--; return s; }
  if (k === "jamming") { H[JAMMING]--; s.stp = true; s.stad = 2; return s; }
  if (k in SUPK) {
    const idx = SUPK[k]; H[idx]--; s.disc[idx]++; s.sup = true;
    if (k === "hilda" || k === "dawn") { s.searched = true; if (!s.rev) reveal(s, w as World); s.pend = { kind: k }; }
    else if (k === "lillie") { shuffleHandIntoDeck(s, w); draw(s, w as World, 8); }
    else if (k === "judge") { shuffleHandIntoDeck(s, w); draw(s, w as World, 4); }
    return s;
  }
  if (k === "candy" || k === "evolve") {
    const into = k === "candy" ? DUSKNOIR : DUSCLOPS;
    if (k === "candy") { H[CANDY]--; H[DUSKNOIR]--; s.disc[CANDY]++; } else H[DUSCLOPS]--;
    s.old--;
    const cs = s.bench.filter((x: Entry) => x[0] === DUSKULL);
    if (cs.length) {
      let best = cs[0]; for (const x of cs) if (energyUnits(x) > energyUnits(best)) best = x;
      const b = removeEntry(s.bench, best); b.push([into, best[1], best[2]]); setBench(s, b);
    } else { const x = s.act as Entry; s.act = [into, x[1], x[2]]; }
    return s;
  }
  throw new Error("cannot apply " + actKey(a));
}
function resolveChoice(s: S, ch: number[], w: World | null): S {
  const kind = (s.pend as Pend).kind;
  if (kind === "dusk") {
    for (const i of ch) {
      s.K[i]--; s.hand[i]++;
      if (w) { let ok = false; for (let j = w.deck.length - 1; j > Math.max(-1, w.deck.length - 8); j--) if (w.deck[j] === i) { w.deck.splice(j, 1); ok = true; break; } if (!ok) throw new Error("dusk choice not in bottom 7"); }
    }
    if (w) w.rng.shuffle(w.deck);
    s.pend = null; return s;
  }
  for (const i of ch) { takeFromDeck(s, w, i); if (kind === "poffin") setBench(s, s.bench.concat([[i, 0, 0]])); else s.hand[i]++; }
  if (w) w.rng.shuffle(w.deck);
  s.pend = null;
  if (kind === "hunt") { s.picks = ch.slice(); s.hunted = true; endTurn(s); }
  return s;
}
function endTurn(s: S): void {
  const strip = (e: Entry): Entry => { if (e[1]) s.disc[IGNITION] += e[1]; return [e[0], 0, e[2]]; };
  if (s.act) s.act = strip(s.act);
  setBench(s, s.bench.map(strip)); s.done = true;
}
function newTurnState(hand7: number[], active: number, first: boolean = false): S {
  const h = hand7.slice(); h[active]--;
  const U = COUNTS.map((c: number, i: number) => c - hand7[i]);
  return { hand: h, K: zeros(), U, rev: false, prz: null, disc: zeros(), act: [active, 0, 0], bench: [], sup: false, att: false,
    ret: false, err: false, ldc: false, stp: false, stad: 0, pend: null, done: false, hunted: false, picks: [], searched: false, oppbench: true, first, turn: 1, old: 0 };
}
function turnDraw(s: S, w: World): S { const t = copyS(s); draw(t, w, 1); return t; }
// going first: end of our turn 1 -> start of our turn 2 (opponent's turn not modelled), including the turn-2 draw
function startTurn2(s: S, w: World): S {
  const t = copyS(s);
  t.turn = 2; t.done = false; t.sup = false; t.att = false; t.ret = false; t.err = false; t.ldc = false; t.stp = false;
  t.hunted = false; t.picks = []; t.pend = null;
  t.old = inplay(t).filter((x: Entry) => x[0] === DUSKULL).length;
  draw(t, w, 1); return t;
}
interface Deal { hand7: number[]; world: World; mull: number; mullHands: number[][] }
function deal(rng: Rng): Deal {
  let mull = 0; const mullHands: number[][] = [];
  for (;;) {
    const deck = expand(COUNTS); rng.shuffle(deck);
    const hand = deck.slice(0, 7);
    if (hand.some((c: number) => IS_BASIC[c])) {
      const rest = deck.slice(7);
      return { hand7: countsOf(hand), world: { deck: rest.slice(6), prizes: countsOf(rest.slice(0, 6)), rng }, mull, mullHands };
    }
    mull++; mullHands.push(hand);
  }
}

function expectedInDeck(s: S, i: number): number { if (s.rev) return s.K[i]; const u = sum(s.U); return s.K[i] + (u ? s.U[i] * (u - 6) / u : 0); }
function evaluate(s: S): Val {
  const H = s.hand; const ip = inplay(s); const cnt = zeros(); for (const e of ip) cnt[e[0]]++;
  let v = 0; const hunted = s.hunted ? 1 : 0; v += W.hunt * hunted;
  let ready = 0;
  if (cnt[DUSKNOIR] >= 1) { ready = 1; v += 330; }
  else if (cnt[DUSKULL] >= 1) {
    const candy = H[CANDY] > 0, noir = H[DUSKNOIR] > 0;
    if (candy && noir) { ready = 1; v += W.dn_ready; }
    else if (candy && (H[HILDA] || H[DAWN] || H[ULTRA] || H[DUSKBALL])) v += W.dn_candy_and_search;
    else if (candy) v += W.dn_candy_only;
    else if (noir) v += W.dn_noir_only;
    else if (H[DUSCLOPS]) v += W.dusclops_t2;
  }
  const enHand = H[IGNITION] + H[NEO];
  const neoOnTalon = ip.some((e: Entry) => e[0] === TALON && e[2] > 0);
  const hasT2 = enHand > 0 || neoOnTalon; const talonIn = cnt[TALON]; const kanga = cnt[KANGA];
  if (hunted) { if (hasT2) v += W.energy_for_t2_attack; }
  else {
    const reach = talonIn > 0 || (H[TALON] > 0 && kanga > 0);
    const mover = (s.act !== null && s.act[0] === TALON) || cnt[LATIAS] > 0 || H[SWITCH] > 0;
    if (reach && hasT2 && mover) v += W.t2_hunt_setup_if_no_hunt; else if (reach && (hasT2 || mover)) v += W.t2_hunt_partial_if_no_hunt;
  }
  if (kanga) v += W.kanga_first + W.kanga_extra * (kanga - 1);
  const backups = talonIn - (s.act !== null && s.act[0] === TALON ? 1 : 0);
  if (backups >= 1) v += W.talon_backup_first + W.talon_backup_extra * (backups - 1);
  if (H[TALON] > 0 && kanga > 0) v += W.talon_in_hand_divable;
  if (cnt[LATIAS]) v += W.latias_first + W.latias_extra * (cnt[LATIAS] - 1);
  const dk = W.duskull_by_count; v += dk[Math.min(cnt[DUSKULL], dk.length - 1)];
  v += W.meowth_in_play * cnt[MEOWTH] + W.fez_in_play * cnt[FEZ] + W.ursaluna_in_play * cnt[URSA];
  const nb = s.bench.length; if (nb > W.bench_over) v += W.bench_over_penalty * (nb - W.bench_over);
  const eAvail = enHand + expectedInDeck(s, IGNITION) + expectedInDeck(s, NEO) + (neoOnTalon ? 1 : 0);
  v += W.energy_available_each * eAvail;
  if (H[BOSS]) v += W.boss_in_hand;
  v += W.boss_in_deck_each * expectedInDeck(s, BOSS);
  if (H[HILDA] || H[LILLIE] || H[DAWN] || H[BOSS] || H[JUDGE]) v += W.supporter_in_hand_for_t2;
  v += W.hand_card * Math.min(sum(H), W.hand_cap);
  v += W.key_card_discarded * (s.disc[TALON] + s.disc[DUSKNOIR] + s.disc[CANDY] + s.disc[KANGA]);
  return [v, hunted, hunted && ready ? 1 : 0];
}

const RELEVANT = [CANDY, DUSKNOIR, DUSCLOPS, HILDA, DAWN, ULTRA, DUSKBALL, TALON, IGNITION, NEO, BOSS, LILLIE, JUDGE, SWITCH];
function fillers(s: S): number[] { const f = [REDCARD, BLACKBELT, FEZ, URSA]; if (s.stad !== 1) f.push(JAMMING); return f; }
function pickTargets(s: S, avail: number[]): number[][] {
  let out: number[][] = [];
  for (const i of [TALON, KANGA, LATIAS, DUSKULL, DUSKNOIR, DUSCLOPS, MEOWTH]) {
    if (avail[i] <= 0) continue;
    if (i === MEOWTH && (s.sup || s.ldc || watchtower(s) || s.bench.length >= 5)) continue;
    out.push([i]);
  }
  if (!out.length) out = [FEZ, URSA].filter((i: number) => avail[i] > 0).slice(0, 1).map((i: number) => [i]);
  return out;
}
const HUNT_REPS: (number | number[])[] = [CANDY, DUSKNOIR, [IGNITION, NEO], BOSS, [HILDA, DAWN], [LILLIE, JUDGE], [ULTRA, DUSKBALL], DUSCLOPS, TALON, SWITCH];
const huntCache = new Map<string, number[][]>();
function bestHuntPairs(s: S): number[][] {
  const D = s.K; const types: number[] = [];
  for (const r of HUNT_REPS) {
    if (Array.isArray(r)) { const c = r.filter((i: number) => D[i] > 0); if (c.length) types.push(c[0]); }
    else if (D[r] > 0) types.push(r);
  }
  const fill: number[] = []; for (let i = 0; i < N; i++) if (D[i] > 0 && RELEVANT.indexOf(i) < 0) fill.push(i);
  if (fill.length) types.push(fill[0]);
  const pairs: number[][] = [];
  for (let x = 0; x < types.length; x++) for (let y = x; y < types.length; y++) { const i = types[x], j = types[y]; if (i === j && D[i] < 2) continue; pairs.push([i, j]); }
  for (const r of HUNT_REPS) if (Array.isArray(r)) { const c = r.filter((i: number) => D[i] > 0); if (c.length === 2) pairs.push(c.slice().sort((a: number, b: number) => a - b)); }
  if (!pairs.length) return types.length ? [[types[0]]] : [[]];
  const ipl = inplay(s).map((e: Entry) => e[0]).sort((a: number, b: number) => a - b);
  const sig = s.hand.join(",") + "|" + ipl.join(",") + "|" + D.map((x: number) => Math.min(x, 2)).join(",") + "|" + s.disc[IGNITION] + "|" + s.disc[NEO] + "|" +
    (inplay(s).some((e: Entry) => e[0] === TALON && e[2] > 0) ? 1 : 0) + "|" + s.bench.length;
  const hit = huntCache.get(sig); if (hit) return hit;
  let best = -1e18; let bp: number[] = pairs[0];
  for (const p of pairs) { const v = evaluate(apply(s, { k: "choose", ch: p }))[0]; if (v > best) { best = v; bp = p; } }
  if (huntCache.size > 100000) huntCache.clear();
  huntCache.set(sig, [bp]); return [bp];
}
function prunedChoices(s: S): number[][] {
  const kind = (s.pend as Pend).kind;
  if (kind === "hunt") return bestHuntPairs(s);
  if (kind === "ultra") { const t = pickTargets(s, s.K); return t.length ? t : [[]]; }
  if (kind === "dusk") { const t = pickTargets(s, (s.pend as Pend).seen as number[]); return t.length ? t : [[]]; }
  let ne = choiceOptions(s).filter((o: number[]) => o.length > 0);
  if ((kind === "hilda" || kind === "dawn") && ne.length) { const m = Math.max(...ne.map((o: number[]) => o.length)); ne = ne.filter((o: number[]) => o.length === m); }
  return ne.length ? ne : [[]];
}
function keepScore(s: S, i: number): number {
  const H = s.hand; const ip = inplay(s).map((e: Entry) => e[0]); const su = s.sup;
  if (fillers(s).indexOf(i) >= 0) return 0;
  const t: { [k: number]: number } = {};
  t[JUDGE] = 2; t[BOSS] = 3; t[STRETCHER] = 3; t[DUSCLOPS] = 3; t[LILLIE] = su ? 3 : 6; t[HILDA] = su ? 4 : 8; t[DAWN] = su ? 4 : 8;
  t[MEOWTH] = (su || s.ldc || watchtower(s)) ? 2 : 7; t[DUSKULL] = ip.indexOf(DUSKULL) >= 0 ? 2 : 5; t[KANGA] = ip.indexOf(KANGA) >= 0 ? 3 : 9;
  t[LATIAS] = ip.indexOf(LATIAS) >= 0 ? 1 : 7; t[TALON] = ip.indexOf(TALON) >= 0 ? 5 : 9; t[DUSKNOIR] = 6; t[CANDY] = 8;
  t[IGNITION] = (H[IGNITION] + H[NEO]) >= 2 ? 5 : 9; t[NEO] = 9; t[SWITCH] = 6; t[ULTRA] = 6; t[DUSKBALL] = 5;
  t[POFFIN] = ip.indexOf(DUSKULL) >= 0 ? 5 : 6; t[JAMMING] = 6;
  return i in t ? t[i] : 4;
}
const tupCmp = (a: number[], b: number[]): number => { for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) return a[i] - b[i]; return a.length - b.length; };
function ultraDiscards(s: S): number[][] {
  const H = s.hand.slice(); H[ULTRA]--;
  const types: number[] = []; for (let i = 0; i < N; i++) if (H[i] > 0) types.push(i);
  types.sort((a: number, b: number) => keepScore(s, a) - keepScore(s, b) || a - b);
  const F = fillers(s); const fc: number[] = [];
  for (const i of types) if (F.indexOf(i) >= 0) for (let k = 0; k < H[i]; k++) fc.push(i);
  const nonf = types.filter((i: number) => F.indexOf(i) < 0).slice(0, 3);
  const seen = new Set<string>(); const opts: number[][] = [];
  const add = (p: number[]): void => { const k = p.join(","); if (!seen.has(k)) { seen.add(k); opts.push(p); } };
  for (let x = 0; x < nonf.length; x++) for (let y = x; y < nonf.length; y++) { const i = nonf[x], j = nonf[y]; if (i === j && H[i] < 2) continue; add([i, j]); }
  if (fc.length) { for (const i of nonf) add([i, fc[0]].sort((a: number, b: number) => a - b)); if (fc.length >= 2) add(fc.slice(0, 2).sort((a: number, b: number) => a - b)); }
  opts.sort((p: number[], q: number[]) => (keepScore(s, p[0]) + keepScore(s, p[1])) - (keepScore(s, q[0]) + keepScore(s, q[1])) || tupCmp(p, q));
  return opts.slice(0, 2);
}
const ORDER: { [k: string]: number } = { candy: 0, evolve: 0, hunt: 0, errand: 1, dive: 2, bench: 3, hilda: 4, ultra: 5, dawn: 6, retreat: 7, switch: 8, attach: 9, poffin: 10, dusk: 11, lillie: 12, judge: 13, stretcher: 14, jamming: 15, end: 16 };
function lazyBench(s: S): number[][] {
  const H = s.hand; const space = 5 - s.bench.length; const ip = inplay(s).map((e: Entry) => e[0]);
  const groups: [number, number][] = [];
  if (H[DUSKULL]) groups.push([DUSKULL, H[DUSKULL]]);
  if (H[KANGA] && ip.indexOf(KANGA) >= 0 && W.kanga_extra > 0) groups.push([KANGA, H[KANGA]]);
  if (H[LATIAS] && ip.indexOf(LATIAS) >= 0 && W.latias_extra > 0) groups.push([LATIAS, H[LATIAS]]);
  if (H[FEZ] && W.fez_in_play > 0) groups.push([FEZ, H[FEZ]]);
  if (H[URSA] && W.ursaluna_in_play > 0) groups.push([URSA, H[URSA]]);
  let opts: number[][] = [[]];
  for (const [p, c] of groups) { const nw: number[][] = []; for (const o of opts) for (let n = 0; n <= c; n++) if (o.length + n <= space) nw.push(o.concat(new Array(n).fill(p))); opts = nw; }
  return opts;
}
function expandMacro(a: Act): Act[] {
  if ((a.k === "end" || a.k === "hunt" || a.k === "lillie" || a.k === "judge") && a.lz !== undefined)
    return a.lz.map((p: number): Act => ({ k: "bench", p })).concat([{ k: a.k }]);
  return [a];
}
function applyMacro(s: S, a: Act, w: World | null = null): S { for (const x of expandMacro(a)) s = apply(s, x, w); return s; }
function macroNeedsWorld(s: S, a: Act): boolean { return expandMacro(a).some((x: Act) => needsWorld(s, x)); }
function candidateActions(s: S): Act[] {
  if (s.pend) return prunedChoices(s).map((c: number[]): Act => ({ k: "choose", ch: c }));
  const H = s.hand; const acts: Act[] = []; const space = 5 - s.bench.length;
  const ip = inplay(s).map((e: Entry) => e[0]); let lazy: number[][] | null = null;
  const act = s.act as Entry;
  if (s.turn === 2 && H[CANDY] && H[DUSKNOIR] && s.old > 0) acts.push({ k: "candy" });
  if (canTalonHunt(s.act) && attackOk(s)) { lazy = lazyBench(s); for (const lz of lazy) acts.push({ k: "hunt", lz }); }
  if (act[0] === KANGA && !s.err && !watchtower(s)) acts.push({ k: "errand" });
  if (H[TALON] && space > 0 && ip.indexOf(KANGA) >= 0) acts.push({ k: "dive" });
  if (space > 0) {
    if (H[KANGA] && ip.indexOf(KANGA) < 0) acts.push({ k: "bench", p: KANGA });
    if (H[LATIAS] && ip.indexOf(LATIAS) < 0) acts.push({ k: "bench", p: LATIAS });
    if (H[MEOWTH] && meowthTrig(s)) acts.push({ k: "bench", p: MEOWTH });
  }
  if (!supBlocked(s)) {
    if (H[HILDA]) acts.push({ k: "hilda" }); if (H[DAWN]) acts.push({ k: "dawn" });
    for (const [k, i] of [["lillie", LILLIE], ["judge", JUDGE]] as [string, number][]) if (H[i]) { if (!lazy) lazy = lazyBench(s); for (const lz of lazy) acts.push({ k, lz }); }
  }
  if (H[ULTRA] && sum(H) >= 3) for (const d of ultraDiscards(s)) acts.push({ k: "ultra", d1: d[0], d2: d[1] });
  if (H[DUSKBALL]) acts.push({ k: "dusk" });
  if (H[POFFIN] && space > 0 && maybeInDeck(s, DUSKULL)) acts.push({ k: "poffin" });
  if (H[STRETCHER]) for (const p of [TALON, KANGA, LATIAS, DUSKNOIR, DUSKULL]) if (s.disc[p]) acts.push({ k: "stretcher", p });
  if (H[JAMMING] && s.stad === 1 && !s.stp) acts.push({ k: "jamming" });
  const useful: Entry[] = [];
  for (const e of s.bench) if ((e[0] === TALON || (e[0] === KANGA && !s.err && !watchtower(s))) && !useful.some((u: Entry) => entryEq(u, e))) useful.push(e);
  useful.sort((a: Entry, b: Entry) => ((a[0] !== TALON ? 1 : 0) - (b[0] !== TALON ? 1 : 0)) || entryCmp(a, b));
  if (!s.ret && act[0] !== TALON) { if (energyUnits(act) >= retreatCost(s)) for (const t of useful) acts.push({ k: "retreat", t }); }
  if (H[SWITCH] && (act[0] !== TALON || useful.some((e: Entry) => e[0] === KANGA))) for (const t of useful) acts.push({ k: "switch", t });
  if (!s.att) {
    for (const e of [IGNITION, NEO]) {
      if (!H[e]) continue;
      const tg: Tgt[] = [];
      if (attackOk(s) || e === NEO) {
        if (act[0] === TALON && !canTalonHunt(act)) tg.push("A");
        const bs: Entry[] = []; for (const b of s.bench) if (!bs.some((x: Entry) => entryEq(x, b))) bs.push(b);
        bs.sort(entryCmp);
        for (const t of bs) if (t[0] === TALON && energyUnits(t) < 2) tg.push(t);
      }
      if (act[0] !== TALON && !s.ret && retreatCost(s) > energyUnits(act) && tg.indexOf("A") < 0 && (useful.length || H[TALON])) tg.push("A");
      for (const t of tg) acts.push({ k: "attach", e, t });
    }
  }
  if (!lazy) lazy = lazyBench(s);
  for (const lz of lazy) acts.push({ k: "end", lz });
  const idx = acts.map((a: Act, i: number) => i);
  idx.sort((i: number, j: number) => ORDER[acts[i].k] - ORDER[acts[j].k] || i - j);
  return idx.map((i: number) => acts[i]);
}
function consumes(a: Act): number[] {
  switch (a.k) {
    case "bench": return [a.p as number]; case "dive": return [TALON]; case "attach": return [a.e as number]; case "switch": return [SWITCH];
    case "ultra": return [ULTRA, a.d1 as number, a.d2 as number]; case "poffin": return [POFFIN]; case "hilda": return [HILDA];
    case "dawn": return [DAWN]; case "stretcher": return [STRETCHER]; case "dusk": return [DUSKBALL]; case "candy": return [CANDY, DUSKNOIR]; default: return [];
  }
}
const DECK_NEUTRAL = ["bench", "dive", "attach", "retreat", "switch", "stretcher"];
const kindOf = (a: Act): string => (a.k === "bench" && a.p === MEOWTH ? "meowth" : a.k);
function independent(a: Act, b: Act, s: S): boolean {
  const ka = kindOf(a), kb = kindOf(b);
  const never = ["end", "hunt", "choose", "lillie", "judge", "jamming"];
  if (never.indexOf(ka) >= 0 || never.indexOf(kb) >= 0) return false;
  if ((ka === "hilda" || ka === "dawn") && (kb === "hilda" || kb === "dawn")) return false;
  if (ka === "meowth" || kb === "meowth") { const oth = ka === "meowth" ? kb : ka; if (["hilda", "dawn", "errand", "dusk", "meowth"].indexOf(oth) >= 0) return false; }
  const need: { [k: number]: number } = {};
  for (const x of consumes(a).concat(consumes(b))) need[x] = (need[x] || 0) + 1;
  for (const x in need) if (s.hand[Number(x)] < need[x]) return false;
  const mob = ["retreat", "switch", "attach", "errand"];
  if (mob.indexOf(ka) >= 0 && mob.indexOf(kb) >= 0) return false;
  if ((ka === "retreat" || kb === "retreat") && ((ka === "bench" && a.p === LATIAS) || (kb === "bench" && b.p === LATIAS))) return false;
  const rnd = ["errand", "dusk"];
  if (rnd.indexOf(ka) >= 0 || rnd.indexOf(kb) >= 0) {
    if (rnd.indexOf(ka) >= 0 && rnd.indexOf(kb) >= 0) return false;
    const other = rnd.indexOf(ka) >= 0 ? kb : ka;
    return DECK_NEUTRAL.indexOf(other) >= 0 && other !== "retreat" && other !== "switch";
  }
  return true;
}

function counts(s: S): number[] { const c = zeros(); for (const e of inplay(s)) c[e[0]]++; return c; }
function needs(s: S): number[] {
  const H = s.hand; const c = counts(s); const need: number[] = [];
  if (!c[KANGA] && !H[KANGA] && !c[TALON]) need.push(KANGA);
  if (!c[TALON] && !H[TALON]) need.push(TALON);
  const mover = c[LATIAS] || H[LATIAS] || H[SWITCH] || (s.act && s.act[0] === TALON);
  if (!mover) need.push(LATIAS);
  if (!c[DUSKULL] && !H[DUSKULL]) need.push(DUSKULL);
  if (!H[DUSKNOIR]) need.push(DUSKNOIR);
  return need;
}
function greedyChoice(s: S): number[] {
  const kind = (s.pend as Pend).kind; const D = s.K;
  if (kind === "hunt") return bestHuntPairs(s)[0];
  if (kind === "ultra" || kind === "dusk") {
    const avail = kind === "ultra" ? D : ((s.pend as Pend).seen as number[]);
    for (const p of needs(s).concat([TALON, KANGA, LATIAS, DUSKULL, DUSKNOIR, DUSCLOPS])) if (avail[p] > 0) return [p];
    for (const p of POKEMON_L) if (avail[p] > 0) return [p];
    return [];
  }
  if (kind === "meowth") {
    const H = s.hand; const c = counts(s); const en = H[IGNITION] + H[NEO]; let order: number[] = [];
    if (!s.sup) {
      if ((!c[TALON] && !H[TALON]) || !en) order.push(HILDA);
      if (!(c[KANGA] || H[KANGA]) || !(c[LATIAS] || H[LATIAS] || H[SWITCH])) order.push(DAWN);
      order = order.concat([HILDA, DAWN, LILLIE, BOSS, JUDGE, BLACKBELT]);
    } else order = [BOSS, HILDA, DAWN, LILLIE, JUDGE, BLACKBELT];
    for (const p of order) if (D[p] > 0) return [p];
    return [];
  }
  if (kind === "hilda") {
    const H = s.hand; const c = counts(s);
    let evo = (!c[TALON] && !H[TALON]) ? TALON : DUSKNOIR;
    if (D[evo] === 0) { evo = -1; for (const p of [TALON, DUSKNOIR, DUSCLOPS]) if (D[p] > 0) { evo = p; break; } }
    const en = D[IGNITION] ? IGNITION : (D[NEO] ? NEO : -1);
    return [evo, en].filter((x: number) => x >= 0);
  }
  if (kind === "dawn") {
    const H = s.hand; const c = counts(s); let b = -1;
    const pref = (!(c[KANGA] || H[KANGA]) ? [KANGA] : []).concat(!(c[LATIAS] || H[LATIAS]) ? [LATIAS] : []).concat([DUSKULL, KANGA, LATIAS]);
    for (const p of pref) if (D[p] > 0) { b = p; break; }
    const s1 = D[DUSCLOPS] ? DUSCLOPS : -1;
    const s2 = (!c[TALON] && !H[TALON] && D[TALON]) ? TALON : (D[DUSKNOIR] ? DUSKNOIR : (D[TALON] ? TALON : -1));
    return [b, s1, s2].filter((x: number) => x >= 0);
  }
  if (kind === "poffin") { const c = counts(s); const want = Math.max(0, 2 - c[DUSKULL]); const n = Math.min(Math.max(want, 1), D[DUSKULL], 5 - s.bench.length, 2); return new Array(Math.max(0, n)).fill(DUSKULL); }
  throw new Error(kind);
}
function bestLazy(s: S, kind: string): number[] {
  let best: number | null = null; let bo: number[] = [];
  for (const lz of lazyBench(s)) {
    let s2 = s; for (const p of lz) s2 = apply(s2, { k: "bench", p });
    const v = kind === "end" ? evaluate(apply(s2, { k: "end" }))[0] : -Math.abs(inplay(s2).filter((e: Entry) => e[0] === DUSKULL).length - 2);
    if (best === null || v > best) { best = v; bo = lz; }
  }
  return bo;
}
function greedyAction(s: S): Act {
  if (s.pend) return { k: "choose", ch: greedyChoice(s) };
  const H = s.hand; const c = counts(s); const space = 5 - s.bench.length; const act = s.act as Entry;
  if (s.turn === 2 && H[CANDY] && H[DUSKNOIR] && s.old > 0) return { k: "candy" };
  if (canTalonHunt(s.act) && attackOk(s)) return { k: "hunt", lz: bestLazy(s, "hunt") };
  if (act[0] === KANGA && !s.err && !watchtower(s)) return { k: "errand" };
  if (H[JAMMING] && s.stad === 1 && !s.stp) return { k: "jamming" };
  if (!c[KANGA] && H[KANGA] && space && (H[TALON] || !c[TALON])) return { k: "bench", p: KANGA };
  if (H[TALON] && c[KANGA] && !c[TALON] && space) return { k: "dive" };
  if (H[MEOWTH] && meowthTrig(s) && !s.sup && space) return { k: "bench", p: MEOWTH };
  const need = needs(s); const huntNeed = need.filter((p: number) => p === KANGA || p === TALON || p === LATIAS);
  const en = H[IGNITION] + H[NEO];
  if (!supBlocked(s) && H[HILDA] && (need.indexOf(TALON) >= 0 || !en)) return { k: "hilda" };
  if (!supBlocked(s) && H[DAWN] && huntNeed.length) return { k: "dawn" };
  if (H[ULTRA] && sum(H) >= 3 && (huntNeed.length || need.indexOf(DUSKNOIR) >= 0)) { const d = ultraDiscards(s); if (d.length) return { k: "ultra", d1: d[0][0], d2: d[0][1] }; }
  if (H[DUSKBALL] && huntNeed.length) return { k: "dusk" };
  if (H[POFFIN] && !c[DUSKULL] && !H[DUSKULL] && space >= 1 && maybeInDeck(s, DUSKULL)) return { k: "poffin" };
  if (!supBlocked(s) && H[HILDA]) return { k: "hilda" };
  if (!supBlocked(s) && H[DAWN]) return { k: "dawn" };
  if (!supBlocked(s) && H[LILLIE] && huntNeed.length) return { k: "lillie", lz: bestLazy(s, "shuffle") };
  let tal = s.bench.filter((e: Entry) => e[0] === TALON);
  if (!attackOk(s)) {
    if (tal.length && H[NEO] && !s.att && tal.every((x: Entry) => energyUnits(x) < 2)) return { k: "attach", e: NEO, t: tal[0] };
    tal = [];
  }
  if (tal.length && act[0] !== TALON) {
    let t = tal[0]; for (const x of tal) if (energyUnits(x) > energyUnits(t)) t = x;
    if (energyUnits(t) < 2 && !s.att && en) return { k: "attach", e: H[IGNITION] ? IGNITION : NEO, t };
    if (energyUnits(t) >= 2) {
      if (!s.ret && retreatCost(s) === 0) return { k: "retreat", t };
      if (H[SWITCH]) return { k: "switch", t };
      if (!c[LATIAS] && H[LATIAS] && space) return { k: "bench", p: LATIAS };
    }
  }
  if (attackOk(s) && act[0] === TALON && !canTalonHunt(act) && !s.att && en) return { k: "attach", e: H[IGNITION] ? IGNITION : NEO, t: "A" };
  if (H[DUSKBALL] && need.indexOf(DUSKNOIR) >= 0) return { k: "dusk" };
  return { k: "end", lz: bestLazy(s, "end") };
}
const gCache = new Map<string, Val>();
function greedyValue(s: S, salt: number): Val {
  const k = skey(s); const hit = gCache.get(k); if (hit) return hit;
  const rng = new Rng(hashStr(k + "#" + salt)); let steps = 0;
  while (!s.done) {
    const a = greedyAction(s);
    const w = macroNeedsWorld(s, a) ? sampleWorld(s, rng) : null;
    s = applyMacro(s, a, w);
    if (++steps > 60) throw new Error("greedy loop");
  }
  const v = terminalValue(s, salt);
  if (gCache.size > 200000) gCache.clear();
  gCache.set(k, v); return v;
}
// going first: the end of turn 1 is scored by a turn-2 lookahead (mean over 3 sampled turn-2 draws, turn 2 played greedily)
const tCache = new Map<string, Val>();
function terminalValue(s: S, salt: number): Val {
  if (!(s.first && s.turn === 1)) return evaluate(s);
  const k = skey(s) + "#" + salt; const hit = tCache.get(k); if (hit) return hit;
  const rng = new Rng(hashStr("t2" + k)); const tot: Val = [0, 0, 0]; const m = 3;
  for (let i = 0; i < m; i++) { const w = sampleWorld(s, rng); const v = greedyValue(startTurn2(s, w), salt + i); for (let j = 0; j < 3; j++) tot[j] += v[j]; }
  const r: Val = [tot[0] / m, tot[1] / m, tot[2] / m];
  if (tCache.size > 200000) tCache.clear();
  tCache.set(k, r); return r;
}

class Solver {
  ks: number[]; ksr: number[]; budget: number; salt: number; memo: Map<string, { v: Val; a: Act | null }>;
  constructor(ks: number[], ksr: number[], budget: number, salt: number) {
    this.ks = ks; this.ksr = ksr; this.budget = budget; this.salt = salt; this.memo = new Map();
  }
  kfor(a: Act, cd: number): number {
    const draws = a.k === "errand" || a.k === "lillie" || a.k === "judge" || a.k === "dusk";
    const sch = draws ? this.ks : this.ksr; return sch[Math.min(cd, sch.length - 1)];
  }
  actionValue(s: S, a: Act, cd: number, sleep: Act[], budget: number): Val {
    if (macroNeedsWorld(s, a)) {
      const k = this.kfor(a, cd); const rng = new Rng(hashStr(skey(s) + "@" + actKey(a) + "#" + this.salt));
      const groups = new Map<string, [S, number]>();
      for (let i = 0; i < k; i++) {
        const w = sampleWorld(s, rng); const s2 = applyMacro(s, a, w); const kk = skey(s2);
        const g = groups.get(kk); if (g) g[1]++; else groups.set(kk, [s2, 1]);
      }
      const tot: Val = [0, 0, 0];
      groups.forEach((g: [S, number]) => { const v = this.value(g[0], cd + 1, sleep, budget / k); for (let j = 0; j < 3; j++) tot[j] += v[j] * g[1]; });
      return [tot[0] / k, tot[1] / k, tot[2] / k];
    }
    return this.value(applyMacro(s, a), cd, sleep, budget);
  }
  value(s: S, cd: number = 0, sleep: Act[] = [], budget: number = this.budget): Val {
    if (s.done) return terminalValue(s, this.salt);
    if (budget < 1 && !s.pend) return greedyValue(s, this.salt);
    const bb = budget < 1 ? 0 : Math.floor(Math.log2(Math.floor(budget))) + 1;
    const sk = sleep.map(actKey).sort().join(";");
    const key = skey(s) + "~" + Math.min(cd, 4) + "~" + sk + "~" + bb;
    const m = this.memo.get(key); if (m) return m.v;
    let acts = candidateActions(s);
    const sleepKeys = new Set<string>(sleep.map(actKey));
    if (!s.pend) acts = acts.filter((a: Act) => !sleepKeys.has(actKey(a)));
    const nb = Math.max(1, acts.length);
    const cb = !s.pend ? (budget - 1) / nb : budget - 1;
    let best: Val | null = null; let besta: Act | null = null; const explored: Act[] = [];
    for (const a of acts) {
      let cs: Act[] = sleep;
      if (!s.pend) cs = sleep.concat(explored).filter((x: Act) => independent(x, a, s));
      const v = this.actionValue(s, a, cd, cs, cb);
      if (!s.pend) explored.push(a);
      if (best === null || v[0] > best[0] + 1e-9) { best = v; besta = a; }
    }
    const res: Val = best ? best : evaluate(s);
    this.memo.set(key, { v: res, a: besta });
    return res;
  }
  bestAction(s: S): { a: Act | null; v: Val } {
    if (s.done) return { a: null, v: terminalValue(s, this.salt) };
    const v = this.value(s, 0, [], this.budget);
    const bb = Math.floor(Math.log2(Math.floor(this.budget))) + 1;
    const m = this.memo.get(skey(s) + "~0~~" + bb);
    return { a: m ? m.a : null, v };
  }
}

const DN: string[] = NAMES;
function entryStr(e: Entry): string { let r = DN[e[0]]; for (let i = 0; i < e[1]; i++) r += " + Ignition Energy"; for (let i = 0; i < e[2]; i++) r += " + Neo Upper Energy"; return r; }
// Learn examples were written with short names ("UltraBall"); show full names
const SHORT2FULL: [string, string][] = [["UltraBall", "Ultra Ball"], ["DuskBall", "Dusk Ball"], ["NeoUpper", "Neo Upper Energy"],
  ["RedCard", "Special Red Card"], ["BlackBelt", "Black Belt's Training"], ["RareCandy", "Rare Candy"], ["Stretcher", "Night Stretcher"]];
function fullNames(t: string): string { for (const [a, b] of SHORT2FULL) t = t.split(a).join(b); return t; }
function fmtCounts(c: number[]): string { const p: string[] = []; for (let i = 0; i < N; i++) if (c[i]) p.push(NAMES[i] + (c[i] > 1 ? " x" + c[i] : "")); return p.length ? p.join(", ") : "-"; }
function fmtAction(a: Act, s: S | null = null): string {
  const k = a.k;
  if (k === "choose") {
    const kind = s && s.pend ? s.pend.kind : "choose";
    const names = (a.ch as number[]).map((i: number) => DN[i]).join(", ") || "nothing";
    const verb: { [x: string]: string } = { hunt: "Talon Hunt takes", ultra: "Ultra Ball finds", dusk: "Dusk Ball takes", meowth: "Last-Ditch Catch finds", hilda: "Hilda finds", dawn: "Dawn finds", poffin: "Poffin benches" };
    return (verb[kind] || "choose") + " " + names;
  }
  if ((k === "end" || k === "hunt" || k === "lillie" || k === "judge") && a.lz !== undefined && a.lz.length) {
    const main: { [x: string]: string } = { end: "end turn", hunt: "Talon Hunt", lillie: "Lillie's Determination", judge: "Judge" };
    return "bench " + a.lz.map((i: number) => DN[i]).join(", ") + ", then " + main[k];
  }
  if (k === "bench") return "bench " + DN[a.p as number] + (a.p === MEOWTH && s && meowthTrig(s) ? " (Last-Ditch Catch)" : "");
  if (k === "bench_nt") return "bench " + DN[a.p as number] + " (no Ability)";
  if (k === "ultra") return "Ultra Ball (discard " + DN[a.d1 as number] + ", " + DN[a.d2 as number] + ")";
  if (k === "attach") return "attach " + DN[a.e as number] + " to " + (a.t === "A" ? "Active" : entryStr(a.t as Entry));
  if (k === "retreat") return "retreat to " + entryStr(a.t as Entry);
  if (k === "switch") return "Switch to " + entryStr(a.t as Entry);
  if (k === "stretcher") return "Night Stretcher (" + DN[a.p as number] + ")";
  const nm: { [x: string]: string } = { errand: "Run Errand", dive: "Excited Dive (Talonflame to Bench)", dusk: "Dusk Ball", poffin: "Buddy-Buddy Poffin", hilda: "Hilda", dawn: "Dawn", lillie: "Lillie's Determination", judge: "Judge", jamming: "Jamming Tower", boss: "Boss's Orders", blackbelt: "Black Belt's Training", end: "end turn", hunt: "Talon Hunt", candy: "Rare Candy (Duskull to Dusknoir)", evolve: "evolve Duskull to Dusclops" };
  return nm[k] || k;
}
function legalActions(s: S): Act[] {
  if (s.done || s.pend) return [];
  const H = s.hand; const out: Act[] = []; const add = (a: Act): void => { if (check(s, a) === null) out.push(a); };
  if (s.act && s.act[0] === TALON) add({ k: "hunt" });
  add({ k: "errand" }); add({ k: "dive" });
  for (const p of BASIC_L) if (H[p]) { add({ k: "bench", p }); if (p === MEOWTH && meowthTrig(s)) add({ k: "bench_nt", p }); }
  for (const k of ["hilda", "dawn", "lillie", "judge", "boss", "blackbelt"]) add({ k });
  add({ k: "dusk" }); add({ k: "poffin" });
  for (const p of POKEMON_L) if (s.disc[p]) add({ k: "stretcher", p });
  add({ k: "jamming" }); add({ k: "candy" }); add({ k: "evolve" });
  const bs: Entry[] = []; for (const b of s.bench) if (!bs.some((x: Entry) => entryEq(x, b))) bs.push(b);
  for (const t of bs) { add({ k: "retreat", t }); add({ k: "switch", t }); }
  for (const e of [IGNITION, NEO]) if (H[e]) { add({ k: "attach", e, t: "A" }); for (const t of bs) add({ k: "attach", e, t }); }
  add({ k: "end" });
  return out;
}

// paired rollouts: value of "take action a, then play on with the solver policy" in m worlds sampled from what you know
function applyInWorld(s: S, a: Act, w: World): S {
  if (a.k === "choose" && s.pend && s.pend.kind === "dusk") {
    const s2 = apply(s, a, null);
    for (const i of a.ch as number[]) { const j = w.deck.indexOf(i); if (j >= 0) w.deck.splice(j, 1); }
    w.rng.shuffle(w.deck); return s2;
  }
  return applyMacro(s, a, w);
}
function playOut(s: S, w: World, budget: number, salt: number, log: string[] | null): S {
  let k = 0;
  for (;;) {
    while (!s.done) {
      const r = new Solver([2, 1], [1], budget, salt * 31 + k).bestAction(s);
      const a: Act = r.a ? r.a : { k: "end" };
      if (log) log.push(fmtAction(a, s));
      s = applyInWorld(s, a, w); k++;
    }
    if (!(s.first && s.turn === 1)) return s;
    const before = s.hand.slice(); s = startTurn2(s, w);
    if (log) { let d = -1; for (let i = 0; i < N; i++) if (s.hand[i] > before[i]) d = i; log.push("[turn 2] draw " + (d >= 0 ? DN[d] : "nothing")); }
  }
}
function rolloutValues(s: S, acts: Act[], m: number, budget: number, salt: number): Val[] {
  const rng = new Rng(hashStr(skey(s) + "#ro" + salt));
  const worlds: World[] = []; for (let i = 0; i < m; i++) worlds.push(sampleWorld(s, rng));
  return acts.map((a: Act) => {
    const tot: Val = [0, 0, 0];
    worlds.forEach((w0: World, i: number) => {
      const w: World = { deck: w0.deck.slice(), prizes: w0.prizes.slice(), rng: new Rng(hashStr("w" + i + "#" + salt)) };
      const f = evaluate(playOut(applyInWorld(s, a, w), w, budget, salt + i, null));
      for (let j = 0; j < 3; j++) tot[j] += f[j];
    });
    return [tot[0] / m, tot[1] / m, tot[2] / m];
  });
}

// ===================== TRAINER =====================
// secondary text one step darker (toward the primary text colour), for contrast
const sec = (t: { text: { secondary: string; primary: string } }): string => "color-mix(in srgb, " + t.text.secondary + " 72%, " + t.text.primary + ")";
// small captions (12 px) get a further step darker
const sec2 = (t: { text: { secondary: string; primary: string } }): string => "color-mix(in srgb, " + t.text.secondary + " 50%, " + t.text.primary + ")";
const SHEET5 = "data:image/jpeg;base64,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";
const SHEET5_POS: { [i: number]: number } = { 7: 0, 8: 1, 12: 2, 19: 3, 22: 4 };
const ASSET: { [i: number]: string } = {
  0: "asset:c00.jpg", 1: "asset:c01.jpg", 2: "asset:c02.jpg", 3: "asset:c03.jpg", 4: "asset:c04.jpg", 5: "asset:c05.jpg", 6: "asset:c06.jpg",
  9: "asset:c09.jpg", 10: "asset:c10.jpg", 11: "asset:c11.jpg", 13: "asset:c13.jpg", 14: "asset:c14.jpg", 15: "asset:c15.jpg", 16: "asset:c16.jpg",
  17: "asset:c17.jpg", 18: "asset:c18.jpg", 20: "asset:c20.jpg", 21: "asset:c21.jpg", 23: "asset:c23.jpg", 24: "asset:c24.jpg",
};

type Mode = "random" | "nokanga" | "noenergy" | "nosup" | "thin" | "hunt";
const MODES: { value: Mode; label: string }[] = [
  { value: "random", label: "Random" }, { value: "nokanga", label: "No Kangaskhan" }, { value: "noenergy", label: "No Energy" },
  { value: "nosup", label: "No draw Supporter" }, { value: "thin", label: "Thin / mulligan" },
  { value: "hunt", label: "Talon Hunt drill" },
];
const MODE_HELP: { [m: string]: string } = {
  random: "Random: any opening hand.",
  nokanga: "No Kangaskhan: no Mega Kangaskhan ex in your first 8 cards, so no Run Errand unless you find one.",
  noenergy: "No Energy: no Ignition or Neo Upper Energy in your first 8 cards.",
  nosup: "No draw Supporter: no Lillie's Determination, Hilda or Dawn in your first 8 cards.",
  thin: "Thin / mulligan: a mulligan, or only 1 Basic and no Balls in your first 8 cards.",
  hunt: "Talon Hunt drill (always going second): you start with Talonflame ex Active with 1 Energy from your hand attached (this turn's attachment) and Mega Kangaskhan ex on the Bench; the rest of your opening hand is unchanged. Practise what to do before attacking and which 2 cards to take with Talon Hunt.",
};
const QUAL_HELP = "How carefully each step is graded: Quick = 12 fresh deck orders per step, Normal = 24, Deep = 48 (plus a separate set to pick the best move). More orders = steadier marks, slower grading. Rough time for a 6-step hand, measured by testers on a phone: Quick about 4 to 11 s, Normal about 6 to 12 s, Deep about 1.5 min. On Normal and Deep, close calls in the 25 to 75% Talon Hunt range get extra deck orders (up to Deep's 48). Quick does not add extra deck orders, so it stays the fastest.";
type Quality = "quick" | "normal" | "thorough";
// mSel/bs: deck orders and search budget for the cheap screening of every option; m/b: fresh deck orders and budget for the paired test of your move vs the best one
const QUAL: { [q: string]: { mSel: number; m: number; b: number; bs: number; cap: number } } = { quick: { mSel: 6, m: 12, b: 80, bs: 30, cap: 6 }, normal: { mSel: 12, m: 24, b: 100, bs: 40, cap: 8 }, thorough: { mSel: 24, m: 48, b: 150, bs: 60, cap: 10 } };

let DEAL_FELL_BACK = false;
function dealMode(mode: Mode, seed: number): Deal {
  DEAL_FELL_BACK = false;
  for (let t = 0; t < 20000; t++) {
    const d = deal(new Rng(hashStr("deal" + seed + ":" + t)));
    const e8 = d.hand7.slice(); e8[d.world.deck[0]]++;
    let ok = true;
    if (mode === "nokanga") ok = e8[KANGA] === 0;
    else if (mode === "noenergy") ok = e8[IGNITION] + e8[NEO] === 0;
    else if (mode === "nosup") ok = e8[LILLIE] + e8[HILDA] + e8[DAWN] === 0;
    else if (mode === "hunt") ok = d.mull === 0 && d.hand7[KANGA] > 0 && d.hand7[TALON] > 0 && d.hand7[IGNITION] + d.hand7[NEO] > 0;
    else if (mode === "thin") { const basics = BASIC_L.reduce((a: number, p: number) => a + d.hand7[p], 0); ok = d.mull > 0 || (basics === 1 && e8[ULTRA] + e8[DUSKBALL] + e8[POFFIN] === 0); }
    if (ok) return d;
  }
  DEAL_FELL_BACK = mode !== "random";
  return deal(new Rng(seed));
}

interface Snap { s: S; deck: number[]; prizes: number[]; rs: number }
interface Step { before: Snap; act: Act; text: string; result: string; decision: boolean; turn: number }
interface PStat { d: number; lo: number; hi: number }
interface Ana { mark: string; loss: number; userV: Val; bestV: Val; bestText: string; tag: string; note: string; ranked: { text: string; v: Val }[]; n?: number; sure?: string; pen?: number; hs?: PStat; ss?: PStat; sigH?: boolean; sigS?: boolean; drill?: boolean; uAct?: Act; bAct?: Act; pendKind?: string; userText?: string }
// paired difference (best minus yours) of 0/1-like outcomes: mean and 95% range, clipped to the possible -100..+100 points
function pairStat(d: number[]): PStat {
  const m = d.length; if (!m) return { d: 0, lo: 0, hi: 0 };
  const mu = d.reduce((a: number, x: number) => a + x, 0) / m;
  const va = m > 1 ? d.reduce((a: number, x: number) => a + (x - mu) * (x - mu), 0) / (m - 1) : 0;
  const se = Math.sqrt(va / m);
  return { d: Math.max(-1, Math.min(1, mu)), lo: Math.max(-1, mu - 1.96 * se), hi: Math.min(1, mu + 1.96 * se) };
}
// points text with a sign that always agrees with the true sign (side: +1 known positive, -1 known negative, 0 as measured)
function fmtPts(x: number, side: number = 0): string {
  let v = Math.round(1000 * x) / 10; if (Math.abs(v) >= 10) v = Math.round(v);
  if (side > 0 && v <= 0) v = 0.1; if (side < 0 && v >= 0) v = -0.1;
  return (v > 0 ? "+" : v < 0 ? "-" : "") + Math.abs(v);
}
function verdictOf(t: PStat): string {
  if (t.lo > 0) return "clearly better"; if (t.hi < 0) return "clearly worse";
  if (Math.abs(t.d) < 0.005 && t.hi - t.lo < 0.02) return "no measurable difference";
  return t.d > 0.005 ? "probably better, but not certain" : t.d < -0.005 ? "probably worse, but not certain" : "could go either way";
}
function rangeTxt(name: string, t: PStat): string { return name + " " + fmtPts(t.d, t.d > 0 ? 1 : t.d < 0 ? -1 : 0) + " points (95% range " + fmtPts(t.lo, t.lo > 0 ? 1 : t.lo < 0 ? -1 : 0) + " to " + fmtPts(t.hi, t.hi < 0 ? -1 : t.hi > 0 ? 1 : 0) + "): " + verdictOf(t); }
// outcome measures read at the end of a rollout (besides the solver's score)
function readyAny(s: S): boolean { const ip = inplay(s); if (ip.some((e: Entry) => e[0] === DUSKNOIR)) return true; return ip.some((e: Entry) => e[0] === DUSKULL) && s.hand[CANDY] > 0 && s.hand[DUSKNOIR] > 0; }
function energyNext(s: S): boolean { return s.hand[IGNITION] + s.hand[NEO] > 0 || inplay(s).some((e: Entry) => e[0] === TALON && e[2] > 0); }
// Talon Hunt drill: value of the position for the next turn = half Dusknoir line, half Energy for the next attack
function planValue(s: S): number { const ip = inplay(s); const D = readyAny(s) ? 1 : (ip.some((e: Entry) => e[0] === DUSKULL) && (s.hand[CANDY] > 0 || s.hand[DUSKNOIR] > 0) ? 0.5 : (s.hand[CANDY] > 0 && s.hand[DUSKNOIR] > 0 ? 0.25 : 0)); return 0.5 * D + 0.5 * (energyNext(s) ? 1 : 0); }
// [solver score, primary goal, Talon Hunt + Dusknoir ready, Dusknoir ready (any)]; in the drill [score, next-turn plan, Dusknoir ready, Energy for next turn]
function objV(s: S, drill: boolean): Val {
  const e = evaluate(s); const ra = readyAny(s) ? 1 : 0;
  if (!drill) return [e[0], e[1], e[2], ra];
  const pv = planValue(s); return [1000 * pv + 0.05 * e[0], pv, ra, energyNext(s) ? 1 : 0];
}
// Incremental, chunked grader for one step:
//  phase A (select): every candidate is played out on the SAME mSel sampled deck orders; the best by score is picked.
//  phase B (confirm): your move and that best move are re-played on m fresh deck orders (paired), so the best move's
//  advantage is not inflated by having been the maximum of several noisy estimates (winner's curse).
const yieldNow = (): Promise<void> => new Promise((res) => { (globalThis as unknown as { setTimeout: (h: () => void, ms: number) => unknown }).setTimeout(() => res(), 0); });
const ROLL_CACHE = new Map<string, Val>();
class StepGrader {
  st: Step; q: Quality; salt: number; Q: { mSel: number; m: number; b: number; bs: number; cap: number };
  s: S; cands: Act[]; ui: number;
  selWorlds: World[]; freshWorlds: World[];
  sel: number[][]; selN: number[]; alive: boolean[]; conf: { u: Val[]; b: Val[] }; phase: "select" | "confirm" | "done"; ci: number; wi: number; bi: number; skipped: boolean;
  r2: Rng; extended: number;
  cur: { key: string; s: S; w: World; k: number; b: number; salt: number } | null = null; pendU: Val | null = null; drill: boolean;
  constructor(st: Step, q: Quality, salt: number, drill: boolean = false) {
    this.st = st; this.q = q; this.salt = salt; this.Q = QUAL[q]; this.drill = drill;
    this.s = st.before.s;
    this.cands = st.decision ? candidateActions(this.s) : [];
    const uk = normKey(st.act);
    this.ui = this.cands.findIndex((a: Act) => normKey(a) === uk);
    if (this.cands.length > this.Q.cap) {
      const keep = this.cands.slice(0, this.Q.cap - 1); if (this.ui >= this.Q.cap - 1) { keep.push(this.cands[this.ui]); this.ui = keep.length - 1; } this.cands = keep;
    }
    if (st.decision && this.ui < 0) { this.cands = this.cands.concat([st.act]); this.ui = this.cands.length - 1; }
    const r1 = new Rng(hashStr(skey(this.s) + "#sel" + salt)); this.selWorlds = [];
    for (let i = 0; i < this.Q.mSel; i++) this.selWorlds.push(sampleWorld(this.s, r1));
    const r2 = new Rng(hashStr(skey(this.s) + "#conf" + salt)); this.freshWorlds = [];
    for (let i = 0; i < this.Q.m; i++) this.freshWorlds.push(sampleWorld(this.s, r2));
    this.r2 = r2; this.extended = 0;
    this.sel = this.cands.map(() => [0, 0, 0]); this.selN = this.cands.map(() => 0); this.alive = this.cands.map(() => true); this.conf = { u: [], b: [] };
    // nothing to compare: a single option, or the Talon Hunt attack itself (always right when available)
    this.skipped = !st.decision || this.cands.length < 2 || (st.act.k === "hunt" && !drill);
    this.phase = this.skipped ? "done" : "select"; this.ci = 0; this.wi = 0; this.bi = -1;
  }
  cloneW(w0: World, i: number, tag: string): World { return { deck: w0.deck.slice(), prizes: w0.prizes.slice(), rng: new Rng(hashStr(tag + i + "#" + this.salt)) }; }
  // do about budgetMs of work; resolves true when finished
  // one rollout (cached by position, action, deck order and settings, so replays and quality switches reuse work)
  roll(a: Act, w0: World, i: number, tag: string, salt: number, b: number): Val {
    const key = skey(this.s) + "|" + actKey(a) + "|" + tag + i + "|" + salt + "|" + b + (this.drill ? "|D" : "");
    const hit = ROLL_CACHE.get(key); if (hit) return hit;
    const w = this.cloneW(w0, i, tag);
    const f = objV(playOut(applyInWorld(this.s, a, w), w, b, salt, null), this.drill);
    if (ROLL_CACHE.size > 4000) ROLL_CACHE.clear();
    ROLL_CACHE.set(key, f); return f;
  }
  // the same rollout as roll(), but resumable: does at most one solver move per call and returns null until it is finished,
  // so the page can yield between moves (one whole rollout took up to 1.6 s on a desktop, several seconds on a phone)
  rollInc(a: Act, w0: World, i: number, tag: string, salt: number, b: number): Val | null {
    const key = skey(this.s) + "|" + actKey(a) + "|" + tag + i + "|" + salt + "|" + b + (this.drill ? "|D" : "");
    const hit = ROLL_CACHE.get(key); if (hit) return hit;
    if (!this.cur || this.cur.key !== key) { const w = this.cloneW(w0, i, tag); this.cur = { key, s: applyInWorld(this.s, a, w), w, k: 0, b, salt }; return null; }
    const c = this.cur;
    if (!c.s.done) { const r = new Solver([2, 1], [1], c.b, c.salt * 31 + c.k).bestAction(c.s); const x: Act = r.a ? r.a : { k: "end" }; c.s = applyInWorld(c.s, x, c.w); c.k++; return null; }
    if (c.s.first && c.s.turn === 1) { c.s = startTurn2(c.s, c.w); return null; }
    const f = objV(c.s, this.drill); this.cur = null;
    if (ROLL_CACHE.size > 4000) ROLL_CACHE.clear();
    ROLL_CACHE.set(key, f); return f;
  }
  async run(budgetMs: number): Promise<boolean> {
    const t0 = Date.now();
    while (this.phase !== "done") {
      if (Date.now() - t0 >= budgetMs) { await yieldNow(); return false; }
      if (this.phase === "select") {
        if (this.alive[this.ci]) {
          const f = this.rollInc(this.cands[this.ci], this.selWorlds[this.wi], this.wi, "sel", this.salt + this.wi, this.Q.bs);
          if (!f) continue;
          for (let j = 0; j < 3; j++) this.sel[this.ci][j] += f[j];
          this.selN[this.ci]++;
        }
        this.ci++;
        if (this.ci >= this.cands.length) {
          this.ci = 0; this.wi++;
          // racing: after a third of the deck orders, keep only the 3 best options (and yours) for the rest
          if (this.wi === Math.ceil(this.selWorlds.length / 3) && this.cands.length > 4) {
            const order = this.sel.map((v: number[], i: number) => i).sort((a: number, b: number) => this.sel[b][0] - this.sel[a][0]);
            this.alive = this.cands.map((_: Act, i: number) => order.indexOf(i) < 3 || i === this.ui);
          }
          if (this.wi >= this.selWorlds.length) {
            let bi = -1; let bv = -1e18;
            this.sel.forEach((v: number[], i: number) => { if (this.alive[i] && v[0] / this.selN[i] > bv) { bv = v[0] / this.selN[i]; bi = i; } });
            this.bi = bi; this.wi = 0; this.phase = bi === this.ui ? "done" : "confirm";
          }
        }
      } else if (this.phase === "confirm") {
        const i = this.wi;
        if (!this.pendU) { this.pendU = this.rollInc(this.cands[this.ui], this.freshWorlds[i], i, "conf", this.salt + 1000 + i, this.Q.b); if (!this.pendU) continue; }
        const fb = this.rollInc(this.cands[this.bi], this.freshWorlds[i], i, "conf", this.salt + 1000 + i, this.Q.b); if (!fb) continue;
        this.conf.u.push(this.pendU); this.conf.b.push(fb); this.pendU = null;
        this.wi++;
        if (this.wi >= this.freshWorlds.length) {
          // adaptive: a would-be Close call in the noisy 25-75% Talon Hunt band gets fresh deck orders, up to the Deep budget
          const cap = this.q === "quick" ? this.Q.m : QUAL.thorough.m;   // Quick: no adaptive extension (it made Quick as slow as Normal)
          if (this.freshWorlds.length < cap && this.noisyClose()) {
            const add = Math.min(cap - this.freshWorlds.length, Math.max(12, this.freshWorlds.length));
            for (let k = 0; k < add; k++) this.freshWorlds.push(sampleWorld(this.s, this.r2));
            this.extended += add;
          } else this.phase = "done";
        }
      }
      if (Date.now() - t0 >= budgetMs) { await yieldNow(); return this.phase === "done"; }
    }
    return true;
  }
  // paired Talon Hunt stats on the confirm samples so far
  confStat(j: number): PStat { return pairStat(this.conf.b.map((v: Val, i: number) => v[j] - this.conf.u[i][j])); }
  inBand(): boolean {
    const m = this.conf.u.length; if (!m) return false;
    let t = 0; for (let i = 0; i < m; i++) t += this.conf.u[i][1] + this.conf.b[i][1];
    const p = t / (2 * m);
    return p >= 0.25 && p <= 0.75;
  }
  noisyClose(): boolean {
    if (!this.inBand()) return false;
    const h = this.confStat(1), r = this.confStat(this.drill ? 2 : 3);
    const sigH = h.lo > 0 && h.d >= 0.08;
    return !sigH && h.lo <= 0 && !(r.lo > 0 && r.d >= 0.08) && (h.d > 0.005 || r.d >= 0.08);
  }
  progress(): number {
    if (this.phase === "done") return 1;
    const nc = Math.max(1, this.cands.length), half = Math.ceil(this.selWorlds.length / 3), keep = nc > 4 ? 4 : nc;
    const tot = half * nc + (this.selWorlds.length - half) * keep + 2 * this.freshWorlds.length;
    const doneSel = this.phase === "select" ? (this.wi <= half ? this.wi * nc + this.ci : half * nc + (this.wi - half) * keep) : tot - 2 * this.freshWorlds.length;
    const doneConf = this.phase === "confirm" ? 2 * this.wi : 0;
    return Math.min(0.999, (doneSel + doneConf) / Math.max(1, tot));
  }
  result(): Ana {
    if (this.skipped) {
      if (this.st.decision && this.cands.length >= 2 && this.st.act.k === "hunt") return { mark: "ok", loss: 0, userV: [0, 0, 0], bestV: [0, 0, 0], bestText: "", tag: "", note: "Talon Hunt: the attack that completes the goal, always right when it is available.", ranked: [], n: 0 };
      return { mark: "forced", loss: 0, userV: [0, 0, 0], bestV: [0, 0, 0], bestText: "", tag: "", note: "Only one option.", ranked: [], n: 0 };
    }
    const ns = this.selWorlds.length;
    const selAvg = this.sel.map((v: number[], i: number) => { const c = Math.max(1, this.selN[i]); return [v[0] / c, v[1] / c, v[2] / c] as Val; });
    const order = selAvg.map((v: Val, i: number) => i).filter((i: number) => this.selN[i] > 0).sort((a: number, b: number) => (this.alive[b] ? 1 : 0) - (this.alive[a] ? 1 : 0) || selAvg[b][0] - selAvg[a][0]);
    if (this.bi === this.ui) {
      const ranked = order.slice(0, 4).map((i: number) => ({ text: fmtAction(this.cands[i], this.s) + (i === this.ui ? " (yours)" : ""), v: selAvg[i] }));
      return { mark: "ok", loss: 0, userV: selAvg[this.ui], bestV: selAvg[this.ui], bestText: fmtAction(this.cands[this.ui], this.s), tag: "",
        note: "Good: your move was the best option (based on " + ns + " sampled deck orders).", ranked, n: ns };
    }
    const m = this.conf.u.length;
    const K = 4;
    const avg = (xs: Val[]): Val => { const t: number[] = []; for (let j = 0; j < K; j++) t.push(0); for (const v of xs) for (let j = 0; j < K; j++) t[j] += v[j]; return t.map((x: number) => x / m); };
    const uV = avg(this.conf.u), bV = avg(this.conf.b);
    const sj = this.drill ? 2 : 3;   // the Dusknoir-ready measure
    const h = this.confStat(1), setup = this.confStat(sj);
    const NM = this.drill ? ["next-turn plan", "Dusknoir ready for turn 2", "Energy for the next turn"] : ["Talon Hunt", "Talon Hunt and Dusknoir ready", "Dusknoir ready"];
    const loss = Math.max(0, bV[0] - uV[0]);
    const pU = pct(uV[1]), pB = pct(bV[1]), rU = pct(uV[sj]), rB = pct(bV[sj]);
    const sigH = h.lo > 0 && h.d >= 0.08 && pB !== pU;
    const sigR = setup.lo > 0 && setup.d >= 0.08;
    let mark: string;
    // Mistake: a clear (95%), at least 8-point paired gap in the goal; with Talon Hunt out of reach, a clear gap of 25+ points in Dusknoir set-up (without losing Talon Hunt chance) also counts
    if (sigH) mark = "mistake";
    else if (!this.drill && sigR && setup.d >= 0.25 && h.d > -0.04) mark = "mistake";
    else if (h.d > 0.005 || sigR || setup.d >= 0.08) mark = "close";
    else mark = "ok";
    // noisy band (25-75% Talon Hunt): a Close call needs a significant paired gap after the extra deck orders; otherwise OK, small difference
    const bigGap = h.d >= 0.08 || setup.d >= 0.08;   // 8+ point gap: not "small", even if the range includes 0
    const smallDiff = mark === "close" && this.inBand() && !(h.lo > 0) && !sigR && !bigGap;
    const unproven = mark === "close" && this.inBand() && !(h.lo > 0) && !sigR && bigGap;
    if (smallDiff) mark = "ok";
    const drv: PStat = (sigH || h.d > 0.005 || !(setup.d > 0)) ? h : setup;   // the measure behind this mark
    const drvName = drv === h ? NM[0] : NM[drv === setup && this.drill ? 1 : 2];
    const tagPre = tagFor(this.st, this.cands[this.bi]);
    const cardPre = cardFor(tagPre, this.s.first ? "first" : "second");
    let tag = mark === "ok" ? "" : tagPre;   // re-checked after the note is built: only rules about the recommended move
    // the tip must agree with the recommendation: never show a "do X first" rule tip when the recommended move is something else
    const tagFam: { [t: string]: string[] } = { errand_t1: ["errand"], ultra_t1: ["ultra"], dusk_t1: ["dusk"], poffin_t1: ["poffin"], meowth_t1: ["bench"], latias_t1: ["bench"], dive_t1: ["dive"], neo_t1: ["attach"] };
    const bAct = this.cands[this.bi];
    if (tagFam[tag] && tagFam[tag].indexOf(bAct.k) < 0) tag = "sequencing";
    if (tag === "meowth_t1" && bAct.p !== MEOWTH) tag = "sequencing";
    if (tag === "latias_t1" && bAct.p !== LATIAS) tag = "sequencing";
    if (tag === "neo_t1" && bAct.e !== NEO) tag = "sequencing";
    if (tag === "duskull_end" && !(bAct.k === "bench" && bAct.p === DUSKULL)) tag = "sequencing";
    if (tag && !ruleAboutMove(tag, fmtAction(this.cands[this.bi], this.s))) tag = "sequencing";
    const bt = fmtAction(this.cands[this.bi], this.s);
    const pts = (x: number): string => fmtPts(x, 0);
    let note: string;
    if (mark === "ok") note = smallDiff ? "OK: small difference. " + bt + " scored slightly higher, but after " + m + " fresh deck orders the gap is within noise (Talon Hunt " + pB + " vs " + pU + " with your play)." : (this.drill ? "Fine: this pick leaves the same next-turn setup as the best option (Energy for the next attack and the Dusknoir line)." : "Fine: no clear difference from the best option on fresh samples.");
    else {
      const head = mark === "close" ? "Close call: " : "Better: ";
      let cmp = this.drill ? "next-turn plan score " + pB + " vs " + pU + " with your play" : "chance of Talon Hunt " + pB + " vs " + pU + " with your play";
      if (pB === pU) cmp = (this.drill ? "same next-turn plan score" : "same Talon Hunt chance") + (rB !== rU ? ", but " + NM[this.drill ? 1 : 2] + " " + rB + " vs " + rU + " with your play" : "");
      else if (rB !== rU) cmp += "; " + NM[this.drill ? 1 : 2] + " " + rB + " vs " + rU;
      const paired = " Paired difference in " + drvName + ": " + rangeTxt("", drv).replace(/^ /, "") + ".";
      const why = mark === "close" ? (unproven ? " Looks better but not proven on this hand (95% range " + fmtPts(drv.lo) + " to " + fmtPts(drv.hi) + " points in " + drvName + " includes 0)." : " The gap is under 8 points or not certain enough to count as a mistake.") : "";
      note = head + bt + "." + why + " " + (this.drill ? (this.st.act.k === "hunt" ? "Talon Hunt ends your turn, so any setup you can still do (benching, searching, attaching Energy) has to come before the attack. " : "") + "The drill scores what your pick sets up for next turn: an Energy to attach, and the Dusknoir line (Duskull in play with Rare Candy and Dusknoir in hand)." : ruleTip(tag, this.s.first ? "first" : "second"));
    }
    // never contradict a solid/likely Learn rule: if your move follows one and the recommendation is the other side,
    // only a significant paired gap on this hand may make it a Mistake, and then the note explains the exception.
    const rel = ruleRelation(this.s, this.st.act, this.cands[this.bi]);
    // Poffin vs Run Errand: measured too close to call (932 paired hands going second, and going first too), so no note may recommend either order
    if (rel && rel.tag === "poffin_after_errand" && mark !== "ok") {
      mark = "ok"; tag = "";
      note = "OK: Buddy-Buddy Poffin and Run Errand in either order. Our paired tests found no clear winner (932 hands going second), so this is your call on this hand.";
    }
    // Poffin taking 1 vs 2 Duskull: realized paired tests (320 hands each order) found no clear winner, so this is never marked
    if (mark !== "ok" && this.s.pend && this.s.pend.kind === "poffin" && this.ui >= 0) {
      const nu = (this.cands[this.ui].ch || []).length, nb = (this.cands[this.bi].ch || []).length;
      if (nu >= 1 && nb >= 1 && nu !== nb) { mark = "ok"; tag = ""; note = "OK: taking 1 or 2 Duskull with Buddy-Buddy Poffin tested about even (640 paired hands), so either is fine here."; }
    }
    if (rel && rel.uSide === "pref" && mark !== "ok") {
      const rc = cardFor(rel.tag, this.s.first ? "first" : "second");
      if (rc && (rc.badge === "solid" || rc.badge === "likely")) {
        // drop any rule tip written for the recommended move: it would contradict the rule this step follows
        const oldC = cardFor(tag, this.s.first ? "first" : "second");
        if (oldC && oldC.plain) note = note.split(" " + oldC.plain).join("");
        tag = rel.tag;
        const ruleTxt = "Learn rule \u201c" + rc.title + "\u201d (" + rc.badge + ", " + rc.n + " hands)";
        if (mark === "mistake" && sigH) {
          note += " Exception on this hand: your move follows the " + ruleTxt + ", but on this specific hand the paired test found a clear gap for " + bt + " (" + rel.otherName + "). Rules are averages over many hands; this hand differs.";
        } else {
          mark = "ok";
          note = "OK, follows the " + ruleTxt + ": your move is " + rel.prefName + ". The solver's alternative " + bt + " is not clearly better on this hand (paired difference " + pts(drv.d) + " points, 95% range " + pts(drv.lo) + " to " + pts(drv.hi) + ").";
        }
      }
    } else if (rel && rel.bSide === "pref" && tag === "sequencing") {
      const rc = cardFor(rel.tag, this.s.first ? "first" : "second");
      if (rc && (rc.badge === "solid" || rc.badge === "likely")) tag = rel.tag;
    }
    const ordS: Order = this.s.first ? "first" : "second";
    if (tag && !ruleAboutMove(tag, bt)) tag = "sequencing";   // never cite a rule about a different move than the recommended one
    for (const c of LEARN) if (c.order === ordS && c.badge === "close" && c.plain && note.indexOf(c.plain) >= 0) note = note.split(" " + c.plain).join("").split(c.plain).join("");
    const ranked = order.slice(0, 4).map((i: number) => ({ text: fmtAction(this.cands[i], this.s) + (i === this.ui ? " (yours)" : ""), v: selAvg[i] }));
    let sure = "";
    if (m > 0 && this.bi !== this.ui && mark !== "ok") {
      const lines: string[] = [rangeTxt(NM[0], h)];
      if (Math.abs(setup.d) >= 0.005 || mark === "close") lines.push(rangeTxt(NM[this.drill ? 1 : 2], setup));
      const trade = h.d < -0.005 ? " The best option is worse on " + NM[0] + " here but better on " + NM[this.drill ? 1 : 2] + ", which is why this is only a Close call." : "";
      sure = "Best option minus yours, in points per 100 hands like this one: " + lines.join("; ") + "." + trade + " Based on " + m + " fresh deck orders (the best option was picked on " + ns + " others).";
    }
    // points given up: the larger of the gap in the goal and half the gap in Dusknoir set-up (not in the drill, whose goal already includes it)
    const gapH = Math.max(0, bV[1] - uV[1]); const gapS = this.drill ? 0 : 0.5 * Math.max(0, bV[3] - uV[3]);
    const rawPen = Math.round(100 * Math.max(gapH, gapS));
    const pen = mark === "mistake" ? Math.min(40, rawPen) : mark === "close" ? Math.min(10, rawPen) : 0;
    return { mark, loss, userV: uV, bestV: bV, bestText: bt, tag: choiceOnly(this.s, this.st.act, this.cands[this.bi]) ? "" : tag, note, ranked, n: m, sure, pen, hs: h, ss: setup, sigH, sigS: sigR, drill: this.drill, uAct: this.st.act, bAct: this.cands[this.bi], pendKind: this.s.pend ? this.s.pend.kind : "", userText: this.st.text };
  }
}
type Order = "second" | "first";
const ORDERS: { value: Order; label: string }[] = [{ value: "second", label: "2nd (going second)" }, { value: "first", label: "1st (going first)" }];
interface Rec { date: string; mode: string; score: number; tags: string[]; order?: Order }
type Phase = "idle" | "setup" | "play" | "done";
interface Rec2 extends Rec { id?: string }
// id of a finished hand: its seed plus the number of moves played (a retry that ends differently is a different record)
const handId = (g: { seed: number; steps: unknown[] }): string => g.seed + ":" + g.steps.length;
// record a finished hand at most once: not if this id was already recorded (saved across reloads), and not if history already holds it
function recordHand(hist: Rec[], rec: Rec, id: string, recordedId: string | null): { hist: Rec[]; added: boolean } {
  if (recordedId === id) return { hist, added: false };
  if (hist.some((h: Rec) => (h as Rec2).id === id)) return { hist, added: false };
  return { hist: hist.concat([{ ...rec, id } as Rec]), added: true };
}
interface UiState { mode?: Mode; pick?: number[]; ultraOpen?: boolean; ultraSel?: number[]; recordedId?: string | null }
interface SavedState { v?: number; hist: Rec[]; order?: Order; quality?: Quality; game?: Game; mode?: Mode; pick?: number[]; ultraOpen?: boolean; ultraSel?: number[]; recordedId?: string | null }
const MODES_ALL: string[] = ["random", "nokanga", "noenergy", "nosup", "thin", "hunt"];
// the drill-mode tab, the picker's current selection and the Ultra Ball discard prompt, restored from the saved state
function restoreUi(o: UiState, g: Game | null): { mode: Mode | null; pick: number[]; ultraOpen: boolean; ultraSel: number[] } {
  const ints = (a: unknown): number[] => Array.isArray(a) ? (a as unknown[]).filter((x: unknown) => typeof x === "number" && Number.isInteger(x) && (x as number) >= 0) as number[] : [];
  let mode: Mode | null = typeof o.mode === "string" && MODES_ALL.indexOf(o.mode) >= 0 ? o.mode : null;
  if (!mode && g && g.phase !== "idle" && typeof g.mode === "string" && MODES_ALL.indexOf(g.mode) >= 0) mode = g.mode;   // saves from before the mode was stored: the hand remembers its drill
  const playing = !!g && g.phase === "play" && !!g.s;
  const pend = playing ? (g as Game).s!.pend : null;
  const pick = pend && (pend.kind === "hunt" || pend.kind === "hilda" || pend.kind === "dawn") ? ints(o.pick).filter((x: number) => x < N) : [];
  const ultraOpen = playing && !pend && o.ultraOpen === true && (g as Game).s!.hand[ULTRA] > 0;
  const ultraSel = ultraOpen ? ints(o.ultraSel).slice(0, 2) : [];
  return { mode, pick, ultraOpen, ultraSel };
}
// Undo target. A search is one unit: if the last step answered a search (a "choose" step, e.g. "Ultra Ball finds nothing"), go back to before
// the card that started it; if a search prompt is open, the last step started it, so undo that card. The Ultra Ball discard prompt is open
// before the card is played, so while it is open Undo only undoes the previous move.
function undoIndex(steps: { act: Act; before: Snap }[], pendOpen: boolean): number {
  let i = steps.length - 1;
  if (i < 0) return 0;
  const isChoose = (k: number): boolean => steps[k].act.k === "choose" || !!steps[k].before.s.pend;
  if (!pendOpen && steps[i].act.k === "choose") { while (i > 0 && isChoose(i)) i--; return i; }
  while (i > 0 && steps[i].before.s.pend) i--;
  return i;
}
interface Game { phase: Phase; mode: Mode; first: boolean; seed: number; hand7: number[]; mull: number; mullHands: number[][]; drew: number; s: S | null; w: World | null; steps: Step[] }
const snap = (s: S, w: World): Snap => ({ s: copyS(s), deck: w.deck.slice(), prizes: w.prizes.slice(), rs: w.rng.s });
const unsnapW = (p: Snap): World => { const r = new Rng(1); r.s = p.rs; return { deck: p.deck.slice(), prizes: p.prizes.slice(), rng: r }; };
// A World holds a Rng object. The saved game goes through JSON, which turns that Rng into a bare {s} with no methods, so a hand
// restored after a reload (the phone browser reloads the tab) could not shuffle: the search threw "w.rng.shuffle is not a function"
// halfway through taking its cards, and every retry then failed with "take: world" (the cards were already gone from the hidden deck
// but still counted in s.K). reviveWorld rebuilds the Rng; cloneWorld lets a move run on a copy so a throw can never half-update the deck.
function reviveWorld(w: unknown): World | null {
  const x = w as { deck?: unknown; prizes?: unknown; rng?: { s?: unknown } } | null;
  if (!x || !Array.isArray(x.deck) || !Array.isArray(x.prizes) || !x.rng || typeof x.rng.s !== "number") return null;
  if (x.prizes.length !== N || x.deck.some((c: unknown) => typeof c !== "number" || c < 0 || c >= N || c !== Math.floor(c))) return null;
  const r = new Rng(1); r.s = x.rng.s >>> 0;
  return { deck: (x.deck as number[]).slice(), prizes: (x.prizes as number[]).slice(), rng: r };
}
const cloneWorld = (w: World): World => { const r = new Rng(1); r.s = w.rng.s; return { deck: w.deck.slice(), prizes: w.prizes.slice(), rng: r }; };
// does what the player knows (s.K / s.U) agree with the real hidden deck and prizes (w)?
function worldMatches(s: S, w: World): boolean {
  const dc = countsOf(w.deck);
  for (let i = 0; i < N; i++) {
    if (!(s.K[i] >= 0) || !(s.U[i] >= 0) || s.K[i] > dc[i]) return false;
    if (s.rev ? s.K[i] !== dc[i] : s.K[i] + s.U[i] !== dc[i] + w.prizes[i]) return false;
  }
  return true;
}
// a saved hand is only resumed when it is complete and consistent; otherwise it is dropped (the player just deals a new hand)
function restoreGame(g: Game): Game | null {
  const w = reviveWorld(g.w); if (!w) return null;
  const ok = (a: unknown): boolean => Array.isArray(a) && a.length === N && (a as unknown[]).every((v: unknown) => typeof v === "number" && v >= 0);
  if (g.phase === "setup") return g.s === null && ok(g.hand7) && Array.isArray(g.steps) ? { ...g, w } : null;
  if (g.phase !== "play" && g.phase !== "done") return null;
  const s = g.s; if (!s || !Array.isArray(g.steps) || !ok(s.hand) || !ok(s.K) || !ok(s.U) || !ok(s.disc)) return null;
  if (g.phase === "play" && !worldMatches(s, w)) return null;
  return { ...g, w };
}
const normKey = (a: Act): string => {
  if ((a.k === "end" || a.k === "hunt" || a.k === "lillie" || a.k === "judge") && (!a.lz || a.lz.length === 0)) return a.k;
  if (a.k === "choose") return "choose:" + normCh(a.ch as number[]);
  return actKey(a);
};
const pct = (x: number): string => Math.round(100 * x) + "%";

interface Card { tag: string; order: Order; title: string; plain: string; vs: string; dH: number; lo: number; hi: number; dR: number; n: number; badge: string; reason: string; example: string; exceptions: string }
const LEARN_ASOF = "As of Dec 10, 2:05 PM PT (two Run Errand before Duskull rules added from tests of 320 and 299 hands, and one Watchtower rule (Jamming Tower before Meowth ex) from 320 hands). Final: going-second rules have 300 hands each (Poffin and Run Errand order: 932 hands) and going-first rules have 73 to 300 hands each; the hand count is on every card, and rules with few hands stay \"too close to call\". Run Errand before searching was re-tested on choice searches only (Ultra Ball, Dusk Ball, Hilda, Dawn), without Poffin.";
const LEARN: Card[] = [
  { tag: "dive_before_lillie", order: "second", title: "Excited Dive before Lillie's", plain: "Bench Talonflame ex with Excited Dive before you play Lillie's Determination.", vs: "Lillie's first (Talonflame shuffled back)", dH: 20.0, lo: 12.7, hi: 27.3, dR: 15.0, n: 300, badge: "solid", reason: "Lillie's shuffles your whole hand into your deck, Talonflame ex included. Excited Dive (needs Mega Kangaskhan ex in play) puts Talonflame ex onto your Bench first, so it stays.", example: "Sim hand #48: Active Kangaskhan; other cards seen on turn 1: Talonflame, Latias, Lillie, Hilda, Poffin, Switch, Jamming. Played this rule's way: Talon Hunt and Dusknoir. Played the other way (same deck order): no Talon Hunt.", exceptions: "In 13% of the 300 hands only the other way got the Talon Hunt (this way got it alone in 33%; same result otherwise). Without an Energy in the first 8 cards the gain shrank to +7 points (174 hands)." },
  { tag: "meowth_before_supporter", order: "second", title: "Meowth ex before your Supporter", plain: "If Meowth ex is in your hand, bench it before you play a Supporter.", vs: "Supporter first, Meowth later", dH: 15.3, lo: 8.7, hi: 22.0, dR: 16.7, n: 300, badge: "solid", reason: "Last-Ditch Catch only triggers when you play Meowth ex from your hand onto your Bench, and it searches your deck for any Supporter. You get one Supporter per turn, so bench Meowth first: you then pick the Supporter this hand needs (often Hilda) instead of the one you happened to draw. Bench it after your Supporter and the card it finds can't be played this turn.", example: "Sim hand #13: Active Duskull; other cards seen on turn 1: Meowth, Fez, Hilda, Boss, UltraBall, Stretcher, Ignition. Played this rule's way: Talon Hunt and Dusknoir. Played the other way (same deck order): no Talon Hunt.", exceptions: "In 11% of the 300 hands only the other way got the Talon Hunt (this way got it alone in 26%; same result otherwise)." },
  { tag: "latias_over_switch", order: "second", title: "Latias retreat instead of Switch", plain: "With Latias ex in play, retreat for free instead of using Switch.", vs: "use Switch", dH: 15.0, lo: 9.8, hi: 20.2, dR: 13.0, n: 300, badge: "solid", reason: "Latias ex's Skyliner gives your Basic Pokémon no Retreat Cost, so Kangaskhan retreats for free. You keep Switch for a later turn or as a second move this turn (you may retreat only once per turn).", example: "Sim hand #59: Active Kangaskhan; other cards seen on turn 1: Talonflame, Latias, UltraBall, RedCard, Switch, Ignition, NeoUpper. Played this rule's way: Talon Hunt and Dusknoir. Played the other way (same deck order): no Talon Hunt.", exceptions: "In 4% of the 300 hands only the other way got the Talon Hunt (this way got it alone in 19%; same result otherwise)." },
  { tag: "errand_before_lillie", order: "second", title: "Run Errand before Lillie's", plain: "With Kangaskhan Active, use Run Errand before Lillie's Determination.", vs: "Lillie's first", dH: 12.0, lo: 4.5, hi: 19.5, dR: 11.3, n: 300, badge: "solid", reason: "Run Errand draws 2 cards. Drawn first, they can change your plan before you commit your one Supporter: an Item can be played, or the 2 cards may reveal that Hilda (or Meowth ex) is the better play. Lillie's then shuffles whatever is left back and still draws 8.", example: "Sim hand #6: Active Kangaskhan; other cards seen on turn 1: Dusclops, Lillie, BlackBelt, DuskBall, UltraBall, Poffin, Ignition. Played this rule's way: Talon Hunt and Dusknoir. Played the other way (same deck order): no Talon Hunt.", exceptions: "In 17% of the 300 hands only the other way got the Talon Hunt (this way got it alone in 29%; same result otherwise). With Talonflame ex in the first 8 cards the gain shrank to +2 points (93 hands)." },
  { tag: "dawn_over_lillie", order: "second", title: "Dawn vs Lillie's", plain: "With both in hand, play Dawn rather than Lillie's Determination.", vs: "Lillie's Determination", dH: 10.7, lo: 3.7, hi: 17.6, dR: 3.0, n: 300, badge: "solid", reason: "Dawn guarantees three Pokémon (for example Kangaskhan, Dusclops, Talonflame ex) but no Energy; Lillie's draws 8 random cards that may include Energy.", example: "Sim hand #118: Active Kangaskhan; other cards seen on turn 1: Duskull, Lillie, Judge, Dawn, Poffin, RedCard, NeoUpper. Played this rule's way: Talon Hunt and Dusknoir. Played the other way (same deck order): no Talon Hunt.", exceptions: "In 14% of the 300 hands only the other way got the Talon Hunt (this way got it alone in 25%; same result otherwise). Without an Energy in the first 8 cards the gain shrank to -10 points (164 hands)." },
  { tag: "hilda_over_lillie", order: "second", title: "Hilda over Lillie's Determination", plain: "With both in hand, play Hilda, not Lillie's Determination.", vs: "Lillie's Determination", dH: 10.0, lo: 3.8, hi: 16.2, dR: 3.3, n: 300, badge: "solid", reason: "Hilda searches your deck for an Evolution Pokémon and an Energy card: that is Talonflame ex plus Ignition Energy (Ignition gives [C][C][C] on an Evolution Pokémon, more than Talon Hunt's [C][C]). Lillie's shuffles your hand into the deck and draws 8 random cards, which can miss either piece.", example: "Sim hand #50: Active Latias; other cards seen on turn 1: Kangaskhan, Talonflame, Lillie, Hilda, Boss, BlackBelt, DuskBall. Played this rule's way: Talon Hunt. Played the other way (same deck order): no Talon Hunt.", exceptions: "In 10% of the 300 hands only the other way got the Talon Hunt (this way got it alone in 20%; same result otherwise). Without Mega Kangaskhan ex in the first 8 cards the gain shrank to -3 points (161 hands)." },
  { tag: "errand_before_search", order: "second", title: "Run Errand before searching", plain: "Use Run Errand before Ultra Ball, Dusk Ball, Hilda or Dawn (choice searches: drawing first shows you what's missing and what to discard).", vs: "search first, Run Errand after", dH: 7.3, lo: 1.3, hi: 13.4, dR: 8.0, n: 300, badge: "solid", reason: "Draw first, search second: the 2 cards may already be what you were about to search for, and then the search can fetch the next missing piece instead.", example: "Sim hand #7: Active Kangaskhan; other cards seen on turn 1: Kangaskhan, Boss x2, UltraBall, RareCandy, RedCard, Jamming. Played this rule's way: Talon Hunt. Played the other way (same deck order): no Talon Hunt.", exceptions: "In 11% of the 300 hands only the other way got the Talon Hunt (this way got it alone in 18%; same result otherwise). With Duskull in the first 8 cards the gain shrank to +0 points (113 hands)." },
  { tag: "balls_before_lillie", order: "second", title: "Balls before Lillie's", plain: "Play your Balls (Ultra Ball, Dusk Ball, Poffin) before Lillie's Determination.", vs: "Lillie's first, Balls after", dH: 7.0, lo: 0.2, hi: 13.8, dR: 7.0, n: 300, badge: "solid", reason: "Items played first get used before Lillie's shuffles your hand away, but Balls kept until after Lillie's can search for what the new 8 cards still lack.", example: "Sim hand #32: Active Kangaskhan; other cards seen on turn 1: Duskull, Meowth, Lillie, BlackBelt, Poffin, RedCard, NeoUpper. Played this rule's way: Talon Hunt and Dusknoir. Played the other way (same deck order): no Talon Hunt.", exceptions: "In 15% of the 300 hands only the other way got the Talon Hunt (this way got it alone in 22%; same result otherwise). Without an Energy in the first 8 cards the gain shrank to -2 points (154 hands)." },
  { tag: "duskull_before_lillie", order: "second", title: "Duskull before Lillie's", plain: "Keep Duskull in hand into Lillie's Determination.", vs: "bench Duskull first", dH: 3.7, lo: -2.1, hi: 9.5, dR: 0.3, n: 300, badge: "likely", reason: "Lillie's Determination shuffles your whole hand into your deck, so a Duskull kept in hand goes back into the deck, where Lillie's own draw, Poffin or Ultra Ball can find it again; a benched Duskull is safe but uses a Bench space. The test found a small edge for keeping it, but the card text does not clearly explain why, so treat it as a light preference, not a firm rule.", example: "Sim hand #16: Active Kangaskhan; other cards seen on turn 1: Duskull, Dusclops x2, Kangaskhan, Lillie, Hilda, Jamming. Played this rule's way: Talon Hunt and Dusknoir. Played the other way (same deck order): no Talon Hunt.", exceptions: "In 11% of the 300 hands only the other way got the Talon Hunt (this way got it alone in 15%; same result otherwise). With Talonflame ex in the first 8 cards the gain shrank to -5 points (84 hands)." },
  { tag: "jamming_before_meowth", order: "second", title: "Against Team Rocket's Watchtower: Jamming Tower before Meowth ex", plain: "If your opponent has Team Rocket's Watchtower in play and you hold Jamming Tower, play Jamming Tower before benching Meowth ex.", vs: "bench Meowth ex first", dH: 20.6, lo: 14.1, hi: 27.1, dR: 22.2, n: 320, badge: "solid", reason: "Team Rocket's Watchtower says [C] Pokémon in play have no Abilities, so Meowth ex's Last-Ditch Catch (and Run Errand) can't be used while it is in play. Jamming Tower is a different Stadium, so playing it puts Watchtower in the discard pile (normal Stadium rule) and turns those Abilities back on. Card texts checked on Limitless, Dec 10, 2026. Excited Dive still works under Watchtower, because Talonflame ex uses it from your hand, not in play.", example: "", exceptions: "In 9% of the 320 hands only the other way got the Talon Hunt (this way got it alone in 30%; same result otherwise). Going first this can't be tested: the opponent has no Stadium in play on your turn 1. Tested Dec 10, 2026." },
  { tag: "duskull_after_errand", order: "second", title: "Run Errand before benching Duskull", plain: "With Kangaskhan Active and Duskull in hand, use Run Errand first, then bench Duskull.", vs: "bench Duskull first", dH: 13.8, lo: 8.3, hi: 19.2, dR: 15.6, n: 320, badge: "solid", reason: "Benching Duskull gains nothing by going first, while the 2 cards from Run Errand can change which Pokémon you want on the Bench (Bench space is limited to 5) or what you search for. Matches a tip from expert sources (see the research notes).", example: "", exceptions: "In 7% of the 320 hands only the other way got the Talon Hunt (this way got it alone in 20%; same result otherwise). Tested overnight Dec 10, 2026." },
  { tag: "ultra_before_supporter", order: "second", title: "Ultra Ball before your Supporter", plain: "No clear winner (slight edge measured for: play Ultra Ball before your Supporter).", vs: "Supporter first", dH: 2.7, lo: -3.2, hi: 8.5, dR: 3.3, n: 300, badge: "close", reason: "Ultra Ball finds the missing Pokémon first; then you choose the Supporter that fixes what is still missing.", example: "", exceptions: "The difference is within noise: treat it as a judgment call, not a rule." },
  { tag: "poffin_after_errand", order: "second", title: "Poffin and Run Errand order", plain: "No clear winner (slight edge measured for: play Buddy-Buddy Poffin before Run Errand).", vs: "Run Errand first", dH: 1.5, lo: -2.2, hi: 5.2, dR: 1.8, n: 932, badge: "close", reason: "Poffin searches your deck for up to 2 Basic Pokémon with 70 HP or less and then shuffles. It doesn't depend on what you draw, and it thins Basics out of the deck, so Run Errand's 2 draws could hit Supporters, Talonflame ex or Energy slightly more often. Measured on 932 hands the effect is small and within noise, so either order is fine.", example: "", exceptions: "The difference is within noise: treat it as a judgment call, not a rule." },
  { tag: "ignition_over_neo", order: "second", title: "Ignition vs Neo Upper on Talonflame ex", plain: "No clear winner (slight edge measured for: power Talonflame ex with Neo Upper Energy).", vs: "Ignition", dH: 0.3, lo: -4.1, hi: 4.7, dR: 1.7, n: 300, badge: "close", reason: "Both pay Talon Hunt's [C][C] on Talonflame ex: Ignition gives [C][C][C] on an Evolution Pokémon, Neo Upper gives 2 Energy on a Stage 2. Ignition is discarded at the end of your turn; Neo Upper stays attached.", example: "", exceptions: "The difference is within noise: treat it as a judgment call, not a rule." },
  { tag: "dusk_after_errand", order: "second", title: "Run Errand before Dusk Ball", plain: "No clear winner (slight edge measured for: use Run Errand before Dusk Ball).", vs: "Dusk Ball first", dH: 0.0, lo: -6.1, hi: 6.1, dR: 3.7, n: 300, badge: "close", reason: "Dusk Ball only looks at the bottom 7 cards of your deck. Drawing first costs nothing and may give you the Pokémon you wanted, so Dusk Ball can take something else from the bottom.", example: "", exceptions: "The difference is within noise: treat it as a judgment call, not a rule." },
  { tag: "dawn_over_hilda", order: "second", title: "Hilda vs Dawn", plain: "No clear winner (slight edge measured for: with both in hand, play Dawn rather than Hilda).", vs: "Hilda", dH: 0.0, lo: -6.9, hi: 6.9, dR: 3.7, n: 300, badge: "close", reason: "Hilda gets an Evolution Pokémon plus an Energy (Talonflame ex + Ignition). Dawn gets a Basic, a Stage 1 and a Stage 2 Pokémon (for example Kangaskhan + Dusclops + Talonflame ex) but no Energy.", example: "", exceptions: "The difference is within noise: treat it as a judgment call, not a rule." },
  { tag: "dusk_t1", order: "first", title: "Turn 1: Dusk Ball now or later", plain: "Going first, use Dusk Ball on turn 1.", vs: "save it", dH: 10.3, lo: 4.1, hi: 16.5, dR: 10.0, n: 300, badge: "solid", reason: "Dusk Ball sees only the bottom 7 cards. Used on turn 1 it starts your board; saved, it can look for what turn 2 still needs.", example: "Sim hand #6: Active Kangaskhan; other cards seen on turn 1: Dusclops, Lillie, BlackBelt, DuskBall, UltraBall, Poffin, Ignition. Played this rule's way: turn-2 Talon Hunt and Dusknoir. Played the other way (same deck order): no Talon Hunt.", exceptions: "In 10% of the 300 hands only the other way got the turn-2 Talon Hunt (this way got it alone in 21%; same result otherwise). With an Energy in the first 8 cards the gain shrank to +4 points (131 hands)." },
  { tag: "dive_t1", order: "first", title: "Turn 1: Excited Dive", plain: "Going first, Excited Dive Talonflame ex onto the Bench on turn 1.", vs: "keep it in hand", dH: 3.6, lo: -2.4, hi: 9.5, dR: 3.6, n: 280, badge: "likely", reason: "A benched Talonflame ex can take Neo Upper on turn 1 (it stays; Ignition would be discarded at the end of the turn) and is ready to move up on turn 2.", example: "Sim hand #1454: Active Kangaskhan; other cards seen on turn 1: Duskull, Dusclops, Dusknoir, Talonflame, Lillie, BlackBelt, NeoUpper. Played this rule's way: turn-2 Talon Hunt and Dusknoir. Played the other way (same deck order): no Talon Hunt.", exceptions: "In 11% of the 280 hands only the other way got the turn-2 Talon Hunt (this way got it alone in 15%; same result otherwise). With Hilda in the first 8 cards the gain shrank to -2 points (92 hands)." },
  { tag: "errand_t1", order: "first", title: "Turn 1: use Run Errand", plain: "Going first, use Run Errand on turn 1.", vs: "skip it", dH: 3.0, lo: -2.8, hi: 8.8, dR: 7.7, n: 300, badge: "likely", reason: "Run Errand draws 2 and works once per turn, so using it on turn 1 doesn't stop you using it again on turn 2: more cards, nothing lost.", example: "Sim hand #15: Active Kangaskhan; other cards seen on turn 1: Dusclops, Kangaskhan, Latias, Boss, Judge, DuskBall, RareCandy. Played this rule's way: turn-2 Talon Hunt and Dusknoir. Played the other way (same deck order): no Talon Hunt.", exceptions: "In 12% of the 300 hands only the other way got the turn-2 Talon Hunt (this way got it alone in 15%; same result otherwise)." },
  { tag: "duskull_after_errand_t1", order: "first", title: "Turn 1: Run Errand before benching Duskull", plain: "Going first with Kangaskhan Active and Duskull in hand, use Run Errand first, then bench Duskull.", vs: "bench Duskull first", dH: 8.0, lo: 2.2, hi: 13.8, dR: 8.0, n: 299, badge: "solid", reason: "Same idea as going second: the 2 cards from Run Errand can change your Bench and search plan, and benching Duskull earlier gains nothing.", example: "", exceptions: "In 9% of the 299 hands only the other way got the turn-2 Talon Hunt (this way got it alone in 17%; same result otherwise). Tested overnight Dec 10, 2026." },
  { tag: "poffin_t1", order: "first", title: "Turn 1: Poffin now or later", plain: "No clear winner (slight edge measured for: going first, play Buddy-Buddy Poffin on turn 1).", vs: "save it", dH: 3.0, lo: -3.1, hi: 9.1, dR: 3.3, n: 300, badge: "close", reason: "Rare Candy can't be used on a Basic put into play this turn. Duskull benched by Poffin on turn 1 can become Dusknoir with Rare Candy on turn 2; Duskull benched on turn 2 can't.", example: "", exceptions: "The difference is within noise: treat it as a judgment call, not a rule." },
  { tag: "ultra_t1", order: "first", title: "Turn 1: Ultra Ball now or later", plain: "No clear winner (slight edge measured for: going first, save Ultra Ball for turn 2).", vs: "use it", dH: 2.7, lo: -3.3, hi: 8.6, dR: 0.3, n: 300, badge: "close", reason: "On turn 1 Ultra Ball can put a Pokémon into play early (Duskull must be in play since turn 1 for a turn-2 Rare Candy; Talonflame ex on the Bench can take Neo Upper). Saved, it can fetch exactly what turn 2's draw is missing.", example: "", exceptions: "The difference is within noise: treat it as a judgment call, not a rule." },
  { tag: "meowth_t1", order: "first", title: "Turn 1: Meowth ex now or later", plain: "No clear winner (slight edge measured for: going first, keep Meowth ex in hand for turn 2).", vs: "bench it on turn 1", dH: 2.7, lo: -3.3, hi: 8.6, dR: 2.3, n: 300, badge: "close", reason: "You can't play a Supporter on turn 1 going first. Benching Meowth on turn 1 still fetches a Supporter for turn 2, but on turn 2 Meowth could fetch the right Supporter after you see your draw.", example: "", exceptions: "The difference is within noise: treat it as a judgment call, not a rule." },
  { tag: "neo_t1", order: "first", title: "Turn 1: Neo Upper on Talonflame ex", plain: "No clear winner (slight edge measured for: going first, keep Neo Upper in hand).", vs: "attach it on turn 1", dH: 1.6, lo: -2.4, hi: 5.5, dR: 1.6, n: 193, badge: "close", reason: "Neo Upper stays attached (Ignition is discarded at the end of your turn) and gives 2 Energy on a Stage 2, which pays Talon Hunt on turn 2 and leaves your turn-2 attachment free.", example: "", exceptions: "The difference is within noise: treat it as a judgment call, not a rule." },
  { tag: "two_duskull_t1", order: "first", title: "Turn 1: one or two Duskull", plain: "No clear winner (slight edge measured for: going first, bench 2 Duskull on turn 1).", vs: "bench 1", dH: 1.4, lo: -9.8, hi: 12.5, dR: 0.0, n: 73, badge: "close", reason: "Two Duskull give you a backup Dusknoir target; one keeps a Bench spot and a card in hand.", example: "", exceptions: "The difference is within noise: treat it as a judgment call, not a rule." },
  { tag: "duskull_t1", order: "first", title: "Turn 1: bench Duskull", plain: "No clear winner (slight edge measured for: going first, keep Duskull in hand).", vs: "bench it", dH: 1.3, lo: -4.1, hi: 6.8, dR: 1.3, n: 300, badge: "close", reason: "Rare Candy can't be used on a Basic put into play this turn, so a turn-2 Dusknoir needs a Duskull benched on turn 1.", example: "", exceptions: "The difference is within noise: treat it as a judgment call, not a rule." },
  { tag: "latias_t1", order: "first", title: "Turn 1: bench Latias ex", plain: "No clear winner (slight edge measured for: going first, bench Latias ex on turn 1).", vs: "keep it in hand", dH: 0.5, lo: -5.4, hi: 6.3, dR: 2.8, n: 216, badge: "close", reason: "Skyliner makes your Basics retreat for free, which helps bring Talonflame ex Active on turn 2; but Latias can also be benched on turn 2 when needed, and an early bench spot has a cost.", example: "", exceptions: "The difference is within noise: treat it as a judgment call, not a rule." },
  { tag: "kanga_active_t1", order: "first", title: "Start Mega Kangaskhan ex Active", plain: "No clear winner (slight edge measured for: start Mega Kangaskhan ex in the Active Spot when you have it).", vs: "another Basic Active", dH: 0.5, lo: -7.5, hi: 8.5, dR: 0.5, n: 200, badge: "close", reason: "Run Errand only works while Kangaskhan is in the Active Spot, and Excited Dive needs a Mega Kangaskhan ex in play.", example: "", exceptions: "The difference is within noise: treat it as a judgment call, not a rule. Related test (Dec 10, 110 hands, going first, Kangaskhan in hand but not Active): benching Kangaskhan on turn 1 vs not benching it gave +2.7 Talon Hunt points [-6.9, +12.4], also too close to call, so a Close call on that bench or on the retreat to it is expected." },
];
// grading notes only cite a Learn rule when its badge is Solid or Likely; a "too close to call" rule is never quoted as a tip
function ruleTip(tag: string, order: Order): string {
  if (!tag || tag === "sequencing") return "";
  const c = cardFor(tag, order);
  if (!c || c.badge === "close") return "";
  return c.plain;
}
const cardFor = (tag: string, order: Order): Card | undefined => LEARN.find((c: Card) => c.tag === tag && c.order === order);
const RULES: { [tag: string]: string } = {
  meowth_first: "Bench Meowth ex (Last-Ditch Catch) before you play your Supporter: in paired tests on the same 60 hands this raised chance of Talon Hunt by about 32 points.",
  hilda_over_lillie: "With Hilda and Lillie's Determination both in hand, Hilda was better: +20 points chance of Talon Hunt in paired tests.",
  errand_before_lillie: "Use Run Errand before Lillie's Determination (the 2 cards are not shuffled away and you see more cards): about +17 points in the chance of Talon Hunt.",
  dive_before_lillie: "Excited Dive your Talonflame ex before Lillie's Determination, or it is shuffled back: about +13 points in the chance of Talon Hunt.",
  errand_before_search: "Use Run Errand before Ultra Ball, Dusk Ball, Hilda or Dawn (choice searches), so the search can fix what the 2 draws did not give you.",
  latias_over_switch: "With Latias ex in play your Basics retreat for free: retreat and keep Switch (about +15 points in the chance of Talon Hunt in paired tests).",
  duskull_end: "Bench your Duskull before the turn ends: the turn-2 Dusknoir (Rare Candy) needs a Duskull in play since turn 1.",
  hunt_picks: "Talon Hunt picks: take what your next turn is missing; with Duskull in play that is usually Rare Candy + Dusknoir.",
  ultra_discard: "Ultra Ball discards: throw away fillers first (Red Card, Black Belt, Fezandipiti, Ursaluna, spare Jamming Tower); keep Talonflame ex, Kangaskhan, Energy and Rare Candy.",
  search_target: "Search target: take the missing piece of the Talon Hunt (Kangaskhan, Talonflame ex, Energy, or a way to move Talonflame ex Active).",
  sequencing: "Sequencing: the better order or play is named above with its estimated effect.",
  candy_t2: "Turn 2 going first: Rare Candy straight from your turn-1 Duskull to Dusknoir (Rare Candy needs a Basic that was in play since your last turn).",
};
const TAGNAME: { [tag: string]: string } = {
  jamming_before_meowth: "Jamming Tower before Meowth ex (vs Watchtower)",
  meowth_first: "Meowth before Supporter", hilda_over_lillie: "Hilda over Lillie's", errand_before_lillie: "Run Errand before Lillie's",
  dive_before_lillie: "Dive before Lillie's", errand_before_search: "Run Errand before searching", latias_over_switch: "Latias retreat vs Switch",
  duskull_end: "Duskull left in hand", hunt_picks: "Talon Hunt picks", ultra_discard: "Ultra Ball discards", search_target: "Search target", sequencing: "Other sequencing",
  meowth_before_supporter: "Meowth before Supporter", dusk_after_errand: "Run Errand before Dusk Ball",
  poffin_after_errand: "Poffin and Run Errand order", duskull_after_errand: "Run Errand before benching Duskull", duskull_after_errand_t1: "Run Errand before benching Duskull", balls_before_lillie: "Balls before Lillie's", ultra_before_supporter: "Ultra Ball before Supporter",
  dawn_over_lillie: "Dawn over Lillie's", dawn_over_hilda: "Hilda vs Dawn", ignition_over_neo: "Ignition vs Neo Upper", duskull_before_lillie: "Duskull before Lillie's",
  errand_t1: "Going first, turn 1: Run Errand", ultra_t1: "Going first, turn 1: Ultra Ball", dusk_t1: "Going first, turn 1: Dusk Ball", poffin_t1: "Going first, turn 1: Poffin", meowth_t1: "Going first, turn 1: Meowth",
  dive_t1: "Going first, turn 1: Excited Dive", neo_t1: "Going first, turn 1: Neo Upper", latias_t1: "Going first, turn 1: Latias", duskull_t1: "Going first, turn 1: Duskull", two_duskull_t1: "Going first, turn 1: 2 Duskull",
  kanga_active_t1: "Kangaskhan Active", candy_t2: "Going first, turn 2: Rare Candy",
};
function tagFor(st: Step, best: Act): string {
  const u = st.act; const s = st.before.s; const uk = u.k, bk = best.k;
  const sups = ["hilda", "dawn", "lillie", "judge", "boss", "blackbelt"];
  if (s.first && s.turn === 1) {
    const fam = (a: Act): string => a.k === "bench" && a.p === MEOWTH ? "meowth_t1" : a.k === "bench" && a.p === LATIAS ? "latias_t1" : a.k === "attach" && a.e === NEO ? "neo_t1" :
      a.k === "errand" ? "errand_t1" : a.k === "ultra" ? "ultra_t1" : a.k === "dusk" ? "dusk_t1" : a.k === "poffin" ? "poffin_t1" : a.k === "dive" ? "dive_t1" : "";
    if (fam(best) && fam(best) !== fam(u)) return fam(best);
    if (fam(u)) return fam(u);
    if (uk === "end" && s.hand[DUSKULL] > 0 && s.bench.length < 5) return "duskull_t1";
    return "sequencing";
  }
  if (bk === "candy" && uk !== "candy") return "candy_t2";
  if (sups.indexOf(uk) >= 0 && bk === "bench" && best.p === MEOWTH) return "meowth_before_supporter";
  if (uk === "lillie" && bk === "hilda") return "hilda_over_lillie";
  if (uk === "lillie" && bk === "errand") return "errand_before_lillie";
  if (uk === "lillie" && bk === "dive") return "dive_before_lillie";
  if (uk === "dusk" && bk === "errand") return "dusk_after_errand";
  if (["ultra", "dusk", "hilda", "dawn"].indexOf(uk) >= 0 && bk === "errand") return "errand_before_search";
  if ((uk === "errand" && bk === "poffin") || (uk === "poffin" && bk === "errand")) return "poffin_after_errand";
  if (uk === "lillie" && (bk === "ultra" || bk === "dusk" || bk === "poffin")) return "balls_before_lillie";
  if (uk === "lillie" && bk === "dawn") return "dawn_over_lillie";
  if ((uk === "hilda" && bk === "dawn") || (uk === "dawn" && bk === "hilda")) return "dawn_over_hilda";
  if (uk === "switch" && bk === "retreat") return "latias_over_switch";
  // an "end turn" Mistake: cite the Learn rule that the best line's first move follows
  if (uk === "end") {
    if (bk === "errand" && s.hand[DUSKULL] > 0 && s.bench.length < 5) return "duskull_after_errand";
    if (bk === "errand") return "errand_before_search";
    if (bk === "bench" && best.p === MEOWTH) return "meowth_before_supporter";
    if (bk === "dive") return "dive_before_lillie";
    if (bk === "hilda") return "hilda_over_lillie";
    if (bk === "dawn") return "dawn_over_lillie";
    if (bk === "retreat") return "latias_over_switch";
  }
  if ((uk === "end" || uk === "hunt") && s.hand[DUSKULL] > 0 && s.bench.length < 5 && (!u.lz || u.lz.indexOf(DUSKULL) < 0) && !inplay(s).some((e: Entry) => e[0] === DUSKULL)) return "duskull_end";
  if (uk === "choose" && s.pend && s.pend.kind === "hunt") return "hunt_picks";
  if (uk === "choose" && s.pend && ["ultra", "dusk", "hilda", "dawn", "meowth"].indexOf(s.pend.kind) >= 0) return "search_target";
  if (uk === "ultra" && bk === "ultra") return "ultra_discard";
  return "sequencing";
}

// Learn-rule consistency: which Learn rule (if any) compares this step's move with the solver's best move,
// and which side of that rule each move is on ("pref" = the side the Learn card recommends).
interface RuleRel { tag: string; uSide: "pref" | "other"; bSide: "pref" | "other"; prefName: string; otherName: string }
function ruleRelation(s: S, u: Act, b: Act): RuleRel | null {
  const sups = ["hilda", "dawn", "lillie", "judge"];
  const uk = u.k, bk = b.k;
  const mk = (tag: string, uSide: "pref" | "other", prefName: string, otherName: string): RuleRel =>
    ({ tag, uSide, bSide: uSide === "pref" ? "other" : "pref", prefName, otherName });
  // Run Errand before benching Duskull from hand (Solid in both play orders; tested on turn 1 only)
  if (!s.first || s.turn === 1) {
    const isDusk = (a: Act): boolean => a.k === "bench" && a.p === DUSKULL;
    const t = s.first ? "duskull_after_errand_t1" : "duskull_after_errand";
    if (uk === "errand" && isDusk(b)) return mk(t, "pref", "Run Errand first", "bench Duskull first");
    if (isDusk(u) && bk === "errand") return mk(t, "other", "Run Errand first", "bench Duskull first");
  }
  if (s.first && s.turn === 1) {
    // "use X on turn 1" rules: preferred side = playing X now
    const play: { [t: string]: (a: Act) => boolean } = {
      dusk_t1: (a: Act) => a.k === "dusk", ultra_t1: (a: Act) => a.k === "ultra", poffin_t1: (a: Act) => a.k === "poffin",
      errand_t1: (a: Act) => a.k === "errand", dive_t1: (a: Act) => a.k === "dive",
      meowth_t1: (a: Act) => a.k === "bench" && a.p === MEOWTH, latias_t1: (a: Act) => a.k === "bench" && a.p === LATIAS,
      duskull_t1: (a: Act) => a.k === "bench" && a.p === DUSKULL, neo_t1: (a: Act) => a.k === "attach" && a.e === NEO,
    };
    // the rule about the recommended move comes first (a rule about the move you played must not be cited for a different recommendation)
    const tags = Object.keys(play).sort((x: string, y: string) => (play[y](b) ? 1 : 0) - (play[x](b) ? 1 : 0));
    for (const tag of tags) {
      const f = play[tag];
      if (f(u) !== f(b)) return mk(tag, f(u) ? "pref" : "other", TAGNAME[tag] || tag, "waiting");
    }
    return null;
  }
  const order = (tag: string, firstKinds: string[], secondKinds: string[], firstName: string, secondName: string): RuleRel | null => {
    if (firstKinds.indexOf(uk) >= 0 && secondKinds.indexOf(bk) >= 0) return mk(tag, "pref", firstName, secondName);
    if (secondKinds.indexOf(uk) >= 0 && firstKinds.indexOf(bk) >= 0) return mk(tag, "other", firstName, secondName);
    return null;
  };
  let r: RuleRel | null = null;
  r = order("poffin_after_errand", ["poffin"], ["errand"], "Poffin first", "Run Errand first"); if (r) return r;
  r = order("errand_before_search", ["errand"], ["ultra", "dusk", "hilda", "dawn"], "Run Errand first", "choice search first"); if (r) return r;
  r = order("dusk_after_errand", ["errand"], ["dusk"], "Run Errand first", "Dusk Ball first"); if (r) return r;
  r = order("errand_before_lillie", ["errand"], ["lillie"], "Run Errand first", "Lillie's first"); if (r) return r;
  r = order("dive_before_lillie", ["dive"], ["lillie"], "Excited Dive first", "Lillie's first"); if (r) return r;
  r = order("balls_before_lillie", ["ultra", "dusk", "poffin"], ["lillie"], "Ball first", "Lillie's first"); if (r) return r;
  r = order("ultra_before_supporter", ["ultra"], sups, "Ultra Ball first", "Supporter first"); if (r) return r;
  if (uk === "bench" && u.p === MEOWTH && sups.indexOf(bk) >= 0) return mk("meowth_before_supporter", "pref", "Meowth first", "Supporter first");
  if (bk === "bench" && b.p === MEOWTH && sups.indexOf(uk) >= 0) return mk("meowth_before_supporter", "other", "Meowth first", "Supporter first");
  r = order("hilda_over_lillie", ["hilda"], ["lillie"], "Hilda", "Lillie's"); if (r) return r;
  r = order("dawn_over_lillie", ["dawn"], ["lillie"], "Dawn", "Lillie's"); if (r) return r;
  r = order("dawn_over_hilda", ["dawn"], ["hilda"], "Dawn", "Hilda"); if (r) return r;
  r = order("latias_over_switch", ["retreat"], ["switch"], "Latias retreat", "Switch"); if (r) return r;
  return null;
}
// does a cited rule actually talk about the recommended move? (a rule about another card must not be cited)
function ruleAboutMove(tag: string, bestText: string): boolean {
  const t = bestText || "";
  const has = (w: string): boolean => t.indexOf(w) >= 0;
  const M: { [t: string]: string[] } = { errand_t1: ["Run Errand"], dusk_t1: ["Dusk Ball"], ultra_t1: ["Ultra Ball"], poffin_t1: ["Poffin"], meowth_t1: ["Meowth"], dive_t1: ["Excited Dive"], neo_t1: ["Neo Upper"], latias_t1: ["Latias"],
    duskull_t1: ["Duskull"], two_duskull_t1: ["Duskull"], duskull_end: ["Duskull"], kanga_active_t1: ["Kangaskhan"],
    errand_before_search: ["Run Errand"], errand_before_lillie: ["Run Errand"], dusk_after_errand: ["Run Errand"], poffin_after_errand: ["Poffin", "Run Errand"], duskull_after_errand: ["Run Errand"], duskull_after_errand_t1: ["Run Errand"],
    balls_before_lillie: ["Ultra Ball", "Dusk Ball", "Poffin"], ultra_before_supporter: ["Ultra Ball"], meowth_before_supporter: ["Meowth"], dive_before_lillie: ["Excited Dive"],
    hilda_over_lillie: ["Hilda"], dawn_over_lillie: ["Dawn"], dawn_over_hilda: ["Dawn", "Hilda"], duskull_before_lillie: ["Duskull"], latias_over_switch: ["retreat"], jamming_before_meowth: ["Jamming"], ignition_over_neo: ["Ignition"],
    hunt_picks: ["Talon Hunt takes"], ultra_discard: ["Ultra Ball"], search_target: [] };
  if (tag === "search_target" || tag === "ultra_discard") return false;   // which card a search takes: no Learn rule is about that
  const ws = M[tag]; if (!ws) return true;
  return ws.some(has);
}
function nearRule(a: Ana, order: Order): string { if (a.uAct && a.bAct && choiceOnly({ pend: a.pendKind ? { kind: a.pendKind } : null } as unknown as S, a.uAct, a.bAct)) return ""; const t = a.bestText || ""; const m: [string, string[]][] = [["Run Errand", order === "first" ? ["errand_t1"] : ["errand_before_search", "errand_before_lillie"]], ["Dusk Ball", order === "first" ? ["dusk_t1"] : ["balls_before_lillie"]], ["Ultra Ball", order === "first" ? ["ultra_t1"] : ["ultra_before_supporter", "balls_before_lillie"]], ["Hilda", ["hilda_over_lillie"]], ["Dawn", ["dawn_over_lillie"]], ["Meowth", order === "first" ? ["meowth_t1"] : ["meowth_before_supporter"]], ["Excited Dive", order === "first" ? ["dive_t1"] : ["dive_before_lillie"]], ["retreat", ["latias_over_switch"]]];
  if (/ finds | takes | benches |^Talon Hunt takes/.test(t)) return "";   // a search-choice recommendation: no ordering rule is about which card to take
  for (const [w, tags] of m) if (t.indexOf(w) >= 0) { for (const tg of tags) { const c = cardFor(tg, order); if (c && c.badge !== "close" && ruleAboutMove(tg, t)) return tg; } return ""; }   // the recommended move's own rule family only: no rule about another card
  return ""; }
// the metric(s) that drove the mark, as a sentence: paired difference best option minus yours
// same card played, differing only in the discard (Ultra Ball) or in what a search / Talon Hunt takes
function choiceOnly(s: S, u: Act, b: Act): string {
  if (!u || !b) return "";
  const ms = (xs: number[]): string => xs.slice().sort((x: number, y: number) => x - y).join(",");
  if (u.k === "ultra" && b.k === "ultra") return ms([u.d1 as number, u.d2 as number]) !== ms([b.d1 as number, b.d2 as number]) ? "discard" : "";
  if (u.k === "choose" && b.k === "choose" && s.pend) return ms(u.ch as number[]) !== ms(b.ch as number[]) ? (s.pend.kind === "hunt" ? "hunt" : "target") : "";
  return "";
}
function choiceWhy(a: Ana): string {
  const u = a.uAct, b = a.bAct; if (!u || !b) return "";
  const kind = u.k === "ultra" && b.k === "ultra" ? "discard" : u.k === "choose" && b.k === "choose" ? (a.pendKind === "hunt" ? "hunt" : "target") : "";
  if (!kind) return "";
  const cnt = (xs: number[]): number[] => { const c = new Array(N).fill(0); for (const x of xs) c[x]++; return c; };
  const uc = cnt(kind === "discard" ? [u.d1 as number, u.d2 as number] : (u.ch as number[]) || []);
  const bc = cnt(kind === "discard" ? [b.d1 as number, b.d2 as number] : (b.ch as number[]) || []);
  const onlyU: string[] = [], onlyB: string[] = [];
  for (let i = 0; i < N; i++) { for (let k = 0; k < uc[i] - bc[i]; k++) onlyU.push(NAMES[i]); for (let k = 0; k < bc[i] - uc[i]; k++) onlyB.push(NAMES[i]); }
  if (!onlyU.length && !onlyB.length) return "";
  const lst = (xs: string[]): string => xs.length ? xs.join(" and ") : "nothing";
  const setupDriven = !!a.ss && (a.ss.d >= 0.08 || !!a.sigS) && !(a.hs && (a.hs.d >= 0.08 || !!a.sigH));
  let head = "";
  if (kind === "discard") {
    head = "Same Ultra Ball, different discard: you discarded " + lst(onlyU) + " instead of " + lst(onlyB);
    if (onlyU.indexOf("Rare Candy") >= 0 && setupDriven) head += ", which throws away a card the Dusknoir line needs (Rare Candy evolves Duskull into Dusknoir)";
  } else if (kind === "hunt") head = "Same Talon Hunt, different picks: you took " + lst(onlyU) + " instead of " + lst(onlyB);
  else head = "Same search, different target: you took " + lst(onlyU) + " instead of " + lst(onlyB);
  return head + ". " + metricPhrase(a) + ".";
}
function metricPhrase(a: Ana): string {
  const h = a.hs, st = a.ss; const drill = !!a.drill;
  const goal = drill ? "next-turn plan" : "Talon Hunt";
  const setupName = drill ? "Dusknoir ready for turn 2" : "Dusknoir ready";
  if (!h || !st) return "On fresh deck orders the best line reached Talon Hunt " + pct(a.bestV[1]) + " of the time vs " + pct(a.userV[1]) + " with your move";
  const hM = h.d >= 0.08 || !!a.sigH;
  const sM = st.d >= 0.08 || !!a.sigS;
  const one = (name: string, t: PStat): string => name + " " + fmtPts(t.d, t.d > 0 ? 1 : t.d < 0 ? -1 : 0) + " points (95% range " + fmtPts(t.lo) + " to " + fmtPts(t.hi) + ")";
  let parts: string[] = [];
  if (hM) parts.push(one(goal, h));
  if (sM) parts.push(one(setupName, st));
  if (!parts.length) parts.push(h.d >= st.d || drill ? one(goal, h) : one(setupName, st));
  return "Best option minus yours, paired on fresh deck orders: " + parts.join("; ");
}
function whyText(a: Ana, order: Order): string {
  const cw = choiceWhy(a); if (cw) return cw;
  const t = a.bestText || "";
  const has = (w: string): boolean => t.indexOf(w) >= 0;
  let reason = "from this point the rest of the turn plays out better on the same deck orders";
  let near: string[] = [];
  if (has("Run Errand")) { reason = "Run Errand draws 2 more cards before you commit, which often finds the missing Energy, Talonflame ex or search card"; near = order === "first" ? ["errand_t1"] : ["errand_before_search", "errand_before_lillie"]; }
  else if (has("Dusk Ball") || has("Ultra Ball") || has("Hilda") || has("Dawn")) { reason = "it searches out a missing piece (Talonflame ex, Energy, Kangaskhan or a Duskull line) this turn instead of hoping to draw it"; near = order === "first" ? (has("Dusk Ball") ? ["dusk_t1"] : has("Ultra Ball") ? ["ultra_t1"] : []) : (has("Hilda") ? ["hilda_over_lillie"] : has("Dawn") ? ["dawn_over_lillie"] : ["ultra_before_supporter", "balls_before_lillie"]); }
  else if (has("Meowth")) { reason = "benching Meowth ex now keeps its Supporter search available before you use up your turn"; near = ["meowth_before_supporter"]; }
  else if (has("Excited Dive")) { reason = "it gets Talonflame ex into play this turn, which the Talon Hunt plan needs"; near = order === "first" ? ["dive_t1"] : ["dive_before_lillie"]; }
  else if (has("attach")) { reason = "the Energy attachment is what makes Talon Hunt payable"; }
  else if (has("Kangaskhan")) { reason = "Mega Kangaskhan ex in play is what lets Talonflame ex use Excited Dive"; }
  else if (has("retreat") || has("Switch")) { reason = "it moves the right Pokémon into the Active Spot for the attack"; near = ["latias_over_switch"]; }
  const num = metricPhrase(a);
  let nearTxt = "";
  if (/ finds | takes | benches /.test(t)) near = [];
  for (const tg of near) { const c = cardFor(tg, order); if (c && c.badge !== "close" && ruleAboutMove(tg, t)) { nearTxt = " Nearest rule: \u201c" + c.title + "\u201d (" + c.badge + ")."; break; } }
  return num + ": " + reason + "." + nearTxt;
}
// the note without a leading "Better: <best move>." / "Close call: <best move>." that only repeats the Best line
// specific reason from the legality function when the direct check gave none
function specificWhy(s: S, c: number): string {
  const tries: Act[] = [];
  if (BASIC_L.indexOf(c) >= 0) tries.push({ k: "bench", p: c });
  if (c === TALON) tries.push({ k: "dive" });
  if (c === SWITCH) { if (s.bench.length) for (const t of s.bench) tries.push({ k: "switch", t }); else return "no Benched Pok\u00e9mon to switch to"; }
  if (c === IGNITION || c === NEO) { tries.push({ k: "attach", e: c, t: "A" }); for (const t of s.bench) tries.push({ k: "attach", e: c, t }); }
  if (c === ULTRA) tries.push({ k: "ultra", d1: -1, d2: -1 });
  if (SRC_WHY[c]) tries.push({ k: SRC_WHY[c] });
  if (c === DUSCLOPS) tries.push({ k: "evolve" });
  if (c === DUSKNOIR) tries.push({ k: "candy" });
  if (c === STRETCHER) for (const p of POKEMON_L) tries.push({ k: "stretcher", p });
  for (const a of tries) { let r: string | null = null; try { r = check(s, a); } catch (e) { r = null; } if (r) return (c === DUSKNOIR ? "Dusknoir comes in with Rare Candy. " : "") + r; }
  return "no legal play for it in this position";
}
const SRC_WHY: { [c: number]: string } = { [HILDA]: "hilda", [DAWN]: "dawn", [LILLIE]: "lillie", [JUDGE]: "judge", [BOSS]: "boss", [BLACKBELT]: "blackbelt", [DUSKBALL]: "dusk", [POFFIN]: "poffin", [JAMMING]: "jamming", [CANDY]: "candy" };
function noteShown(a: Ana): string {
  let n = a.note || "";
  if (a.bestText && (a.mark === "mistake" || a.mark === "close")) {
    for (const h of ["Better: ", "Close call: "]) { const pre = h + a.bestText + "."; if (n.indexOf(pre) === 0) { n = n.slice(pre.length).replace(/^\s+/, ""); break; } }
  }
  return n;
}
function badgeOf(c: Card): React.ReactNode {
  return c.badge === "solid" ? <Status tone="success">Sure</Status> : c.badge === "likely" ? <Status tone="warning">Probably</Status> : <Status tone="neutral">Coin flip</Status>;
}
function measuredText(c: Card): string {
  const what = (c.order === "first" ? "turn-2 " : "") + "Talon Hunts";
  const r = (x: number): string => (Math.round(x * 10) / 10).toFixed(1).replace(/\.0$/, "");
  const lo = Math.min(c.lo, c.hi), hi = Math.max(c.lo, c.hi);
  const dir = c.dH > 0 ? "more" : "fewer";
  const about = c.badge === "close" ? "No clear difference: " : "About ";
  return about + r(Math.abs(c.dH)) + " " + dir + " " + what + " per 100 hands (likely " + r(lo) + " to " + r(hi) + "), from " + c.n +
    " hands, each played both ways (compared with: " + c.vs + "). Talon Hunt and Dusknoir ready: " + (c.dR >= 0 ? "+" : "") + r(c.dR) + " per 100.";
}
// v61: plain-words layer (display only; the grader is unchanged)
function goalWords(a: Ana, order: Order): string {
  if (a.drill) return "a better plan for next turn";
  const setupDriven = !!a.ss && (a.ss.d >= 0.08 || !!a.sigS) && !(a.hs && (a.hs.d >= 0.08 || !!a.sigH));
  return setupDriven ? "more chances to have Dusknoir ready next turn" : "more chances of Talon Hunt " + (order === "first" ? "on turn 2" : "this turn");
}
function confWord(a: Ana): string {
  const h = a.drill || !a.ss || (a.hs && a.hs.d >= a.ss.d) ? a.hs : a.ss;
  if (!h) return "Coin flip";
  if (h.lo > 0 && (a.sigH || a.sigS)) return "Sure";
  if (h.d >= 0.03 && h.lo >= -0.03) return "Probably";
  return "Coin flip";
}
function diffCards(a: Ana): { kind: string; mine: string[]; better: string[] } {
  const u = a.uAct, b = a.bAct; const none = { kind: "", mine: [] as string[], better: [] as string[] };
  if (!u || !b) return none;
  const kind = u.k === "ultra" && b.k === "ultra" ? "discard" : u.k === "choose" && b.k === "choose" ? (a.pendKind === "hunt" ? "hunt" : "target") : "";
  if (!kind) return none;
  const cnt = (xs: number[]): number[] => { const c = new Array(N).fill(0); for (const x of xs) if (x >= 0) c[x]++; return c; };
  const uc = cnt(kind === "discard" ? [u.d1 as number, u.d2 as number] : (u.ch as number[]) || []);
  const bc = cnt(kind === "discard" ? [b.d1 as number, b.d2 as number] : (b.ch as number[]) || []);
  const mine: string[] = [], better: string[] = [];
  for (let i = 0; i < N; i++) { for (let k = 0; k < uc[i] - bc[i]; k++) mine.push(NAMES[i]); for (let k = 0; k < bc[i] - uc[i]; k++) better.push(NAMES[i]); }
  return mine.length || better.length ? { kind, mine, better } : none;
}
function plainReason(a: Ana, order: Order): string {
  const lst = (xs: string[]): string => xs.length ? xs.join(" and ") : "nothing";
  const goal = goalWords(a, order);
  const d = diffCards(a);
  let main = "";
  if (d.kind === "discard") {
    if (d.mine.indexOf("Rare Candy") >= 0 && d.better.indexOf("Rare Candy") < 0) main = "Don't discard Rare Candy here, it's your way to Dusknoir next turn. Discard " + lst(d.better) + " instead.";
    else main = "Keep " + lst(d.mine) + " and discard " + lst(d.better) + " instead: that gives " + goal + ".";
  } else if (d.kind === "hunt") main = "With Talon Hunt, take " + lst(d.better) + " instead of " + lst(d.mine) + ": that gives " + goal + ".";
  else if (d.kind === "target") main = "Take " + lst(d.better) + " instead of " + lst(d.mine) + ": that gives " + goal + ".";
  else {
    const t = a.bestText || ""; const has = (w: string): boolean => t.indexOf(w) >= 0;
    let why = "the rest of the turn plays out better that way";
    if (has("Run Errand")) why = "it draws 2 cards before you commit, which often finds the missing piece";
    else if (has("Meowth")) why = "Meowth ex fetches a Supporter when you bench it, so bench it before you use your Supporter";
    else if (has("Excited Dive")) why = "it gets Talonflame ex into play for the Talon Hunt";
    else if (has("Dusk Ball") || has("Ultra Ball") || has("Hilda") || has("Dawn") || has("Poffin")) why = "it searches out the missing piece now instead of hoping to draw it";
    else if (has("attach")) why = "that Energy is what pays for Talon Hunt";
    else if (has("Kangaskhan")) why = "Mega Kangaskhan ex in play is what lets Talonflame ex use Excited Dive";
    else if (has("retreat") || has("Switch")) why = "it puts the right Pok\u00e9mon in the Active Spot for the attack";
    else if (has("Duskull")) why = "Rare Candy next turn needs a Duskull that is already in play";
    main = "Better: " + t + ". " + why.charAt(0).toUpperCase() + why.slice(1) + ", giving " + goal + ".";
  }
  if (a.mark === "close") {
    const h = a.drill || !a.ss || (a.hs && a.hs.d >= a.ss.d) ? a.hs : a.ss;
    const n = h ? Math.round(h.d * 10) : 0;
    main += " It looked a little ahead on this hand" + (n >= 1 ? ", about " + n + " more in 10" : "") + ", but not enough to be sure.";
  }
  return main;
}
function shortWhy(r: string): string {
  const t = r.toLowerCase(); const has = (w: string): boolean => t.indexOf(w) >= 0;
  if (has("turn is over")) return "Turn over";
  if (has("energy attachment")) return "Energy used";
  if (has("supporter") && (has("going first") || has("turn 1") || has("first turn"))) return "No Supporter turn 1";
  if (has("supporter")) return "Supporter used";
  if (has("bench") && has("full")) return "Bench full";
  if (has("switch to")) return "Empty Bench";
  if (has("discard pile")) return "Empty discard";
  if (has("other cards in hand")) return "Needs 2 cards";
  if (has("rare candy")) return "Needs Candy";
  if (has("duskull")) return "Needs Duskull";
  if (has("kangaskhan")) return "Needs Kangaskhan";
  if (has("evolve")) return "Can't evolve yet";
  if (has("stadium")) return "Stadium used";
  if (has("already")) return "Already used";
  return "Not now";
}
function useNarrow(): boolean {
  const [n, setN] = useState<boolean>(false);
  useEffect(() => {
    try {
      const w = globalThis as unknown as { matchMedia?: (q: string) => { matches: boolean; addEventListener?: (t: string, f: () => void) => void; removeEventListener?: (t: string, f: () => void) => void } };
      if (!w.matchMedia) return;
      const mq = w.matchMedia("(max-width: 640px)");
      const f = (): void => setN(mq.matches); f();
      if (mq.addEventListener) mq.addEventListener("change", f);
      return () => { if (mq.removeEventListener) mq.removeEventListener("change", f); };
    } catch (e) { /* no media queries */ }
  }, []);
  return n;
}
function RuleCard({ c, lead, forceOpen, forceClosed, idPrefix }: { c: Card; lead?: string; forceOpen?: boolean; forceClosed?: boolean; idPrefix?: string }) {
  const theme = useGrokTheme();
  const lab = (t: string): React.ReactNode => <span style={{ fontWeight: 600, color: theme.text.primary }}>{t} </span>;
  const line = { fontSize: 14, lineHeight: "21px", color: sec(theme) } as const;
  const narrow = useNarrow();
  const [openState, setOpenState] = useState<boolean | null>(null);
  const isOpen = forceOpen ? true : forceClosed ? false : openState === null ? !narrow : openState;
  return <details open={isOpen} onToggle={(e: React.SyntheticEvent<HTMLDetailsElement>) => { const o = (e.currentTarget as HTMLDetailsElement).open; if (o !== isOpen) setOpenState(o); }} id={(idPrefix || "rule-") + c.order + "-" + c.tag} style={{ border: "1px solid " + theme.border.default, borderRadius: 10, padding: 14 }}>
    <summary style={{ cursor: "pointer", display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
      <span style={{ fontSize: 15, fontWeight: 600, color: theme.text.primary }}>{(lead ? lead + " \u00b7 " : "") + c.title}</span>{badgeOf(c)}
    </summary>
    <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 8 }}>
    <div style={{ fontSize: 14, lineHeight: "21px", color: theme.text.primary }}>{c.plain}</div>
    <div style={line}>{c.badge === "close" ? "Either is fine: no clear winner in testing." : "Worked about " + (Math.round(Math.abs(c.dH) * 10) / 10).toFixed(1).replace(/\.0$/, "") + (c.dH > 0 ? " more" : " fewer") + " times in 100 hands."}</div>
    <details><summary style={{ cursor: "pointer", fontSize: 13, color: sec(theme) }}>Details</summary><div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 6 }}>
    <div style={line}>{lab("Why:")}{c.reason}</div>
    <div style={line}>{lab("Measured:")}{measuredText(c)}</div>
    {c.example ? <div style={line}>{lab("Example:")}{fullNames(c.example)}</div> : null}
    {c.exceptions ? <div style={line}>{lab("When it doesn't apply:")}{c.exceptions}</div> : null}
    </div></details>
    </div>
  </details>;
}

interface LS { getItem(k: string): string | null; setItem(k: string, v: string): void }
let STORE_CACHE: LS | null | undefined;
function getStore(): LS | null {
  // lazily probe; even reading window.localStorage can throw in a sandboxed frame, so every access is inside try/catch
  if (STORE_CACHE !== undefined) return STORE_CACHE;
  STORE_CACHE = null;
  const names = ["localStorage", "sessionStorage"];
  for (const nm of names) {
    try {
      const g = globalThis as unknown as { [k: string]: LS | undefined };
      const st = g[nm];
      if (st) { st.setItem("tdk-probe", "1"); STORE_CACHE = st; break; }
    } catch (e) { /* blocked in this frame: fall back to in-memory state only */ }
  }
  return STORE_CACHE;
}
const later = (f: () => void): void => { (globalThis as unknown as { setTimeout: (h: () => void, ms: number) => unknown }).setTimeout(f, 30); };
const KEY = "tdk-trainer-v1";
// in-memory fallback: survives a React remount of the page inside the same frame (not a full reload)
let MEM_STATE: string | null = null;
function pastTense(t: string): string {
  const m: [string, string][] = [["bench ", "Benched "], ["attach ", "Attached "], ["retreat ", "Retreated "], ["Switch to", "Switched to"], ["end turn", "Ended the turn"]];
  for (const [a, b] of m) if (t.indexOf(a) === 0) return b + t.slice(a.length);
  if (t.indexOf("Run Errand") === 0) return "Used " + t;
  if (/^(Ultra Ball|Dusk Ball|Hilda|Dawn|Buddy-Buddy Poffin|Lillie's|Judge|Night Stretcher|Jamming Tower|Excited Dive)/.test(t)) return "Played " + t;
  return t.charAt(0).toUpperCase() + t.slice(1);
}
function scrollToId(id: string): void {
  try {
    const doc = (globalThis as unknown as { document?: { getElementById(id: string): { scrollIntoView(x?: unknown): void } | null } }).document;
    const el = doc ? doc.getElementById(id) : null;
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  } catch (e) { /* scrolling not available */ }
}

function CardView({ c, w, dim }: { c: number; w: number; dim?: boolean }) {
  const theme = useGrokTheme();
  const h = Math.round(w * 349 / 250);
  const inner = ASSET[c] !== undefined
    ? <Image src={ASSET[c]} alt={NAMES[c]} width={w} ratio="250/349" />
    : SHEET5_POS[c] !== undefined
    ? <div role="img" aria-label={NAMES[c]} style={{ width: w, height: h, borderRadius: 6, backgroundImage: "url(" + SHEET5 + ")", backgroundSize: (w * 5) + "px " + h + "px", backgroundPosition: (-SHEET5_POS[c] * w) + "px 0px", backgroundRepeat: "no-repeat" }} />
    : <div style={{ width: w, height: h, border: "1px solid " + theme.border.default, borderRadius: 6, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center", fontSize: 11, lineHeight: "14px", color: sec(theme), padding: 4, boxSizing: "border-box", overflowWrap: "anywhere", wordBreak: "break-word", hyphens: "auto", gap: 3 }}>
        <span>{NAMES[c]}</span><span style={{ fontSize: 9, opacity: 0.75 }}>{IS_POKEMON[c] ? "Pokémon" : IS_ENERGY[c] ? "Energy" : "Trainer"}</span>
      </div>;
  return <div title={NAMES[c]} style={{ width: w, opacity: dim ? 0.5 : 1 }}>{inner}</div>;
}
function energyLabel(e: Entry): string { const en: string[] = []; for (let i = 0; i < e[1]; i++) en.push("Ignition"); for (let i = 0; i < e[2]; i++) en.push("Neo Upper"); return en.length ? "+ " + en.join(", ") : ""; }
function PokeView({ e, w, label }: { e: Entry; w: number; label?: string }) {
  const theme = useGrokTheme();
  const en: string[] = []; for (let i = 0; i < e[1]; i++) en.push("Ignition"); for (let i = 0; i < e[2]; i++) en.push("Neo Upper");
  return <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4 }}>
    <CardView c={e[0]} w={w} />
    <div style={{ fontSize: 12, color: sec2(theme), textAlign: "center", maxWidth: w }}>{(label ? label + " " : "") + NAMES[e[0]] + (en.length ? " + " + en.join(", ") : "")}</div>
  </div>;
}
// A card image you can tap. legal = looks tappable (accent frame); dim = unplayable; on = selected.
function TapCard({ c, w, on, legal, dim, caption, onClick, label }: { c: number; w: number; on?: boolean; legal?: boolean; dim?: boolean; caption?: string; onClick?: () => void; label?: string }) {
  const theme = useGrokTheme();
  const can = !!onClick;
  return <button type="button" onClick={can ? onClick : undefined} aria-pressed={!!on} aria-label={label || NAMES[c]} title={label || NAMES[c]} style={{
    flex: "0 0 auto", padding: 3, margin: 0, background: "transparent", cursor: can ? "pointer" : "default", borderRadius: 11,
    border: "3px solid " + (on ? theme.text.accent : legal && can ? theme.text.accent : "transparent"),
    boxShadow: on ? "0 4px 10px rgba(0,0,0,0.35)" : legal && can ? "0 0 0 1px " + theme.text.accent : "none",
    transform: on ? "translateY(-6px)" : "none", opacity: dim ? 0.4 : 1, filter: dim ? "grayscale(0.8)" : "none",
    display: "flex", flexDirection: "column", alignItems: "center", gap: 3 }}>
    <CardView c={c} w={w} />
    {caption ? <span style={{ fontSize: 12, lineHeight: "14px", color: theme.text.primary, maxWidth: w + 6, textAlign: "center" }}>{caption}</span> : null}
  </button>;
}
// one search result option: one or more card images, tap to take it
function OptionTile({ o, w, onClick }: { o: number[]; w: number; onClick: () => void }) {
  const theme = useGrokTheme();
  const cap = o.length ? o.map((i: number) => NAMES[i]).join(" + ") : "Take nothing";
  return <button type="button" onClick={onClick} aria-label={cap} title={cap} style={{ flex: "0 0 auto", padding: 3, background: "transparent", cursor: "pointer", borderRadius: 11,
    border: "3px solid " + theme.text.accent, display: "flex", flexDirection: "column", alignItems: "center", gap: 3 }}>
    {o.length ? <div style={{ display: "flex", gap: 4 }}>{o.map((i: number, k: number) => <CardView key={k} c={i} w={w} />)}</div>
      : <div style={{ width: w, height: Math.round(w * 349 / 250), display: "flex", alignItems: "center", justifyContent: "center", border: "1px dashed " + theme.border.default, borderRadius: 6, fontSize: 12, color: sec2(theme), textAlign: "center" }}>{"\u2205"}</div>}
    <span style={{ fontSize: 12, lineHeight: "14px", color: theme.text.primary, maxWidth: Math.max(w, o.length * (w + 4)), textAlign: "center" }}>{cap}</span>
  </button>;
}
// plain-language reason for a Mistake that has no matching Learn rule, plus the nearest Solid/Likely rule if any
function Row({ children }: { children?: React.ReactNode }) { return <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "flex-start" }}>{children}</div>; }

declare const __BUILD_SHA__: string;
const BUILD_LABEL: string = "v61 \u00b7 Dec 11 9:36 AM PT" + (typeof __BUILD_SHA__ === "string" && __BUILD_SHA__ ? " \u00b7 build " + __BUILD_SHA__ : "");
export default function App() {
  const theme = useGrokTheme();
  const narrowApp = useNarrow();
  const [mode, setMode] = useState<Mode>("random");
  const [order, setOrder] = useState<Order>("second");
  const [learnOrder, setLearnOrder] = useState<Order>("second");
  const [quality, setQuality] = useState<Quality>("normal");
  const [game, setGame] = useState<Game>({ phase: "idle", mode: "random", first: false, seed: 0, hand7: zeros(), mull: 0, mullHands: [], drew: -1, s: null, w: null, steps: [] });
  const [ana, setAna] = useState<Ana[]>([]);
  const [msg, setMsg] = useState<string>("");
  const [ultraOpen, setUltraOpen] = useState<boolean>(false);
  const [ud, setUd] = useState<[string, string]>(["", ""]);
  const [slots, setSlots] = useState<string[]>(["-1", "-1", "-1"]);
  const [view, setView] = useState<number>(-1);
  const [cont, setCont] = useState<string[]>([]);
  const [hist, setHist] = useState<Rec[]>([]);
  const [persist, setPersist] = useState<boolean>(false);
  const [importTxt, setImportTxt] = useState<string>("");
  const [importMsg, setImportMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [copyMsg, setCopyMsg] = useState<string>("");
  const [reportTxt, setReportTxt] = useState<string>("");
  const [reportMsg, setReportMsg] = useState<string>("");
  const [exportTxt, setExportTxt] = useState<string>("");
  const [ruleOpen, setRuleOpen] = useState<string>("");
  const [ruleShut, setRuleShut] = useState<string>("");
  const [fromHand, setFromHand] = useState<boolean>(false);
  const [flash, setFlash] = useState<string>("");
  const [tapMsg, setTapMsg] = useState<string>("");
  const keepFlash = useRef<boolean>(false);
  const recorded = useRef<number>(-1);
  const recordedId = useRef<string | null>(null);
  const actedOn = useRef<Game | null>(null);   // double-tap guard: one action per rendered game state
  // UX quick wins
  const [pick, setPick] = useState<number[]>([]);        // tapped picks for Hilda / Dawn / Talon Hunt
  const [ultraSel, setUltraSel] = useState<number[]>([]); // tapped hand positions for Ultra Ball discards
  const [sel, setSel] = useState<string>(""); // tapped card: "h:<card>:<index>" in hand, "a" Active, "b:<i>" Bench
  const [showList, setShowList] = useState<boolean>(false);
  useEffect(() => { setSel(""); setTapMsg(""); }, [game.steps.length, game.phase, game.seed]);
  const [showAll, setShowAll] = useState<boolean>(false);
  const [fixIdx, setFixIdx] = useState<number>(0);
  const [hint, setHint] = useState<{ c: number; text: string } | null>(null);
  const [clearAsk, setClearAsk] = useState<boolean>(false);
  const [orderAsk, setOrderAsk] = useState<Order | null>(null);   // play order the player tapped while a hand is in progress: applied only after a confirm
  const [fellBack, setFellBack] = useState<boolean>(false);

  const restored = useRef<boolean>(false);
  const [restoredDone, setRestoredDone] = useState<boolean>(false);
  useEffect(() => {
    let st: LS | null = null;
    try { st = getStore(); } catch (e) { st = null; }
    {
      if (st) setPersist(true);
      try {
        let raw: string | null = null;
        try { raw = st ? st.getItem(KEY) : null; } catch (e) { raw = null; }
        if (!raw) raw = MEM_STATE;
        if (raw) {
          const o = JSON.parse(raw) as SavedState | Rec[];
          if (Array.isArray(o)) setHist(o);
          else {
            if (Array.isArray(o.hist)) setHist(o.hist);
            if (o.order === "first" || o.order === "second") setOrder(o.order);
            if (o.quality === "quick" || o.quality === "normal" || o.quality === "thorough") setQuality(o.quality);
            const g = o.game && o.game.phase ? restoreGame(o.game) : null;
            if (g) setGame(g);
            const ui = restoreUi(o as UiState, g);
            if (ui.mode) setMode(ui.mode);
            if (ui.pick.length) setPick(ui.pick);
            if (ui.ultraOpen) { setUltraOpen(true); setUltraSel(ui.ultraSel); }
            if (typeof (o as SavedState).recordedId === "string") recordedId.current = (o as SavedState).recordedId as string;
          }
        }
      } catch (e) { /* ignore unreadable saved state */ }
    }
    restored.current = true;
    setRestoredDone(true);
  }, []);
  // save progress, settings and the hand in progress whenever they change (after the restore above)
  useEffect(() => {
    // wait until the restore render has landed, otherwise this would save the defaults over the saved settings
    if (!restoredDone) return;
    let st: LS | null = null;
    try { st = getStore(); } catch (e) { st = null; }
    const txt = JSON.stringify({ v: 2, hist, order, quality, game, mode, pick, ultraOpen, ultraSel, recordedId: recordedId.current } as SavedState);
    MEM_STATE = txt;
    if (!st) return;
    try { st.setItem(KEY, txt); } catch (e) { setPersist(false); }
  }, [hist, order, quality, game, restoredDone, mode, pick, ultraOpen, ultraSel]);
  const saveHist = (h: Rec[]): void => { setHist(h); let st: LS | null = null; try { st = getStore(); } catch (e) { st = null; }
    let prev: { [k: string]: unknown } = {};
    try { const raw = (st ? st.getItem(KEY) : null) || MEM_STATE; const o = raw ? JSON.parse(raw) : null; if (o && !Array.isArray(o)) prev = o; } catch (e) { prev = {}; }
    const txt = JSON.stringify(Object.assign({}, prev, { v: 2, hist: h }));
    MEM_STATE = txt;
    if (st) { try { st.setItem(KEY, txt); } catch (e) { setPersist(false); } } };

  // incremental, chunked analysis after the turn ends (yields to the UI every ~30 ms)
  const grader = useRef<{ key: string; i: number; g: StepGrader } | null>(null);
  const [gradeProg, setGradeProg] = useState<number>(0);
  useEffect(() => {
    if (game.phase !== "done") return;
    if (ana.length >= game.steps.length) return;
    const i = ana.length;
    const key = game.seed + ":" + quality + ":" + game.steps.length;
    if (!grader.current || grader.current.key !== key || grader.current.i !== i) grader.current = { key, i, g: new StepGrader(game.steps[i], quality, game.seed * 7 + i, game.mode === "hunt") };
    const job = grader.current;
    let cancelled = false;
    later(() => {
      job.g.run(30).then((fin: boolean) => {
        if (cancelled) return;
        if (fin) {
          let r: Ana;
          try { r = job.g.result(); } catch (e) { r = { mark: "forced", loss: 0, userV: [0, 0, 0], bestV: [0, 0, 0], bestText: "", tag: "", note: "Could not analyze this step.", ranked: [] }; }
          setAna((prev: Ana[]) => (prev.length === i ? prev.concat([r]) : prev));
          setGradeProg(0);
        } else setGradeProg((x: number) => (job.g.progress() > x ? job.g.progress() : x + 1e-6));
      }).catch(() => { if (!cancelled) setAna((prev: Ana[]) => (prev.length === i ? prev.concat([{ mark: "forced", loss: 0, userV: [0, 0, 0], bestV: [0, 0, 0], bestText: "", tag: "", note: "Could not analyze this step.", ranked: [] }]) : prev)); });
    });
    return () => { cancelled = true; };
  }, [game, ana, quality, gradeProg]);

  const analysisDone = game.phase === "done" && game.steps.length > 0 && ana.length === game.steps.length;
  const scrolledFor = useRef<number>(-1);
  useEffect(() => {
    if (!analysisDone || scrolledFor.current === game.seed) return;
    scrolledFor.current = game.seed;
    try {
      const doc = (globalThis as unknown as { document?: { getElementById(id: string): { scrollIntoView(o?: unknown): void } | null } }).document;
      const el = doc ? doc.getElementById("feedback") : null;
      if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (e) { /* scrolling not available */ }
  }, [analysisDone]);
  // score: 100 minus the Talon Hunt chance (in points) each step gave up versus the best move; Mistakes count up to 40 per step,
  // Close calls up to 10, so one step can never zero the hand
  const stepPen = (a: Ana): number => a.pen !== undefined ? a.pen : 0;
  const totalPen = ana.reduce((t: number, a: Ana) => t + stepPen(a), 0);
  const score = Math.max(0, 100 - totalPen);

  useEffect(() => {
    if (!analysisDone || recorded.current === game.seed) return;
    recorded.current = game.seed;
    const id = handId(game);
    const tags = ana.filter((a: Ana) => a.mark === "mistake" || a.mark === "small").map((a: Ana) => a.tag);
    const r = recordHand(hist, { date: new Date().toISOString().slice(0, 16).replace("T", " "), mode: game.mode, score, tags, order: game.first ? "first" : "second" }, id, recordedId.current);
    recordedId.current = id;
    if (r.added) saveHist(r.hist); else setGame({ ...game });   // re-save so the recorded id is stored even when nothing was added
  }, [analysisDone]);

  const newHand = (ord: Order = order): void => {
    const seed = (Date.now() % 1000000007) ^ Math.floor(Math.random() * 1e9);
    const d = dealMode(mode, seed);
    setFellBack(DEAL_FELL_BACK);
    if (mode === "hunt" && !DEAL_FELL_BACK) {
      // constructed drill position (cards only move from hand into play, so the hidden deck stays consistent)
      const s0 = newTurnState(d.hand7, KANGA, false);
      const e = s0.hand[IGNITION] > 0 ? IGNITION : NEO;
      s0.hand[TALON]--; s0.hand[e]--;
      s0.act = [TALON, e === IGNITION ? 1 : 0, e === NEO ? 1 : 0]; s0.bench = [[KANGA, 0, 0]]; s0.att = true;
      const w = d.world; const drew = w.deck[0];
      setGame({ phase: "play", mode, first: false, seed, hand7: d.hand7, mull: d.mull, mullHands: d.mullHands, drew, s: turnDraw(s0, w), w, steps: [] });
    } else
    setGame({ phase: "setup", mode, first: ord === "first", seed, hand7: d.hand7, mull: d.mull, mullHands: d.mullHands, drew: -1, s: null, w: d.world, steps: [] });
    setAna([]); setMsg(""); setView(-1); setCont([]); setUltraOpen(false);
  };
  const chooseActive = (p: number): void => {
    const w = game.w as World;
    const drew = w.deck[0];
    const s = turnDraw(newTurnState(game.hand7, p, game.first), w);
    setGame({ ...game, phase: "play", s, drew, steps: [] });
  };
  const doAct = (a: Act): void => {
    if (actedOn.current === game) return;   // a second tap before the re-render would replay the same move on the same state
    setHint(null);
    const s = game.s as S; const w = game.w as World;
    const why = check(s, a);
    if (why) { setMsg("Not legal: " + why); return; }
    const decision = s.pend ? choiceOptions(s).length > 1 : legalActions(s).length > 1;
    const before = snap(s, w);
    const text = fmtAction(a, s);
    actedOn.current = game;   // from here on the move goes through (or fails with an error message): ignore a repeat tap on this same state
    let s2: S;
    // always use this hand's hidden deck order: resolving a search choice (Ultra Ball, Dusk Ball, Poffin, ...) takes cards
    // out of it, and a later search that reveals the deck checks the two agree ("world inconsistent (reveal)" bug)
    // run on a copy of the hidden deck and keep it only when the move succeeded, so a failure can never leave s and the deck out of step
    const w2 = cloneWorld(w);
    try { s2 = apply(s, a, w2); } catch (e) { setMsg("Error: " + String(e)); return; }
    let result = "";
    if (a.k === "errand") { const d: number[] = []; for (let i = 0; i < N; i++) for (let k = 0; k < s2.hand[i] - s.hand[i]; k++) d.push(i); result = "drew " + d.map((i: number) => NAMES[i]).join(", "); }
    if (a.k === "lillie" || a.k === "judge") result = "new hand: " + fmtCounts(s2.hand);
    if (a.k === "dusk" && s2.pend && s2.pend.seen) result = "bottom 7: " + fmtCounts(s2.pend.seen);
    if (s2.done && s2.first && s2.turn === 1) {
      const hb = s2.hand.slice(); s2 = startTurn2(s2, w2);
      let d = -1; for (let i = 0; i < N; i++) if (s2.hand[i] > hb[i]) d = i;
      result = (result ? result + " \u00b7 " : "") + "end of turn 1 (opponent's turn skipped) \u00b7 turn 2: you drew " + (d >= 0 ? NAMES[d] : "nothing");
    }
    const steps = game.steps.concat([{ before, act: a, text, result, decision, turn: s.turn }]);
    setGame({ ...game, s: s2, w: w2, steps, phase: s2.done ? "done" : "play" });
    setMsg(""); setUltraOpen(false); setSlots(["-1", "-1", "-1"]); setView(-1); setCont([]); setPick([]); setUltraSel([]);
    if (!keepFlash.current) setFlash(""); keepFlash.current = false;
    if (s2.done) setAna([]);
  };
  const rewindTo = (i: number): void => { setView(i); setCont([]); };
  // undo target: the last step, or if that step was a search-choice (or a search prompt is open), back to before the card that started the search
  const undoTarget = (): number => {
    let i = game.steps.length - 1;
    while (i > 0 && game.steps[i].before.s.pend) i--;
    return i;
  };
  const undoLast = (): void => { if (game.steps.length) { playOnFrom(undoIndex(game.steps, !!(game.s && game.s.pend))); setUltraOpen(false); } };
  const playOnFrom = (i: number): void => {
    const st = game.steps[i];
    setGame({ ...game, s: copyS(st.before.s), w: unsnapW(st.before), steps: game.steps.slice(0, i), phase: "play" });
    setAna([]); setView(-1); setCont([]); setPick([]); setUltraSel([]);
  };
  const showContinuation = (i: number): void => {
    const st = game.steps[i]; const w = unsnapW(st.before); const log: string[] = [];
    try {
      const f = playOut(copyS(st.before.s), w, 400, game.seed + i, log);
      const e = evaluate(f);
      log.push("Result: Talon Hunt " + (e[1] ? "yes" : "no") + ", turn-2 Dusknoir ready " + (e[2] ? "yes" : "no"));
    } catch (e) { log.push("Could not compute."); }
    setCont(log);
  };

  const s = game.s;
  const pendKey = s && s.pend ? s.pend.kind : ultraOpen ? "ultra-discard" : "";
  useEffect(() => {
    if (!pendKey) return;
    const t = globalThis as unknown as { setTimeout: (h: () => void, ms: number) => unknown };
    t.setTimeout(() => scrollToId("picker"), 60); t.setTimeout(() => scrollToId("picker"), 350); t.setTimeout(() => scrollToId("picker"), 800);
  }, [pendKey]);
  const legal = s ? legalActions(s) : [];
  const showS: S | null = view >= 0 && game.steps[view] ? game.steps[view].before.s : s;

  // ---------- pending choice UI (tap chips, then confirm)
  const chip = (label: string, on: boolean, onClick: () => void, key: string | number, disabled: boolean = false): React.ReactNode => (
    <button key={key} type="button" onClick={onClick} disabled={disabled} aria-pressed={on} style={{
      cursor: disabled ? "default" : "pointer", padding: "8px 12px", borderRadius: 999, fontSize: 14, lineHeight: "18px",
      border: "2px solid " + (on ? theme.text.accent : theme.border.default),
      background: on ? theme.text.accent : "transparent", color: on ? theme.text.onPrimary : theme.text.primary, opacity: disabled ? 0.45 : 1 }}>
      {(on ? "\u2713 " : "") + label}
    </button>
  );
  const pendUI = (): React.ReactNode => {
    if (!s || !s.pend) return null;
    const kind = s.pend.kind;
    const deckLine = kind === "dusk" ? "Bottom 7 cards: " + fmtCounts(s.pend.seen as number[]) : "Your deck: " + fmtCounts(s.K);
    if (kind === "ultra" || kind === "meowth" || kind === "dusk" || kind === "poffin") {
      const opts = choiceOptions(s);
      return <div id="picker" style={{ display: "flex", flexDirection: "column", gap: 8, scrollMarginTop: 12, paddingTop: 8 }}>
        <div style={{ fontSize: 13, fontWeight: 600, color: theme.text.accent }}>Finish or cancel this search to keep playing.</div>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "center" }}>
          <Text>{kind === "ultra" ? "Tap the card to take:" : kind === "meowth" ? "Tap the Supporter to take:" : kind === "dusk" ? "Tap the card to take:" : "Tap the Pokémon to bench:"}</Text>
          {kind === "dusk" ? <span style={{ fontSize: 13, color: theme.text.primary, padding: "4px 10px", border: "1px solid " + theme.border.default, borderRadius: 8 }}>{deckLine}</span> : null}
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "flex-start" }}>{opts.map((o: number[], i: number) => <OptionTile key={i} o={o} w={84} onClick={() => doAct({ k: "choose", ch: o })} />)}</div>
        {kind === "dusk" ? null : <details><summary style={{ cursor: "pointer", fontSize: 13, color: sec(theme) }}>Show deck</summary><Text>{deckLine}</Text></details>}
      </div>;
    }
    const D = s.K;
    const all: number[] = []; for (let i = 0; i < N; i++) all.push(i);
    let labels: string[] = []; let pools: number[][] = [];
    if (kind === "hilda") { labels = ["Evolution Pokémon", "Energy"]; pools = [EVO_L, [IGNITION, NEO]]; }
    else if (kind === "dawn") { labels = ["Basic", "Stage 1", "Stage 2"]; pools = [BASIC_L, [DUSCLOPS], [DUSKNOIR, TALON]]; }
    else { labels = ["Cards (up to 2)"]; pools = [all]; }
    const verb = kind === "hunt" ? "Talon Hunt takes " : kind === "hilda" ? "Hilda finds " : "Dawn finds ";
    const legal = (ch: number[]): boolean => checkChoice(s, ch) === null;
    const toggleCat = (pool: number[], id: number): void => {
      const others = pick.filter((x: number) => pool.indexOf(x) < 0);
      setPick(pick.indexOf(id) >= 0 ? others : others.concat([id]));
    };
    const toggleHunt = (id: number): void => {
      const n = pick.filter((x: number) => x === id).length;
      if (n > 0 && (n >= 2 || pick.length >= 2)) { const i = pick.indexOf(id); setPick(pick.filter((_: number, j: number) => j !== i)); return; }
      if (pick.length >= 2) return;
      const next = pick.concat([id]).sort((x: number, y: number) => x - y);
      if (legal(next)) setPick(next);
    };
    const ch = pick.slice().sort((x: number, y: number) => x - y);
    const ok = legal(ch);
    return <div id="picker" style={{ display: "flex", flexDirection: "column", gap: 10, scrollMarginTop: 12, paddingTop: 8 }}>
      <div style={{ fontSize: 13, fontWeight: 600, color: theme.text.accent }}>Finish or cancel this search to keep playing.</div>
      {kind === "hunt" ? <Row>
        <Button label={"Confirm (" + ch.length + "/2)"} variant="primary" disabled={!ch.length || !ok} onClick={() => doAct({ k: "choose", ch })} />
        {checkChoice(s, []) === null ? <Button label="Take nothing" variant="quiet" onClick={() => doAct({ k: "choose", ch: [] })} /> : null}
        {pick.length ? <Button label="Clear selection" variant="quiet" onClick={() => setPick([])} /> : null}
      </Row> : <Row>
        <Button label={verb + (ch.length ? ch.map((i: number) => DN[i]).join(", ") : "nothing")} variant="primary" disabled={!ok} onClick={() => doAct({ k: "choose", ch })} />
        {pick.length ? <Button label="Clear selection" variant="quiet" onClick={() => setPick([])} /> : null}
      </Row>}
      {labels.map((l: string, j: number) => <div key={j} style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <div style={{ fontSize: kind === "hunt" ? 16 : 13, fontWeight: kind === "hunt" ? 700 : 400, color: kind === "hunt" ? theme.text.primary : sec(theme) }}>{kind === "hunt" ? "Pick up to 2 cards" : l + " (tap one, or leave empty)"}</div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "flex-start" }}>{pools[j].filter((i: number) => D[i] > 0).map((i: number) => {
          const cnt = pick.filter((x: number) => x === i).length;
          return <TapCard key={j + "-" + i} c={i} w={84} on={cnt > 0} legal onClick={() => (kind === "hunt" ? toggleHunt(i) : toggleCat(pools[j], i))} caption={D[i] + " in deck" + (cnt > 1 ? " \u00b7 \u00d72 chosen" : cnt > 0 ? " \u00b7 chosen" : "")} />;
        })}</div>
      </div>)}
      <Text>{"Selected: " + (ch.length ? ch.map((i: number) => DN[i]).join(", ") : "nothing")}</Text>
      <details><summary style={{ cursor: "pointer", fontSize: 13, color: sec(theme) }}>Show deck</summary><Text>{deckLine}</Text></details>
    </div>;
  };

  const ultraUI = (): React.ReactNode => {
    if (!s || !ultraOpen) return null;
    const cards = expand(s.hand); let skipped = false;
    const pos: { idx: number; c: number }[] = [];
    cards.forEach((c: number, idx: number) => { if (c === ULTRA && !skipped) { skipped = true; return; } pos.push({ idx, c }); });
    const chosen = ultraSel.map((i: number) => cards[i]);
    const ready = ultraSel.length === 2;
    return <div id="picker" style={{ display: "flex", flexDirection: "column", gap: 8, scrollMarginTop: 12, paddingTop: 8 }}>
      <div style={{ fontSize: 13, fontWeight: 600, color: theme.text.accent }}>Finish or cancel this search to keep playing.</div>
      <Text>Ultra Ball: tap the 2 other cards from your hand to discard, then confirm.</Text>
      <div style={{ display: "flex", gap: 8, overflowX: "auto", paddingBottom: 6, alignItems: "flex-start" }}>{pos.map((p: { idx: number; c: number }) => <TapCard key={p.idx} c={p.c} w={90} on={ultraSel.indexOf(p.idx) >= 0} legal dim={ultraSel.length >= 2 && ultraSel.indexOf(p.idx) < 0} caption={ultraSel.indexOf(p.idx) >= 0 ? "discard" : undefined} onClick={() => {
        if (ultraSel.indexOf(p.idx) >= 0) setUltraSel(ultraSel.filter((x: number) => x !== p.idx));
        else if (ultraSel.length < 2) setUltraSel(ultraSel.concat([p.idx]));
      }} />)}</div>
      <Text>{"Discarding: " + (chosen.length ? chosen.map((i: number) => DN[i]).join(", ") : "nothing yet") + (ready ? "" : " (" + (2 - chosen.length) + " more)")}</Text>
      <Row>
        <Button label={ready ? "Play Ultra Ball (discard " + chosen.map((i: number) => DN[i]).join(", ") + ")" : "Play Ultra Ball"} variant="primary" disabled={!ready}
          onClick={() => doAct({ k: "ultra", d1: Math.min(chosen[0], chosen[1]), d2: Math.max(chosen[0], chosen[1]) })} />
        <Button label="Cancel" variant="quiet" onClick={() => { setUltraOpen(false); setUltraSel([]); }} />
      </Row>
    </div>;
  };

  const pill = (label: string, status: string): React.ReactNode => (
    <span style={{ fontSize: 12, padding: "3px 9px", borderRadius: 999, border: "1px solid " + theme.border.default, color: /available|^free/.test(status) && !/not available|no Benched|needs/.test(status) ? theme.text.primary : sec(theme), textDecoration: status === "used" ? "line-through" : "none" }}>{label + ": " + status}</span>
  );
  // ---------- tap to play: which legal actions belong to which card
  const SRC_K: { [c: number]: string } = { [HILDA]: "hilda", [DAWN]: "dawn", [LILLIE]: "lillie", [JUDGE]: "judge", [BOSS]: "boss", [BLACKBELT]: "blackbelt", [DUSKBALL]: "dusk", [POFFIN]: "poffin", [STRETCHER]: "stretcher", [JAMMING]: "jamming", [CANDY]: "candy" };
  const SRC: { [k: string]: number } = { hilda: HILDA, dawn: DAWN, lillie: LILLIE, judge: JUDGE, boss: BOSS, blackbelt: BLACKBELT, dusk: DUSKBALL, poffin: POFFIN, stretcher: STRETCHER, jamming: JAMMING, candy: CANDY, switch: SWITCH, evolve: DUSCLOPS, dive: TALON };   // Excited Dive plays Talonflame ex from hand: without this the hand card looked faded although dive was legal
  const srcCard = (a: Act): number => a.k === "bench" || a.k === "bench_nt" ? (a.p as number) : a.k === "attach" ? (a.e as number) : SRC[a.k] !== undefined ? SRC[a.k] : -1;
  const QUICK = ["errand", "dive", "retreat", "hunt", "end"];
  const stepDetails = (a: Ana, i: number): React.ReactNode => {
    const ord: Order = game.first ? "first" : "second";
    const flagged = a.mark === "mistake" || a.mark === "close" || a.mark === "small";
    const c0 = flagged ? cardFor(a.tag, ord) : undefined; const nT = flagged && !c0 ? nearRule(a, ord) : ""; const rc = c0 || (nT ? cardFor(nT, ord) : undefined);
    const ln = { fontSize: 13, color: sec(theme) } as const;
    return <details><summary style={{ cursor: "pointer", fontSize: 13, color: sec(theme) }}>Details</summary><div style={{ display: "flex", flexDirection: "column", gap: 4, marginTop: 4 }}>
      <div style={ln}>{"Your move: " + game.steps[i].text}</div>
      {flagged && a.bestText ? <div style={ln}>{"Best move: " + a.bestText}</div> : null}
      {flagged ? <div style={ln}>{"How sure: " + confWord(a) + ". " + whyText(a, ord)}</div> : null}
      {noteShown(a) ? <div style={ln}>{noteShown(a)}</div> : null}
      {a.sure ? <div style={ln}>{"Numbers: " + a.sure}</div> : null}
      {rc ? <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}><span style={ln}>{(c0 ? "Rule: \u201c" : "Nearest rule: \u201c") + rc.title + "\u201d"}</span>{badgeOf(rc)}{learnLink(rc.tag)}</div> : null}
      {a.pen ? <div style={ln}>{"Points lost: " + a.pen}</div> : null}
    </div></details>;
  };
  const tryAgain = (i: number, show: boolean): void => {
    const a = ana[i]; const st = game.steps[i];
    let c = -1; try { if (a && a.bAct) c = srcCard(a.bAct); } catch (e) { c = -1; }
    playOnFrom(i);
    setHint(show && a ? { c, text: "Better move: " + a.bestText + "." } : null);
    setMsg(show ? "" : "Try step " + (i + 1) + " again: you are back before \u201c" + (st ? st.text : "") + "\u201d.");
    setFixIdx(0);
    later(() => scrollToId("handrow"));
  };
  const ultraOk = (st: S): boolean => st.hand[ULTRA] > 0 && sum(st.hand) >= 3;
  const handActs = (c: number): Act[] => legal.filter((a: Act) => srcCard(a) === c);
  const targetActs = (key: string, st: S): Act[] => legal.filter((a: Act) => a.k === "attach" && (key === "a" ? a.t === "A" : key.charAt(0) === "b" && a.t !== "A" && st.bench[Number(key.slice(2))] !== undefined && entryEq(a.t as Entry, st.bench[Number(key.slice(2))])));
  // why a tapped hand card can't be played right now (a tap must always act, open the action row, or say why)
  const whyNot = (c: number): string => {
    if (!s) return "";
    let r: string | null = null;
    if (c === SWITCH) r = s.bench.length === 0 ? "no Benched Pok\u00e9mon to switch to" : null;
    else if (c === IGNITION || c === NEO) r = s.att ? "the Energy attachment was already used this turn" : null;
    else if (c === STRETCHER) r = !POKEMON_L.some((i: number) => s.disc[i] > 0) ? "no Pok\u00e9mon in the discard pile to take" : null;
    else if (c === ULTRA) r = sum(s.hand) < 3 ? "needs 2 other cards in hand to discard" : null;
    else if (c === DUSCLOPS) { try { r = check(s, { k: "evolve" }); } catch (e) { r = null; } }
    else if (c === DUSKNOIR) { try { r = check(s, { k: "candy" }); } catch (e) { r = null; } if (r) r = "Dusknoir comes in with Rare Candy. " + r; }
    else if (c === TALON) { try { r = check(s, { k: "dive" }); } catch (e) { r = null; } }
    else {
      const probe: Act | null = BASIC_L.indexOf(c) >= 0 ? { k: "bench", p: c } : SRC_K[c] ? { k: SRC_K[c] } : null;
      try { r = probe ? check(s, probe) : null; } catch (e) { r = null; }
    }
    if (!r) r = s.done ? "your turn is over (Undo or Back to my hand to change it)" : specificWhy(s, c);
    return NAMES[c] + ": not now. " + r.charAt(0).toUpperCase() + r.slice(1) + ".";
  };
  const tapHand = (c: number, key: string): void => {
    if (!s) return;
    if (s.pend || ultraOpen) { setTapMsg("Finish or cancel the search above first, then play " + NAMES[c] + "."); scrollToId("picker"); return; }
    if (c === ULTRA && ultraOk(s)) { setUltraOpen(true); setUltraSel([]); setSel(""); setTapMsg(""); return; }
    const acts = handActs(c);
    if (acts.length === 1) { setTapMsg(""); keepFlash.current = true; setFlash(fmtAction(acts[0], s)); doAct(acts[0]); return; }   // exactly one legal move: play on a single tap (Undo is right below)
    if (acts.length === 0) { setSel(""); setTapMsg(whyNot(c)); return; }
    setTapMsg(""); setSel(key); later(() => scrollToId("actrow"));
  };
  const tapPoke = (key: string, st: S): void => {
    if (s && (s.pend || ultraOpen)) { setTapMsg("Finish or cancel the search above first."); scrollToId("picker"); return; }
    const acts = targetActs(key, st);
    if (acts.length === 0) { setTapMsg("Nothing to attach to this Pokémon right now (no Energy in hand, or the Energy attachment is used)."); return; }
    setTapMsg("");
    if (acts.length === 1) { keepFlash.current = true; setFlash(fmtAction(acts[0], st)); doAct(acts[0]); return; }
    setSel(sel === key ? "" : key);
  };
  const board = (st: S, tap: boolean): React.ReactNode => (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ display: "flex", gap: 24, flexWrap: "wrap", alignItems: "flex-start" }}>
        <div><div style={{ fontSize: 13, color: sec(theme), marginBottom: 4 }}>Active</div>{st.act ? (tap
          ? <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 2 }}><TapCard c={st.act[0]} w={130} on={sel === "a"} legal={targetActs("a", st).length > 0} onClick={() => tapPoke("a", st)} /><div style={{ fontSize: 12, color: sec(theme), maxWidth: 130, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{NAMES[st.act[0]] + (energyLabel(st.act) ? " " + energyLabel(st.act) : "")}</div></div>
          : <PokeView e={st.act} w={130} />) : null}</div>
        <div><div style={{ fontSize: 13, color: sec(theme), marginBottom: 4 }}>Bench ({st.bench.length}/5)</div><div style={{ display: "flex", gap: 8, overflowX: "auto", paddingBottom: 4, alignItems: "flex-start" }}>{st.bench.map((e: Entry, i: number) => tap
          ? <div key={i} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 2 }}><TapCard c={e[0]} w={96} on={sel === "b:" + i} legal={targetActs("b:" + i, st).length > 0} onClick={() => tapPoke("b:" + i, st)} /><div style={{ fontSize: 12, color: sec(theme), maxWidth: 96, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{NAMES[e[0]] + (energyLabel(e) ? " " + energyLabel(e) : "")}</div></div>
          : <PokeView key={i} e={e} w={96} />)}</div></div>
      </div>
      <div id="handrow" style={{ fontSize: 13, color: sec(theme) }}>{"Hand (" + sum(st.hand) + ")" + (tap ? ": tap a card to play it. Framed cards can be played; faded cards say why not." : "")}</div>
      {tap ? <div style={{ display: "flex", gap: 8, overflowX: "auto", paddingBottom: 8, paddingTop: 8, alignItems: "flex-start" }}>{expand(st.hand).map((c: number, i: number) => {
        const n = handActs(c).length + (c === ULTRA && ultraOk(st) ? 1 : 0);
        const key = "h:" + c + ":" + i;
        const hl = !!hint && hint.c === c && st.hand[c] > 0 && expand(st.hand).indexOf(c) === i;
        return <TapCard key={i} c={c} w={96} on={sel === key || hl} legal={n > 0} dim={n === 0} caption={n === 0 ? shortWhy(whyNot(c)) : hl ? "Better move" : undefined} onClick={() => tapHand(c, key)} />;
      })}</div> : <div style={{ display: "flex", gap: 8, overflowX: "auto", paddingBottom: 4 }}>{expand(st.hand).map((c: number, i: number) => <div key={i} style={{ flex: "0 0 auto" }}><CardView c={c} w={96} /></div>)}</div>}
      {hint && tap ? <div role="status" style={{ fontSize: 15, fontWeight: 600, color: theme.text.accent }}>{hint.text}</div> : null}
      {tapMsg && view < 0 ? <div role="status" style={{ fontSize: 14, fontWeight: 600, color: theme.text.primary, border: "1px solid " + theme.border.default, borderRadius: 8, padding: "6px 10px" }}>{tapMsg}</div> : null}
      {tap && sel ? (() => {
        const isHand = sel.charAt(0) === "h"; const cc = isHand ? Number(sel.split(":")[1]) : -1;
        const bi = sel.charAt(0) === "b" ? Number(sel.slice(2)) : -1;
        // a stale selection (the position just changed) is cleared by the effect above; render nothing meanwhile
        if ((isHand && !(st.hand[cc] > 0)) || (bi >= 0 && !st.bench[bi]) || (sel === "a" && !st.act)) return null;
        const acts = isHand ? handActs(cc) : targetActs(sel, st);
        const title = isHand ? NAMES[cc] : (sel === "a" && st.act ? NAMES[st.act[0]] + " (Active)" : NAMES[st.bench[bi][0]]);
        return <div id="actrow" style={{ display: "flex", flexDirection: "column", gap: 6, padding: "10px 12px", border: "2px solid " + theme.text.accent, borderRadius: 10 }}>
          <div style={{ fontSize: 14, fontWeight: 600, color: theme.text.primary }}>{title + (acts.length ? ": choose" : ": nothing to do with this card right now")}</div>
          <Row>{acts.map((a: Act, i: number) => <Button key={i} label={fmtAction(a, st)} variant="primary" onClick={() => doAct(a)} />)}<Button label="Close" variant="quiet" onClick={() => setSel("")} /></Row>
        </div>;
      })() : null}
      <div style={{ fontSize: 13, color: sec(theme) }}>{"Deck " + deckSize(st) + " cards · 6 Prize cards face down · Discard (" + sum(st.disc) + "): " + fmtCounts(st.disc) + " · Stadium: " + (st.stad === 2 ? "Jamming Tower (yours)" : st.stad === 1 ? "Team Rocket's Watchtower (opponent's)" : "none")}</div>
      <Row>
        {pill("Supporter", st.first && st.turn === 1 ? "not allowed (going first, turn 1)" : st.sup ? "used" : "available")}
        {pill("Energy attachment", st.att ? "used" : "available")}
        {pill("Attack", attackLine(st))}
        {pill("Retreat", retreatLine(st))}
        {pill("Run Errand", st.err ? "used" : !(st.act && st.act[0] === KANGA) ? "needs Mega Kangaskhan ex Active" : watchtower(st) ? "blocked by Team Rocket's Watchtower" : "available")}
      </Row>
    </div>
  );

  const markStatus = (m: string): React.ReactNode => m === "ok" ? <Status tone="success">{"\u2713 Good"}</Status> : m === "small" || m === "close" ? <Status tone="warning">{"! Maybe better"}</Status> : m === "mistake" ? <Status tone="danger">{"\u2717 Fix this"}</Status> : <Status tone="neutral">Only move</Status>;

  // ---------- action buttons grouped (2)
  const GROUPS: { name: string; ks: string[] }[] = [
    { name: "Pokémon", ks: ["bench", "bench_nt", "dive", "candy", "evolve"] },
    { name: "Trainer cards", ks: ["ultra", "dusk", "poffin", "hilda", "dawn", "lillie", "judge", "boss", "blackbelt", "stretcher", "jamming"] },
    { name: "Ability", ks: ["errand"] },
    { name: "Energy / Retreat", ks: ["attach", "retreat", "switch"] },
    { name: "Finish", ks: ["hunt", "end"] },
  ];
  const sheetStyle: React.CSSProperties = narrowApp ? { position: "fixed", left: 0, right: 0, bottom: 0, zIndex: 30, maxHeight: "70vh", overflowY: "auto", background: "Canvas", borderTop: "1px solid " + theme.border.default, borderRadius: "16px 16px 0 0", padding: 12, boxShadow: "0 -6px 18px rgba(0,0,0,0.3)" } : { border: "1px solid " + theme.border.default, borderRadius: 12, padding: 12 };
  const quickButtons = (): React.ReactNode => {
    if (!s) return null;
    const q = legal.filter((a: Act) => QUICK.indexOf(a.k) >= 0);
    const ab = q.filter((a: Act) => a.k === "errand" || a.k === "dive"); const rt = q.filter((a: Act) => a.k === "retreat"); const fin = q.filter((a: Act) => a.k === "hunt");
    const blk = (name: string, xs: Act[]): React.ReactNode => xs.length ? <div key={name} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
      <div style={{ fontSize: 12, fontWeight: 600, color: sec2(theme), textTransform: "uppercase", letterSpacing: 0.4 }}>{name}</div>
      <Row>{xs.map((a: Act, i: number) => <Button key={i} label={a.k === "end" ? "End turn" : fmtAction(a, s)} variant={a.k === "hunt" || a.k === "end" ? "primary" : undefined} onClick={() => doAct(a)} />)}</Row>
    </div> : null;
    return <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div style={{ display: "flex", gap: 20, flexWrap: "wrap", alignItems: "flex-start" }}>{blk("Abilities", ab)}{blk("Retreat", rt)}{blk("Finish", fin)}</div>
      <Row><Button label={showList ? "Hide the full list of moves" : "Show every move as a button"} variant="quiet" onClick={() => setShowList(!showList)} /></Row>
      {showList ? actionGroups() : null}
    </div>;
  };
  const actionGroups = (): React.ReactNode => {
    if (!s) return null;
    const items: { a: Act; node: React.ReactNode }[] = legal.map((a: Act, i: number) => ({ a, node:
      <Button key={"a" + i} label={a.k === "end" ? "End turn" : fmtAction(a, s)} variant={a.k === "hunt" || a.k === "end" ? "primary" : undefined} onClick={() => doAct(a)} /> }));
    if (s.hand[ULTRA] > 0 && sum(s.hand) >= 3 && !ultraOpen) items.push({ a: { k: "ultra" }, node: <Button key="ub" label="Ultra Ball…" onClick={() => { setUltraOpen(true); setUltraSel([]); }} /> });
    const used: { [k: number]: boolean } = {};
    return <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      {GROUPS.map((g: { name: string; ks: string[] }) => {
        const mine = items.filter((x: { a: Act }, i: number) => g.ks.indexOf(x.a.k) >= 0 && !used[i]);
        items.forEach((x: { a: Act }, i: number) => { if (g.ks.indexOf(x.a.k) >= 0) used[i] = true; });
        if (!mine.length) return null;
        return <div key={g.name} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          <div style={{ fontSize: 12, fontWeight: 600, color: sec2(theme), textTransform: "uppercase", letterSpacing: 0.4 }}>{g.name}</div>
          <Row>{mine.map((x: { node: React.ReactNode }) => x.node)}</Row>
        </div>;
      })}
    </div>;
  };

  // ---------- progress aggregates
  const ordOf = (h: Rec): Order => (h.order === "first" ? "first" : "second");
  const histO = hist.filter((h: Rec) => ordOf(h) === order);
  const byMode = ORDERS.map((o: { value: Order; label: string }) => MODES.map((m: { value: Mode; label: string }) => { const r = hist.filter((h: Rec) => h.mode === m.value && ordOf(h) === o.value); return { label: m.label, n: r.length, avg: r.length ? r.reduce((t: number, h: Rec) => t + h.score, 0) / r.length : 0, o: o.label }; })).reduce((a: { label: string; n: number; avg: number; o: string }[], b: { label: string; n: number; avg: number; o: string }[]) => a.concat(b), []).filter((x: { n: number }) => x.n > 0);
  const tagCount: { [t: string]: number } = {}; for (const h of histO) for (const t of h.tags) tagCount[t] = (tagCount[t] || 0) + 1;
  const tagBars = Object.keys(tagCount).sort((a: string, b: string) => tagCount[b] - tagCount[a]).slice(0, 8).map((t: string) => ({ label: TAGNAME[t] || t, value: tagCount[t], display: String(tagCount[t]) }));
  const recent = histO.slice(-40);
  const handReport = (): string => {
    const L: string[] = [];
    const ver = "v61";
    const qn = quality === "quick" ? "Quick" : quality === "thorough" ? "Deep" : "Normal";
    L.push("Opening trainer hand report (" + ver + ")");
    L.push("Play order: going " + (game.first ? "first" : "second") + (game.mode === "hunt" ? " | Talon Hunt drill" : "") + " | Grading: " + qn);
    L.push("Starting 7: " + expand(game.hand7).map((c: number) => NAMES[c]).join(", "));
    if (game.mull > 0) L.push("Mulligans: " + game.mull);
    if (game.drew >= 0) L.push("Drew for the turn: " + NAMES[game.drew]);
    const s0 = game.steps.length ? game.steps[0].before.s : s;
    if (s0) {
      L.push("Setup: Active " + (s0.act ? NAMES[s0.act[0]] : "-") + "; Bench " + (s0.bench.length ? s0.bench.map((e: Entry) => NAMES[e[0]]).join(", ") : "empty"));
      L.push("Deck " + deckSize(s0) + " cards, 6 Prize cards face down (prizes hidden until a card is revealed)");
    }
    const markName = (m: string): string => m === "mistake" ? "Fix this" : m === "close" || m === "small" ? "Maybe better" : m === "forced" ? "Only move" : "Good";
    game.steps.forEach((stp: Step, i: number) => {
      const a = ana[i]; if (!a) return;
      L.push("");
      L.push((i + 1) + ". [" + markName(a.mark) + "] " + stp.text);
      if (a.mark !== "forced") {
        L.push("   Your line: " + stp.text);
        if (a.mark !== "ok" && a.bestText) L.push("   Best line: " + a.bestText);
      }
      const ord: Order = game.first ? "first" : "second";
      if (a.mark === "mistake" || a.mark === "close") L.push("   Reason: " + plainReason(a, ord));
      if (a.mark === "close") L.push("   Confidence: " + confWord(a));
      if (a.mark === "mistake" || a.mark === "close") L.push("   Details: " + whyText(a, ord));
      const ns = noteShown(a); if (ns) L.push("   Note: " + ns);
      if (a.sure) L.push("   How sure: " + a.sure);
      if (a.mark === "mistake" || a.mark === "close") {
        const c0 = cardFor(a.tag, ord); const nT = c0 ? "" : nearRule(a, ord); const rc = c0 || (nT ? cardFor(nT, ord) : undefined);
        if (rc) L.push("   " + (c0 ? "Rule: " : "Nearest rule: ") + rc.title + " (" + (rc.badge === "solid" ? "Sure" : rc.badge === "likely" ? "Probably" : "Coin flip") + ")");
      }
      if (a.pen) L.push("   Points given up: " + a.pen);
    });
    L.push("");
    L.push("Score: " + score + " / 100 (points given up: " + totalPen + ")");
    if (s) L.push("Result: " + (game.first ? "turn-2 " : "") + "Talon Hunt " + (s.hunted ? "yes" : "no") + "; Dusknoir ready " + (readyAny(s) ? "yes" : "no"));
    return L.join("\n");
  };
  const copyReport = (): void => {
    const txt = handReport();
    const nav = (globalThis as unknown as { navigator?: { clipboard?: { writeText(t: string): Promise<void> } } }).navigator;
    const fallback = (): void => { setReportTxt(txt); setReportMsg("Copying is blocked in this view, so the report is in the box below: tap it, select all and copy."); };
    try {
      if (nav && nav.clipboard && nav.clipboard.writeText) nav.clipboard.writeText(txt).then(() => { setReportMsg("Copied \u2713"); setReportTxt(""); }, fallback);
      else fallback();
    } catch (e) { fallback(); }
  };
  const copyProgress = (): void => {
    const txt = JSON.stringify(hist);
    const nav = (globalThis as unknown as { navigator?: { clipboard?: { writeText(t: string): Promise<void> } } }).navigator;
    const fallback = (): void => { setExportTxt(txt); setCopyMsg("Copying is blocked in this view (the page runs in a sandboxed frame without clipboard access), so the export is in the box below: tap it, select all and copy."); };
    try {
      if (nav && nav.clipboard && nav.clipboard.writeText) nav.clipboard.writeText(txt).then(() => { setCopyMsg("Copied \u2713"); setExportTxt(""); }, fallback);
      else fallback();
    } catch (e) { fallback(); }
  };
  const jumpToRule = (o: Order, tag: string): void => {
    setLearnOrder(o); setRuleOpen(o + "-" + tag); setRuleShut(""); setFromHand(true);
    const go = (): void => {
      try {
        const doc = (globalThis as unknown as { document?: { getElementById(id: string): ({ scrollIntoView(x?: unknown): void } & { open?: boolean }) | null } }).document;
        const el = doc ? doc.getElementById("rule-" + o + "-" + tag) : null;
        if (el) {
          el.open = true; el.scrollIntoView({ behavior: "smooth", block: "start" });
          const st = (el as unknown as { style?: { outline: string; outlineOffset: string } }).style;
          if (st) { st.outline = "3px solid " + theme.text.accent; st.outlineOffset = "2px"; (globalThis as unknown as { setTimeout: (h: () => void, ms: number) => unknown }).setTimeout(() => { st.outline = ""; }, 1800); }
        }
      } catch (e) { /* scrolling not available */ }
    };
    later(go); (globalThis as unknown as { setTimeout: (h: () => void, ms: number) => unknown }).setTimeout(go, 250);
  };
  const learnLink = (tag: string): React.ReactNode => {
    const c = cardFor(tag, game.first ? "first" : "second");
    if (!c) return null;
    return <button type="button" onClick={() => jumpToRule(c.order, c.tag)} style={{ fontSize: 13, color: theme.text.accent, background: "transparent", border: "none", padding: 0, cursor: "pointer", textDecoration: "underline" }}>See rule in Learn</button>;
  };

  return (
    <Page title="Opening trainer: Talonflame ex / Dusknoir" summary="Deal a hand from the Talonflame ex / Dusknoir deck list, play your opening going second (turn 1) or going first (turns 1 and 2), see every step graded against the solver, and learn the rule behind each mistake." width="wide">
      <Section id="practice" heading="Practice" actions={<Button label="Deal new hand" icon="refresh" variant="primary" onClick={() => newHand()} />}>
        <Row>
          <Segmented<Order> options={ORDERS} value={order} onChange={(v: Order) => {
            if (v === order) { setOrderAsk(null); return; }
            // switching play order mid-hand deals a fresh hand, so ask first instead of throwing the hand away
            if (game.phase !== "idle") { setOrderAsk(v); return; }
            setOrder(v);
          }} />
          <div role="tablist" aria-label="Hand type" style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>{MODES.map((m: { value: Mode; label: string }) => <button key={m.value} type="button" role="tab" aria-selected={m.value === mode} data-label={m.label} onClick={() => setMode(m.value)} style={{ padding: "5px 10px", borderRadius: 8, cursor: "pointer", fontSize: 14, fontWeight: m.value === mode ? 700 : 500, color: theme.text.primary, background: m.value === mode ? "color-mix(in srgb, " + theme.text.accent + " 16%, transparent)" : "transparent", border: "1px solid " + (m.value === mode ? theme.text.accent : theme.border.default) }}>{m.label}</button>)}</div>
          <Segmented<Quality> options={[{ value: "quick", label: "Quick" }, { value: "normal", label: "Normal" }, { value: "thorough", label: "Deep" }]} value={quality} onChange={(v: Quality) => setQuality(v)} />
        </Row>
        {orderAsk && game.phase !== "idle" ? <Row>
          <Text>{"Switch to " + (orderAsk === "first" ? "going first" : "going second") + "? The hand in progress will be thrown away and a fresh hand dealt."}</Text>
          <Button label={"Yes, switch to " + (orderAsk === "first" ? "going first" : "going second")} variant="primary" onClick={() => { const v = orderAsk; setOrderAsk(null); setOrder(v); newHand(v); setMsg("Play order changed to " + (v === "first" ? "going first" : "going second") + ": a fresh hand was dealt."); }} />
          <Button label="Keep this hand" variant="quiet" onClick={() => setOrderAsk(null)} />
        </Row> : null}
        <Text>{MODE_HELP[mode]}</Text>
        <details><summary style={{ cursor: "pointer", fontSize: 13, color: sec(theme) }}>About grading speed</summary><div style={{ fontSize: 13, color: sec(theme), marginTop: 4 }}>{QUAL_HELP}</div></details>
        {fellBack && game.phase !== "idle" ? <Callout lead="Drill mode not matched." tone="warning">After 20,000 tries no deal fitted this drill mode, so this is a random hand.</Callout> : null}
        {order === "first" ? <Text>Going first: on turn 1 you can't play a Supporter or attack (so no Talon Hunt), and nothing can evolve or use Rare Candy until turn 2. You play turn 1, the opponent's turn is skipped, then you play turn 2; the goal is a turn-2 Talon Hunt with Dusknoir in play or ready.</Text> : null}
        {game.phase === "idle" ? <Text>Pick a drill mode and press Deal new hand. The deck order stays hidden; the page only uses it to resolve draws and searches, as a real shuffle would.</Text> : null}
        {game.phase !== "idle" && game.mull > 0 ? <Text>{(game.mull > 1 ? "Mulligan x" + game.mull + ": the" : "Mulligan: the") + " first 7 had no Basic Pokémon, so " + (game.mull > 1 ? "they were" : "it was") + " redealt (" + game.mullHands.map((h: number[]) => h.map((c: number) => DN[c]).join(", ")).join(" | ") + ")."}</Text> : null}
        {game.phase === "setup" ? <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <Text>Your opening 7. Choose your Active Pokémon (Basics you don't pick stay in hand and can be benched during the turn; keep Meowth ex in hand so its Last-Ditch Catch can trigger).</Text>
          <Row>{expand(game.hand7).map((c: number, i: number) => <CardView key={i} c={c} w={90} />)}</Row>
          <Row>{BASIC_L.filter((p: number) => game.hand7[p] > 0).map((p: number) => <Button key={p} label={"Active: " + NAMES[p]} onClick={() => chooseActive(p)} />)}</Row>
        </div> : null}
        {(game.phase === "play" || game.phase === "done") && showS ? <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          {view >= 0 ? <Callout lead={"Rewound to before step " + (view + 1) + "."}>You are looking at the position before "{game.steps[view].text}". Play on from here, or see what the solver would do.</Callout> : null}
          <Text>{(game.first ? "Going first \u00b7 turn " : "Going second \u00b7 turn ") + showS.turn + (game.first && showS.turn === 1 ? " (no Supporter, no attack)" : "")}</Text>
          {game.drew >= 0 && view < 0 && game.steps.length === 0 ? <Text>{"You drew " + NAMES[game.drew] + " for the turn."}</Text> : null}
          {game.phase === "done" && view < 0 ? (() => {
            const played = (k: string): boolean => game.steps.some((x: Step) => x.act.k === k);
            const src: string[] = []; if (played("errand")) src.push("Run Errand"); if (played("lillie")) src.push("Lillie's Determination (8 cards with 6 Prizes left)"); if (played("hunt")) src.push("Talon Hunt");
            return <Text>{"Final position at the end of your turn" + (game.first ? " (turn 2)" : "") + (src.length ? ". The hand count includes cards drawn by " + (src.length > 1 ? src.slice(0, -1).join(", ") + " and " + src[src.length - 1] : src[0]) : "") + "."}</Text>;
          })() : null}
          {board(showS, view < 0 && game.phase === "play" && !!s)}
          {flash && view < 0 ? <div role="status" style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", fontSize: 14, color: theme.text.primary }}>
            <span>{pastTense(flash)}</span>
            {game.steps.length ? <button type="button" onClick={() => { setFlash(""); undoLast(); }} style={{ fontSize: 14, color: theme.text.accent, background: "transparent", border: "none", padding: 0, cursor: "pointer", textDecoration: "underline" }}>Undo</button> : null}
          </div> : null}
          {view < 0 && game.phase === "play" && s ? <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {s.pend ? <div style={sheetStyle}>{pendUI()}</div> : quickButtons()}
            {ultraOpen ? <div style={sheetStyle}>{ultraUI()}</div> : null}
            {!s.pend && !ultraOpen ? <div style={{ position: "sticky", bottom: 0, zIndex: 10, background: "Canvas", borderTop: "1px solid " + theme.border.default, padding: "8px 0", display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
              {game.steps.length ? <Button label="Undo" variant="quiet" onClick={undoLast} /> : null}
              {legal.filter((a: Act) => a.k === "end").slice(0, 1).map((a: Act, i: number) => <Button key={"end" + i} label="End turn" variant="primary" onClick={() => doAct(a)} />)}
            </div> : game.steps.length ? <Row><Button label="Cancel this search (undo the card)" variant="quiet" onClick={undoLast} /></Row> : null}
            {msg ? <Text>{msg}</Text> : null}
          </div> : null}
          {view >= 0 ? <Row>
            <Button label="Play on from here" variant="primary" onClick={() => playOnFrom(view)} />
            <Button label="Show the solver's continuation" onClick={() => showContinuation(view)} />
            <Button label="Back to current position" variant="quiet" onClick={() => { setView(-1); setCont([]); }} />
          </Row> : null}
          {view >= 0 && ana[view] && ana[view].ranked.length ? <Table columns={game.mode === "hunt" ? ["Option at this point", "Score", "Next-turn plan", "Dusknoir ready"] : ["Option at this point", "Score", "Chance of Talon Hunt", "Chance of Talon Hunt and Dusknoir ready"]} rows={ana[view].ranked.map((r: { text: string; v: Val }) => [r.text, String(Math.round(r.v[0])), pct(r.v[1]), pct(r.v[2])])} /> : null}
          {cont.length ? <Callout lead="Solver continuation, played in this hand's real deck order:">{cont.join(" → ")}</Callout> : null}
        </div> : null}
        {game.steps.length ? <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <div style={{ fontSize: 13, color: theme.text.primary }}>Moves so far (tap to rewind)</div>
          {game.steps.map((st: Step, i: number) => <div key={i} style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", padding: "2px 6px", borderRadius: 6, background: "transparent", outline: view === i ? "2px solid " + theme.text.accent : "none" }}>
            {game.phase === "done" && ana[i] ? <span style={{ width: 92, minWidth: 92, flex: "0 0 92px", display: "inline-flex" }}>{markStatus(ana[i].mark)}</span> : null}
            <Button label={(i + 1) + ". " + (game.first ? "turn " + st.turn + ": " : "") + st.text} variant="quiet" onClick={() => rewindTo(i)} />
            {st.result ? <span style={{ fontSize: 13, color: sec(theme) }}>{st.result}</span> : null}
          </div>)}
          {view < 0 && game.phase === "done" ? <Row><Button label="Undo last step" variant="quiet" onClick={undoLast} /></Row> : null}
        </div> : null}
      </Section>

      {game.phase === "done" ? <Section id="feedback" heading="Review">
        {!analysisDone ? <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <div style={{ height: 10, borderRadius: 5, background: "transparent", overflow: "hidden", border: "1px solid " + theme.border.default }}>
            <div style={{ height: "100%", width: Math.round(100 * (ana.length + gradeProg) / Math.max(1, game.steps.length)) + "%", background: theme.text.accent }} />
          </div>
          <Text>{"Grading your moves: step " + Math.min(ana.length + 1, game.steps.length) + " of " + game.steps.length + ", " + Math.min(99, Math.round(100 * Math.max(0, Math.min(1, gradeProg)))) + "% of this step done"}</Text>
        </div> : null}
        {analysisDone ? <div style={{ display: "flex", gap: 16, alignItems: "center", flexWrap: "wrap" }}>
          <div style={{ fontSize: 44, fontWeight: 700, color: theme.text.primary, lineHeight: "48px" }}>{score + " / 100"}</div>
          <span style={{ fontSize: 14, fontWeight: 600, color: theme.text.primary }}>Hand result:</span>
          <Row>
            <Status tone={s && s.hunted ? "success" : "danger"}>{(game.first ? "Turn-2 Talon Hunt " : "Talon Hunt ") + (s && s.hunted ? "\u2714" : "\u2718")}</Status>
            {s ? <Status tone={readyAny(s) ? "success" : "danger"}>{"Dusknoir " + (game.first ? "set up at the end of turn 2 " : "ready for turn 2 ") + (readyAny(s) ? "\u2714" : "\u2718")}</Status> : null}
            {s && game.mode === "hunt" ? <Status tone={energyNext(s) ? "success" : "danger"}>{"Energy for the next attack " + (energyNext(s) ? "\u2714" : "\u2718")}</Status> : null}
          </Row>
        </div> : null}
        {analysisDone ? <details><summary style={{ cursor: "pointer", fontSize: 14, fontWeight: 600, color: theme.text.primary }}>How grading works</summary><div style={{ display: "flex", flexDirection: "column", gap: 4, marginTop: 6, fontSize: 14, color: theme.text.primary }}>
          <div>You start at 100.</div>
          <div>Each move is compared with the best move from the same spot, on the same shuffles.</div>
          <div>{"\u2713 Good: no clear difference. ! Maybe better: a small or unproven gap (costs up to 10). \u2717 Fix this: a clear gap (costs up to 40)."}</div>
          <div>Bigger gaps cost more points. One move never costs the whole hand.</div>
          <div>{game.mode === "hunt" ? "Goal in this drill: a good plan for next turn (Dusknoir line and Energy)." : "Goal: Talon Hunt " + (game.first ? "on turn 2" : "this turn") + ", and Dusknoir set up for next turn."}</div>
          {"" + totalPen !== "0" ? <div style={{ color: sec(theme), fontSize: 13 }}>{"Points lost on this hand: " + totalPen + "."}</div> : null}
        </div></details> : null}
        {analysisDone ? (() => {
          const ord: Order = game.first ? "first" : "second";
          const fixes = ana.map((a: Ana, i: number) => ({ a, i })).filter((x: { a: Ana }) => x.a.mark === "mistake" || x.a.mark === "close" || x.a.mark === "small").sort((p: { a: Ana; i: number }, q: { a: Ana; i: number }) => (stepPen(q.a) - stepPen(p.a)) || (p.i - q.i)).slice(0, 3);
          if (!fixes.length) return <Text>{"No moves to fix on this hand: every step was Good."}</Text>;
          const k = Math.min(fixIdx, fixes.length - 1); const x = fixes[k];
          return <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ fontSize: 15, fontWeight: 600, color: theme.text.primary }}>{(fixes.length === 1 ? "1 move" : fixes.length + " moves") + " to fix" + (fixes.length === 3 && ana.filter((a: Ana) => a.mark === "mistake" || a.mark === "close" || a.mark === "small").length > 3 ? " (the 3 biggest)" : "")}</div>
            <div style={{ border: "1px solid " + theme.border.default, borderRadius: 10, padding: "10px 12px", display: "flex", flexDirection: "column", gap: 8 }}>
              <div style={{ fontSize: 12, color: sec(theme) }}>{"Fix " + (k + 1) + " of " + fixes.length + " \u00b7 Step " + (x.i + 1) + " of " + game.steps.length}</div>
              <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>{markStatus(x.a.mark)}<span style={{ fontWeight: 600, color: theme.text.primary }}>{game.steps[x.i].text}</span>{x.a.mark !== "mistake" ? <span style={{ fontSize: 13, color: sec(theme) }}>{confWord(x.a)}</span> : null}</div>
              <div style={{ fontSize: 15, lineHeight: "22px", color: theme.text.primary }}>{plainReason(x.a, ord)}</div>
              <Row>
                <Button label="Try again" variant="primary" onClick={() => tryAgain(x.i, false)} />
                <Button label="Show better move" onClick={() => tryAgain(x.i, true)} />
                {fixes.length > 1 ? <Button label={k + 1 < fixes.length ? "Next fix" : "Back to fix 1"} variant="quiet" onClick={() => setFixIdx((k + 1) % fixes.length)} /> : null}
              </Row>
              {stepDetails(x.a, x.i)}
            </div>
          </div>;
        })() : null}
        {analysisDone ? <Row><Button label={showAll ? "Hide all steps" : "See all steps (" + ana.length + ")"} variant="quiet" onClick={() => setShowAll(!showAll)} /></Row> : null}
        {analysisDone && showAll ? <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {ana.map((a: Ana, i: number) => <div key={i} style={{ border: "1px solid " + theme.border.default, borderRadius: 8, padding: "8px 12px", display: "flex", flexDirection: "column", gap: 4 }}>
            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>{markStatus(a.mark)}<span style={{ fontWeight: 600, color: theme.text.primary }}>{(i + 1) + ". " + game.steps[i].text}</span></div>
            {a.mark === "mistake" || a.mark === "close" || a.mark === "small" ? <div style={{ fontSize: 14, color: theme.text.primary }}>{plainReason(a, game.first ? "first" : "second")}</div> : null}
            {a.mark === "mistake" || a.mark === "close" || a.mark === "small" ? <Row><Button label="Try again" onClick={() => tryAgain(i, false)} /></Row> : null}
            {a.mark !== "forced" ? stepDetails(a, i) : null}
          </div>)}
        </div> : null}
        {analysisDone ? <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <Row><Button label="Share this hand (copy report)" onClick={copyReport} /></Row>
          {reportMsg ? <div role="status" style={{ display: "inline-block", padding: "4px 10px", borderRadius: 8, border: "1px solid " + theme.border.default, fontSize: 13, fontWeight: 600, color: theme.text.primary }}>{reportMsg}</div> : null}
          {reportTxt ? <textarea readOnly value={reportTxt} aria-label="Hand report" onFocus={(e: React.FocusEvent<HTMLTextAreaElement>) => { try { e.currentTarget.select(); } catch (er) { /* */ } }} style={{ width: "100%", minHeight: 220, fontSize: 12, fontFamily: "monospace" }} /> : null}
        </div> : null}
        {analysisDone ? <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <Row>
            <Button label="Deal next hand" variant="primary" onClick={() => newHand()} />
            {hist.length ? <Button label="Copy progress" onClick={copyProgress} /> : null}{hist.length && !persist ? <span style={{ fontSize: 13, color: sec(theme) }}>Progress is not saved if you reload the page (this view blocks storage), so copy it to keep it.</span> : null}
          </Row>
          {!persist ? <Text>This page can't save progress between visits here, so copy your progress after playing and paste it into Import progress (in Progress) next time.</Text> : null}
          {msg && analysisDone ? <Text>{msg}</Text> : null}
          {copyMsg ? <div role="status" style={{ display: "inline-block", padding: "4px 10px", borderRadius: 8, border: "1px solid " + theme.border.default, fontSize: 13, fontWeight: 600, color: theme.text.primary }}>{copyMsg}</div> : null}
          {exportTxt ? <textarea readOnly value={exportTxt} aria-label="Progress export" onFocus={(e: React.FocusEvent<HTMLTextAreaElement>) => { try { e.currentTarget.select(); } catch (er) { /* */ } }} style={{ width: "100%", minHeight: 90, fontSize: 12, fontFamily: "monospace" }} /> : null}
        </div> : null}
      </Section> : null}

      <Section id="learn" heading="Learn the sequencing rules" caption="Each rule in three lines. Open Details for the numbers, an example and the exceptions.">
        <details><summary style={{ cursor: "pointer", fontSize: 14, fontWeight: 600, color: theme.text.primary }}>Details: how the rules and the score were measured</summary><div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 8 }}>
        <Callout lead="Ultra Ball discards (advice, not a measured rule).">Keep Rare Candy when you have a Duskull line (Duskull in play or in hand), because Rare Candy is how Duskull becomes Dusknoir. Keep Energy next: the deck has only 4 Ignition Energy and 1 Neo Upper Energy, and Ignition Energy is discarded at the end of the turn it is attached. Discard extra Pok\u00e9mon or spare Items first (for example a Pok\u00e9mon you will not bench, or an Item you do not need this turn). When both discards would hurt, consider drawing with your Supporter before playing Ultra Ball. A quick paired test (396 positions, going second) found that discarding spare Pok\u00e9mon or Items instead of an Energy raised the chance of Talon Hunt from 48.5% to 67.2% (+18.7 points, 95% range +12.8 to +24.6). It compares one discard pair of each kind per position, so treat it as support for the advice, not a full rule.</Callout>
        <Callout lead="What the score measures.">The goal is the Talon Hunt (going first: on turn 2) and a Dusknoir that is in play or ready (Rare Candy plus Dusknoir in hand with a Duskull in play). Each of your moves is compared with the best move on the same fresh deck orders. Fix this = the best move clearly beats yours (95% range above 0, at least 8 points) on the Talon Hunt chance, or by at least 25 points on Dusknoir set-up without giving up Talon Hunt chance; Maybe better = a smaller or less certain gap on either; Good = no clear difference. The score is 100 minus the points given up (Fix this up to 40 per step, Maybe better up to 10): the larger of the Talon Hunt chance given up and half the Dusknoir set-up chance given up. In the Talon Hunt drill the goal is the next-turn plan: half Dusknoir line (ready = full, a Duskull in play with Rare Candy or Dusknoir in hand = half, Rare Candy and Dusknoir in hand but no Duskull yet = a quarter), half Energy for the next attack (an Energy card in hand, or Neo Upper on Talonflame ex). If every pick gives the same set-up, all of them score the same. The Learn numbers below come from separate paired tests of whole hands (Talon Hunt, and Talon Hunt with Dusknoir ready), not from this score.</Callout>
        <Callout lead="How to read the numbers.">Paired testing: each hand is played twice from the same hidden deck order, once following the rule and once not, so luck is the same on both sides and only the decision differs. The gain is the change in the chance of getting the Talon Hunt (going first: on turn 2), in percentage points, with a 95% range. Confidence words use only that range: Sure = the whole range is above 0 and at least 200 hands were tested. Probably = the gain is at least 3 points and the range does not go below \u22123. Coin flip = anything else. An earlier version relied on the solver\u2019s own estimates, which are too optimistic; re-tested this way, some flipped. For example, the earlier estimates said Lillie\u2019s Determination beat Hilda, but measured play shows Hilda clearly better.</Callout>
        <Text>{LEARN_ASOF}</Text>
        </div></details>
        {fromHand ? <button type="button" onClick={() => { setFromHand(false); setRuleShut(ruleOpen); setRuleOpen(""); scrollToId("handrow"); }} style={{ alignSelf: "flex-start", fontSize: 14, color: theme.text.accent, background: "transparent", border: "none", padding: 0, cursor: "pointer", textDecoration: "underline" }}>&larr; Back to my hand</button> : null}
        <Segmented<Order> options={ORDERS} value={learnOrder} onChange={(v: Order) => setLearnOrder(v)} />
        {LEARN.filter((c: Card) => c.order === learnOrder).length ? <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>{LEARN.filter((c: Card) => c.order === learnOrder).map((c: Card) => <RuleCard key={c.tag} c={c} forceOpen={ruleOpen === c.order + "-" + c.tag} forceClosed={ruleShut === c.order + "-" + c.tag} />)}</div> : <Text>No measured rules for this play order yet.</Text>}
      </Section>

      <Section id="progress" heading="Progress" caption={persist ? "Saved in this browser. Each hand counts once; replaying from an earlier step (retry) does not add another record." : "This browser does not let the page save, so progress lasts for this visit; copy your progress to keep it."}>
        <Text>{"Chart and mistake counts show " + (order === "first" ? "going-first" : "going-second") + " hands (switch the play order in Practice); the table shows both."}</Text>
        {histO.length >= 2 ? <LineChart points={recent.map((h: Rec, i: number) => ({ label: String(histO.length - recent.length + i + 1), value: h.score }))} ceiling={100} floor={0} labels={["Score per hand"]} /> : null}
        {hist.length ? <Table columns={["Play order", "Drill mode", "Hands", "Average score"]} rows={byMode.map((m: { label: string; n: number; avg: number; o: string }) => [m.o, m.label, String(m.n), String(Math.round(m.avg))])} /> : <Text>Finish a hand to start tracking: each one stores its date, play order, mode, score and mistake types.</Text>}
        {tagBars.length ? <Bars bars={tagBars} /> : null}
        <Row>
          {hist.length ? <Button label="Copy progress" onClick={copyProgress} /> : null}{hist.length && !persist ? <span style={{ fontSize: 13, color: sec(theme) }}>Progress is not saved if you reload the page (this view blocks storage), so copy it to keep it.</span> : null}
          {hist.length && !clearAsk ? <Button label="Clear all" variant="quiet" onClick={() => setClearAsk(true)} /> : null}
          {clearAsk ? <Button label="Yes, delete all progress" variant="primary" onClick={() => { saveHist([]); setClearAsk(false); setCopyMsg(""); setExportTxt(""); }} /> : null}
          {clearAsk ? <Button label="Cancel" variant="quiet" onClick={() => setClearAsk(false)} /> : null}
        </Row>
        {copyMsg ? <div role="status" style={{ display: "inline-block", padding: "4px 10px", borderRadius: 8, border: "1px solid " + theme.border.default, fontSize: 13, fontWeight: 600, color: theme.text.primary }}>{copyMsg}</div> : null}
        {exportTxt ? <textarea readOnly value={exportTxt} aria-label="Progress export" onFocus={(e: React.FocusEvent<HTMLTextAreaElement>) => { try { e.currentTarget.select(); } catch (er) { /* */ } }} style={{ width: "100%", minHeight: 90, fontSize: 12, fontFamily: "monospace" }} /> : null}
        <Row>
          <div style={{ minWidth: 320, flex: 1 }}><Input label="Import progress (paste an export)" value={importTxt} onChange={(v: string) => { setImportTxt(v); setImportMsg(null); }} /></div>
          <Button label="Import" onClick={() => {
            const t = importTxt.trim();
            if (!t) { setImportMsg({ ok: false, text: "Nothing to import: paste an export first." }); return; }
            let o: unknown;
            try { o = JSON.parse(t); } catch (e) { setImportMsg({ ok: false, text: "Import failed: this is not a valid export (it isn't saved progress from this trainer)." }); return; }
            const h = Array.isArray(o) ? o : (o && typeof o === "object" ? (o as { hist?: unknown }).hist : undefined);
            const validRec = (r: unknown): boolean => !!r && typeof r === "object" && typeof (r as Rec).score === "number" && Array.isArray((r as Rec).tags);
            if (!Array.isArray(h)) { setImportMsg({ ok: false, text: "Import failed: this text isn't saved progress from this trainer (no list of played hands found)." }); return; }
            const badI = h.findIndex((r: unknown) => !validRec(r));
            if (badI >= 0) {
              const r = h[badI] as { score?: unknown; tags?: unknown } | null;
              const why = !r || typeof r !== "object" ? "it isn't an object" : typeof r.score !== "number" ? "its \"score\" is not a number" : "its \"tags\" is not a list";
              setImportMsg({ ok: false, text: "Import failed: hand " + (badI + 1) + " of " + h.length + " is not a valid saved hand (" + why + "). Nothing was imported." }); return;
            }
            saveHist(h as Rec[]); setImportTxt(""); setImportMsg({ ok: true, text: "Progress imported: " + h.length + " hand" + (h.length === 1 ? "" : "s") + "." });
          }} />
          {importMsg ? <Status tone={importMsg.ok ? "success" : "danger"}>{importMsg.text}</Status> : null}
        </Row>
      </Section>

      <Section id="reference" heading="What the simulation found" collapsible defaultOpen={false}>
        <Table columns={["", "Going second (your turn 1)", "Going first (your turn 2)"]} rows={[
          ["Hands simulated", "8,821", "1,554"],
          ["Talon Hunt on your first attacking turn", "50.3% (49.2\u201351.3)", "61.2% (58.7\u201363.6)"],
          ["Talon Hunt and Dusknoir ready", "42.4% (41.4\u201343.4), ready for turn 2", "57.5% (55.1\u201360.0), in play or ready for turn 3"],
          ["At least one mulligan", "14.5%", "13.9%"],
        ]} />
        <Text>Going first, your first Talon Hunt comes a turn later but is more likely: turn 1 sets up (Duskull for a turn-2 Rare Candy, Run Errand, Ultra Ball) and you see one more card. The opponent's turn in between is not simulated (no hand disruption, item lock or knock-outs), so going-first numbers are an upper bound. Going second, Mega Kangaskhan ex among your first 8 cards lifts the chance of Talon Hunt from 36.1% to 64.6%. The measured rules are in Learn above.</Text>
        <Text>Limits: only our first turn is simulated (no opponent), Team Rocket's Watchtower and Budew's item lock are not modeled, setup benching is folded into the turn (equivalent except Meowth ex), and the solver samples a few deck orders per decision, so EVs carry noise.</Text>
      </Section>
      <div style={{ fontSize: 12, color: sec(theme), textAlign: "right" }}>{BUILD_LABEL}</div>
    </Page>
  );
}
