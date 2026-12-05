import type { ranks, suits } from "./market.ts";

export type Rank = (typeof ranks)[number];
export type Suit = (typeof suits)[number];
export type Skill = "5" | "7" | "8" | "9" | "J";
export type Rule = "run" | "lock" | "revolution";
export type TableEffect = "counter" | "lock" | "revolution";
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
  direction: number;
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
  reserved: MarketCard[];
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
  occupied: Record<string, number[]>;
  log: string[];
  receipts: { id: number; base: number; bonus: number }[];
  // Cards the market still sells: those left in the deck after the opening deal.
  stock: string[];
  players: Player[];
  pool: (Card | null)[];
  match: Match | null;
}
export interface GameState extends TableState {
  seed: number;
  rng: number;
  queue: number[];
  pool: Card[];
}
export interface PlayerView extends TableState {
  players: (Player & { count: number })[];
}

export type PlayAction = { type: "play"; ids: string[]; skill?: Skill; gift?: string };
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
