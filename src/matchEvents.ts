import type { Card, GameState, MatchEvent, TableState } from "./model.ts";
import { ranks, suits } from "./market.ts";

// Some rounds turn up a match event, shown with the contest card and the drawn rules. Those
// that look back at the last match do not happen in the first round.
export const matchEvents: Record<MatchEvent, { name: string; note: string; looksBack?: boolean }> =
  {
    revolution: { name: "革命スタート", note: "試合は革命状態で始まる" },
    tribute: {
      name: "カード献上",
      note: "前の試合の4位は1位に、3位は2位に強い札を渡す",
      looksBack: true,
    },
    gekokujo: { name: "下剋上", note: "前の試合の最下位が1位なら賞金2倍", looksBack: true },
    jackpot: { name: "ジャックポット", note: "1位の賞金 +15G" },
    pass: { name: "カード回し", note: "全員が一番弱い札を次の人へ渡す" },
    lucky: { name: "ラッキースート", note: "指定スートを含む出し方で上がると +6G" },
    spade3: { name: "スペ3の夜", note: "♠3はどの単体にも勝って場を流す" },
    underdog: { name: "親は最下位から", note: "前の試合の最下位が最初に出す", looksBack: true },
  };
// About three rounds in ten have an event.
export const eventChance = 0.3;

export function drawEvent(s: GameState, random: () => number) {
  s.event = null;
  s.luckySuit = null;
  if (random() >= eventChance) return;
  const pool = (Object.keys(matchEvents) as MatchEvent[]).filter(
    (e) => s.round > 1 || !matchEvents[e].looksBack,
  );
  s.event = pool[Math.floor(random() * pool.length)];
  if (s.event === "lucky") s.luckySuit = suits[Math.floor(random() * suits.length)];
}

// The event's name and what it does, with the lucky suit filled in.
export function eventLine(s: TableState) {
  if (!s.event) return "";
  const { name, note } = matchEvents[s.event];
  return (
    name +
    "　" +
    (s.event === "lucky" && s.luckySuit ? note.replace("指定スート", s.luckySuit) : note)
  );
}

// The prizes the match pays before any bonus that depends on who wins.
export function matchPrizes(s: TableState) {
  const prizes = s.contest.prizes.slice();
  if (s.event === "jackpot") prizes[0] += 15;
  return prizes;
}

// Card strength in the usual order, jokers strongest.
const strength = (c: Card) => (c.rank === "JK" ? ranks.length : ranks.indexOf(c.rank));
const strongest = (hand: Card[], n: number) =>
  hand
    .slice()
    .sort((a, b) => strength(b) - strength(a))
    .slice(0, n);
const weakest = (hand: Card[], n: number) =>
  hand
    .slice()
    .sort((a, b) => strength(a) - strength(b))
    .slice(0, n);
function move(s: GameState, from: number, to: number, given: Card[]) {
  s.players[from].hand = s.players[from].hand.filter((c) => !given.includes(c));
  s.players[to].hand.push(...given);
}

// The card trades some events make before the match starts. The last match's order is the
// placing order: first to last.
export function tradeCards(s: GameState) {
  if (s.event === "tribute") {
    const [first, second, third, fourth] = s.order;
    for (const [poor, rich, n] of [
      [fourth, first, 2],
      [third, second, 1],
    ] as const) {
      move(s, poor, rich, strongest(s.players[poor].hand, n));
      move(s, rich, poor, weakest(s.players[rich].hand, n));
    }
    return [
      s.players[fourth].name + "→" + s.players[first].name + " 2枚",
      s.players[third].name + "→" + s.players[second].name + " 1枚",
    ];
  }
  if (s.event === "pass") {
    // Everyone gives at once, so nobody passes on the card they were just given.
    const given = s.players.map((p) => weakest(p.hand, 1));
    given.forEach((cards, i) => move(s, i, (i + 1) % s.players.length, cards));
    return ["全員が一番弱い札を次の人へ"];
  }
  return [];
}
