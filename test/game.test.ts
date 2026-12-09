import type { Action, Card, GameState, MatchEvent, Rank, Rule, Skill } from "../src/model.ts";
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
import { marketOffers, strategyOffers, score, slots, thresholds } from "../src/economy.ts";
import { cards, ranks } from "../src/market.ts";
import {
  clearedTrick,
  controls,
  effectHints,
  playableCards,
  seatInfo,
  sortedHand,
} from "../src/board/presentation.ts";
import { legalPlays, matchStart, matchOf, trickCards } from "../src/match.ts";
import { drawEvent, matchEvents, matchPrizes } from "../src/matchEvents.ts";
const card = (id: string): Card => cards.find((c) => c.id === id) ?? { id, rank: "JK", suit: "★" };
function strategy() {
  const s = newGame(1);
  // No rule drawn for the round, so every rule is for sale, and no match event.
  s.drawn = [];
  s.rules = [];
  s.event = null;
  s.luckySuit = null;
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
await test("影響力が2と4に届くと1VPずつ。同盟は4以上の首位が持ち、同点では移らない。共有効果と契約の時間差", () => {
  let s = strategy();
  // Gold no longer buys faction points: the old point spaces are gone.
  assert.ok(!strategyOffers(s).some((o) => o.id.startsWith("fvp")));
  s.players[2].influence[2] = 1;
  s.active = 2;
  s = place(s, "support2");
  assert.equal(s.players[2].vp, 1);
  s.players[0].influence[0] = 3;
  s.players[1].influence[0] = 3;
  s.active = 0;
  s = place(s, "support0");
  // Reaching 4 scores a point and wins the alliance, worth 2 more while held.
  assert.equal(s.players[0].vp, 1);
  assert.equal(s.allies[0], 0);
  assert.equal(score(s, 0), 3);
  s.active = 1;
  s = place(s, "diplomacy0");
  // A tie at 4 reaches the threshold but leaves the alliance where it is.
  assert.equal(s.players[1].vp, 1);
  assert.equal(s.allies[0], 0);
  s.active = 1;
  s = place(s, "diplomacy0");
  // Influence 5 scores nothing by itself, but now leads and takes the alliance.
  assert.equal(s.players[1].vp, 1);
  assert.equal(s.allies[0], 1);
  assert.equal(score(s, 1), 3);
  assert.equal(score(s, 0), 1);
  assert.equal(s.shared[0], false);
  s.phase = "settlement";
  s.receipts = [0, 1, 2, 3].map((id) => ({ id, base: 0, bonus: 0, vp: 0 }));
  s = transition(s, { type: "continue" });
  assert.equal(s.shared[0], true);
  s = transition(s, { type: "contract", id: 0 });
  s = transition(s, { type: "contract", id: 0 });
  // Player 3 also has influence now, and signs nothing.
  s = transition(s, { type: "contract", id: null });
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
  s.receipts = [1, 0, 2, 3].map((id) => ({ id, base: 0, bonus: 0, vp: 0 }));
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
  s = place(s, "run");
  assert.ok(s.rules.includes("run"));
  // Revolutions are always possible, so they are not for sale; buying a rule turns nothing over.
  assert.ok(!strategyOffers(s).some((o) => o.id === "revolution"));
  matchStart(s);
  assert.equal(matchOf(s).revolution, false);
  p.skills = ["8", "7", "10", "Q"];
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
    p.equipped = ["8", "7", "10", "Q"];
  });
  s.rules = ["lock", "run"];
  matchStart(s);
  return s;
}
const play = (s: GameState, ids: string[], skill?: Skill, chosen?: string[], call?: Rank) =>
  transition(s, { type: "play", ids, skill, chosen, call });
await test("革命・11バック・8切りは独立。Jの組は誰でも11バック。階段ではスキルを使えない", () => {
  let s = table([
    ["♠6", "♥6", "♣6", "♦6", "♠J", "♠8"],
    ["♠7", "♥7", "♦7", "♣7", "♥8"],
    ["♠5", "♠4"],
    ["♦3"],
  ]);
  s = play(s, ["♠6", "♥6", "♣6", "♦6"]);
  assert.equal(matchOf(s).revolution, true);
  for (let n = 0; n < 3; n++) s = transition(s, { type: "pass" });
  // No skill is needed: any set of Js turns the order for the rest of the trick.
  s = play(s, ["♠J"]);
  assert.equal(matchOf(s).back, true);
  assert.deepEqual(matchOf(s).lastEffects, ["back"]);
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
await test("7渡しと10捨ては出した枚数だけ渡す・捨てる。Qボンバーは全員が指名の数字を捨てる", () => {
  let s = table([["♠7", "♥7", "♥4", "♦5", "♣9"], ["♥6"], ["♦8"], ["♦9"]]);
  // A pair of 7s hands over two cards, chosen from the rest of the hand.
  const pass = actions(s).filter((a) => a.type === "play" && a.skill === "7" && a.ids.length === 2);
  assert.equal(pass.length, 3);
  assert.ok(pass.every((a) => a.type === "play" && a.chosen?.length === 2));
  s = play(s, ["♠7", "♥7"], "7", ["♥4", "♦5"]);
  assert.deepEqual(
    s.players[1].hand.map((c) => c.id),
    ["♥6", "♥4", "♦5"],
  );
  assert.deepEqual(
    s.players[0].hand.map((c) => c.id),
    ["♣9"],
  );
  // With nothing left to hand over, the last 7 is an ordinary play.
  s = table([["♠7"], ["♥6"], ["♦8"], ["♦9"]]);
  assert.ok(actions(s).every((a) => a.type !== "play" || !a.skill));
  // A pair of 10s throws away two cards; they leave the trick shown on the table.
  s = table([["♠10", "♥10", "♥4", "♦5", "♣9"], ["♥6"], ["♦8"], ["♦9"]]);
  s = play(s, ["♠10", "♥10"], "10", ["♥4", "♦5"]);
  assert.deepEqual(
    s.players[0].hand.map((c) => c.id),
    ["♣9"],
  );
  assert.deepEqual(
    trickCards(matchOf(s)).map((c) => c.id),
    ["♠10", "♥10"],
  );
  assert.ok(matchOf(s).discard.some((c) => c.id === "♥4"));
  // A Q bomber calls a rank still in the hand; every player throws that rank away.
  s = table([["♠Q", "♥4", "♠4", "♣9"], ["♦4", "♥6"], ["♣4"], ["♦9"]]);
  const calls = actions(s).flatMap((a) => (a.type === "play" && a.skill === "Q" ? [a.call] : []));
  assert.deepEqual(calls, ["4", "9"]);
  s = play(s, ["♠Q"], "Q", undefined, "4");
  assert.deepEqual(
    s.players.map((p) => p.hand.map((c) => c.id)),
    [["♣9"], ["♥6"], [], ["♦9"]],
  );
  // Seat 2 lost its last card to the bomber and finishes first.
  assert.deepEqual(matchOf(s).ranking, [2]);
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
await test("4人8試合を合法手だけで完走し、毎手54枚を保存、記録から同じ結果を再現", () => {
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
        ...next.burned,
        ...next.players.flatMap((p) => p.hand),
        ...(next.match?.top?.cards ?? []),
        ...(next.match?.discard ?? []),
      ];
      assert.equal(deck.length, 54);
      assert.equal(new Set(deck.map((c) => c.id)).size, 54);
    }
    if (next.phase === "settlement" && s.phase === "match") {
      next.receipts.forEach(({ id, base, bonus, vp }, rank) => {
        // Events change the prizes: a jackpot, a gekokujo win and the lucky suit.
        const prizes = matchPrizes(s);
        if (s.event === "gekokujo" && next.receipts[0].id === s.order[3]) prizes[0] *= 2;
        assert.equal(base, prizes[rank] + (next.match!.lucky.includes(id) ? 6 : 0));
        assert.equal(bonus, rank >= 2 ? Math.min(4, s.players[id].streak + 1) : 0);
        // Later contests give points; the winner's influence may also reach a threshold.
        assert.equal(vp, s.contest.vp?.[rank] ?? 0);
        const f = s.contest.faction;
        const threshold =
          rank === 0 && f !== undefined && thresholds.includes(s.players[id].influence[f] + 1);
        assert.equal(next.players[id].vp, s.players[id].vp + vp + Number(threshold));
      });
    }
    s = next;
    if (++steps > 5000) assert.fail("対戦が終了しない");
  }
  let replay = advanceCPU(newGame(2468));
  for (const a of history) replay = humanAction(replay, a);
  assert.deepEqual(s, replay);
  assert.equal(s.round, 8);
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
  p.skills = ["8", "Q"];
  p.equipped = ["8"];
  const hint = (selection: string[] = []) => {
    const v = playerView(s, 0);
    return effectHints(v, actions(v), selection);
  };
  assert.deepEqual(hint().get("♥8"), ["8切り"]);
  // 11 back needs no skill: every set of Js starts it.
  assert.deepEqual(hint().get("♣J"), ["11バック"]);
  assert.equal(hint(["♠7", "♠8", "♠9"]).size, 0);
  matchOf(s).top = { kind: "set", rank: 6, cards: [card("♥9")] };
  assert(!hint().has("♥8"));
  matchOf(s).revolution = true;
  matchOf(s).lock = "♠";
  assert.deepEqual(hint().get("♠8"), ["8切り"]);
  assert(!hint().has("♥8"));
  s.active = 1;
  assert.equal(hint().size, 0);
  s.players[1].skills = ["7", "10"];
  s.players[1].equipped = ["10"];
  const view = playerView(s, 0);
  assert.deepEqual(seatInfo(view, 1).equipped, ["10捨て"]);
  assert.deepEqual(view.players[1].hand, []);
});
await test("♠3返し・4枚革命・11バックも予告し、7渡しは渡す札がある場合だけ明示する", () => {
  const s = table([["♠3", "♣3", "♥3", "♦3", "♠7", "♥8"], ["♦4"], ["♠6"], ["♦6"]]);
  const opts = () => actions(playerView(s, 0));
  const hints = (ids: string[]) => effectHints(playerView(s, 0), opts(), ids);
  assert.deepEqual(hints(["♠3", "♣3", "♥3", "♦3"]).get("♠3"), ["革命"]);
  matchOf(s).top = { kind: "set", rank: -1, cards: [card("jokerI")] };
  assert.deepEqual(hints([]).get("♠3"), ["♠3返し"]);
  matchOf(s).top = null;
  assert(
    controls(s, opts(), ["♠7"], null).some((b) => "ui" in b.command && b.command.ui === "skill"),
  );
  s.players[0].hand.push(card("♣J"));
  assert.deepEqual(hints(["♣J"]).get("♣J"), ["11バック"]);
  s.players[0].hand = [card("♠7")];
  assert(!hints([]).has("♠7"));
  assert.deepEqual(
    sortedHand(["jokerI", "♠2", "♦Q", "♣3", "♣A"].map(card)).map((c) => c.id),
    ["♣3", "♦Q", "♣A", "♠2", "jokerI"],
  );
});

await test("最終ラウンドの一般VPは試合後に開き、最終試合の順位順に残りのワーカーで配置する", () => {
  let s = strategy();
  s.round = 8;
  const offer = (id: string) => strategyOffers(s).find((o) => o.id === id)!;
  assert.equal(offer("vp").enabled, false);
  assert.equal(offer("support0").enabled, true);
  s.phase = "settlement";
  s.players[1].workers = 0;
  s.receipts = [2, 1, 0, 3].map((id) => ({ id, base: 0, bonus: 0, vp: 0 }));
  assert.equal(actions(playerView(s, 0))[0].label, "最終得点配置へ");
  s = transition(s, { type: "continue" });
  assert.equal(s.phase, "final");
  assert.deepEqual(s.order, [2, 1, 0, 3]);
  assert.equal(s.active, 2);
  assert.ok(
    actions(playerView(s, 2)).every(
      (a) => a.type === "pass" || (a.type === "place" && a.id === "vp"),
    ),
  );
  assert.equal(offer("vp").enabled, true);
  assert.equal(offer("bank").enabled, false);
  s = place(s, "vp");
  assert.equal(s.players[2].vp, 1);
  // The player with no workers left is skipped.
  assert.equal(s.active, 0);
  for (const id of [0, 3, 2, 0, 3]) {
    if (s.phase !== "final") break;
    assert.equal(s.active, id);
    s = transition(s, { type: "pass" });
  }
  assert.equal(s.phase, "finished");
  // Without the general point space the game ends with the last match.
  const t = newGame(1, { generalVP: false });
  t.round = 8;
  t.phase = "settlement";
  t.receipts = [2, 1, 0, 3].map((id) => ({ id, base: 0, bonus: 0, vp: 0 }));
  assert.ok(!strategyOffers(t).some((o) => o.id === "vp"));
  assert.equal(actions(playerView(t, 0))[0].label, "結果へ");
  assert.equal(transition(t, { type: "continue" }).phase, "finished");
});

await test("終了点を決めたゲームは、誰かが届いたラウンドで終わる", () => {
  const s = newGame(1, { goal: 10 });
  s.phase = "settlement";
  s.receipts = [2, 1, 0, 3].map((id) => ({ id, base: 0, bonus: 0, vp: 0 }));
  s.players[2].vp = 9;
  assert.equal(transition(s, { type: "continue" }).round, 2);
  s.players[2].vp = 10;
  assert.equal(transition(s, { type: "continue" }).phase, "final");
  assert.throws(() => newGame(1, { hand: 12 }));
});

await test("共有ルールを買った人がその試合の親になり、革命派の影響力が1上がる", () => {
  let s = strategy();
  s.order = [2, 0, 1, 3];
  s.active = 0;
  s = place(s, "lock");
  assert.equal(s.lead, 0);
  assert.equal(s.players[0].influence[1], 1);
  // A later rule purchase takes the lead.
  s.active = 3;
  s = place(s, "run");
  assert.equal(s.lead, 3);
  matchStart(s);
  assert.equal(s.active, 3);
});

await test("派閥支援は払い戻しがなく、外交は支援より3G高い", () => {
  let s = strategy();
  s = place(s, "support0");
  assert.equal(s.players[0].gold, 100 - 4);
  s.active = 0;
  s = place(s, "diplomacy1");
  assert.equal(s.players[0].gold, 96 - 7);
});

await test("試合カードは毎ラウンド1枚公開され、段階ごとに賞金が上がり、1位に影響力を与える札もある", () => {
  const s = newGame(3);
  assert.equal(s.contests.length, 7);
  assert.ok(s.contest.prizes.length === 4);
  assert.equal(Object.hasOwn(playerView(s, 0), "contests"), false);
  const cards = [s.contest, ...s.contests];
  const best = (from: number, to: number) =>
    Math.max(...cards.slice(from, to).map((c) => c.prizes[0]));
  assert.ok(best(0, 3) < best(6, 8));
  // The middle stage gives the winner a point; the last stage two, and one to the runner-up.
  assert.ok(cards.slice(0, 3).every((c) => !c.vp));
  assert.ok(cards.slice(3, 6).every((c) => c.vp?.join() === "1,0,0,0"));
  assert.ok(cards.slice(6).every((c) => c.vp?.join() === "2,1,0,0"));
  // A contest naming a faction gives its winner one influence there.
  const t = strategy();
  t.contest = { name: "王党派の茶会", prizes: [16, 12, 10, 8], faction: 0 };
  t.players.forEach((p, i) => (p.hand = i === 3 ? [card("♦5")] : []));
  matchStart(t);
  const m = matchOf(t);
  m.ranking = [1, 0, 2];
  t.phase = "match";
  t.active = 3;
  const after = transition(t, { type: "play", ids: ["♦5"] });
  assert.equal(after.phase, "settlement");
  assert.equal(after.players[1].influence[0], 1);
  assert.equal(after.players[1].gold, 100 + 16);
});

function ruled(hands: string[][], rules: Rule[]) {
  const s = table(hands);
  s.rules = rules;
  return s;
}
await test("5スキップは5の枚数だけ次の人を飛ばし、全員を飛ばすと場が流れて出した人から始まる", () => {
  let s = ruled([["♠5", "♥5", "♠K"], ["♦6"], ["♣6"], ["♥6", "♥K"]], ["skip"]);
  s = play(s, ["♠5", "♥5"]);
  assert.deepEqual(matchOf(s).lastEffects, ["skip"]);
  assert.equal(s.active, 3);
  s = ruled([["♠5", "♥5", "♦5", "♠K"], ["♦6"], ["♣6"], ["♥6", "♥K"]], ["skip"]);
  s = play(s, ["♠5", "♥5", "♦5"]);
  assert.equal(matchOf(s).top, null);
  assert.equal(s.active, 0);
  // Without the rule a 5 is a plain card.
  s = ruled([["♠5", "♠K"], ["♦6"], ["♣6"], ["♥6"]], []);
  s = play(s, ["♠5"]);
  assert.equal(s.active, 1);
});

await test("9リバースで回る向きが逆になり、場が流れても試合の終わりまで続く", () => {
  let s = ruled(
    [
      ["♠9", "♠K"],
      ["♦6", "♦7"],
      ["♣6", "♣7"],
      ["♥6", "♥7"],
    ],
    ["reverse"],
  );
  s = play(s, ["♠9"]);
  assert.equal(matchOf(s).direction, -1);
  assert.equal(s.active, 3);
  for (let n = 0; n < 3; n++) s = transition(s, { type: "pass" });
  assert.equal(matchOf(s).top, null);
  assert.equal(matchOf(s).direction, -1);
  s = play(s, ["♠K"]);
  assert.equal(s.active, 3);
});

await test("砂嵐では3の3枚出しが何の上にも出せて場を流し、ルールがなければ出せない", () => {
  const hands = [
    ["♠2", "♥2", "♠K"],
    ["♠3", "♥3", "♦3", "♠Q"],
    ["♣6", "♣7"],
    ["♥6", "♥7"],
  ];
  let s = ruled(hands, ["sandstorm"]);
  s = play(s, ["♠2", "♥2"]);
  const storm = ["♠3", "♥3", "♦3"];
  assert.ok(actions(s).some((a) => a.type === "play" && a.ids.join() === storm.join()));
  s = play(s, storm);
  assert.deepEqual(matchOf(s).lastEffects, ["sandstorm"]);
  assert.equal(matchOf(s).top, null);
  assert.equal(s.active, 1);
  s = play(ruled(hands, []), ["♠2", "♥2"]);
  assert.ok(!actions(s).some((a) => a.type === "play" && a.ids.length === 3));
});

await test("4止めでは8切りの直後に同じ枚数の4で止めて親を奪い、誰も止めなければ8切りが通る", () => {
  const hands = [
    ["♠8", "♥8", "♠K"],
    ["♠4", "♥4", "♠Q"],
    ["♣6", "♣7"],
    ["♥6", "♥7"],
  ];
  let s = ruled(hands, ["stop"]);
  s = play(s, ["♠8", "♥8"], "8");
  assert.equal(matchOf(s).cut, true);
  assert.equal(s.active, 1);
  const plays = actions(s).filter((a) => a.type === "play");
  assert.deepEqual(
    plays.map((a) => a.type === "play" && a.ids),
    [["♠4", "♥4"]],
  );
  s = play(s, ["♠4", "♥4"]);
  assert.deepEqual(matchOf(s).lastEffects, ["stop"]);
  assert.equal(matchOf(s).top, null);
  assert.equal(matchOf(s).cut, false);
  assert.equal(s.active, 1);
  s = play(ruled(hands, ["stop"]), ["♠8", "♥8"], "8");
  for (let n = 0; n < 3; n++) s = transition(s, { type: "pass" });
  assert.equal(matchOf(s).top, null);
  assert.equal(s.active, 0);
  // Without the rule the cut clears the table at once.
  s = play(ruled(hands, []), ["♠8", "♥8"], "8");
  assert.equal(matchOf(s).top, null);
  assert.equal(s.active, 0);
});

await test("毎ラウンド0〜2個の共有ルールが無料で有効になり、組み合わせもあり、同じルールは買えない", () => {
  const counts = [0, 0, 0];
  const pairs = new Set<string>();
  for (let seed = 1; seed <= 200; seed++) {
    const s = newGame(seed);
    assert.ok(s.drawn.length <= 2);
    assert.equal(new Set(s.drawn).size, s.drawn.length);
    assert.deepEqual(s.rules, s.drawn);
    counts[s.drawn.length]++;
    if (s.drawn.length === 2) pairs.add(s.drawn.slice().sort().join());
  }
  assert.ok(
    counts.every((n) => n >= 30),
    JSON.stringify(counts),
  );
  assert.ok(pairs.size >= 10);
  let s = newGame(1);
  for (let seed = 2; !s.drawn.length; seed++) s = newGame(seed);
  s.phase = "strategy";
  s.active = 0;
  s.players[0].gold = 100;
  const offer = strategyOffers(s).find((o) => o.rule === s.drawn[0])!;
  assert.equal(offer.enabled, false);
  assert.equal(place(s, offer.id), s);
  // The next round draws again, from scratch.
  s.phase = "settlement";
  s.receipts = [0, 1, 2, 3].map((id) => ({ id, base: 0, bonus: 0, vp: 0 }));
  const before = s.drawn;
  const rounds = Array.from({ length: 6 }, () => {
    s = transition(s, { type: "continue" });
    const drawn = s.drawn;
    s.phase = "settlement";
    s.receipts = [0, 1, 2, 3].map((id) => ({ id, base: 0, bonus: 0, vp: 0 }));
    return drawn.join();
  });
  assert.ok(rounds.some((r) => r !== before.join()));
});

const playIds = (s: GameState) =>
  actions(s).flatMap((a) => (a.type === "play" && !a.skill ? [a.ids.join(" ")] : []));
await test("ジョーカーはペア・3枚・4枚の代わりになり、2枚そろうと最強のペアになる", () => {
  // ♣Q ♦Q and a joker play as three Qs, answered only by a higher three.
  let s = ruled(
    [["♣Q", "♦Q", "jokerI", "♠5"], ["♠K", "♥K", "♦K", "♣3"], ["♠J", "♥J", "♦J", "♣4"], ["♥6"]],
    [],
  );
  assert.ok(playIds(s).includes("♣Q ♦Q jokerI"));
  assert.ok(playIds(s).includes("♣Q jokerI"));
  s = play(s, ["♣Q", "♦Q", "jokerI"]);
  assert.equal(matchOf(s).top!.rank, ranks.indexOf("Q"));
  assert.ok(playIds(s).includes("♠K ♥K ♦K"));
  s = transition(s, { type: "pass" });
  assert.ok(!playIds(s).includes("♠J ♥J ♦J"));
  // Both jokers make a pair that beats any pair and that nothing answers, not even ♠3.
  s = ruled([["♠2", "♥2", "♠K"], ["jokerI", "jokerII", "♠Q"], ["♠3", "♥3"], ["♥6"]], []);
  s = play(s, ["♠2", "♥2"]);
  assert.ok(playIds(s).includes("jokerI jokerII"));
  s = play(s, ["jokerI", "jokerII"]);
  assert.deepEqual(playIds(s), []);
  // Four cards with a joker start a revolution, and an 8 with a joker cuts.
  s = ruled([["♠Q", "♥Q", "♦Q", "jokerI", "♠8", "jokerII"], ["♣3"], ["♣4"], ["♣5"]], []);
  assert.ok(
    actions(s).some((a) => a.type === "play" && a.skill === "8" && a.ids.join() === "♠8,jokerI"),
  );
  s = play(s, ["♠Q", "♥Q", "♦Q", "jokerI"]);
  assert.equal(matchOf(s).revolution, true);
});

await test("ジョーカーは階段の抜けを埋め、端を伸ばす。ジョーカーで始まる階段にも普通に返せる", () => {
  let s = ruled([["♠4", "♠6", "jokerI", "♣K"], ["♥5", "♥6", "♥7", "♣3"], ["♣9"], ["♥9"]], ["run"]);
  assert.ok(playIds(s).includes("♠4 jokerI ♠6"));
  s = ruled([["♠4", "♠5", "jokerI", "♣K"], ["♥5", "♥6", "♥7", "♣3"], ["♣9"], ["♥9"]], ["run"]);
  assert.ok(playIds(s).includes("jokerI ♠4 ♠5"));
  assert.ok(playIds(s).includes("♠4 ♠5 jokerI"));
  // A run needs two natural cards, so one card and a joker make no run.
  assert.ok(!playIds(s).some((ids) => ids.split(" ").length >= 3 && ids.includes("♣K")));
  s = play(s, ["jokerI", "♠4", "♠5"]);
  assert.equal(matchOf(s).top!.rank, ranks.indexOf("3"));
  assert.ok(playIds(s).includes("♥5 ♥6 ♥7"));
  s = play(s, ["♥5", "♥6", "♥7"]);
  // Answering a run that starts with a joker does not clear the table.
  assert.notEqual(matchOf(s).top, null);
});

await test("縛りではジョーカーが足りないスートの代わりになり、ジョーカーを含む組では縛りが始まらない", () => {
  let s = ruled(
    [
      ["♠5", "♥5", "♣A"],
      ["♠9", "♥9", "♣2"],
      ["♠J", "jokerI", "♦J"],
      ["♥6", "jokerII", "♠6"],
    ],
    ["lock"],
  );
  s = play(s, ["♠5", "♥5"]);
  s = play(s, ["♠9", "♥9"]);
  assert.equal(matchOf(s).lock, "♠♥");
  assert.ok(playIds(s).includes("♠J jokerI"));
  assert.ok(!playIds(s).includes("♦J jokerI"));
  s = ruled([["♠5", "♥5", "♣A"], ["♠9", "jokerI", "♣2"], ["♣J"], ["♥6"]], ["lock"]);
  s = play(s, ["♠5", "♥5"]);
  s = play(s, ["♠9", "jokerI"]);
  assert.equal(matchOf(s).lock, null);
});

await test("最強の札（2、革命中は3）やジョーカーを含む組で上がると反則で最下位。反則が2人なら先の人が最下位", () => {
  // ♠2 goes out on a foul; the others play on and P1 ends last.
  let s = ruled([["♠2"], ["♦3"], ["♣5"], ["♥7"]], []);
  s = play(s, ["♠2"]);
  assert.deepEqual(matchOf(s).fouls, [0]);
  assert.ok(matchOf(s).lastEffects.includes("foul"));
  assert.ok(s.log.some((line) => line.includes("反則上がり")));
  for (let n = 0; n < 3; n++) s = transition(s, { type: "pass" });
  s = play(s, ["♦3"]);
  s = play(s, ["♣5"]);
  assert.equal(s.phase, "settlement");
  assert.deepEqual(
    s.receipts.map((r) => r.id),
    [1, 2, 3, 0],
  );
  // While the order is turned over the 3 is strongest: going out on a 2 is fine, on a 3 not.
  s = ruled([["♠2"], ["♦4"], ["♣5"], ["♥7"]], []);
  matchOf(s).revolution = true;
  s = play(s, ["♠2"]);
  assert.deepEqual(matchOf(s).fouls, []);
  assert.deepEqual(matchOf(s).ranking, [0]);
  s = ruled([["♠3"], ["♦4"], ["♣5"], ["♥7"]], []);
  matchOf(s).revolution = true;
  s = play(s, ["♠3"]);
  assert.deepEqual(matchOf(s).fouls, [0]);
  // A joker in any play that goes out is a foul, alone or in a set.
  s = ruled([["♠Q", "jokerI"], ["♦4"], ["♣5"], ["♥7"]], []);
  s = play(s, ["♠Q", "jokerI"]);
  assert.deepEqual(matchOf(s).fouls, [0]);
  // Two fouls: the first is last.
  s = ruled([["♠2"], ["jokerI"], ["♣5", "♣6"], ["♥7", "♥8"]], []);
  s = play(s, ["♠2"]);
  s = play(s, ["jokerI"]);
  assert.deepEqual(matchOf(s).fouls, [0, 1]);
  for (let n = 0; n < 2; n++) s = transition(s, { type: "pass" });
  s = play(s, ["♣5"]);
  s = play(s, ["♥7"]);
  s = transition(s, { type: "pass" });
  s = play(s, ["♥8"]);
  assert.equal(s.phase, "settlement");
  assert.deepEqual(
    s.receipts.map((r) => r.id),
    [3, 2, 1, 0],
  );
});

await test("出せる札は手番の対局でだけ示し、選択中の札と組める札に絞る", () => {
  let s = ruled([["♠5", "♥5", "♠9", "♠3"], ["♦7"], ["♣8"], ["♥4"]], []);
  s = play(s, ["♠3"]);
  for (let n = 0; n < 3; n++) s = transition(s, { type: "pass" });
  // Leading: every card can be played.
  let view = playerView(s, 0);
  assert.deepEqual([...playableCards(view, actions(view), [])].sort(), ["♠5", "♠9", "♥5"].sort());
  // With ♠5 selected, only the cards that make a play with it stay playable.
  assert.deepEqual([...playableCards(view, actions(view), ["♠5"])].sort(), ["♠5", "♥5"].sort());
  // On a single 7 only the 9 answers.
  s = ruled([["♠5", "♥5", "♠9"], ["♦7", "♦K"], ["♣8"], ["♥4"]], []);
  s.active = 1;
  s = play(s, ["♦7"]);
  for (let n = 0; n < 2; n++) s = transition(s, { type: "pass" });
  view = playerView(s, 0);
  assert.equal(view.active, 0);
  assert.deepEqual([...playableCards(view, actions(view), [])], ["♠9"]);
  // Not the player's turn: nothing is shown.
  assert.equal(playableCards(playerView(s, 1), [], []).size, 0);
});

await test("連敗ボーナスは3位と4位だけ。2位は1位と同じく連敗が途切れる", () => {
  let s = ruled([["♠K"], ["♦4"], ["♣5", "♣6"], ["♥7", "♥8"]], []);
  s.players.forEach((p) => (p.streak = 2));
  s = play(s, ["♠K"]);
  for (let n = 0; n < 3; n++) s = transition(s, { type: "pass" });
  s = play(s, ["♦4"]);
  s = play(s, ["♣5"]);
  s = play(s, ["♥7"]);
  s = transition(s, { type: "pass" });
  s = play(s, ["♥8"]);
  assert.equal(s.phase, "settlement");
  assert.deepEqual(
    s.receipts.map((r) => [r.id, r.bonus]),
    [
      [0, 0],
      [1, 0],
      [3, 3],
      [2, 3],
    ],
  );
  assert.deepEqual(
    s.players.map((p) => p.streak),
    [0, 0, 3, 3],
  );
});

// A match on the given hands with an event. The order is the last match's places.
function evented(hands: string[][], event: MatchEvent, order = [0, 1, 2, 3]) {
  const s = strategy();
  s.event = event;
  s.luckySuit = event === "lucky" ? "♦" : null;
  s.order = order;
  s.rules = [];
  s.players.forEach((p, i) => {
    p.hand = hands[i].map(card);
    p.equipped = [];
  });
  matchStart(s);
  return s;
}
const handOf = (s: GameState, i: number) => s.players[i].hand.map((c) => c.id).sort();
// The last player out ends the match: the others are already placed.
function finish(s: GameState, ranking: number[], last: number, id: string) {
  matchOf(s).ranking = ranking;
  s.active = last;
  return transition(s, { type: "play", ids: [id] });
}

await test("試合イベントは約3割のラウンドで起き、初回は前の試合を見るイベントを除く", () => {
  const s = strategy();
  const seq =
    (...xs: number[]) =>
    () =>
      xs.shift()!;
  drawEvent(s, seq(0.3));
  assert.equal(s.event, null);
  s.round = 1;
  drawEvent(s, seq(0.29, 0.999));
  assert.equal(s.event, "spade3");
  s.round = 2;
  drawEvent(s, seq(0.1, 0.999));
  assert.equal(s.event, "underdog");
  drawEvent(s, seq(0.1, 5.5 / 8, 0));
  assert.equal(s.event, "lucky");
  assert.equal(s.luckySuit, "♠");
  let x = 1,
    n = 0;
  const random = () => (x = (x * 48271) % 2147483647) / 2147483647;
  for (let i = 0; i < 6000; i++) {
    s.round = 1 + (i % 15);
    drawEvent(s, random);
    // The asserts above narrowed s.event, so read it afresh.
    const event = s.event as MatchEvent | null;
    if (!event) continue;
    n++;
    if (s.round === 1) assert.ok(!matchEvents[event].looksBack);
    if (event !== "lucky") assert.equal(s.luckySuit, null);
  }
  assert.ok(n / 6000 > 0.27 && n / 6000 < 0.33, String(n / 6000));
});

await test("革命スタートは革命状態で始まり、親は最下位からは前の試合の最下位が最初に出す", () => {
  let s = evented([["♠4"], ["♦5"], ["♣6"], ["♥7"]], "revolution", [2, 0, 3, 1]);
  assert.equal(matchOf(s).revolution, true);
  assert.equal(s.active, 2);
  assert.ok(s.log.some((l) => l.includes("試合イベント　革命スタート")));
  s = evented([["♠4"], ["♦5"], ["♣6"], ["♥7"]], "underdog", [2, 0, 3, 1]);
  assert.equal(matchOf(s).revolution, false);
  assert.equal(s.active, 1);
  // The underdog leads even over a rule buyer.
  const t = strategy();
  t.event = "underdog";
  t.order = [2, 0, 3, 1];
  t.lead = 0;
  t.players.forEach((p) => (p.hand = [card("♠4")]));
  matchStart(t);
  assert.equal(t.active, 1);
});

await test("カード献上は4位から1位へ強い2枚、3位から2位へ1枚。受け取った側は弱い札を返す", () => {
  const s = evented(
    [
      ["♠4", "♠9", "♠K"],
      ["♦3", "♦7", "♦2", "jokerI"],
      ["♣3", "♣5", "♣A"],
      ["♥4", "♥Q", "♥8"],
    ],
    "tribute",
    [2, 0, 3, 1],
  );
  assert.deepEqual(handOf(s, 0), ["♠9", "♠K", "♥Q"].sort());
  assert.deepEqual(handOf(s, 1), ["♦3", "♦7", "♣3", "♣5"].sort());
  assert.deepEqual(handOf(s, 2), ["♣A", "jokerI", "♦2"].sort());
  assert.deepEqual(handOf(s, 3), ["♥4", "♥8", "♠4"].sort());
});

await test("カード回しは全員が同時に一番弱い札を次の人へ渡す", () => {
  const s = evented(
    [
      ["♠4", "♠9"],
      ["♦3", "♦K"],
      ["♣5", "♣7"],
      ["♥6", "♥2"],
    ],
    "pass",
  );
  assert.deepEqual(handOf(s, 0), ["♠9", "♥6"].sort());
  assert.deepEqual(handOf(s, 1), ["♦K", "♠4"].sort());
  assert.deepEqual(handOf(s, 2), ["♣7", "♦3"].sort());
  assert.deepEqual(handOf(s, 3), ["♥2", "♣5"].sort());
});

await test("下剋上は前の試合の最下位が1位で賞金2倍、ジャックポットは1位+15G、ラッキースートで上がると+6G", () => {
  const prizes = [16, 12, 10, 8];
  const run = (event: MatchEvent, ranking: number[], last: number, id: string) => {
    const s = evented(
      [0, 1, 2, 3].map((i) => (i === last ? [id] : [])),
      event,
    );
    s.contest = { name: "試合", prizes };
    return finish(s, ranking, last, id).receipts;
  };
  // Player 3 was last in the last match.
  assert.deepEqual(run("gekokujo", [3, 1, 2], 0, "♠5")[0], { id: 3, base: 32, bonus: 0, vp: 0 });
  assert.deepEqual(run("gekokujo", [1, 3, 2], 0, "♠5")[0], { id: 1, base: 16, bonus: 0, vp: 0 });
  assert.deepEqual(run("jackpot", [1, 3, 2], 0, "♠5")[0], { id: 1, base: 31, bonus: 0, vp: 0 });
  // The lucky suit is ♦ here.
  assert.equal(run("lucky", [1, 0, 2], 3, "♦5")[3].base, 8 + 6);
  assert.equal(run("lucky", [1, 0, 2], 3, "♠5")[3].base, 8);
});

await test("スペ3の夜は♠3がどの単体にも勝って場を流す", () => {
  let s = evented([["♠2", "♠K"], ["♠3", "♦4"], ["♣6"], ["♥7"]], "spade3");
  s = play(s, ["♠2"]);
  assert.ok(playIds(s).includes("♠3"));
  s = play(s, ["♠3"]);
  assert.equal(matchOf(s).top, null);
  assert.equal(s.active, 1);
  // Without the event the ♠3 is a plain 3.
  s = evented([["♠2", "♠K"], ["♠3", "♦4"], ["♣6"], ["♥7"]], "jackpot");
  s = play(s, ["♠2"]);
  assert.ok(!playIds(s).includes("♠3"));
});
