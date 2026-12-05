import type { Action, Card, LegalAction, Player, Skill, TableState } from "./model.ts";
import { actions } from "./game.ts";
import { cards, ranks, suits } from "./market.ts";
import { marketOffers, strategyOffers, type StrategyOffer } from "./economy.ts";
import { matchOf } from "./match.ts";

// Tuning knobs, exported so the simulation scripts can compare variants.
export const tuning = {
  investMargin: 6,
  workerValue: 4,
  workerMargin: 1000,
  vpFrom: 1,
  supportUntil: 10,
  targetInfluence: [4, 4, 3],
  factions: 2,
  diplomacy: true,
  pointsFirst: false,
  rivalWeight: 1,
  skillsUntil: 0,
  skillOrder: ["8"] as Skill[],
  skillReserve: 0,
  rules: false,
  alliancesFrom: -1,
  alliances: true,
  stealBonus: 1,
  defend: true,
  sizeWeight: 1.5,
  capHand: 99,
  capPower: 11,
  strongAt: 2,
  cutWhenLoose: 99,
  splitBelow: 8,
  reserveCount: 0,
  reserveFrom: 1,
  reserveRanks: ["2"] as string[],
  reserveKeep: 20,
};

const pass = { type: "pass" } as const;
const deck: Card[] = [
  ...cards,
  ...["I", "II"].map((n): Card => ({ id: "joker" + n, rank: "JK", suit: "★" })),
];
const key = (c: Card) => (c.rank === "JK" ? -1 : ranks.indexOf(c.rank));
const sameIds = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((id) => b.includes(id));

export function cpuAction(s: TableState): Action | undefined {
  const opts = actions(s);
  switch (s.phase) {
    case "market":
      return market(s) ?? pass;
    case "contract":
      return contract(s, opts);
    case "scout":
      return scout(s, opts);
    case "strategy":
      return strategy(s, opts);
    case "equip":
      return equip(s, opts);
    case "match":
      return match(s, opts);
    default:
      return opts[0];
  }
}

// ---------------------------------------------------------------- match play

interface Group {
  cards: Card[];
  kind: "set" | "run";
  power: number;
}
interface Table {
  reversed: boolean;
  run: boolean;
  unseen: Card[];
  eight: boolean;
}
const power = (c: Card, reversed: boolean) =>
  c.rank === "JK" ? 100 : reversed ? 12 - key(c) : key(c);

// Split a hand into the plays it would take to empty it: sets by rank, then runs of
// leftover singles, then singles. Jokers stay single wild cards.
function partition(hand: Card[], t: Pick<Table, "reversed" | "run">): Group[] {
  const groups: Group[] = [];
  const singles: Card[] = [];
  for (const group of Map.groupBy(
    hand.filter((c) => c.rank !== "JK"),
    (c) => c.rank,
  ).values())
    if (group.length > 1)
      groups.push({ cards: group, kind: "set", power: power(group[0], t.reversed) });
    else singles.push(group[0]);
  const used = new Set<string>();
  if (t.run)
    for (const suit of suits) {
      const line = singles
        .filter((c) => c.suit === suit && c.rank !== "2")
        .sort((a, b) => key(a) - key(b));
      let start = 0;
      for (let i = 1; i <= line.length; i++) {
        if (i < line.length && key(line[i]) === key(line[i - 1]) + 1) continue;
        if (i - start >= 3) {
          const seq = line.slice(start, i);
          seq.forEach((c) => used.add(c.id));
          groups.push({ cards: seq, kind: "run", power: power(seq[0], t.reversed) });
        }
        start = i;
      }
    }
  for (const c of singles)
    if (!used.has(c.id)) groups.push({ cards: [c], kind: "set", power: power(c, t.reversed) });
  for (const c of hand) if (c.rank === "JK") groups.push({ cards: [c], kind: "set", power: 100 });
  return groups;
}

// Whether any unseen cards could answer this group once it is on the table.
function answerable(g: Group, t: Table) {
  const first = g.cards[0],
    n = g.cards.length;
  if (first.rank === "JK") return t.unseen.some((c) => c.id === "♠3");
  if (g.kind === "set") {
    if (t.eight && first.rank === "8") return false;
    if (n === 1 && t.unseen.some((c) => c.rank === "JK")) return true;
    for (const group of Map.groupBy(
      t.unseen.filter((c) => c.rank !== "JK"),
      (c) => c.rank,
    ).values())
      if (group.length >= n && power(group[0], t.reversed) > g.power) return true;
    return false;
  }
  for (const suit of suits) {
    const have = new Set(t.unseen.filter((c) => c.suit === suit && c.rank !== "2").map(key));
    for (let low = 0; low + n <= 12; low++) {
      if (power({ ...first, rank: ranks[low] } as Card, t.reversed) <= g.power) continue;
      if (Array.from({ length: n }, (_, i) => low + i).every((k) => have.has(k))) return true;
    }
  }
  return false;
}

function tableOf(s: TableState): Table {
  const m = matchOf(s),
    p = s.players[s.active];
  const seen = new Set([
    ...p.hand.map((c) => c.id),
    ...m.discard.map((c) => c.id),
    ...(m.top?.cards ?? []).map((c) => c.id),
    ...s.pool.flatMap((c) => (c ? [c.id] : [])),
  ]);
  return {
    reversed: m.revolution,
    run: s.rules.includes("run"),
    unseen: deck.filter((c) => !seen.has(c.id)),
    eight: p.equipped.includes("8"),
  };
}

function match(s: TableState, opts: LegalAction[]): Action {
  const m = matchOf(s),
    p = s.players[s.active],
    t = tableOf(s);
  const plays = opts.filter(
    (a): a is Extract<LegalAction, { type: "play" }> => a.type === "play" && !a.skill,
  );
  if (!plays.length) return pass;
  const handGroups = partition(p.hand, t);
  const control = (g: Group) => !answerable(g, t);
  const loose = (g: Group) => !control(g);
  const optionFor = (ids: string[]) => plays.find((a) => sameIds(a.ids, ids));
  const rivals = s.players
    .map((q, i) => ({ i, count: q.hand.length || (q as { count?: number }).count || 0 }))
    .filter((q) => q.i !== s.active && q.count > 0);
  const danger = rivals.some((q) => q.count <= 2);
  const restOf = (ids: string[]) => p.hand.filter((c) => !ids.includes(c.id));
  // Four of a kind turns the order over: +1 when the rest of the hand gains from it, -1 when
  // it suffers, 0 when the play starts no revolution.
  const revolt = (cs: Card[]) => {
    if (cs.length !== 4 || cs[0].rank === "JK" || !s.rules.includes("revolution")) return 0;
    if (cs.some((c) => c.rank !== cs[0].rank)) return 0;
    const rest = restOf(cs.map((c) => c.id)).filter((c) => c.rank !== "JK");
    const now = rest.reduce((sum, c) => sum + power(c, m.revolution), 0);
    const then = rest.reduce((sum, c) => sum + power(c, !m.revolution), 0);
    return then > now ? 1 : -1;
  };
  const groupOf = (cs: Card[]): Group => ({
    cards: cs,
    kind:
      cs.length >= 3 && new Set(cs.map((c) => c.rank)).size === cs.length && cs[0].rank !== "JK"
        ? "run"
        : "set",
    power: Math.min(...cs.map((c) => power(c, m.revolution !== m.back))),
  });
  // Lead: finish if possible, else play out the plan, keeping winners until they are needed.
  if (!m.top) {
    const all = optionFor(p.hand.map((c) => c.id));
    if (all) return withSkill(s, all, opts, t);
    const weak = handGroups.filter(loose);
    if (weak.length <= 1) {
      const strong = handGroups.filter(control).sort((a, b) => a.power - b.power);
      const first = strong.find((g) => g.cards[0].rank === "8" && t.eight) ?? strong[0] ?? weak[0];
      const a = first && optionFor(first.cards.map((c) => c.id));
      if (a) return withSkill(s, a, opts, t);
    }
    const lonely = rivals.some((q) => q.count === 1);
    const order = weak
      .map((g) => {
        const flip = revolt(g.cards);
        return {
          g,
          flip,
          score:
            g.power -
            g.cards.length * tuning.sizeWeight +
            (lonely && g.cards.length === 1 ? 20 - g.power * 2 : 0) +
            (flip === 0 ? 0 : flip > 0 ? -100 : 100),
        };
      })
      .sort((a, b) => a.score - b.score);
    for (const { g, flip } of order) {
      const ids = (flip < 0 ? g.cards.slice(0, 3) : g.cards).map((c) => c.id);
      const a = optionFor(ids);
      if (a) return withSkill(s, a, opts, t);
    }
    const lowest = plays
      .slice()
      .sort((a, b) => strengthOfIds(p, a.ids, t) - strengthOfIds(p, b.ids, t))[0];
    return withSkill(s, lowest, opts, t);
  }
  // Follow.
  const scored = plays.map((a) => {
    const rest = restOf(a.ids);
    const cs = p.hand.filter((c) => a.ids.includes(c.id));
    const g = groupOf(cs);
    const whole = handGroups.some((h) =>
      sameIds(
        h.cards.map((c) => c.id),
        a.ids,
      ),
    );
    const cut =
      t.eight &&
      cs[0].rank === "8" &&
      opts.some((o) => o.type === "play" && o.skill === "8" && sameIds(o.ids, a.ids));
    const wins =
      cut || !answerable({ ...g, power: g.power }, { ...t, reversed: m.revolution !== m.back });
    const restGroups = partition(rest, t);
    const restLoose = restGroups.filter(loose).length;
    const isControlGroup =
      whole &&
      handGroups.some(
        (h) =>
          sameIds(
            h.cards.map((c) => c.id),
            a.ids,
          ) && control(h),
      );
    return { a, rest, cs, g, whole, wins, restLoose, isControlGroup, cut };
  });
  const finish = scored.find((x) => x.rest.length === 0);
  if (finish) return withSkill(s, finish.a, opts, t);
  const closing = scored.find((x) => x.wins && x.restLoose <= 1);
  if (closing) return withSkill(s, closing.a, opts, t);
  const loosePlans = handGroups.filter(loose).length;
  const early = p.hand.length > tuning.capHand && !danger;
  const cheap = scored
    .filter(
      (x) =>
        x.whole &&
        !x.isControlGroup &&
        !x.cut &&
        revolt(x.cs) >= 0 &&
        !(early && x.g.power >= tuning.capPower),
    )
    .sort((a, b) => a.g.power - b.g.power);
  const cut = scored.find((x) => x.cut);
  if (cut && loosePlans >= tuning.cutWhenLoose) return withSkill(s, cut.a, opts, t);
  if (cheap.length) return withSkill(s, cheap[0].a, opts, t);
  if (danger || loosePlans <= tuning.strongAt) {
    const strong = scored.filter((x) => x.wins).sort((a, b) => a.g.power - b.g.power);
    if (strong.length) return withSkill(s, strong[0].a, opts, t);
  }
  if (cut && loosePlans <= 3) return withSkill(s, cut.a, opts, t);
  const split = scored
    .filter((x) => !x.whole && !x.wins && !x.cut && x.g.power < tuning.splitBelow)
    .sort((a, b) => a.g.power - b.g.power)[0];
  if (split) return withSkill(s, split.a, opts, t);
  return pass;
}
function strengthOfIds(p: Player, ids: string[], t: Table) {
  return Math.min(...p.hand.filter((c) => ids.includes(c.id)).map((c) => power(c, t.reversed)));
}

// Choose how to use the equipped skill that a set can trigger.
function withSkill(
  s: TableState,
  base: Extract<LegalAction, { type: "play" }>,
  opts: LegalAction[],
  t: Table,
): Action {
  const m = matchOf(s),
    p = s.players[s.active];
  const variants = opts.filter(
    (a): a is Extract<LegalAction, { type: "play" }> =>
      a.type === "play" && !!a.skill && sameIds(a.ids, base.ids),
  );
  if (!variants.length) return base;
  const skill = variants[0].skill!;
  if (skill === "8" || skill === "5") return variants[0];
  if (skill === "7") {
    const rest = p.hand.filter((c) => !base.ids.includes(c.id));
    const groups = partition(rest, t);
    const pick = rest
      .map((c) => ({
        c,
        score:
          power(c, m.revolution) +
          ((groups.find((g) => g.cards.some((x) => x.id === c.id))?.cards.length ?? 1) > 1
            ? 30
            : 0),
      }))
      .sort((a, b) => a.score - b.score)[0];
    return variants.find((a) => a.gift === pick?.c.id) ?? base;
  }
  if (skill === "9") {
    const n = s.players.length;
    const near = (dir: number) => {
      for (let i = 1; i < n; i++) {
        const q = s.players[(s.active + dir * i + n * 4) % n];
        const count = (q as { count?: number }).count ?? q.hand.length;
        if (count > 0) return count;
      }
      return 99;
    };
    return near(m.direction) < near(-m.direction) ? variants[0] : base;
  }
  return base;
}

// ---------------------------------------------------------------- before the match

function contract(s: TableState, opts: LegalAction[]): Action {
  const p = s.players[s.active];
  // The guilds that pay this player back: the bank bonus and dividend, and a better hand.
  const worth = (f: number | null) => {
    if (f === null) return 0;
    const lv = p.influence[f];
    if (f === 2) return Math.min(2, lv) + (lv >= 5 && p.investments ? 1 : 0);
    if (f === 4) return lv >= 5 ? 1.5 : lv >= 2 ? 1 : 0.3;
    return lv * 0.1;
  };
  return opts
    .filter((a) => a.type === "contract")
    .sort((a, b) => worth(b.id as number | null) - worth(a.id as number | null))[0];
}

function scout(s: TableState, opts: LegalAction[]): Action {
  const p = s.players[s.active];
  const t = { reversed: false, run: s.rules.includes("run") };
  const groups = partition(p.hand, t);
  const worst = p.hand
    .filter(
      (c) => c.rank !== "JK" && (groups.find((g) => g.cards.includes(c))?.cards.length ?? 1) === 1,
    )
    .sort((a, b) => key(a) - key(b))[0];
  if (!worst) return pass;
  let best: Action = pass,
    gain = 0;
  for (const a of opts) {
    if (a.type !== "swap" || a.id !== worst.id) continue;
    const card = s.pool[a.slot];
    const value = card ? (card.rank === "JK" ? 14 : key(card)) : 6;
    if (value - key(worst) > gain + (card ? 0 : 2)) {
      gain = value - key(worst);
      best = a;
    }
  }
  return best;
}

function equip(s: TableState, opts: LegalAction[]): Action {
  const p = s.players[s.active];
  const weight: Record<Skill, number> = { "8": 5, "5": 3, "7": 3, "9": 1, J: 0.5 };
  const value = (ids: Skill[]) =>
    ids.reduce((sum, id) => sum + weight[id] * (1 + p.hand.filter((c) => c.rank === id).length), 0);
  return opts
    .filter((a) => a.type === "equip")
    .sort((a, b) => value(b.ids as Skill[]) - value(a.ids as Skill[]))[0];
}

// Strong cards are only worth a worker and their price while gold is plentiful.
function market(s: TableState): Action | undefined {
  const p = s.players[s.active];
  if (p.reserved.length >= tuning.reserveCount || s.round < tuning.reserveFrom) return undefined;
  const o = marketOffers(s)
    .filter((o) => o.enabled && tuning.reserveRanks.includes(o.card.rank))
    .sort((a, b) => a.cost - b.cost)[0];
  return o && p.gold - o.cost >= tuning.reserveKeep ? { type: "reserve", id: o.id } : undefined;
}

// ---------------------------------------------------------------- strategy

function strategy(s: TableState, opts: LegalAction[]): Action {
  const p = s.players[s.active];
  const left = s.rounds - s.round;
  const enabled = strategyOffers(s).filter(
    (o) => o.enabled && opts.some((a) => a.type === "place" && a.id === o.id),
  );
  const find = (id: string) => enabled.find((o) => o.id === id);
  const choose = (o: StrategyOffer | undefined) =>
    o ? ({ type: "place", id: o.id } as const) : undefined;
  if (tuning.defend) {
    const o = defense(s, enabled);
    if (o && (left > 0 || p.gold >= o.cost)) return choose(o)!;
  }
  // Final round: turn every coin into points.
  if (left === 0) return choose(bestPoints(s, enabled)) ?? choose(find("bank")) ?? pass;
  const invest = find("invest");
  if (invest && 2 * left - invest.cost >= tuning.investMargin) return choose(invest)!;
  const worker = find("worker");
  if (worker && left * tuning.workerValue - worker.cost >= tuning.workerMargin)
    return choose(worker)!;
  if (tuning.pointsFirst && s.round >= tuning.vpFrom) {
    const o = bestPoints(s, enabled);
    if (o) return choose(o)!;
  }
  const targets = factionTargets(s, p);
  if (s.round <= tuning.supportUntil)
    for (const [rank, f] of targets.entries()) {
      if (p.influence[f] >= tuning.targetInfluence[rank]) continue;
      const o = find("support" + f) ?? (tuning.diplomacy ? find("diplomacy" + f) : undefined);
      if (o) return choose(o)!;
    }
  if (tuning.skillsUntil >= s.round)
    for (const id of tuning.skillOrder) {
      const o = find("skill" + id);
      if (o && p.gold - o.cost >= tuning.skillReserve) return choose(o)!;
    }
  if (tuning.rules) {
    const o = ruleFor(s, enabled);
    if (o) return choose(o)!;
  }
  if (s.round >= tuning.vpFrom) {
    const o = bestPoints(s, enabled);
    if (o) return choose(o)!;
  }
  if (left <= tuning.alliancesFrom) {
    const o = allianceMove(s, enabled, left);
    if (o) return choose(o)!;
  }
  return choose(find("bank")) ?? pass;
}

// Spare gold late in the game buys influence that wins or keeps an alliance.
function allianceMove(s: TableState, enabled: StrategyOffer[], left: number) {
  const id = s.active,
    p = s.players[id];
  let best: { o: StrategyOffer; need: number } | null = null;
  for (let f = 0; f < 5; f++) {
    const o =
      enabled.find((x) => x.id === "support" + f) ?? enabled.find((x) => x.id === "diplomacy" + f);
    if (!o) continue;
    const owner = s.allies[f];
    const rival = Math.max(...s.players.filter((_, i) => i !== id).map((q) => q.influence[f]));
    let need: number;
    if (owner === id) need = rival >= p.influence[f] && left > 0 ? 1 : Infinity;
    else need = Math.max(4, rival + 1) - p.influence[f];
    if (need > left + 1 || need <= 0) continue;
    if (!best || need < best.need) best = { o, need };
  }
  return best && p.gold >= best.o.cost * best.need ? best.o : undefined;
}

// A rule worth its price for the hand just dealt.
function ruleFor(s: TableState, enabled: StrategyOffer[]) {
  const p = s.players[s.active];
  const plain = partition(p.hand, { reversed: false, run: false }).length;
  const runs = partition(p.hand, { reversed: false, run: true }).length;
  const run = enabled.find((o) => o.id === "run");
  if (run && plain - runs >= 2) return run;
  const revolution = enabled.find((o) => o.id === "revolution");
  const quad = [...Map.groupBy(p.hand, (c) => c.rank).values()].some(
    (g) => g.length === 4 && g[0].rank !== "JK",
  );
  const weak = p.hand.filter((c) => c.rank !== "JK" && key(c) <= 4).length;
  const strong = p.hand.filter((c) => c.rank === "JK" || key(c) >= 10).length;
  if (revolution && quad && weak > strong) return revolution;
  return undefined;
}

function factionTargets(s: TableState, p: Player) {
  return [0, 1, 2, 3, 4]
    .map((f) => {
      const rival = Math.max(...s.players.filter((q) => q !== p).map((q) => q.influence[f]));
      return { f, score: p.influence[f] * 2 - rival * tuning.rivalWeight + (f === 2 ? 0.5 : 0) };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, tuning.factions)
    .map((x) => x.f);
}

// One more influence that wins an alliance is worth its 2 points, like any purchase.
function allianceSteps(s: TableState, enabled: StrategyOffer[]) {
  const id = s.active,
    p = s.players[id];
  return [0, 1, 2, 3, 4].flatMap((f) => {
    const owner = s.allies[f];
    if (owner === id || p.influence[f] + 1 < 4) return [];
    if (owner !== null && p.influence[f] + 1 <= s.players[owner].influence[f]) return [];
    return enabled
      .filter((o) => o.id === "support" + f || o.id === "diplomacy" + f)
      .map((o) => ({ o, points: 2 + (owner === null ? 0 : tuning.stealBonus), space: "ally" + f }));
  });
}

// A rival level with this player's alliance takes it with one more influence.
function defense(s: TableState, enabled: StrategyOffer[]) {
  const id = s.active,
    p = s.players[id];
  for (let f = 0; f < 5; f++) {
    if (s.allies[f] !== id) continue;
    if (s.players.every((q, i) => i === id || q.influence[f] < p.influence[f])) continue;
    const o =
      enabled.find((x) => x.id === "support" + f) ?? enabled.find((x) => x.id === "diplomacy" + f);
    if (o) return o;
  }
  return undefined;
}

// The purchase that leads to the most points this round with the gold at hand. Each space
// takes one purchase, and the search stops at the workers and gold left.
function bestPoints(s: TableState, enabled: StrategyOffer[]) {
  const p = s.players[s.active];
  const buys = [
    ...enabled.filter((o) => o.points).map((o) => ({ o, points: o.points!, space: o.space })),
    ...(tuning.alliances ? allianceSteps(s, enabled) : []),
  ];
  const spaces = [...Map.groupBy(buys, (x) => x.space).values()];
  let best = { points: 0, cost: 0, first: undefined as StrategyOffer | undefined };
  const picked: typeof buys = [];
  function search(i: number, gold: number, points: number) {
    const cost = p.gold - gold;
    if (points > best.points || (points === best.points && points > 0 && cost < best.cost))
      best = {
        points,
        cost,
        first: picked.reduce((a, b) => (b.points > a.points ? b : a)).o,
      };
    if (i === spaces.length || picked.length === p.workers) return;
    for (const x of spaces[i])
      if (x.o.cost <= gold) {
        picked.push(x);
        search(i + 1, gold - x.o.cost, points + x.points);
        picked.pop();
      }
    search(i + 1, gold, points);
  }
  search(0, p.gold, 0);
  return best.first;
}
