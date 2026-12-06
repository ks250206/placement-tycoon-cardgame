import type { GameState, Player, Rule, Skill, TableState } from "./model.ts";
import { handSize, jokerPrice, wares } from "./market.ts";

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
  revolution: "革命あり",
  skip: "5スキップ",
  reverse: "9リバース",
  sandstorm: "砂嵐",
  stop: "4止め",
};
// One line on what each shared rule does, for the round's announcement.
export const ruleNotes: Record<Rule, string> = {
  run: "同じスートの連番3枚以上を出せる",
  lock: "同じスートの組が2回続くと、場が流れるまでそのスートに固定",
  revolution: "同じ数字の4枚出しで強弱が逆転",
  skip: "5を出すと、出した枚数だけ次の人を飛ばす",
  reverse: "9を出すと、回る向きが逆になる",
  sandstorm: "3の3枚出しは何の上にでも出せて、場を流す",
  stop: "8切りの直後に同じ枚数の4で止め、親を奪う",
};
export const supportIncome = 2;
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
export function marketOffers(s: TableState) {
  const p = s.players[s.active];
  const stock = new Set(s.stock);
  // The winner of the last match, who places first, may not buy a joker.
  const barred = s.round > 1 && s.order[0] === s.active;
  return wares.map((card) => {
    const royal = ["K", "A", "2"].includes(card.rank);
    const price = card.rank === "JK" ? jokerPrice : card.price;
    const cost = royal ? discount(s, p, 0, price) : price;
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
      barred: card.rank === "JK" && barred,
      enabled:
        !(card.rank === "JK" && barred) &&
        stock.has(card.id) &&
        p.workers > 0 &&
        p.gold >= cost &&
        p.hand.length < handSize &&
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
  [7, 15, 24].forEach((cost, i) =>
    add("vp" + i, "一般VP・" + ["小", "中", "大"][i], cost, { points: i + 1 }),
  );
  for (const [rule, cost] of [
    ["run", 2],
    ["lock", 1],
    ["revolution", 3],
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
    // Support is paid back in part on the spot; diplomacy, open to every faction, is not.
    add("support" + f, name + "支援", cost, { f, income: supportIncome });
    add("diplomacy" + f, name + "外交", cost + 3, { f, space: "diplomacy", capacity: 2 });
    for (const [points, price, need] of [
      [2, 12, 3],
      [3, 19, 5],
    ])
      add(
        "fvp" + f + "-" + points,
        name + "・" + (points === 2 ? "通常" : "上級"),
        price,
        { space: "fvp" + f, points },
        influence >= need,
      );
  });
  return offers;
}

// One more influence, taking the alliance at 4 from a holder with less. Returns the log note.
export function gainInfluence(s: GameState, id: number, f: number) {
  const p = s.players[id],
    owner = s.allies[f];
  p.influence[f]++;
  if (p.influence[f] >= 4 && (owner === null || p.influence[f] > s.players[owner].influence[f])) {
    s.allies[f] = id;
    return "・同盟獲得 +2VP" + (owner !== null ? "（" + s.players[owner].name + " −2VP）" : "");
  }
  return "";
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
