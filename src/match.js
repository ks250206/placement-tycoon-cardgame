import { ranks } from "./market.js";
import { skills, prizes } from "./economy.js";

const key = (card) => ranks.indexOf(card.rank);
const signature = (cards) =>
  cards
    .map((c) => c.suit)
    .sort()
    .join("");
export function matchStart(s) {
  s.match = {
    top: null,
    last: null,
    passed: [],
    lock: null,
    back: false,
    revolution: false,
    direction: 1,
    ranking: [],
    discard: [],
  };
  s.phase = "match";
  s.active = s.order[0];
}
function combinations(group) {
  let sets = [[]];
  for (const card of group) sets = sets.concat(sets.map((set) => [...set, card]));
  return sets.slice(1);
}
export function legalPlays(hand, m, rules) {
  const groups = Map.groupBy(hand, (c) => (c.rank === "JK" ? c.id : c.rank));
  const choices = [];
  function consider(cards, kind) {
    const first = cards[0],
      rank = key(first),
      top = m.top;
    if (top) {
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
function seats(s, from) {
  return Array.from({ length: 4 }, (_, i) => (from + (i + 1) * s.match.direction + 8) % 4);
}
function clearTable(s) {
  const m = s.match;
  m.discard.push(...m.top.cards);
  m.top = null;
  m.lock = null;
  m.back = false;
  m.passed = [];
  s.active = s.players[m.last].hand.length
    ? m.last
    : seats(s, m.last).find((i) => s.players[i].hand.length);
}
function settle(s) {
  const m = s.match;
  m.ranking.push(s.players.findIndex((p) => p.hand.length));
  s.receipts = m.ranking.map((id, rank) => {
    const p = s.players[id];
    p.streak = rank ? p.streak + 1 : 0;
    const bonus = 2 * Math.min(4, p.streak);
    p.gold += prizes[rank] + bonus;
    return { id, base: prizes[rank], bonus };
  });
  s.phase = "settlement";
  s.active = 0;
}
export function resolvePlay(s, play, skill, gift) {
  const m = s.match,
    id = s.active,
    p = s.players[id],
    previous = m.top;
  if (!play) m.passed.push(id);
  else {
    if (previous) m.discard.push(...previous.cards);
    m.top = play;
    m.last = id;
    p.hand = p.hand.filter((c) => !play.cards.some((x) => x.id === c.id));
    if (previous && s.rules.includes("lock") && signature(previous.cards) === signature(play.cards))
      m.lock = signature(play.cards);
    if (play.kind === "set" && play.cards.length === 4 && s.rules.includes("revolution"))
      m.revolution = !m.revolution;
    if (skill === "J") m.back = !m.back;
    if (skill === "9") m.direction *= -1;
    if (skill === "7" && gift) {
      const index = p.hand.findIndex((c) => c.id === gift);
      s.players[seats(s, id).find((i) => i !== id && s.players[i].hand.length)].hand.push(
        ...p.hand.splice(index, 1),
      );
    }
    if (!p.hand.length) m.ranking.push(id);
  }
  if (m.ranking.length === 3) settle(s);
  else {
    const next = seats(s, id).filter(
      (i) => i !== m.last && s.players[i].hand.length && !m.passed.includes(i),
    );
    if (
      !next.length ||
      skill === "8" ||
      (play && previous?.cards[0].rank === "JK") ||
      (skill === "5" && next.length === 1)
    )
      clearTable(s);
    else s.active = next[skill === "5" ? 1 : 0];
  }
  return play
    ? play.cards.map((c) => c.id).join(" ") + (skill ? "・" + skills[skill] : "")
    : "パス";
}
