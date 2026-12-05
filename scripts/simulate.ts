import type { Action, PlayerView, Rank } from "../src/model.ts";
// Rotate each policy through all four seats on the same deal seeds.
import { newGame, transition, playerView, cpuAction } from "../src/game.ts";
import { marketOffers, strategyOffers, score } from "../src/economy.ts";
import { ranks } from "../src/market.ts";

const policies = [
  "カード",
  "節約",
  "投資",
  "技能",
  "単一派閥",
  "複数派閥",
  "直接VP",
  "状況適応",
] as const;
const seeds = Number(process.argv[2] ?? 1);
if (!Number.isInteger(seeds) || seeds < 1) throw Error("シード数は正の整数を指定してください");
const results = policies.map((policy) => ({
  policy,
  games: 0,
  wins: 0,
  vp: 0,
  gold: 0,
  firsts: 0,
}));
function decide(s: PlayerView, policy: (typeof policies)[number]): Action | undefined {
  const p = s.players[s.active];
  if (policy === "状況適応") return cpuAction(s);
  if (s.phase === "market") {
    // The card policy buys the dearest cards and gives up its lowest ones.
    const options = marketOffers(s)
      .filter((o) => o.enabled)
      .sort((a, b) => b.card.price - a.card.price);
    const out = p.hand
      .filter((c) => !p.reserved.some((r) => r.id === c.id))
      .sort((a, b) => ranks.indexOf(a.rank as Rank) - ranks.indexOf(b.rank as Rank))[0];
    return policy === "カード" && p.reserved.length < 2 && options.length && out
      ? { type: "reserve", id: options[0].id, out: out.id }
      : { type: "pass" };
  }
  if (s.phase !== "strategy") return cpuAction(s);
  const standard = ["vp2", "vp1", "vp0", "bank"];
  const goals = {
    カード: ["revolution", "run"],
    節約: ["bank"],
    投資: s.round < 12 ? ["invest", "bank"] : [],
    技能: ["skill8", "skillJ", "skill7", "skill5", "skill9"],
    単一派閥: ["support2", "fvp2-3", "fvp2-2", "diplomacy2"],
    複数派閥: Array.from({ length: 5 }, (_, i) => "support" + ((s.round + i) % 5)),
    直接VP: [],
  };
  const offers = strategyOffers(s);
  const id = [...goals[policy], ...standard].find((id) =>
    offers.some((o) => o.id === id && o.enabled),
  );
  return id ? { type: "place", id } : { type: "pass" };
}

for (let seed = 1; seed <= seeds; seed++)
  for (let group = 0; group < 2; group++)
    for (let rotation = 0; rotation < 4; rotation++) {
      const lineup = Array.from({ length: 4 }, (_, i) => group * 4 + ((i + rotation) % 4));
      let s = newGame(seed);
      while (s.phase !== "finished") {
        const view = playerView(s, s.active),
          a = decide(view, policies[lineup[s.active]]);
        const next = transition(s, a);
        if (next === s) throw Error("無効なCPU行動 " + JSON.stringify(a));
        if (next.phase === "settlement" && s.phase === "match")
          results[lineup[next.receipts[0].id]].firsts++;
        s = next;
      }
      const scores = s.players.map((_, i) => score(s, i));
      s.players.forEach((p, i) => {
        const r = results[lineup[i]];
        r.games++;
        r.wins += Number(scores[i] === Math.max(...scores));
        r.vp += scores[i];
        r.gold += p.gold;
      });
    }
console.table(
  results.map((r) => ({
    方針: r.policy,
    対戦数: r.games,
    優勝: r.wins,
    平均VP: r.vp / r.games,
    平均最終資金: r.gold / r.games,
    試合1位: r.firsts,
  })),
);
