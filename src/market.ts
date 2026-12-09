import type { Card, GameState, MarketCard } from "./model.ts";
export const ranks = ["3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A", "2"] as const;
export const suits = ["♠", "♥", "♣", "♦"] as const;
const prices = [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 2, 2, 3];
export const cards: MarketCard[] = suits.flatMap((suit) =>
  ranks.map((rank, i) => ({
    id: suit + rank,
    suit,
    rank,
    // The spade 3 answers a lone joker, so it costs as much as a 2.
    price: suit === "♠" && rank === "3" ? 3 : prices[i],
  })),
);
// Cards dealt before the market opens, by default. The rest of each hand is bought or drawn.
export const opening = 7;
export const handSize = 10;
export const jokers = ["I", "II"].map((n): Card => ({ id: "joker" + n, rank: "JK", suit: "★" }));
// All 54 cards. Jokers are dealt but never sold.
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
  s.players.forEach((p) => (p.hand = deck.splice(0, s.setup.opening)));
  s.pool = deck;
  s.burned = [];
  s.stock = cards.filter((c) => deck.includes(c)).map((c) => c.id);
}
// Fill every hand from the shuffled remainder. Two of the cards left become the undealt
// pool; the rest are set aside face down.
export function dealRest(s: GameState, random: () => number) {
  const deck = shuffle(s.pool, random);
  s.players.forEach((p) => p.hand.push(...deck.splice(0, s.setup.hand - p.hand.length)));
  s.pool = deck.splice(0, 2);
  s.burned = deck;
  s.stock = [];
}
