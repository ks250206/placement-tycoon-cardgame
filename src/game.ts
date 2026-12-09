import type {
  Action,
  GameState,
  LegalAction,
  Phase,
  PlayerView,
  Rule,
  Skill,
  TableState,
} from "./model.ts";
import { cards, dealOpening, dealRest, ranks } from "./market.ts";
import {
  factions,
  rules,
  level,
  slots,
  marketOffers,
  strategyOffers,
  place,
  score,
} from "./economy.ts";
import { legalPlays, matchStart, matchOf, resolvePlay } from "./match.ts";
import { contestDeck } from "./contests.ts";
import { drawEvent } from "./matchEvents.ts";
import { cpuAction } from "./cpu.ts";

export { cpuAction };

// The default game: 8 rounds of 10-card hands, with the general point space open and no
// early end.
export const defaultSetup = { rounds: 8, hand: 10, opening: 7, generalVP: true, goal: 0 };
// The round that ends the game: the last one, or the first in which someone reached the goal.
export function lastRound(s: TableState) {
  return (
    s.round === s.rounds ||
    (s.setup.goal > 0 && s.players.some((_, i) => score(s, i) >= s.setup.goal))
  );
}

export function newGame(
  seed = crypto.getRandomValues(new Uint32Array(1))[0],
  config: {
    rounds?: number;
    sharedRules?: readonly string[];
    difficulty?: string;
    hand?: number;
    generalVP?: boolean;
    goal?: number;
  } = {},
): GameState {
  const {
    rounds = defaultSetup.rounds,
    sharedRules = [],
    difficulty = "normal",
    hand = defaultSetup.hand,
    generalVP = defaultSetup.generalVP,
    goal = defaultSetup.goal,
  } = config;
  const activeRules = sharedRules.filter((r): r is Rule => Object.hasOwn(rules, r));
  if (!Number.isInteger(rounds) || rounds < 1 || activeRules.length !== sharedRules.length)
    throw Error("未定義のルール設定");
  // A 13-card hand opens with 9 cards, a 10-card hand with 7.
  if (hand !== 10 && hand !== 13) throw Error("未定義の手札枚数");
  if (!Number.isInteger(goal) || goal < 0) throw Error("未定義の終了点");
  if (difficulty !== "normal" && difficulty !== "strong") throw Error("未定義の難易度");
  const s: GameState = {
    match: null,
    queue: [],
    difficulty,
    round: 1,
    rounds,
    seed,
    rng: seed >>> 0,
    phase: "market",
    active: 0,
    order: [0, 1, 2, 3],
    pool: [],
    shared: Array(5).fill(false),
    allies: Array(5).fill(null),
    rules: [...activeRules],
    initialRules: [...activeRules],
    drawn: [],
    event: null,
    luckySuit: null,
    occupied: {},
    log: [],
    receipts: [],
    stock: [],
    contest: { name: "", prizes: [] },
    contests: [],
    burned: [],
    setup: { opening: hand === 13 ? 9 : 7, hand, generalVP, goal },
    lead: null,
    players: ["あなた", "CPU 1", "CPU 2", "CPU 3"].map((name) => ({
      name,
      gold: 12,
      vp: 0,
      totalWorkers: 5,
      workers: 5,
      upgrade: false,
      investments: 0,
      streak: 0,
      influence: Array(5).fill(0),
      contract: null,
      level: 0,
      skills: [],
      equipped: [],
      reserved: [],
      hand: [],
      passed: false,
      uses: Array(5).fill(0),
    })),
  };
  for (let i = s.order.length - 1; i > 0; i--) {
    const j = Math.floor(random(s) * (i + 1));
    [s.order[i], s.order[j]] = [s.order[j], s.order[i]];
  }
  s.active = s.order[0];
  s.contests = contestDeck(rounds, () => random(s));
  s.contest = s.contests.shift()!;
  dealOpening(s, () => random(s));
  drawRules(s);
  drawEvent(s, () => random(s));
  return s;
}
// Each round turns on none, one or two more shared rules at random, shown with the contest
// card: no extra rule a quarter of the time, one rule 45%, two rules 30%.
function drawRules(s: GameState) {
  const left = (Object.keys(rules) as Rule[]).filter((r) => !s.initialRules.includes(r));
  const roll = random(s);
  const count = roll < 0.25 ? 0 : roll < 0.7 ? 1 : 2;
  s.drawn = [];
  for (let i = 0; i < count && left.length; i++)
    s.drawn.push(...left.splice(Math.floor(random(s) * left.length), 1));
  s.rules = [...s.initialRules, ...s.drawn];
}
function random(s: GameState) {
  s.rng = (Math.imul(s.rng, 1664525) + 1013904223) >>> 0;
  return s.rng / 4294967296;
}
function record(s: GameState, id: number, message: string) {
  s.log.push("R" + s.round + " " + s.players[id].name + "　" + message);
}
function placementNext(s: GameState) {
  const pos = s.order.indexOf(s.active);
  const next = Array.from({ length: 4 }, (_, i) => s.order[(pos + i + 1) % 4]).find(
    (i) => !s.players[i].passed && s.players[i].workers,
  );
  if (next !== undefined) {
    s.active = next;
    return;
  }
  if (s.phase === "market") {
    dealRest(s, () => random(s));
    s.phase = "dealt";
    s.active = 0;
  } else if (s.phase === "final") s.phase = "finished";
  else
    queue(
      s,
      "equip",
      s.order.filter((i) => s.players[i].skills.length),
    );
}
function strategyStart(s: GameState) {
  s.players.forEach((p) => (p.passed = false));
  s.phase = "strategy";
  s.active = s.order.find((i) => s.players[i].workers) ?? s.order[0];
  if (!s.players[s.active].workers)
    queue(
      s,
      "equip",
      s.order.filter((i) => s.players[i].skills.length),
    );
}
function queue(s: GameState, phase: Phase, ids: number[]) {
  s.phase = phase;
  s.queue = [...ids];
  advanceQueue(s);
}
function advanceQueue(s: GameState) {
  const next = s.queue.shift();
  if (next !== undefined) {
    s.active = next;
    return;
  }
  if (s.phase === "scout") strategyStart(s);
  else if (s.phase === "equip") matchStart(s);
  else {
    s.players.forEach((p, i) => {
      const dividend = p.investments * 2 + (p.investments && level(p, 2) >= 5 ? 1 : 0);
      p.gold += dividend;
      if (dividend) record(s, i, "投資配当 +" + dividend + "G");
    });
    s.phase = "market";
    s.active = s.order[0];
    dealOpening(s, () => random(s));
  }
}
// After the last match the general point space opens, in the order of that match's places,
// for the workers each player kept back. Without it, or with no workers left, the game ends.
function finalStart(s: GameState) {
  s.order = s.receipts.map((r) => r.id);
  s.players.forEach((p) => (p.passed = false));
  s.phase = "final";
  const first = s.order.find((i) => s.players[i].workers);
  if (first === undefined || !s.setup.generalVP) s.phase = "finished";
  else s.active = first;
}
function nextRound(s: GameState) {
  if (lastRound(s)) {
    finalStart(s);
    return;
  }
  s.round++;
  s.contest = s.contests.shift()!;
  s.lead = null;
  s.order = s.receipts.map((r) => r.id);
  s.shared = factions.map((_, f) => s.players.reduce((n, p) => n + p.influence[f], 0) >= 6);
  drawRules(s);
  drawEvent(s, () => random(s));
  s.occupied = {};
  s.pool = [];
  s.match = null;
  s.receipts = [];
  s.players.forEach((p) => {
    if (p.upgrade) p.totalWorkers++;
    Object.assign(p, {
      upgrade: false,
      workers: p.totalWorkers,
      reserved: [],
      hand: [],
      passed: false,
      uses: Array(5).fill(0),
      equipped: [],
      level: 0,
      contract: null,
    });
  });
  queue(
    s,
    "contract",
    s.order.filter((i) => s.players[i].influence.some(Boolean)),
  );
}

export function playerView(s: GameState, id: number): PlayerView {
  const {
    seed: _seed,
    rng: _rng,
    pool,
    players,
    queue: _queue,
    contests: _contests,
    burned: _burned,
    ...pub
  } = s;
  const strength = level(players[id], 4);
  return {
    ...pub,
    // During the market the pool is the face-down deck, not yet the undealt cards.
    pool: (s.phase === "market" ? [] : pool).map((card, i) =>
      (s.shared[4] && i === 0) ||
      (s.phase === "scout" && s.active === id && (strength >= 5 || (strength >= 2 && i === 0)))
        ? card
        : null,
    ),
    players: players.map(({ hand, ...p }, i) => ({
      ...p,
      hand: i === id ? hand : [],
      count: hand.length,
    })),
  };
}
const pass = { type: "pass", label: "パス" } as const;
// Every way to pick k of the ids, keeping their order.
function choose(ids: string[], k: number): string[][] {
  if (k === 0) return [[]];
  return ids.flatMap((id, i) => choose(ids.slice(i + 1), k - 1).map((rest) => [id, ...rest]));
}
export function actions(view: TableState): LegalAction[] {
  const s = view,
    p = s.players[s.active];
  switch (s.phase) {
    case "market":
      return [
        ...marketOffers(s)
          .filter((o) => o.enabled)
          .flatMap((o) =>
            p.hand
              .filter((c) => !p.reserved.some((r) => r.id === c.id))
              .map((c) => ({
                type: "reserve" as const,
                id: o.id,
                out: c.id,
                label: o.id + " ↔ " + c.id,
              })),
          ),
        pass,
      ];
    case "dealt":
      return [{ type: "continue", label: "手札を確認して進む" }];
    case "strategy":
    case "final":
      return [
        ...strategyOffers(s)
          .filter((o) => o.enabled && (!o.rule || !s.rules.includes(o.rule)))
          .map((o) => ({ type: "place" as const, id: o.id, label: o.label })),
        pass,
      ];
    case "contract":
      return [
        { type: "contract", id: null, label: "契約しない" },
        ...factions.flatMap((label, id) =>
          p.influence[id] ? [{ type: "contract" as const, id, label }] : [],
        ),
      ];
    case "scout":
      return [
        pass,
        ...p.hand.flatMap((card) =>
          Array.from({ length: level(p, 4) >= 5 ? 2 : 1 }, (_, slot) => ({
            type: "swap" as const,
            id: card.id,
            slot,
            label: card.id + " ↔ " + (s.pool[slot]?.id ?? "非公開札"),
          })),
        ),
      ];
    case "equip": {
      let sets: Skill[][] = [[]];
      for (const skill of p.skills)
        sets.push(...sets.filter((a) => a.length < slots(p)).map((a) => [...a, skill]));
      return sets.map((ids) => ({
        type: "equip" as const,
        ids,
        label: ids.join("・") || "装備なし",
      }));
    }
    case "match": {
      const m = matchOf(s);
      const plays: LegalAction[] = [];
      for (const play of legalPlays(p.hand, m, s.rules)) {
        const ids = play.cards.map((c) => c.id),
          base = { type: "play", ids, label: ids.join(" ") } as const;
        plays.push(base);
        const skill = p.equipped.find((id) => id === play.cards[0].rank);
        if (play.kind !== "set" || !skill) continue;
        if (skill === "7" || skill === "10") {
          // One chosen card for each card played, as many as the rest of the hand allows.
          const rest = p.hand.filter((c) => !ids.includes(c.id)).map((c) => c.id);
          const k = Math.min(ids.length, rest.length);
          if (k) for (const chosen of choose(rest, k)) plays.push({ ...base, skill, chosen });
        } else if (skill === "Q") {
          // The call names a rank still in the hand, which everyone then throws away.
          const held = new Set(p.hand.filter((c) => !ids.includes(c.id)).map((c) => c.rank));
          for (const call of ranks) if (held.has(call)) plays.push({ ...base, skill, call });
        } else plays.push({ ...base, skill });
      }
      if (m.top) plays.push(pass);
      return plays;
    }
    case "settlement":
      return [
        {
          type: "continue",
          label: !lastRound(s) ? "次のラウンドへ" : s.setup.generalVP ? "最終得点配置へ" : "結果へ",
        },
      ];
    default:
      return [];
  }
}

// Validate against the acting seat's view before applying any accounting or card movement.
export function transition(
  state: GameState,
  input: Action | undefined,
  actor = state.active,
): GameState {
  return applyAction(state, input, actor);
}
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
function applyAction(state: GameState, input: unknown, actor: number): GameState {
  if (actor !== state.active || !isRecord(input)) return state;
  const a = actions(playerView(state, actor)).find((candidate) => {
    const fields: Record<string, unknown> = candidate;
    return (
      ["type", "id", "slot", "skill", "call", "out"].every((k) => fields[k] === input[k]) &&
      JSON.stringify(fields.ids) === JSON.stringify(input.ids) &&
      JSON.stringify(fields.chosen) === JSON.stringify(input.chosen)
    );
  });
  if (!a) return state;
  const s = { ...structuredClone({ ...state, log: null }), log: state.log.slice() },
    p = s.players[actor];
  switch (s.phase) {
    case "market": {
      if (a.type === "pass") p.passed = true;
      else if (a.type === "reserve") {
        const o = marketOffers(s).find((o) => o.id === a.id)!;
        p.reserved.push(o.card);
        p.hand.push(
          ...s.pool.splice(
            s.pool.findIndex((c) => c.id === o.id),
            1,
          ),
        );
        // The card given up goes back into the deck, where the market sells it too.
        const out = p.hand.splice(
          p.hand.findIndex((c) => c.id === a.out),
          1,
        )[0];
        s.pool.push(out);
        s.stock = cards
          .filter((c) => c.id !== o.id && (s.stock.includes(c.id) || c.id === out.id))
          .map((c) => c.id);
        p.workers--;
        p.gold -= o.cost;
        if (o.royal) p.uses[0]++;
        record(s, actor, "確保 " + o.id + " −" + o.cost + "G・" + out.id + "を山へ戻す");
      }
      placementNext(s);
      break;
    }
    case "dealt":
      queue(
        s,
        "scout",
        s.order.filter((i) => level(s.players[i], 4) > 0),
      );
      break;
    case "scout":
      if (a.type === "swap") {
        const i = p.hand.findIndex((c) => c.id === a.id);
        [p.hand[i], s.pool[a.slot]] = [s.pool[a.slot], p.hand[i]];
        record(s, actor, "未配布札と1枚交換");
      }
      advanceQueue(s);
      break;
    case "strategy":
    case "final":
      if (a.type === "pass") p.passed = true;
      else if (a.type === "place")
        record(
          s,
          actor,
          place(
            s,
            strategyOffers(s).find((o) => o.id === a.id)!,
          ),
        );
      placementNext(s);
      break;
    case "contract":
      if (a.type !== "contract") return state;
      p.contract = a.id;
      p.level = a.id === null ? 0 : p.influence[a.id];
      record(s, actor, "主契約 " + (a.id === null ? "なし" : factions[a.id]));
      advanceQueue(s);
      break;
    case "equip":
      if (a.type !== "equip") return state;
      p.equipped = a.ids.slice();
      advanceQueue(s);
      break;
    case "match": {
      if (a.type === "play") {
        const play = legalPlays(p.hand, matchOf(s), s.rules).find(
          (play) => play.cards.map((c) => c.id).join() === a.ids.join(),
        )!;
        record(s, actor, resolvePlay(s, play, a.skill, a.chosen, a.call));
      } else {
        record(s, actor, resolvePlay(s, null));
      }
      for (const r of s.receipts)
        record(
          s,
          r.id,
          "順位賞金 +" +
            r.base +
            "G・連敗ボーナス +" +
            r.bonus +
            "G" +
            (r.vp ? "・+" + r.vp + "VP" : ""),
        );
      break;
    }
    case "settlement":
      nextRound(s);
      break;
  }
  return s;
}

export function humanAction(state: GameState, a: unknown) {
  if (state.active !== 0) return state;
  return advanceCPU(applyAction(state, a, 0));
}
export function advanceCPU(state: GameState): GameState {
  let s = state;
  while (s.active !== 0 && s.phase !== "finished")
    s = transition(s, cpuAction(playerView(s, s.active)));
  return s;
}
