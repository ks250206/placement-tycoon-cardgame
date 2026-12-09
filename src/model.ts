import type { ranks, suits } from "./market.ts";

export type Rank = (typeof ranks)[number];
export type Suit = (typeof suits)[number];
export type Skill = "7" | "8" | "10" | "Q";
// Shared rules: runs, suit locks and revolutions, and the card effects every player gets
// while the rule is on: 5 skip, 9 reverse, the three-3 sandstorm and the 4 stop of an 8 cut.
export type Rule = "run" | "lock" | "skip" | "reverse" | "sandstorm" | "stop";
// How the CPUs play a match: by plan, or by looking ahead over sampled hands.
export type Difficulty = "normal" | "strong";
// "back" is the 11 back every set of Js starts, for the rest of the trick.
export type TableEffect =
  | "counter"
  | "lock"
  | "revolution"
  | "back"
  | "skip"
  | "reverse"
  | "sandstorm"
  | "stop"
  // Going out on the strongest card or a joker: the player drops to the bottom of the match.
  | "foul";
// Events that some rounds turn up for their match (see matchEvents.ts).
export type MatchEvent =
  | "revolution"
  | "tribute"
  | "gekokujo"
  | "jackpot"
  | "pass"
  | "lucky"
  | "spade3"
  | "underdog";
export type Phase =
  | "market"
  | "contract"
  | "dealt"
  | "scout"
  | "strategy"
  | "equip"
  | "match"
  | "settlement"
  // After the last match: the workers still standing buy points, in match order.
  | "final"
  | "finished";
export interface MarketCard {
  id: string;
  rank: Rank;
  suit: Suit;
  price: number;
}
export type Card = MarketCard | { id: string; rank: "JK"; suit: "★" };
export interface Play {
  cards: Card[];
  kind: "set" | "run";
  rank: number;
}
export interface Match {
  top: Play | null;
  last: number | null;
  lastEffects: (TableEffect | Skill)[];
  passed: number[];
  lock: string | null;
  back: boolean;
  revolution: boolean;
  // Turn order: 1 clockwise, -1 after a 9 reverse.
  direction: 1 | -1;
  // An 8 cut waiting for the others to stop it with 4s, when the 4 stop is on.
  cut: boolean;
  // Players who went out on a forbidden card, in that order. They rank below everyone else,
  // the first of them last.
  fouls: number[];
  // On the spade 3 night, a lone ♠3 beats any single.
  spadeNight: boolean;
  // Players who went out with the lucky suit in their last play.
  lucky: number[];
  ranking: number[];
  discard: Card[];
  trickStart: number;
}
export interface Player {
  name: string;
  gold: number;
  vp: number;
  totalWorkers: number;
  workers: number;
  upgrade: boolean;
  investments: number;
  streak: number;
  influence: number[];
  contract: number | null;
  level: number;
  skills: Skill[];
  equipped: Skill[];
  reserved: Card[];
  hand: Card[];
  passed: boolean;
  uses: number[];
}
export interface TableState {
  round: number;
  rounds: number;
  phase: Phase;
  active: number;
  order: number[];
  shared: boolean[];
  allies: (number | null)[];
  rules: Rule[];
  initialRules: Rule[];
  // The shared rules drawn at random for this round, on for free beside any bought.
  drawn: Rule[];
  // This round's match event, if any, and the suit a lucky-suit event names.
  event: MatchEvent | null;
  luckySuit: Suit | null;
  occupied: Record<string, number[]>;
  log: string[];
  receipts: { id: number; base: number; bonus: number; vp: number }[];
  // Cards the market still sells: those left in the deck after the opening deal.
  stock: string[];
  // The contest card this round's match plays for.
  contest: Contest;
  // Whoever last bought a shared rule this round leads the match.
  lead: number | null;
  players: Player[];
  pool: (Card | null)[];
  match: Match | null;
  difficulty: Difficulty;
  setup: Setup;
}
// The game's length and scoring, fixed when it starts.
export interface Setup {
  // Cards dealt before the draft, and the hand size the deal then fills up to.
  opening: number;
  hand: number;
  // Whether the general point space, the one way to buy points with gold, is open.
  generalVP: boolean;
  // The game ends after the round in which someone reaches this many points; 0 never.
  goal: number;
}
export interface Contest {
  name: string;
  prizes: number[];
  // Points by place, from the middle rounds on.
  vp?: number[];
  // The match winner also gains one influence with this faction.
  faction?: number;
}
export interface GameState extends TableState {
  seed: number;
  rng: number;
  queue: number[];
  pool: Card[];
  // The contest cards still to come, face down.
  contests: Contest[];
  // Cards left over once every hand is full and the two undealt cards are set aside.
  burned: Card[];
}
export interface PlayerView extends TableState {
  players: (Player & { count: number })[];
}

// A 7 pass hands over, and a 10 discard throws away, one chosen card for each card played.
// A Q bomber calls a rank that every player throws away.
export type PlayAction = {
  type: "play";
  ids: string[];
  skill?: Skill;
  chosen?: string[];
  call?: Rank;
};
export type Action = (
  | { type: "pass" | "continue" }
  | { type: "place"; id: string }
  // Buy a card from the market and put one card from the hand back into the deck.
  | { type: "reserve"; id: string; out: string }
  | { type: "contract"; id: number | null }
  | { type: "swap"; id: string; slot: number }
  | { type: "equip"; ids: Skill[] }
  | PlayAction
) & { label?: string };
export type LegalAction = Action & { label: string };
