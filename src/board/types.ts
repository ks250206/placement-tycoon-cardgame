import type { CSSProperties } from "react";
import type {
  Action,
  Card,
  Difficulty,
  LegalAction,
  PlayAction,
  PlayerView,
  Skill,
  TableEffect,
} from "../model.ts";

// "round" announces a new round's contest and shared rules before its card draft.
export type Page = "menu" | "help" | "log" | "factions" | "round" | `seat${number}`;
export type TitlePage = "title" | "help";
export type Command =
  | Action
  | { group: number }
  | { pick: string }
  | { ui: "menu"; page: Page }
  | { ui: "index"; index: number }
  | { ui: "inspect"; id: string }
  // Choose a market card, then the hand card that goes back into the deck for it.
  | { ui: "buy"; id: string }
  // Play the selected set with a skill that first needs cards or a rank chosen from the hand.
  | { ui: "skill"; skill: Skill }
  | {
      ui:
        | "close"
        | "fast"
        | "autoPass"
        | "autoEquip"
        | "flat"
        | "zoom"
        | "clear"
        | "cancelSkill"
        | "cancelBuy"
        | "save"
        | "start"
        | "difficulty"
        | "sound"
        | "title";
    };
export interface Button {
  label: string;
  command: Command;
  primary?: boolean;
}
export interface BoardModel {
  flat: boolean;
  zoom: boolean;
  group: number;
  page: Page | null;
  index: number;
  fast: boolean;
  sound: boolean;
  selected: string[];
  // A 7 pass or 10 discard waiting for its cards, or a Q bomber for its rank.
  choice: { skill: Skill; need: number; chosen: string[] } | null;
  buying: string | null;
  inspected: string | null;
  options: LegalAction[];
  buttons: Button[];
  effects: Map<string, string[]>;
  // Hand cards that can go into a legal play with the cards already selected.
  playable: Set<string>;
  autoPass: boolean;
  autoEquip: boolean;
  variants: PlayAction[];
  swaps: (Action & { type: "reserve" })[];
}
export interface ClearingTrick {
  pile: Card[];
  top: Card[];
  effects: (Skill | TableEffect)[];
}
export interface Point {
  x: number;
  y: number;
}
export interface Rect extends Point {
  w: number;
  h: number;
}
interface Hit {
  label: string;
  command?: Command;
  disabled?: boolean;
  card?: string;
  pressed?: boolean;
  board?: boolean;
}
export type ScreenHit = Hit & (Rect | { corners: Point[]; raisedCorners?: Point[] });
export interface Target extends Hit, Rect {
  style: CSSProperties;
  points?: Point[];
}
export interface BoardTarget extends Hit {
  x: number;
  z: number;
  w: number;
  h: number;
  height: number;
}
export type Piece = (
  | { type: "worker"; seat: number }
  | { type: "marker"; seat: number }
  | { type: "deck" }
  | { type: "back" }
  | { type: "coins"; count: number }
  | { type: "card"; card: Card; turn?: number; zone?: "played"; layer?: number }
) & { size: number };
export interface Layout {
  width: number;
  portrait: boolean;
  pieces: (Piece & { x: number; z: number })[];
  targets: BoardTarget[];
}
export interface Tableau {
  showTitle(page: TitlePage, difficulty: Difficulty): void;
  update(s: PlayerView, model: BoardModel): void;
  focus(label: string | null, keyboard?: boolean): void;
  pan(dx: number, dy: number): void;
  destroy(): void;
}
