import type {
  Card,
  GameState,
  Match,
  Play,
  Rank,
  Rule,
  Skill,
  TableEffect,
  TableState,
} from "./model.ts";
import { ranks } from "./market.ts";
import { gainInfluence, skills } from "./economy.ts";

const key = (card: Card) => (card.rank === "JK" ? -1 : ranks.indexOf(card.rank));
const signature = (cards: Card[]) =>
  cards
    .map((c) => c.suit)
    .sort()
    .join("");
export function matchOf(s: Pick<TableState, "match">): Match {
  if (!s.match) throw Error("対局が始まっていません");
  return s.match;
}
export function matchStart(s: GameState): void {
  s.match = {
    top: null,
    last: null,
    lastEffects: [],
    passed: [],
    lock: null,
    back: false,
    revolution: false,
    direction: 1,
    cut: false,
    ranking: [],
    discard: [],
    trickStart: 0,
  };
  s.phase = "match";
  s.active = s.lead ?? s.order[0];
}
// Previous plays already live in discard. Keep only a boundary for the current trick.
export function trickCards(m: Match | null): Card[] {
  if (!m?.top) return [];
  return [...m.discard.slice(m.trickStart ?? m.discard.length), ...m.top.cards];
}
export function tableEffects(m: Match, rules: Rule[], cards: Card[], kind: Play["kind"]) {
  const effects: TableEffect[] = [];
  const set = kind === "set",
    rank = cards[0].rank;
  if (cards[0].id === "♠3" && m.top?.cards[0].rank === "JK") effects.push("counter");
  if (m.cut && set && rank === "4") effects.push("stop");
  if (set && cards.length === 4 && rules.includes("revolution")) effects.push("revolution");
  if (m.top && !m.lock && rules.includes("lock") && signature(m.top.cards) === signature(cards))
    effects.push("lock");
  if (set && rank === "J") effects.push("back");
  if (set && rank === "5" && rules.includes("skip")) effects.push("skip");
  if (set && rank === "9" && rules.includes("reverse")) effects.push("reverse");
  if (isSandstorm(cards, kind, rules)) effects.push("sandstorm");
  return effects;
}
// Three 3s go on anything and clear the table while the sandstorm is on.
function isSandstorm(cards: Card[], kind: Play["kind"], rules: Rule[]) {
  return (
    rules.includes("sandstorm") && kind === "set" && cards.length === 3 && cards[0].rank === "3"
  );
}
function combinations(group: Card[]) {
  let sets: Card[][] = [[]];
  for (const card of group) sets = sets.concat(sets.map((set) => [...set, card]));
  return sets.slice(1);
}
export function legalPlays(hand: Card[], m: Match, rules: Rule[]) {
  const groups = Map.groupBy(hand, (c) => (c.rank === "JK" ? c.id : c.rank));
  const choices: Play[] = [];
  function consider(cards: Card[], kind: Play["kind"]) {
    const first = cards[0],
      rank = key(first),
      top = m.top;
    if (m.cut) {
      // While an 8 cut waits, only as many 4s as it had 8s can stop it.
      if (kind !== "set" || first.rank !== "4" || cards.length !== top?.cards.length) return;
    } else if (top && !isSandstorm(cards, kind, rules)) {
      if (cards.length !== top.cards.length || kind !== top.kind) return;
      if (top.cards[0].rank === "JK") {
        if (first.id !== "♠3") return;
      } else if (first.rank !== "JK") {
        if (m.lock && signature(cards) !== m.lock) return;
        if ((m.revolution !== m.back ? top.rank - rank : rank - top.rank) <= 0) return;
      }
    }
    choices.push({ cards, kind, rank });
  }
  for (const group of groups.values())
    for (const cards of combinations(group)) consider(cards, "set");
  if (rules.includes("run"))
    for (const group of Map.groupBy(
      hand.filter((c) => key(c) >= 0 && c.rank !== "2"),
      (c) => c.suit,
    ).values()) {
      group.sort((a, b) => key(a) - key(b));
      for (let start = 0; start < group.length; start++)
        for (
          let end = start + 1;
          end < group.length && key(group[end]) === key(group[end - 1]) + 1;
          end++
        )
          if (end - start >= 2) consider(group.slice(start, end + 1), "run");
    }
  return choices;
}
// The other seats in turn order, starting after the given one and ending with it.
function seats(from: number, direction: 1 | -1) {
  return Array.from({ length: 4 }, (_, i) => (from + (i + 1) * direction + 8) % 4);
}
function clearTable(s: GameState) {
  const m = matchOf(s);
  if (!m.top || m.last === null) throw Error("流す場札がありません");
  m.discard.push(...m.top.cards);
  m.trickStart = m.discard.length;
  m.top = null;
  m.lock = null;
  m.back = false;
  m.cut = false;
  m.passed = [];
  s.active = s.players[m.last].hand.length
    ? m.last
    : seats(m.last, m.direction).find((i) => s.players[i].hand.length)!;
}
function settle(s: GameState) {
  const m = matchOf(s);
  // The last place goes to whoever has not finished, even if a Q bomber emptied every hand.
  m.ranking.push([0, 1, 2, 3].find((i) => !m.ranking.includes(i))!);
  const { prizes, faction } = s.contest;
  s.receipts = m.ranking.map((id, rank) => {
    const p = s.players[id];
    p.streak = rank ? p.streak + 1 : 0;
    const bonus = 2 * Math.min(4, p.streak);
    p.gold += prizes[rank] + bonus;
    return { id, base: prizes[rank], bonus };
  });
  if (faction !== undefined) gainInfluence(s, m.ranking[0], faction);
  s.phase = "settlement";
  s.active = 0;
}
export function resolvePlay(
  s: GameState,
  play: Play | null,
  skill?: Skill,
  chosen: string[] = [],
  call?: Rank,
) {
  const m = matchOf(s),
    id = s.active,
    p = s.players[id],
    previous = m.top;
  // Players who run out of cards finish in seat order from the one who played.
  const finish = (ids: number[]) => {
    for (const i of ids)
      if (!s.players[i].hand.length && !m.ranking.includes(i) && m.ranking.length < 3)
        m.ranking.push(i);
  };
  let effects: TableEffect[] = [];
  if (!play) m.passed.push(id);
  else {
    effects = tableEffects(m, s.rules, play.cards, play.kind);
    if (previous) m.discard.push(...previous.cards);
    m.lastEffects = skill ? [skill, ...effects] : effects;
    m.top = play;
    m.last = id;
    p.hand = p.hand.filter((c) => !play.cards.some((x) => x.id === c.id));
    if (effects.includes("lock")) m.lock = signature(play.cards);
    if (effects.includes("revolution")) m.revolution = !m.revolution;
    if (effects.includes("back")) m.back = !m.back;
    if (effects.includes("reverse")) m.direction = m.direction === 1 ? -1 : 1;
    // With the 4 stop on, an 8 cut first gives the others the chance to stop it.
    if (skill === "8" && s.rules.includes("stop")) m.cut = true;
    const picked = p.hand.filter((c) => chosen.includes(c.id));
    // Thrown-away cards join the discard below the current trick, which stays as played.
    const dump = (cards: Card[]) => {
      m.discard.splice(m.trickStart, 0, ...cards);
      m.trickStart += cards.length;
    };
    if (skill === "7" && picked.length) {
      p.hand = p.hand.filter((c) => !chosen.includes(c.id));
      const to = seats(id, m.direction).find((i) => i !== id && s.players[i].hand.length)!;
      s.players[to].hand.push(...picked);
    }
    if (skill === "10" && picked.length) {
      p.hand = p.hand.filter((c) => !chosen.includes(c.id));
      dump(picked);
    }
    if (skill === "Q" && call)
      for (const q of s.players) {
        dump(q.hand.filter((c) => c.rank === call));
        q.hand = q.hand.filter((c) => c.rank !== call);
      }
    finish([id, ...seats(id, m.direction)]);
  }
  if (m.ranking.length === 3) settle(s);
  else {
    const next = seats(id, m.direction).filter(
      (i) => i !== m.last && s.players[i].hand.length && !m.passed.includes(i),
    );
    // A 5 skip passes over one player for each 5; passing over them all clears the table.
    const skipped = effects.includes("skip") && play ? play.cards.length : 0;
    const clears =
      next.length <= skipped ||
      (skill === "8" && !m.cut) ||
      effects.includes("stop") ||
      effects.includes("sandstorm") ||
      (play && previous?.cards[0].rank === "JK");
    if (clears) clearTable(s);
    else s.active = next[skipped];
  }
  return play
    ? play.cards.map((c) => c.id).join(" ") +
        (skill ? "・" + skills[skill] : "") +
        (skill === "Q" && call ? "（" + call + "）" : "")
    : "パス";
}
