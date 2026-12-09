import type { Contest } from "./model.ts";

// Each round's match plays for the prizes of one contest card, revealed when the round
// opens. Stakes rise from the first five rounds to the last five, so buying for a match pays
// in some rounds and saving pays in others. Some contests also give the winner one influence.
const pool: Contest[][] = [
  [
    { name: "小手調べ", prizes: [16, 12, 10, 8] },
    { name: "港の賭場", prizes: [18, 12, 10, 8] },
    { name: "地方大会", prizes: [18, 12, 10, 8] },
    { name: "静かな夜", prizes: [14, 12, 10, 8] },
    { name: "王党派の茶会", prizes: [16, 12, 10, 8], faction: 0 },
    { name: "商人の祭り", prizes: [16, 12, 10, 8], faction: 2 },
  ],
  [
    { name: "王都大会", prizes: [22, 14, 10, 6] },
    { name: "大商談", prizes: [24, 12, 8, 6] },
    { name: "定例会", prizes: [20, 12, 10, 8] },
    { name: "革命派の集会", prizes: [20, 12, 10, 8], faction: 1 },
    { name: "技能ギルドの試験", prizes: [20, 12, 10, 8], faction: 3 },
    { name: "諜報合戦", prizes: [20, 12, 10, 8], faction: 4 },
  ],
  [
    { name: "王座決定戦", prizes: [30, 14, 8, 4] },
    { name: "大富豪選手権", prizes: [28, 14, 8, 6] },
    { name: "頂上決戦", prizes: [32, 12, 6, 4] },
    { name: "黄金の夜", prizes: [28, 12, 10, 6] },
    { name: "最後の宴", prizes: [26, 14, 8, 6] },
    { name: "革命前夜", prizes: [26, 14, 10, 6], faction: 1 },
  ],
];

// From the second stage on, the match also scores: the winner of a middle-stage match gains a
// point, and in the last stage the winner gains two and the runner-up one.
export const stagePoints = [undefined, [1, 0, 0, 0], [2, 1, 0, 0]];
// Prizes shrink now that gold no longer buys faction points.
const prizeScale = 0.6;

// One card a round: the first third of the rounds draw from the first stage, and so on.
export function contestDeck(rounds: number, random: () => number): Contest[] {
  const stages = pool.map((cards) => {
    const deck = cards.slice();
    for (let i = deck.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [deck[i], deck[j]] = [deck[j], deck[i]];
    }
    return deck;
  });
  return Array.from({ length: rounds }, (_, r) => {
    const stage = Math.min(2, Math.floor((r * 3) / rounds));
    const deck = stages[stage];
    const card = { ...deck[r % deck.length] };
    card.prizes = card.prizes.map((g) => Math.round(g * prizeScale));
    return stagePoints[stage] ? { ...card, vp: stagePoints[stage] } : card;
  });
}
