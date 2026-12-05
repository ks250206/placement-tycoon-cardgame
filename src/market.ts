import type { Card, GameState, MarketCard } from "./model.ts";
export const ranks = ["3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A", "2"] as const;
export const suits = ["♠", "♥", "♣", "♦"] as const;
const prices = [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 2, 2, 3];
export const cards: MarketCard[] = suits.flatMap((suit) =>
  ranks.map((rank, i) => ({
    id: suit + rank,
    suit,
    rank,
    price: suit === "♠" && rank === "3" ? 2 : prices[i],
  })),
);
// Cards dealt before the market opens. The rest of each 13-card hand is bought or drawn.
export const opening = 9;
export const handSize = 13;
export const jokers = ["I", "II"].map((n): Card => ({ id: "joker" + n, rank: "JK", suit: "★" }));
// Jokers left in the deck are sold too, at a fixed price. The winner of the last match may
// not buy one, so a win does not hand the next round's strongest card to the same player.
export const jokerPrice = 4;
export const wares: Card[] = [...cards, ...jokers];

function shuffle(deck: Card[], random: () => number) {
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}
// Deal the opening cards. The rest of the deck stays face down, and the market sells the
// ordinary cards still in it.
export function dealOpening(s: GameState, random: () => number) {
  const deck = shuffle([...cards, ...jokers], random);
  s.players.forEach((p) => (p.hand = deck.splice(0, opening)));
  s.pool = deck;
  s.stock = wares.filter((c) => deck.includes(c)).map((c) => c.id);
}
// Fill every hand to 13 from the shuffled remainder, which becomes the undealt pool.
export function dealRest(s: GameState, random: () => number) {
  const deck = shuffle(s.pool, random);
  s.players.forEach((p) => p.hand.push(...deck.splice(0, handSize - p.hand.length)));
  s.pool = deck;
  s.stock = [];
}
