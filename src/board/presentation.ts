import type { Card, LegalAction, Phase, PlayerView, TableState, PlayAction } from "../model.ts";
import type { BoardModel, Button, ClearingTrick, Command } from "./types.ts";
import { factions, rules, skills, score } from "../economy.ts";
import { ranks, suits } from "../market.ts";
import { forbiddenFinish, tableEffects } from "../match.ts";
import { matchEvents, matchPrizes } from "../matchEvents.ts";

export const phases = {
  market: ["I", "カードドラフト", "Card Market"],
  contract: ["I", "主契約", "Faction Council"],
  dealt: ["II", "手札配布", "Deal & Reveal"],
  scout: ["II", "偵察・交換", "Intelligence"],
  strategy: ["III", "戦略配置", "Strategy Board"],
  equip: ["III", "特殊技能の装備", "Skill Loadout"],
  match: ["IV", "大富豪", "Daifugo"],
  settlement: ["IV", "ラウンド精算", "Match Rewards"],
  final: ["IV", "最終得点配置", "Final Placement"],
  finished: ["IV", "最終結果", "Final Scores"],
};
export const effectNames = {
  ...skills,
  counter: "♠3返し",
  revolution: "革命",
  lock: "縛り",
  back: "11バック",
  skip: "5スキップ",
  reverse: "9リバース",
  sandstorm: "砂嵐",
  stop: "4止め",
  foul: "反則上がり",
};
// A clearing play moves to discard immediately. Keep it visible while the stack leaves the table.
export function clearedTrick(
  before: TableState | undefined,
  after: TableState,
): ClearingTrick | null {
  if (
    before?.phase !== "match" ||
    after.phase !== "match" ||
    before.round !== after.round ||
    !before.match ||
    !after.match ||
    after.match.top
  )
    return null;
  const m = after.match,
    previous = before.match;
  const start = previous.trickStart ?? previous.discard.length;
  if ((m.trickStart ?? 0) <= start) return null;
  const pile = m.discard.slice(start);
  const played = m.discard.slice(previous.discard.length + (previous.top?.cards.length ?? 0));
  return {
    pile,
    top: played.length ? played : (previous.top?.cards ?? []),
    effects: played.length ? (m.lastEffects ?? []) : [],
  };
}
export const sortedHand = (hand: Card[]) =>
  hand
    .slice()
    .sort(
      (a, b) =>
        (a.rank === "JK" ? 13 : ranks.indexOf(a.rank)) -
          (b.rank === "JK" ? 13 : ranks.indexOf(b.rank)) ||
        (a.suit === "★" ? -1 : suits.indexOf(a.suit)) -
          (b.suit === "★" ? -1 : suits.indexOf(b.suit)) ||
        a.id.localeCompare(b.id),
    );
export const sameSet = (a: string[], b: string[]) =>
  a.length === b.length && a.every((id) => b.includes(id));
// The round's contest card, as one line: its name, the prizes by place and any influence.
export function contestLine(s: TableState, short = false) {
  const { name, faction } = s.contest;
  // A jackpot raises the first prize.
  const prizes = matchPrizes(s);
  // Later contests also give points by place.
  const vp = (i: number) => (s.contest.vp?.[i] ? "+" + s.contest.vp[i] + "VP" : "");
  const gold = short
    ? "1位 " + prizes[0] + "G" + vp(0)
    : prizes.map((g, i) => i + 1 + "位" + g + "G" + vp(i)).join("・");
  const bonus = faction === undefined ? "" : "・1位に" + factions[faction] + "+1";
  return "試合「" + name + "」 " + gold + (short ? "" : bonus);
}
// The shared rules on this round, drawn ones first.
export function ruleLine(s: TableState) {
  return s.rules.length ? s.rules.map((r) => rules[r]).join("・") : "なし";
}
// This round's match event, by name, with the lucky suit; empty when there is none.
export function eventName(s: TableState) {
  if (!s.event) return "";
  return matchEvents[s.event].name + (s.event === "lucky" ? " " + s.luckySuit : "");
}
export const hasTurn = (s: TableState) => !["settlement", "finished"].includes(s.phase);
export function turnName(s: TableState) {
  return hasTurn(s) ? s.players[s.active].name + "の手番" : phases[s.phase][1];
}
export function seatInfo(s: PlayerView, i: number) {
  const p = s.players[i],
    rank = s.match?.ranking.indexOf(i) ?? -1;
  const passed =
    s.phase === "match"
      ? s.match?.passed.includes(i)
      : ["market", "strategy", "final"].includes(s.phase) && p.passed;
  let state = "";
  if (hasTurn(s)) {
    if (s.active === i) state = "手番";
    else if (s.phase === "match" && s.match?.fouls.includes(i)) state = "反則";
    else if (s.phase === "match" && rank >= 0) state = rank + 1 + "位";
    else if (passed) state = "パス";
  }
  return {
    name: p.name,
    state,
    gold: p.gold,
    vp: score(s, i),
    workers: p.workers,
    count: p.count,
    equipped: p.equipped.map((id) => skills[id]),
  };
}
// The hand cards that can still go into a legal play with the cards already selected, on the
// player's own turn in a match. With nothing that fits the selection, every playable card.
export function playableCards(s: PlayerView, options: LegalAction[], selection: string[]) {
  const result = new Set<string>();
  if (s.phase !== "match" || s.active !== 0) return result;
  const plays = options.filter((a) => a.type === "play");
  const fitting = plays.filter((a) => selection.every((id) => a.ids.includes(id)));
  for (const a of fitting.length ? fitting : plays) for (const id of a.ids) result.add(id);
  return result;
}
// Whether playing exactly these cards would go out on a foul: the last cards, with the
// strongest card or a joker among them.
export function wouldFoul(s: PlayerView, selection: string[]) {
  const hand = s.players[0].hand;
  if (s.phase !== "match" || !s.match || selection.length !== hand.length) return false;
  return forbiddenFinish(
    hand.filter((c) => selection.includes(c.id)),
    s.match,
  );
}
// Start with the engine's legal actions for the viewer. An incomplete selection can
// glow if it can still be completed. With an exact legal selection, show its actual effects.
export function effectHints(s: PlayerView, options: LegalAction[], selection: string[]) {
  const result = new Map<string, string[]>();
  if (s.phase !== "match" || !s.match || s.active !== 0) return result;
  const hand = new Map(s.players[0].hand.map((c) => [c.id, c]));
  const plays = options.filter(
    (a): a is PlayAction & { label: string } =>
      a.type === "play" && selection.every((id) => a.ids.includes(id)),
  );
  const exact = selection.length && plays.some((a) => a.ids.length === selection.length);
  for (const a of plays) {
    if (exact && a.ids.length !== selection.length) continue;
    const cards = a.ids.map((id) => hand.get(id)!);
    let names: string[];
    if (a.skill) names = [skills[a.skill]];
    else {
      // Jokers take any rank, so a set is one whose natural cards share a rank.
      const natural = cards.filter((c) => c.rank !== "JK");
      const kind = natural.every((c) => c.rank === natural[0].rank) ? "set" : "run";
      names = tableEffects(s.match, s.rules, cards, kind).map((id) => effectNames[id]);
    }
    for (const id of a.ids) {
      if (!names.length) continue;
      const found = result.get(id) ?? [];
      for (const name of names) if (!found.includes(name)) found.push(name);
      result.set(id, found);
    }
  }
  return result;
}
export function controls(
  s: TableState,
  options: LegalAction[],
  selected: string[],
  choice: BoardModel["choice"] = null,
  buying: string | null = null,
): Button[] {
  if (s.phase === "finished")
    return [
      { label: "リプレイを保存", command: { ui: "save" } },
      { label: "最初から遊ぶ", command: { ui: "start" }, primary: true },
    ];
  if (s.active !== 0) return [];
  const button = (label: string, command: Command, primary = false): Button => ({
    label,
    command,
    primary,
  });
  if (buying && s.phase === "market") return [button("戻る", { ui: "cancelBuy" })];
  if (s.phase !== "match") {
    const nextByPhase: Partial<Record<Phase, [string, LegalAction["type"]]>> = {
      market: ["確保を終える", "pass"],
      strategy: ["配置を終える", "pass"],
      final: ["配置を終える", "pass"],
      scout: ["交換を見送る", "pass"],
      contract: ["契約しない", "contract"],
      equip: [selected.length ? "装備を確定" : "装備なしで進む", "equip"],
    };
    const next = nextByPhase[s.phase];
    const action = options.find((a) =>
      next
        ? a.type === next[1] &&
          (a.type !== "equip" || sameSet(a.ids, selected)) &&
          (a.type !== "contract" || a.id === null)
        : a.type === "continue",
    );
    return action ? [button(next?.[0] ?? action.label, action, true)] : [];
  }
  const plays = options.filter(
    (a): a is PlayAction & { label: string } => a.type === "play" && sameSet(a.ids, selected),
  );
  if (choice) {
    // The cards to hand over or throw away are chosen first, then confirmed.
    const ready =
      choice.skill !== "Q" &&
      choice.chosen.length === choice.need &&
      plays.find((a) => a.skill === choice.skill && sameSet(a.chosen ?? [], choice.chosen));
    const verb = choice.skill === "7" ? "渡す" : "捨てる";
    return [button("戻る", { ui: "cancelSkill" }), ...(ready ? [button(verb, ready, true)] : [])];
  }
  const normal = plays.find((a) => !a.skill);
  const skill = plays.find((a) => a.skill);
  const list = [];
  if (selected.length) list.push(button("選択解除", { ui: "clear" }));
  if (options.some((a) => a.type === "pass")) list.push(button("パス", { type: "pass" }));
  if (normal) list.push(button("場に出す", normal, !skill));
  if (skill?.skill) {
    // With nothing left to choose, the skill plays at once.
    const direct = skill.skill === "8" || (skill.skill !== "Q" && !skill.chosen?.length);
    list.push(
      button(skills[skill.skill], direct ? skill : { ui: "skill", skill: skill.skill }, true),
    );
  }
  return list;
}
