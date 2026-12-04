export const ranks = ["3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A", "2"];
export const suits = ["♠", "♥", "♣", "♦"];
const prices = [1, 1, 1, 1, 2, 2, 2, 3, 3, 4, 4, 5, 6];
export const cards = suits.flatMap((suit) =>
  ranks.map((rank, i) => ({
    id: suit + rank,
    suit,
    rank,
    price: suit === "♠" && rank === "3" ? 5 : prices[i],
  })),
);

export function deal(state, random) {
  const reserved = new Set(state.players.flatMap((p) => p.reserved.map((c) => c.id)));
  const pool = [
    ...cards,
    ...["I", "II"].map((n) => ({ id: "joker" + n, rank: "JK", suit: "★" })),
  ].filter((c) => !reserved.has(c.id));
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const players = state.players.map((p) => ({
    ...p,
    hand: [...p.reserved, ...pool.splice(0, 13 - p.reserved.length)],
  }));
  return { ...state, phase: "dealt", players, pool };
}
