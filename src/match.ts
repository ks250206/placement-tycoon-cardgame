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
import { ranks, suits } from "./market.ts";
import { gainInfluence, skills } from "./economy.ts";
import { eventLine, matchPrizes, tradeCards } from "./matchEvents.ts";

const key = (card: Card) => (card.rank === "JK" ? -1 : ranks.indexOf(card.rank));
const signature = (cards: Card[]) =>
  cards
    .map((c) => c.suit)
    .sort()
    .join("");
const isJoker = (c: Card) => c.rank === "JK";
// A lone joker beats any single, and only the spade 3 answers it.
export const loneJoker = (cards: Card[] | undefined) => cards?.length === 1 && isJoker(cards[0]);
// A joker stands in for any suit a lock asks for.
function fitsLock(cards: Card[], lock: string) {
  // Suits are single characters, so the lock splits into one suit per card.
  const need = lock.split("");
  for (const c of cards) {
    if (isJoker(c)) continue;
    const i = need.indexOf(c.suit);
    if (i < 0) return false;
    need.splice(i, 1);
  }
  return true;
}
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
    direction: 1,
    cut: false,
    fouls: [],
    // A revolution start event turns the order over from the first play.
    revolution: s.event === "revolution",
    spadeNight: s.event === "spade3",
    lucky: [],
    ranking: [],
    discard: [],
    trickStart: 0,
  };
  s.phase = "match";
  s.active = s.lead ?? s.order[0];
  if (!s.event) return;
  // The last match's last place leads when the underdog event says so, ahead of a rule buyer.
  if (s.event === "underdog") s.active = s.order[3];
  for (const line of [eventLine(s), ...tradeCards(s)])
    s.log.push("R" + s.round + " 試合イベント　" + line);
}
// Previous plays already live in discard. Keep only a boundary for the current trick.
export function trickCards(m: Match | null): Card[] {
  if (!m?.top) return [];
  return [...m.discard.slice(m.trickStart ?? m.discard.length), ...m.top.cards];
}
// Going out on the strongest card is a foul: a 2, or a 3 while the order is turned over, or
// any play with a joker in it, of whatever size.
export function forbiddenFinish(cards: Card[], m: Pick<Match, "revolution" | "back">) {
  const strongest = m.revolution !== m.back ? "3" : "2";
  return cards.some((c) => isJoker(c) || c.rank === strongest);
}
export function tableEffects(m: Match, rules: Rule[], cards: Card[], kind: Play["kind"]) {
  const effects: TableEffect[] = [];
  const set = kind === "set",
    rank = cards[0].rank;
  // The spade 3 answers a lone joker, and on the spade 3 night any single.
  if (
    cards[0].id === "♠3" &&
    cards.length === 1 &&
    (loneJoker(m.top?.cards) || (m.spadeNight && m.top?.cards.length === 1))
  )
    effects.push("counter");
  if (m.cut && set && rank === "4") effects.push("stop");
  // Four of a kind always turns the order over: the revolution is a basic rule.
  if (set && cards.length === 4) effects.push("revolution");
  // Only plays without jokers start a lock.
  if (
    m.top &&
    !m.lock &&
    rules.includes("lock") &&
    ![...m.top.cards, ...cards].some(isJoker) &&
    signature(m.top.cards) === signature(cards)
  )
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
// Jokers are wild: they complete a set of up to four cards of one rank, fill a gap in a
// run or extend it, and the two together make the strongest pair. A set lists its natural
// cards first, so its first card names its rank; a run lists its cards in order.
export function legalPlays(hand: Card[], m: Match, rules: Rule[]) {
  const jokers = hand.filter(isJoker),
    naturals = hand.filter((c) => !isJoker(c));
  // No joker, either one, or both.
  const wilds: Card[][] = [[], ...jokers.map((j) => [j]), ...(jokers.length === 2 ? [jokers] : [])];
  const choices: Play[] = [];
  function consider(cards: Card[], kind: Play["kind"], rank: number) {
    const first = cards[0],
      top = m.top;
    if (m.cut) {
      // While an 8 cut waits, only as many 4s as it had 8s can stop it.
      if (kind !== "set" || first.rank !== "4" || cards.length !== top?.cards.length) return;
    } else if (m.spadeNight && top?.cards.length === 1 && cards.length === 1 && first.id === "♠3") {
      // On the spade 3 night a lone ♠3 goes on any single.
    } else if (top && !isSandstorm(cards, kind, rules)) {
      if (cards.length !== top.cards.length || kind !== top.kind) return;
      if (top.cards.every(isJoker)) {
        // Only the spade 3 answers a lone joker; nothing answers both jokers.
        if (!loneJoker(top.cards) || first.id !== "♠3") return;
      } else if (!cards.every(isJoker)) {
        if (m.lock && !fitsLock(cards, m.lock)) return;
        if ((m.revolution !== m.back ? top.rank - rank : rank - top.rank) <= 0) return;
      }
    }
    choices.push({ cards, kind, rank });
  }
  for (const group of Map.groupBy(naturals, (c) => c.rank).values())
    for (const cards of combinations(group))
      for (const wild of wilds)
        if (cards.length + wild.length <= 4) consider([...cards, ...wild], "set", key(cards[0]));
  for (const wild of wilds) if (wild.length) consider(wild, "set", ranks.length);
  if (rules.includes("run"))
    for (const suit of suits) {
      // Runs stay within 3 to A and hold at least two natural cards.
      const have = new Map(
        naturals.filter((c) => c.suit === suit && c.rank !== "2").map((c) => [key(c), c]),
      );
      for (let start = 0; start <= 9; start++)
        for (let end = start + 2; end <= 11; end++) {
          const span = end - start + 1;
          const gaps = Array.from({ length: span }, (_, i) => start + i).filter(
            (k) => !have.has(k),
          );
          if (gaps.length > jokers.length || span - gaps.length < 2) continue;
          const fills = gaps.length === 1 ? jokers.map((j) => [j]) : [jokers.slice(0, gaps.length)];
          for (const fill of fills) {
            let next = 0;
            const cards = Array.from(
              { length: span },
              (_, i) => have.get(start + i) ?? fill[next++],
            );
            consider(cards, "run", start);
          }
        }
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
  // The last player still in comes after the finishers, even if a Q bomber emptied every hand.
  // Fouls come after them all, the first foul last.
  m.ranking.push(
    [0, 1, 2, 3].find((i) => !m.ranking.includes(i) && !m.fouls.includes(i))!,
    ...m.fouls.slice().reverse(),
  );
  const { faction } = s.contest;
  const prizes = matchPrizes(s);
  // Gekokujo: the last match's last place doubles the first prize by winning this one.
  if (s.event === "gekokujo" && m.ranking[0] === s.order[3]) prizes[0] *= 2;
  s.receipts = m.ranking.map((id, rank) => {
    const p = s.players[id];
    // Only 3rd and 4th place count as losses: they extend the losing streak and earn its
    // bonus, 1G a loss up to 4G, so that 4th place still pays less than 2nd. 1st and 2nd end it.
    p.streak = rank >= 2 ? p.streak + 1 : 0;
    const bonus = Math.min(4, p.streak);
    // Going out with the lucky suit adds to the prize. Later contests also give points.
    const base = prizes[rank] + (m.lucky.includes(id) ? 6 : 0),
      vp = s.contest.vp?.[rank] ?? 0;
    p.gold += base + bonus;
    p.vp += vp;
    return { id, base, bonus, vp };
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
  // Players who run out of cards finish in seat order from the one who played. A player who
  // went out on a foul is not among them.
  const finish = (ids: number[]) => {
    for (const i of ids)
      if (
        !s.players[i].hand.length &&
        !m.ranking.includes(i) &&
        !m.fouls.includes(i) &&
        m.ranking.length + m.fouls.length < 3
      )
        m.ranking.push(i);
  };
  let fouled = false;
  let effects: TableEffect[] = [];
  if (!play) m.passed.push(id);
  else {
    effects = tableEffects(m, s.rules, play.cards, play.kind);
    // The strength the cards were played at decides a foul, before the play turns anything.
    const forbidden = forbiddenFinish(play.cards, m);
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
    if (!p.hand.length && forbidden) {
      fouled = true;
      m.fouls.push(id);
      m.lastEffects = [...m.lastEffects, "foul"];
    } else if (!p.hand.length && s.luckySuit && play.cards.some((c) => c.suit === s.luckySuit))
      m.lucky.push(id);
    finish([id, ...seats(id, m.direction)]);
  }
  if (m.ranking.length + m.fouls.length === 3) settle(s);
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
      effects.includes("counter");
    if (clears) clearTable(s);
    else s.active = next[skipped];
  }
  return play
    ? play.cards.map((c) => c.id).join(" ") +
        (skill ? "・" + skills[skill] : "") +
        (skill === "Q" && call ? "（" + call + "）" : "") +
        (fouled ? "・反則上がり（最下位）" : "")
    : "パス";
}
