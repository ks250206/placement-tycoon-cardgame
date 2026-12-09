import type { GameState, Player, Rule, Skill, TableState } from "./model.ts";
import { cards } from "./market.ts";

export interface StrategyOffer {
  id: string;
  label: string;
  cost: number;
  space: string;
  capacity: number;
  used: number;
  enabled: boolean;
  category?: number;
  income?: number;
  points?: number;
  rule?: Rule;
  skill?: Skill;
  f?: number;
}

export const factions = ["王党派", "革命派", "商業ギルド", "技能ギルド", "諜報組織"];
export const skills: Record<Skill, string> = {
  8: "8切り",
  7: "7渡し",
  10: "10捨て",
  Q: "Qボンバー",
};
export const rules: Record<Rule, string> = {
  run: "階段",
  lock: "縛り",
  skip: "5スキップ",
  reverse: "9リバース",
  sandstorm: "砂嵐",
  stop: "4止め",
};
// Influence that reaches these levels with a faction scores a point each time.
export const thresholds = [2, 4];
// The general point space: the one way to buy a point with gold, when the game opens it.
export const generalVP = { cost: 10, capacity: 1 };
export const score = (s: TableState, id: number) =>
  s.players[id].vp + 2 * s.allies.filter((a) => a === id).length;
export const level = (p: Player, f: number) => (p.contract === f ? p.level : 0);
export const slots = (p: Player) => 3 + Number(level(p, 3) >= 5);

function discount(s: TableState, p: Player, category: number, cost: number) {
  const n = p.uses[category] || 0;
  const strength = level(p, category);
  const personal = n < (category < 2 && strength >= 5 ? 2 : 1) ? Math.min(strength, 2) : 0;
  // Royalist discounts may make a card free; other discounts stop at 1G.
  return Math.max(category === 0 ? 0 : 1, cost - personal - Number(s.shared[category] && !n));
}
// The market sells the ordinary cards left in the deck. Jokers are only ever dealt.
export function marketOffers(s: TableState) {
  const p = s.players[s.active];
  const stock = new Set(s.stock);
  return cards.map((card) => {
    const royal = ["K", "A", "2"].includes(card.rank);
    const cost = royal ? discount(s, p, 0, card.price) : card.price;
    const owner = s.players.find((q) => q.reserved.some((c) => c.id === card.id));
    return {
      id: card.id,
      card,
      cost,
      owner: owner?.name,
      // Dealt in the opening hands: the player's own, or someone else's.
      held: !owner && p.hand.some((c) => c.id === card.id),
      dealt: !owner && !stock.has(card.id),
      royal,
      enabled:
        stock.has(card.id) &&
        p.workers > 0 &&
        p.gold >= cost &&
        p.hand.length < s.setup.hand &&
        !p.reserved.some((c) => c.rank === card.rank),
    };
  });
}

export function strategyOffers(s: TableState) {
  const p = s.players[s.active],
    offers: StrategyOffer[] = [];
  function add(
    id: string,
    label: string,
    cost: number,
    details: Partial<
      Pick<
        StrategyOffer,
        "space" | "capacity" | "category" | "income" | "points" | "f" | "rule" | "skill"
      >
    > = {},
    eligible = true,
  ) {
    const { space = id, capacity = 1 } = details;
    const used = s.occupied[space]?.length || 0;
    // In the last round the point spaces wait for the final placement, which offers nothing else.
    const open = details.points
      ? !(s.phase === "strategy" && s.round === s.rounds)
      : s.phase !== "final";
    offers.push({
      id,
      label,
      cost,
      space,
      capacity,
      used,
      ...details,
      enabled: p.workers > 0 && p.gold >= cost && used < capacity && eligible && open,
    });
  }
  const bank = 4 + Number(s.shared[2]) + (!p.uses[2] ? Math.min(2, level(p, 2)) : 0);
  add("bank", "銀行", 0, { capacity: 2, income: bank, category: 2 });
  add("invest", "投資", [8, 12, 16][p.investments] ?? 16, { capacity: 2 }, p.investments < 3);
  add("worker", "増員", p.totalWorkers === 5 ? 6 : 10, {}, p.totalWorkers < 7 && !p.upgrade);
  if (s.setup.generalVP)
    add("vp", "一般VP", generalVP.cost, { points: 1, capacity: generalVP.capacity });
  for (const [rule, cost] of [
    ["run", 2],
    ["lock", 1],
    ["skip", 2],
    ["reverse", 2],
    ["sandstorm", 2],
    ["stop", 2],
  ] as const)
    // A shared rule also wins influence with the revolutionaries and the lead of the match.
    // A rule already on, drawn or bought, cannot be bought again.
    add(
      rule,
      rules[rule],
      discount(s, p, 1, cost),
      { category: 1, rule, f: 1 },
      !s.rules.includes(rule),
    );
  for (const [skill, cost] of [
    ["7", 5],
    ["8", 10],
    ["10", 5],
    ["Q", 3],
  ] as const)
    add(
      "skill" + skill,
      skills[skill],
      discount(s, p, 3, cost),
      { category: 3, skill },
      !p.skills.includes(skill),
    );
  factions.forEach((name, f) => {
    const influence = p.influence[f],
      cost = influence < 2 ? 4 : influence < 4 ? 6 : 8;
    // Support is one space a faction; diplomacy, open to every faction, costs more. Points
    // come from the influence itself, at the thresholds, and from the alliance.
    add("support" + f, name + "支援", cost, { f });
    add("diplomacy" + f, name + "外交", cost + 3, { f, space: "diplomacy", capacity: 2 });
  });
  return offers;
}

// One more influence: a point at each threshold, and the alliance at 4 taken from a holder
// with less. Returns the log note.
export function gainInfluence(s: GameState, id: number, f: number) {
  const p = s.players[id],
    owner = s.allies[f];
  p.influence[f]++;
  let note = "";
  if (thresholds.includes(p.influence[f])) {
    p.vp++;
    note += "・" + factions[f] + p.influence[f] + "到達 +1VP";
  }
  if (p.influence[f] >= 4 && (owner === null || p.influence[f] > s.players[owner].influence[f])) {
    if (owner !== id)
      note += "・同盟獲得 +2VP" + (owner !== null ? "（" + s.players[owner].name + " −2VP）" : "");
    s.allies[f] = id;
  }
  return note;
}
export function place(s: GameState, offer: StrategyOffer) {
  const id = s.active,
    p = s.players[id];
  p.gold -= offer.cost;
  p.workers--;
  (s.occupied[offer.space] ??= []).push(id);
  if (offer.category !== undefined) p.uses[offer.category]++;
  if (offer.income) p.gold += offer.income;
  if (offer.id === "invest") p.investments++;
  if (offer.id === "worker") p.upgrade = true;
  if (offer.rule) s.rules.push(offer.rule);
  if (offer.skill) p.skills.push(offer.skill);
  if (offer.points) p.vp += offer.points;
  if (offer.rule) s.lead = id;
  const alliance = offer.f === undefined ? "" : gainInfluence(s, id, offer.f);
  return (
    offer.label +
    " −" +
    offer.cost +
    "G" +
    (offer.income ? " +" + offer.income + "G" : "") +
    (offer.points ? " +" + offer.points + "VP" : "") +
    alliance
  );
}
