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
import { deal } from "./market.ts";
import { factions, rules, level, slots, marketOffers, strategyOffers, place } from "./economy.ts";
import { legalPlays, matchStart, matchOf, resolvePlay } from "./match.ts";

export function newGame(
  seed = crypto.getRandomValues(new Uint32Array(1))[0],
  config: { rounds?: number; sharedRules?: readonly string[] } = {},
): GameState {
  const { rounds = 15, sharedRules = [] } = config;
  const activeRules = sharedRules.filter((r): r is Rule => Object.hasOwn(rules, r));
  if (!Number.isInteger(rounds) || rounds < 1 || activeRules.length !== sharedRules.length)
    throw Error("未定義のルール設定");
  const s: GameState = {
    match: null,
    queue: [],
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
    occupied: {},
    log: [],
    receipts: [],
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
  return s;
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
    Object.assign(
      s,
      deal(s, () => random(s)),
    );
    s.phase = "dealt";
    s.active = 0;
  } else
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
  }
}
function nextRound(s: GameState) {
  if (s.round === s.rounds) {
    s.phase = "finished";
    return;
  }
  s.round++;
  s.order = s.receipts.map((r) => r.id);
  s.shared = factions.map((_, f) => s.players.reduce((n, p) => n + p.influence[f], 0) >= 6);
  s.rules = [...s.initialRules];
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
  const { seed: _seed, rng: _rng, pool, players, queue: _queue, ...pub } = s;
  const strength = level(players[id], 4);
  return {
    ...pub,
    pool: pool.map((card, i) =>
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
export function actions(view: TableState): LegalAction[] {
  const s = view,
    p = s.players[s.active];
  switch (s.phase) {
    case "market":
      return [
        ...marketOffers(s)
          .filter((o) => o.enabled)
          .map((o) => ({ type: "reserve" as const, id: o.id, label: o.id })),
        pass,
      ];
    case "dealt":
      return [{ type: "continue", label: "手札を確認して進む" }];
    case "strategy":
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
        if (skill === "7" && p.hand.length > ids.length) {
          for (const c of p.hand.filter((c) => !ids.includes(c.id)))
            plays.push({ ...base, skill, gift: c.id });
        } else plays.push({ ...base, skill });
      }
      if (m.top) plays.push(pass);
      return plays;
    }
    case "settlement":
      return [{ type: "continue", label: s.round === s.rounds ? "最終結果へ" : "次のラウンドへ" }];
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
      ["type", "id", "slot", "skill", "gift"].every((k) => fields[k] === input[k]) &&
      JSON.stringify(fields.ids) === JSON.stringify(input.ids)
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
        p.workers--;
        p.gold -= o.cost;
        if (o.royal) p.uses[0]++;
        record(s, actor, "確保 " + o.id + " −" + o.cost + "G");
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
        record(s, actor, resolvePlay(s, play, a.skill, a.gift));
      } else {
        record(s, actor, resolvePlay(s, null));
      }
      for (const r of s.receipts)
        record(s, r.id, "順位賞金 +" + r.base + "G・連敗ボーナス +" + r.bonus + "G");
      break;
    }
    case "settlement":
      nextRound(s);
      break;
  }
  return s;
}

export function cpuAction(s: TableState): Action | undefined {
  const opts = actions(s),
    p = s.players[s.active];
  if (s.phase === "market") {
    const affordable = marketOffers(s).filter(
      (o) => o.enabled && o.cost <= 4 && o.cost <= p.gold / 3,
    );
    return p.reserved.length < 1 && affordable.length
      ? { type: "reserve", id: affordable[(s.round * 7 + s.active * 11) % affordable.length].id }
      : pass;
  }
  if (s.phase === "strategy") {
    const f = (s.active + 1) % 5;
    const preferences = [
      "invest",
      "support" + f,
      "bank",
      "skill8",
      "revolution",
      "vp2",
      "vp1",
      "vp0",
    ];
    if (s.round > 4) preferences.unshift("fvp" + f + "-3", "fvp" + f + "-2", "vp2", "vp1", "vp0");
    if (p.investments && s.round % 3 === 1) preferences.unshift("worker");
    return (
      preferences.map((id) => opts.find((a) => a.type === "place" && a.id === id)).find(Boolean) ??
      pass
    );
  }
  if (s.phase === "match") {
    const moves = opts.filter((a) => a.type === "play");
    moves.sort(
      (a, b) => b.ids.length - a.ids.length || Number(Boolean(b.skill)) - Number(Boolean(a.skill)),
    );
    return moves[0] ?? pass;
  }
  if (s.phase === "contract")
    return opts
      .filter((a) => a.type === "contract")
      .sort(
        (a, b) => (b.id === null ? 0 : p.influence[b.id]) - (a.id === null ? 0 : p.influence[a.id]),
      )[0];
  if (s.phase === "equip") return opts.at(-1);
  if (s.phase === "scout") return opts.find((a) => a.type === "swap") ?? pass;
  return opts[0];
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
