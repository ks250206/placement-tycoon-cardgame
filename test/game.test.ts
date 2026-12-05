import type { Action, Card, GameState, Skill } from "../src/model.ts";
import test from "node:test";
import assert from "node:assert/strict";
import {
  newGame,
  actions,
  transition,
  playerView,
  cpuAction,
  humanAction,
  advanceCPU,
} from "../src/game.ts";
import { marketOffers, strategyOffers, score, slots } from "../src/economy.ts";
import { cards } from "../src/market.ts";
import {
  clearedTrick,
  controls,
  effectHints,
  seatInfo,
  sortedHand,
} from "../src/board/presentation.ts";
import { legalPlays, matchStart, matchOf, trickCards } from "../src/match.ts";
const card = (id: string): Card => cards.find((c) => c.id === id) ?? { id, rank: "JK", suit: "★" };
function strategy() {
  const s = newGame(1);
  s.phase = "strategy";
  s.active = 0;
  s.order = [0, 1, 2, 3];
  s.players.forEach((p) => {
    p.gold = 100;
    p.workers = 5;
  });
  return s;
}
const place = (s: GameState, id: string) => transition(s, { type: "place", id });
await test("派閥の同点維持・移転、得点枠共有、共有効果と契約の時間差", () => {
  let s = strategy();
  s.players[0].influence[0] = 3;
  s.players[1].influence[0] = 3;
  s = place(s, "support0");
  assert.equal(score(s, 0), 2);
  s = place(s, "diplomacy0");
  assert.equal(s.allies[0], 0);
  s.active = 1;
  s = place(s, "diplomacy0");
  assert.equal(score(s, 1), 2);
  assert.equal(score(s, 0), 0);
  s.active = 0;
  s = place(s, "fvp0-2");
  assert.equal(score(s, 0), 2);
  assert.equal(place(s, "fvp0-3"), s);
  assert.equal(s.shared[0], false);
  s.phase = "settlement";
  s.receipts = [0, 1, 2, 3].map((id) => ({ id, base: 0, bonus: 0 }));
  s = transition(s, { type: "continue" });
  assert.equal(s.shared[0], true);
  s = transition(s, { type: "contract", id: 0 });
  s = transition(s, { type: "contract", id: 0 });
  assert.equal(s.players[0].level, 4);
  // 3G less 2 for the contract and 1 shared. Royalist discounts may reach 0G.
  assert.equal(marketOffers(s).find((o) => o.id === "♠2")!.cost, 0);
});
await test("投資と増員は次回から適用、精算の再実行を防止", () => {
  let s = strategy();
  s = place(s, "invest");
  s.active = 0;
  s = place(s, "worker");
  const p = s.players[0];
  // 100G less 8G for the first investment and 6G for the sixth worker.
  assert.equal(p.gold, 86);
  assert.equal(p.workers, 3);
  assert.equal(p.totalWorkers, 5);
  s.phase = "settlement";
  s.receipts = [1, 0, 2, 3].map((id) => ({ id, base: 0, bonus: 0 }));
  s = transition(s, { type: "continue" });
  assert.equal(s.active, 1);
  assert.equal(s.players[0].gold, 88);
  assert.equal(s.players[0].workers, 6);
  assert.equal(transition(s, { type: "continue" }), s);
});
await test("共有と個人の割引下限、装備枠の変化、所有スキルの維持", () => {
  let s = strategy();
  const p = s.players[0];
  p.contract = 1;
  p.level = 5;
  s.shared[1] = true;
  assert.equal(strategyOffers(s).find((o) => o.id === "lock")!.cost, 1);
  s = place(s, "revolution");
  assert.ok(s.rules.includes("revolution"));
  matchStart(s);
  assert.equal(matchOf(s).revolution, false);
  p.skills = ["8", "J", "7", "5"];
  p.contract = 3;
  assert.equal(slots(p), 4);
  p.contract = null;
  assert.equal(slots(p), 3);
  assert.equal(p.skills.length, 4);
  assert.throws(() => newGame(1, { sharedRules: ["方縛り"] }));
});
function table(hands: string[][]) {
  const s = strategy();
  s.players.forEach((p, i) => {
    p.hand = hands[i].map(card);
    p.equipped = ["8", "J", "7", "5", "9"];
  });
  s.rules = ["lock", "run", "revolution"];
  matchStart(s);
  return s;
}
const play = (s: GameState, ids: string[], skill?: Skill, gift?: string) =>
  transition(s, { type: "play", ids, skill, gift });
await test("革命・11バック・8切りは独立。階段ではスキルを使えない", () => {
  let s = table([
    ["♠6", "♥6", "♣6", "♦6", "♠J", "♠8"],
    ["♠7", "♥7", "♦7", "♣7", "♥8"],
    ["♠5", "♠4"],
    ["♦3"],
  ]);
  s = play(s, ["♠6", "♥6", "♣6", "♦6"]);
  assert.equal(matchOf(s).revolution, true);
  for (let n = 0; n < 3; n++) s = transition(s, { type: "pass" });
  s = play(s, ["♠J"], "J");
  assert.equal(matchOf(s).back, true);
  // A cut on an empty table can end a player's hand.
  s = table([["♠8"], ["♦4"], ["♦5"], ["♦6"]]);
  matchOf(s).revolution = true;
  s = play(s, ["♠8"], "8");
  assert.equal(s.active, 1);
  assert.equal(matchOf(s).top, null);
  assert.equal(matchOf(s).back, false);
  assert.equal(matchOf(s).revolution, true);
  s = table([["♠7", "♠8", "♠9"], ["♦4"], ["♦5"], ["♦6"]]);
  assert.ok(
    actions(s)
      .filter((a) => a.type === "play")
      .filter((a) => a.ids.length === 3)
      .every((a) => !a.skill),
  );
});
await test("ジョーカーと♠3、逆順・縛り中も特別応答を許可", () => {
  let s = table([["♠A", "♠2"], ["jokerI", "♥2"], ["♠3", "♣4", "jokerII"], ["♦6"]]);
  matchOf(s).revolution = true;
  s = play(s, ["♠A"]);
  matchOf(s).lock = "♠";
  s = play(s, ["jokerI"]);
  assert.deepEqual(
    legalPlays(s.players[2].hand, matchOf(s), s.rules).map((a) => a.cards[0].id),
    ["♠3"],
  );
  s = play(s, ["♠3"]);
  assert.equal(s.active, 2);
  assert.equal(matchOf(s).top, null);
});
await test("7渡しで上がる、9リバースで上がる、5スキップで場を流す", () => {
  let s = table([["♠7", "♥4"], ["♥6"], ["♦7"], ["♦8"]]);
  s = play(s, ["♠7"], "7", "♥4");
  assert.equal(s.players[1].hand.length, 2);
  assert.deepEqual(matchOf(s).ranking, [0]);
  s = table([["♠9"], ["♥6"], ["♦7"], ["♦8"]]);
  s = play(s, ["♠9"], "9");
  assert.equal(s.active, 3);
  s = table([["♠5", "♠3"], ["♥6"], [], []]);
  matchOf(s).ranking = [2, 3];
  s = play(s, ["♠5"], "5");
  assert.equal(s.active, 0);
  assert.equal(matchOf(s).top, null);
});
await test("ペアの縛りはスート順に依存しない", () => {
  let s = table([["♥4", "♠4", "♣4"], ["♠5", "♥5", "♦5"], ["♥6", "♠6", "♦6"], ["♦8"]]);
  s = play(s, ["♥4", "♠4"]);
  s = play(s, ["♠5", "♥5"]);
  const opts = legalPlays(s.players[2].hand, matchOf(s), s.rules);
  assert.equal(opts.length, 1);
  assert.deepEqual(
    opts[0].cards.map((c) => c.id),
    ["♥6", "♠6"],
  );
});
await test("諜報の交換と公開情報は現在のプールを参照", () => {
  let s = strategy();
  s.active = 0;
  s.phase = "scout";
  s.queue = [1];
  s.pool = ["♠2", "♦2"].map(card);
  s.players[0].contract = 4;
  s.players[0].level = 5;
  s.players[0].hand = [card("♠3")];
  s = transition(s, { type: "swap", id: "♠3", slot: 1 });
  assert.equal(s.players[0].hand[0].id, "♦2");
  assert.equal(s.pool[1].id, "♠3");
  assert.deepEqual(playerView(s, 1).pool, [null, null]);
});
await test("4人15試合を合法手だけで完走し、毎手54枚を保存、記録から同じ結果を再現", () => {
  let s = advanceCPU(newGame(2468)),
    steps = 0;
  const history: Action[] = [];
  while (s.phase !== "finished") {
    const a = cpuAction(playerView(s, s.active));
    assert.ok(a);
    if (s.active === 0) history.push(a);
    const next = transition(s, a);
    assert.notEqual(next, s);
    if (next.pool.length) {
      const deck = [
        ...next.pool,
        ...next.players.flatMap((p) => p.hand),
        ...(next.match?.top?.cards ?? []),
        ...(next.match?.discard ?? []),
      ];
      assert.equal(deck.length, 54);
      assert.equal(new Set(deck.map((c) => c.id)).size, 54);
    }
    if (next.phase === "settlement" && s.phase === "match") {
      next.receipts.forEach(({ id, base, bonus }, rank) => {
        assert.equal(base, [20, 12, 10, 8][rank]);
        assert.equal(bonus, rank ? Math.min(8, 2 * (s.players[id].streak + 1)) : 0);
        assert.equal(next.players[id].vp, s.players[id].vp);
      });
    }
    s = next;
    if (++steps > 5000) assert.fail("対戦が終了しない");
  }
  let replay = advanceCPU(newGame(2468));
  for (const a of history) replay = humanAction(replay, a);
  assert.deepEqual(s, replay);
  assert.equal(s.round, 15);
  assert.equal(new Set(matchOf(s).ranking).size, 4);
});

await test("場札は提出順に積み、パスでは残り、場流れと8切りで次の山と区別する", () => {
  let s = table([
    ["♠3", "♥8", "♦9"],
    ["♣4", "♣6"],
    ["♥5", "♠7"],
    ["♦6", "♣8"],
  ]);
  s = play(s, ["♠3"]);
  s = play(s, ["♣4"]);
  const pile = () => trickCards(s.match).map((c) => c.id);
  assert.deepEqual(pile(), ["♠3", "♣4"]);
  s = transition(s, { type: "pass" });
  assert.deepEqual(pile(), ["♠3", "♣4"]);
  s = transition(s, { type: "pass" });
  s = transition(s, { type: "pass" });
  assert.deepEqual(pile(), []);
  s = play(s, ["♣6"]);
  assert.deepEqual(pile(), ["♣6"]);
  s = play(s, ["♠7"]);
  const before = s;
  s = play(s, ["♣8"], "8");
  const clearing = clearedTrick(before, s);
  assert.ok(clearing);
  assert.deepEqual(
    clearing.pile.map((c) => c.id),
    ["♣6", "♠7", "♣8"],
  );
  assert.deepEqual(
    clearing.top.map((c) => c.id),
    ["♣8"],
  );
  assert.deepEqual(clearing.effects, ["8"]);
  assert.deepEqual(pile(), []);
  assert.deepEqual(
    matchOf(s).discard.map((c) => c.id),
    ["♠3", "♣4", "♣6", "♠7", "♣8"],
  );
});
await test("発光は装備と合法手・選択中の組に一致し、相手の手番や階段に個人技能が漏れない", () => {
  let s = table([["♥8", "♠8", "♠7", "♠9", "♣J"], ["♦3"], ["♦4"], ["♦6"]]);
  const p = s.players[0];
  p.skills = ["8", "J"];
  p.equipped = ["8"];
  const hint = (selection: string[] = []) => {
    const v = playerView(s, 0);
    return effectHints(v, actions(v), selection);
  };
  assert.deepEqual(hint().get("♥8"), ["8切り"]);
  assert(!hint().has("♣J"));
  assert.equal(hint(["♠7", "♠8", "♠9"]).size, 0);
  matchOf(s).top = { kind: "set", rank: 6, cards: [card("♥9")] };
  assert(!hint().has("♥8"));
  matchOf(s).revolution = true;
  matchOf(s).lock = "♠";
  assert.deepEqual(hint().get("♠8"), ["8切り"]);
  assert(!hint().has("♥8"));
  s.active = 1;
  assert.equal(hint().size, 0);
  s.players[1].skills = ["7", "9"];
  s.players[1].equipped = ["9"];
  const view = playerView(s, 0);
  assert.deepEqual(seatInfo(view, 1).equipped, ["9リバース"]);
  assert.deepEqual(view.players[1].hand, []);
});
await test("♠3返しと4枚革命も予告し、7渡しは渡す札がある場合だけ明示する", () => {
  const s = table([["♠3", "♣3", "♥3", "♦3", "♠7", "♥8"], ["♦4"], ["♠6"], ["♦6"]]);
  const opts = () => actions(playerView(s, 0));
  const hints = (ids: string[]) => effectHints(playerView(s, 0), opts(), ids);
  assert.deepEqual(hints(["♠3", "♣3", "♥3", "♦3"]).get("♠3"), ["革命"]);
  matchOf(s).top = { kind: "set", rank: -1, cards: [card("jokerI")] };
  assert.deepEqual(hints([]).get("♠3"), ["♠3返し"]);
  matchOf(s).top = null;
  assert(
    controls(s, opts(), ["♠7"], false).some((b) => "ui" in b.command && b.command.ui === "gift"),
  );
  s.players[0].hand = [card("♠7")];
  assert(!hints([]).has("♠7"));
  assert.deepEqual(
    sortedHand(["jokerI", "♠2", "♦Q", "♣3", "♣A"].map(card)).map((c) => c.id),
    ["♣3", "♦Q", "♣A", "♠2", "jokerI"],
  );
});

await test("最終ラウンドの得点マスは試合後に開き、最終試合の順位順に残りのワーカーで配置する", () => {
  let s = strategy();
  s.round = 15;
  const offer = (id: string) => strategyOffers(s).find((o) => o.id === id)!;
  assert.equal(offer("vp0").enabled, false);
  assert.equal(offer("support0").enabled, true);
  s.phase = "settlement";
  s.players[1].workers = 0;
  s.receipts = [2, 1, 0, 3].map((id) => ({ id, base: 0, bonus: 0 }));
  assert.equal(actions(playerView(s, 0))[0].label, "最終得点配置へ");
  s = transition(s, { type: "continue" });
  assert.equal(s.phase, "final");
  assert.deepEqual(s.order, [2, 1, 0, 3]);
  assert.equal(s.active, 2);
  assert.ok(
    actions(playerView(s, 2)).every(
      (a) => a.type === "pass" || (a.type === "place" && /^(vp|fvp)/.test(a.id)),
    ),
  );
  assert.equal(offer("vp0").enabled, true);
  assert.equal(offer("bank").enabled, false);
  s = place(s, "vp2");
  assert.equal(s.players[2].vp, 3);
  // The player with no workers left is skipped.
  assert.equal(s.active, 0);
  for (const id of [0, 3, 2, 0, 3]) {
    if (s.phase !== "final") break;
    assert.equal(s.active, id);
    s = transition(s, { type: "pass" });
  }
  assert.equal(s.phase, "finished");
});
