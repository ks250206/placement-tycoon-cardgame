import type { Action, Card, LegalAction, Player, Skill, TableState } from "./model.ts";
import { actions } from "./game.ts";
import { cards, ranks, suits } from "./market.ts";
import {
  generalVP,
  marketOffers,
  strategyOffers,
  thresholds,
  type StrategyOffer,
} from "./economy.ts";
import { forbiddenFinish, legalPlays, matchOf } from "./match.ts";
import { lookAhead } from "./search.ts";
import { matchPrizes } from "./matchEvents.ts";

// Values chosen by seat-rotated simulation against the earlier CPU and fixed strategies.
// Investing pays 2G a round, so it is bought while the rounds left repay its price by this
// much. A set worth less than a 10 may be broken up to answer a play. Gold is worth a point
// for about this much while rounds remain, and an influence step short of a threshold is
// worth part of one. A sixth worker never paid for itself in simulation, so it is not bought.
const investMargin = 6,
  splitBelow = 8,
  goldPerPoint = 8,
  stepValue = 0.45;

const pass = { type: "pass" } as const;
const deck: Card[] = [
  ...cards,
  ...["I", "II"].map((n): Card => ({ id: "joker" + n, rank: "JK", suit: "★" })),
];
const key = (c: Card) => (c.rank === "JK" ? -1 : ranks.indexOf(c.rank));
const suitsOf = (cs: Card[]) =>
  cs
    .map((c) => c.suit)
    .sort()
    .join("");
const sameIds = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((id) => b.includes(id));

export function cpuAction(s: TableState): Action | undefined {
  const opts = actions(s);
  switch (s.phase) {
    case "market":
      return market(s, opts);
    case "contract":
      return contract(s, opts);
    case "scout":
      return scout(s, opts);
    case "strategy":
    case "final":
      return strategy(s, opts);
    case "equip":
      return equip(s, opts);
    case "match":
      return s.difficulty === "strong" ? lookAheadMatch(s, opts) : match(s, opts);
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
  // The sandstorm (three 3s clear anything) and the 4 stop of 8 cuts.
  storm: boolean;
  stop: boolean;
  // The spade-3 night: the ♠3 beats any single.
  night: boolean;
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

// Whether any unseen cards could answer this group once it is on the table. Unseen jokers
// can complete a set or fill a run, and together they beat any pair.
function answerable(g: Group, t: Table) {
  const first = g.cards.find((c) => c.rank !== "JK") ?? g.cards[0],
    n = g.cards.length;
  const unseenOf = (rank: string) => t.unseen.filter((c) => c.rank === rank).length;
  const wilds = unseenOf("JK");
  if (t.storm && g.kind === "set" && n === 3 && first.rank === "3") return false;
  // Three unseen 3s may be a sandstorm, which goes on anything.
  if (t.storm && unseenOf("3") + wilds >= 3 && unseenOf("3") >= 2) return true;
  const spade3 = t.unseen.some((c) => c.id === "♠3");
  if (first.rank === "JK") return n === 1 && spade3;
  if (t.night && n === 1 && spade3) return true;
  if (g.kind === "set") {
    if (t.eight && first.rank === "8")
      return t.stop && unseenOf("4") > 0 && unseenOf("4") + wilds >= n;
    if (wilds >= n) return true;
    for (const group of Map.groupBy(
      t.unseen.filter((c) => c.rank !== "JK"),
      (c) => c.rank,
    ).values())
      if (group.length + wilds >= n && power(group[0], t.reversed) > g.power) return true;
    return false;
  }
  for (const suit of suits) {
    const have = new Set(t.unseen.filter((c) => c.suit === suit && c.rank !== "2").map(key));
    for (let low = 0; low + n <= 12; low++) {
      if (power({ ...first, rank: ranks[low] } as Card, t.reversed) <= g.power) continue;
      const gaps = Array.from({ length: n }, (_, i) => low + i).filter((k) => !have.has(k)).length;
      if (gaps <= wilds && n - gaps >= 2) return true;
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
    storm: s.rules.includes("sandstorm"),
    stop: s.rules.includes("stop"),
    night: m.spadeNight,
  };
}

// Going out on the strongest card or a joker is a foul that ranks last. The plan below is
// kept unless it fouls, or leaves only such cards, which could only go out on a foul; then
// another play is taken, spending the strongest cards first.
function match(s: TableState, opts: LegalAction[]): Action {
  const a = plan(s, opts);
  if (a.type !== "play") return a;
  const m = matchOf(s),
    p = s.players[s.active];
  const bad = (ids: string[]) => {
    const rest = p.hand.filter((c) => !ids.includes(c.id));
    return rest.length
      ? rest.every((c) => forbiddenFinish([c], m))
      : forbiddenFinish(
          p.hand.filter((c) => ids.includes(c.id)),
          m,
        );
  };
  if (!bad(a.ids)) return a;
  const strongest = (ids: string[]) =>
    p.hand.filter((c) => ids.includes(c.id) && forbiddenFinish([c], m)).length;
  const better = opts
    .filter((o): o is Extract<LegalAction, { type: "play" }> => o.type === "play" && !o.skill)
    .filter((o) => !bad(o.ids))
    .sort((x, y) => strongest(y.ids) - strongest(x.ids) || x.ids.length - y.ids.length)[0];
  return better ? withSkill(s, better, opts, tableOf(s)) : a;
}
function plan(s: TableState, opts: LegalAction[]): Action {
  const m = matchOf(s),
    p = s.players[s.active],
    t = tableOf(s);
  const plays = opts.filter(
    (a): a is Extract<LegalAction, { type: "play" }> => a.type === "play" && !a.skill,
  );
  if (!plays.length) return pass;
  // Stopping an 8 cut with 4s takes the lead from the cutter.
  if (m.cut) return plays[0];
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
    const natural = cs.filter((c) => c.rank !== "JK");
    if (cs.length !== 4 || !natural.length) return 0;
    if (natural.some((c) => c.rank !== natural[0].rank)) return 0;
    const rest = restOf(cs.map((c) => c.id)).filter((c) => c.rank !== "JK");
    const now = rest.reduce((sum, c) => sum + power(c, m.revolution), 0);
    const then = rest.reduce((sum, c) => sum + power(c, !m.revolution), 0);
    return then > now ? 1 : -1;
  };
  // A play answers the table in the table's own form; its power is its weakest natural card.
  const groupOf = (cs: Card[]): Group => ({
    cards: cs,
    kind: m.top?.kind ?? "set",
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
            g.cards.length * 1.5 +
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
    // Natural cards first, so the first card names the rank of a set.
    const cs = p.hand
      .filter((c) => a.ids.includes(c.id))
      .sort((x, y) => Number(x.rank === "JK") - Number(y.rank === "JK"));
    const wild = cs.length > 1 && cs.some((c) => c.rank === "JK");
    const g = groupOf(cs);
    const whole = handGroups.some((h) =>
      sameIds(
        h.cards.map((c) => c.id),
        a.ids,
      ),
    );
    const cut =
      (t.eight &&
        cs[0].rank === "8" &&
        opts.some((o) => o.type === "play" && o.skill === "8" && sameIds(o.ids, a.ids))) ||
      (t.storm && cs.length === 3 && cs.every((c) => c.rank === "3"));
    // A set of Js turns the order over for the rest of the trick, so it holds no trick.
    const back = a.ids.length && cs[0].rank === "J";
    const wins = cut || (!back && !answerable(g, { ...t, reversed: m.revolution !== m.back }));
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
    return { a, rest, cs, g, whole, wins, restLoose, isControlGroup, cut, wild };
  });
  const finish = scored.find((x) => x.rest.length === 0);
  if (finish) return withSkill(s, finish.a, opts, t);
  const closing = scored.find((x) => x.wins && x.restLoose <= 1);
  if (closing) return withSkill(s, closing.a, opts, t);
  const loosePlans = handGroups.filter(loose).length;
  const cheap = scored
    .filter((x) => x.whole && !x.isControlGroup && !x.cut && revolt(x.cs) >= 0)
    .sort((a, b) => a.g.power - b.g.power);
  if (cheap.length) return withSkill(s, cheap[0].a, opts, t);
  if (danger || loosePlans <= 2) {
    const strong = scored.filter((x) => x.wins).sort((a, b) => a.g.power - b.g.power);
    if (strong.length) return withSkill(s, strong[0].a, opts, t);
  }
  const cut = scored.find((x) => x.cut);
  if (cut && loosePlans <= 3) return withSkill(s, cut.a, opts, t);
  // A joker is not spent to make a weak set.
  const split = scored
    .filter((x) => !x.whole && !x.wins && !x.cut && !x.wild && x.g.power < splitBelow)
    .sort((a, b) => a.g.power - b.g.power)[0];
  if (split) return withSkill(s, split.a, opts, t);
  return pass;
}
// The strong CPU tries every play and the pass, each also with the skill use the plan above
// would choose, against sampled rival hands, and finishes each sample by that plan. It keeps
// what returns the most gold, counting the lead of the next round for the winner.
function lookAheadMatch(s: TableState, opts: LegalAction[]): Action {
  const t = tableOf(s),
    p = s.players[s.active];
  const plain = opts.filter(
    (a): a is Extract<LegalAction, { type: "play" | "pass" }> =>
      a.type === "pass" || (a.type === "play" && !a.skill),
  );
  const finish = plain.find((a) => a.type === "play" && a.ids.length === p.hand.length);
  if (finish?.type === "play") return withSkill(s, finish, opts, t);
  // Sets of the same size and rank play alike, unless the suits start a lock or one is the
  // spade 3 that answers a joker, so one of each is enough.
  const m = matchOf(s),
    top = m.top && !m.lock && s.rules.includes("lock") ? suitsOf(m.top.cards) : null;
  const seen = new Set<string>();
  const candidates: Action[] = [];
  for (const a of plain) {
    if (a.type === "play") {
      const cs = p.hand.filter((c) => a.ids.includes(c.id));
      const natural = cs.filter((c) => c.rank !== "JK");
      const same = natural.every((c) => c.rank === natural[0]?.rank);
      // Either joker plays alike.
      const key = [
        same
          ? (natural[0]?.rank ?? "JK") + "×" + natural.length + "+" + (cs.length - natural.length)
          : a.ids.map((id) => (id.startsWith("joker") ? "joker" : id)).join(),
        top !== null && suitsOf(cs) === top,
        a.ids.includes("♠3"),
      ].join("|");
      if (seen.has(key)) continue;
      seen.add(key);
    }
    candidates.push(a);
    const skilled = a.type === "play" ? withSkill(s, a, opts, t) : a;
    if (skilled !== a) candidates.push(skilled);
  }
  return lookAhead(
    s,
    candidates,
    (w) => match(w, sampleOptions(w)),
    (w, id) => {
      const rank = w.receipts.findIndex((r) => r.id === id),
        r = w.receipts[rank];
      return r.base + r.bonus + r.vp * goldPerPoint + (rank ? 0 : leadValue);
    },
  );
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
  if (skill === "8") return variants[0];
  const rest = p.hand.filter((c) => !base.ids.includes(c.id));
  const groups = partition(rest, t);
  const inSet = (c: Card) =>
    (groups.find((g) => g.cards.some((x) => x.id === c.id))?.cards.length ?? 1) > 1;
  if (skill === "7" || skill === "10") {
    // Hand over or throw away the cards least worth keeping.
    const chosen = leastKept(s, rest, variants[0].chosen?.length ?? 0, t);
    return variants.find((a) => sameIds(a.chosen ?? [], chosen)) ?? base;
  }
  if (skill === "Q") {
    // Call the rank that empties the most weak cards from this hand and the fewest from rivals.
    // Rivals hold the unseen cards of a rank in proportion to their share of the unseen cards.
    const rivals = s.players.reduce(
      (sum, q, i) =>
        i === s.active ? sum : sum + ((q as { count?: number }).count ?? q.hand.length),
      0,
    );
    const share = rivals / Math.max(1, t.unseen.length);
    const score = (rank: string) =>
      rest
        .filter((c) => c.rank === rank && !inSet(c))
        .reduce((sum, c) => sum + 1 + (12 - power(c, m.revolution)) / 12, 0) -
      0.5 * share * t.unseen.filter((c) => c.rank === rank).length;
    const best = variants.slice().sort((a, b) => score(b.call!) - score(a.call!))[0];
    return score(best.call!) > 0.5 ? best : base;
  }
  return base;
}

// The k cards least worth keeping: weak cards outside sets first.
function leastKept(s: TableState, rest: Card[], k: number, t: Table) {
  const m = matchOf(s);
  const groups = partition(rest, t);
  const inSet = (c: Card) =>
    (groups.find((g) => g.cards.some((x) => x.id === c.id))?.cards.length ?? 1) > 1;
  const keep = (c: Card) => power(c, m.revolution) + (inSet(c) ? 30 : 0);
  return rest
    .slice()
    .sort((a, b) => keep(a) - keep(b))
    .slice(0, k)
    .map((c) => c.id);
}

// The plays the plan weighs inside a look-ahead sample. A 7 pass or 10 discard offers only
// the cards the plan would hand over or throw away, not every combination of them.
function sampleOptions(s: TableState): LegalAction[] {
  const m = matchOf(s),
    p = s.players[s.active],
    t = tableOf(s);
  const opts: LegalAction[] = [];
  for (const play of legalPlays(p.hand, m, s.rules)) {
    const ids = play.cards.map((c) => c.id),
      base = { type: "play", ids, label: "" } as const;
    opts.push(base);
    const skill = p.equipped.find((id) => id === play.cards[0].rank);
    if (play.kind !== "set" || !skill) continue;
    const rest = p.hand.filter((c) => !ids.includes(c.id));
    if (skill === "7" || skill === "10") {
      const k = Math.min(ids.length, rest.length);
      if (k) opts.push({ ...base, skill, chosen: leastKept(s, rest, k, t) });
    } else if (skill === "Q") {
      for (const call of new Set(rest.map((c) => c.rank)))
        if (call !== "JK") opts.push({ ...base, skill, call });
    } else opts.push({ ...base, skill });
  }
  if (m.top) opts.push({ ...pass, label: "" });
  return opts;
}

// ---------------------------------------------------------------- before the match

function contract(s: TableState, opts: LegalAction[]): Action {
  const p = s.players[s.active];
  // The contracts that pay this player back: the bank bonus and dividend, the royalist
  // discount on the K, A and 2 it buys, and a better hand from scouting.
  const worth = (f: number | null) => {
    if (f === null) return 0;
    const lv = p.influence[f];
    if (f === 2) return Math.min(2, lv) + (lv >= 5 && p.investments ? 1 : 0);
    if (f === 0) return lv >= 5 ? 2.6 : lv >= 2 ? 1.8 : 0.8;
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
  const weight: Record<Skill, number> = { "8": 5, "7": 3, "10": 3, Q: 2 };
  const value = (ids: Skill[]) =>
    ids.reduce((sum, id) => sum + weight[id] * (1 + p.hand.filter((c) => c.rank === id).length), 0);
  return opts
    .filter((a) => a.type === "equip")
    .sort((a, b) => value(b.ids as Skill[]) - value(a.ids as Skill[]))[0];
}

// How much each card adds to the chance of winning the match, against a 3, and how much each
// group (a single, set or run to be played) takes from it. Fitted to 48,000 hands in matches
// between CPUs, with revolutions always possible and fouls on the strongest card: a 3 may turn
// strongest and a 2 cannot end a hand, so the middle ranks are worth less than a 3 and the
// high ones little more. Fewer groups, from pairing up the hand, matter as much as ever.
const rankWeight = [
    0, -0.022, -0.025, -0.024, -0.023, -0.023, -0.023, -0.019, -0.019, -0.018, -0.002, 0.015, 0.076,
  ],
  jokerWeight = 0.223,
  groupWeight = -0.078;
// Gold a match win is worth beyond its prize: placing first next round. A market worker is
// one fewer for the strategy phase, and the last workers are kept for it. Simulation found a
// low worker cost (about one card a round) beat both buying more and buying nothing.
const leadValue = 4,
  workerValue = 0.5,
  keepWorkers = 3;

// Buy the card that raises the chance of winning the match by more than it costs, giving up
// the card whose loss costs the least: the weakest single, whose group goes with it.
function market(s: TableState, opts: LegalAction[]): Action {
  const p = s.players[s.active];
  if (p.workers <= keepWorkers) return pass;
  const count = (rank: string) => p.hand.filter((c) => c.rank === rank).length;
  const worth = (c: Card) => (c.rank === "JK" ? jokerWeight : rankWeight[key(c)]);
  const prizes = matchPrizes(s),
    vp = s.contest.vp ?? [0, 0, 0, 0];
  // Points a later contest gives count at the gold they are worth.
  const win =
    prizes[0] -
    (prizes[1] + prizes[2] + prizes[3]) / 3 +
    (vp[0] - (vp[1] + vp[2] + vp[3]) / 3) * goldPerPoint +
    leadValue;
  const offers = new Map(marketOffers(s).map((o) => [o.id, o]));
  let best: { a: Action; net: number } | null = null;
  for (const a of opts) {
    if (a.type !== "reserve") continue;
    const o = offers.get(a.id)!,
      out = p.hand.find((c) => c.id === a.out)!;
    // Swapping within one rank changes no group; otherwise the new rank may open a group and
    // the card given up may close one.
    const same = out.rank === o.card.rank;
    const grouped = count(o.card.rank) > 0;
    const gained = worth(o.card) + (same || grouped ? 0 : groupWeight);
    const lost =
      worth(out) + (!same && out.rank !== "JK" && count(out.rank) === 1 ? groupWeight : 0);
    const net = (gained - lost) * win - o.cost - workerValue;
    if (net > 0 && (!best || net > best.net)) best = { a, net };
  }
  return best?.a ?? pass;
}

// ---------------------------------------------------------------- strategy

function strategy(s: TableState, opts: LegalAction[]): Action {
  const id = s.active,
    p = s.players[id];
  const left = s.rounds - s.round;
  const enabled = strategyOffers(s).filter(
    (o) => o.enabled && opts.some((a) => a.type === "place" && a.id === o.id),
  );
  const find = (id: string) => enabled.find((o) => o.id === id);
  const choose = (o: StrategyOffer) => ({ type: "place", id: o.id }) as const;
  if (s.phase === "final") {
    const vp = find("vp");
    return vp ? choose(vp) : pass;
  }
  if (left > 0) {
    const invest = find("invest");
    if (invest && 2 * left - invest.cost >= investMargin) return choose(invest);
    // The 8 cut wins matches against players without it, but not once most rivals hold it.
    const cut = find("skill8");
    const rivals = s.players.filter((q, i) => i !== id && q.skills.includes("8")).length;
    if (cut && left >= 4 && rivals <= 1) return choose(cut);
    // The 7 pass, handing over one card for each 7, pays back over the rounds left.
    const relay = find("skill7");
    if (relay && left >= 4) return choose(relay);
  }
  // In the last round the general point space opens only after the match: keep a worker for
  // it when the gold should pay for it.
  const keep = s.round === s.rounds && s.setup.generalVP && p.gold >= generalVP.cost ? 1 : 0;
  // Gold is worth points only through what it buys later, and less the more is saved.
  const gold = left > 0 ? 1 / (goldPerPoint + Math.max(0, p.gold - 20) / 3) : 0.02;
  let best: { o: StrategyOffer; value: number } | null = null;
  for (const o of enabled) {
    let value = gold * ((o.income ?? 0) - o.cost);
    if (o.f !== undefined) value += influenceValue(s, id, o.f, left);
    if (o.points) value += o.points;
    if (o.id.startsWith("skill") || o.id === "invest" || o.id === "worker") continue;
    if (!best || value > best.value) best = { o, value };
  }
  return best && best.value > 0 && p.workers > keep ? choose(best.o) : pass;
}

// Points one more influence with a faction is worth: a threshold reached, the alliance won or
// held, and, with rounds still to come, part of the next threshold.
function influenceValue(s: TableState, id: number, f: number, left: number) {
  const next = s.players[id].influence[f] + 1,
    owner = s.allies[f];
  let value = 0;
  if (thresholds.includes(next)) value += 1;
  else if (left > 0 && next < Math.max(...thresholds)) value += stepValue;
  const rival = Math.max(...s.players.map((q, i) => (i === id ? 0 : q.influence[f])));
  if (next >= 4 && owner !== id && next > rival)
    // Taking the alliance from a rival also costs them its points.
    value += 2 + (owner !== null ? 0.7 : 0);
  else if (owner === id && left > 0 && rival >= next - 1) value += 0.6;
  return value;
}
