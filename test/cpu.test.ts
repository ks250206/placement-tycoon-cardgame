import type { Action, Card, GameState, PlayerView, Skill } from "../src/model.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { newGame, transition, playerView, cpuAction } from "../src/game.ts";
import { score, strategyOffers } from "../src/economy.ts";
import { cards } from "../src/market.ts";
import { matchStart } from "../src/match.ts";
import { sample } from "../src/search.ts";

const card = (id: string): Card => cards.find((c) => c.id === id) ?? { id, rank: "JK", suit: "★" };
function table(hands: string[][], equipped: Skill[] = [], rules: GameState["rules"] = []) {
  const s = newGame(1);
  s.order = [0, 1, 2, 3];
  s.players.forEach((p, i) => {
    p.hand = hands[i].map(card);
    p.equipped = equipped;
  });
  s.rules = rules;
  matchStart(s);
  s.active = 0;
  return s;
}
// The CPU may hand back the labelled legal action; compare only what the game applies.
const decide = (s: GameState) => {
  const a = cpuAction(playerView(s, s.active));
  if (!a) return a;
  const { label: _label, ...rest } = a;
  return rest as Action;
};
const ids = (a: Action | undefined) => (a?.type === "play" ? a.ids.slice().sort() : a?.type);

await test("場を取れば出し切れるなら勝ち札を使い、出し切れる手はまとめて出す", () => {
  let s = table([["♠5", "♥5"], ["♦9"], ["♣9"], ["♥9"]]);
  assert.deepEqual(ids(decide(s)), ["♠5", "♥5"]);
  s = table([["jokerI", "♠4"], ["♦10", "♦J"], ["♣9"], ["♥9"]]);
  s.active = 1;
  s = transition(s, { type: "play", ids: ["♦10"] });
  s.active = 0;
  assert.deepEqual(ids(decide(s)), ["jokerI"]);
});

await test("返すときはペアを崩さず最も弱い札で返し、勝ち札は温存する", () => {
  const others = [
    ["♣6", "♦3", "♦4"],
    ["♣9", "♣10", "♣J"],
    ["♥8", "♥10", "♥J"],
  ];
  let s = table([["♠7", "♥9", "♦9", "♠K", "jokerI", "♣4", "♦5"], ...others]);
  s.active = 1;
  s = transition(s, { type: "play", ids: ["♣6"] });
  s.active = 0;
  assert.deepEqual(ids(decide(s)), ["♠7"]);
  // A lead starts from the weakest card that is not a winner.
  s = table([["♠K", "jokerI", "♣4", "♦9"], ...others]);
  assert.deepEqual(ids(decide(s)), ["♣4"]);
});

await test("7渡し・10捨てでは組にならない最も弱い札を手放し、Qボンバーは弱い単独札の数字を指名する", () => {
  let s = table([["♠7", "♣4", "♦Q", "♥Q", "♠K"], ["♣5", "♦3"], ["♣9"], ["♥8"]], ["7"]);
  s.active = 1;
  s = transition(s, { type: "play", ids: ["♣5"] });
  s.active = 0;
  const a = decide(s);
  assert.ok(a?.type === "play");
  assert.deepEqual(a.ids, ["♠7"]);
  assert.equal(a.skill, "7");
  assert.deepEqual(a.chosen, ["♣4"]);
  // A pair of 10s throws away the two loose low cards, not the pair of queens.
  let t = table(
    [["♠10", "♥10", "♣3", "♦Q", "♥Q", "♠4", "♠K"], ["♣5", "♦9"], ["♣9"], ["♥8"]],
    ["10"],
  );
  t.active = 1;
  t = transition(t, { type: "play", ids: ["♦9", "♣9"].slice(0, 1) });
  t.active = 0;
  const b = decide(t);
  assert.ok(b?.type === "play");
  if (b.skill === "10") assert.deepEqual(b.chosen?.slice().sort(), ["♠4", "♣3"].sort());
  // Leading a Q, the bomber calls the rank of the weak loose cards in hand.
  const u = table([["♠Q", "♣3", "♦3", "♠K", "♦K"], ["♣5", "♦9", "♥9"], ["♣9"], ["♥8"]], ["Q"]);
  const c = decide(u);
  assert.ok(c?.type === "play");
  if (c.skill === "Q") assert.equal(c.call, "3");
});

await test("手札が弱いときだけ4枚出しで革命を起こす", () => {
  const others = [
    ["♦K", "♦J"],
    ["♣K", "♣J"],
    ["♥K", "♥J"],
  ];
  const weak = table([["♠6", "♥6", "♣6", "♦6", "♠3", "♥4", "♣5"], ...others]);
  assert.deepEqual(ids(decide(weak)), ["♠6", "♥6", "♣6", "♦6"].sort());
  const strong = table([["♠6", "♥6", "♣6", "♦6", "♠A", "♥K", "♣Q", "♦3"], ...others]);
  const a = decide(strong);
  assert.ok(a?.type === "play");
  assert.notEqual(a.ids.length, 4);
});

function strategyTable(round: number) {
  const s = newGame(1);
  s.phase = "strategy";
  s.round = round;
  s.order = [0, 1, 2, 3];
  s.active = 0;
  return s;
}
await test("最終盤は手持ちの金で最も多くの点を取る組み合わせから置き、同盟も点として数える", () => {
  // The point spaces of the last round open in the final placement, after the match.
  const s = strategyTable(15);
  s.phase = "final";
  s.players[0].gold = 31;
  const a = decide(s);
  assert.deepEqual(a, { type: "place", id: "vp2" });
  s.players[0].influence[1] = 5;
  s.allies[1] = 0;
  // 19G + 7G buys the same 4VP as 24G + 7G, and leaves more gold.
  assert.deepEqual(decide(s), { type: "place", id: "fvp1-3" });
  // With 8G, one more influence wins an alliance worth 2VP, more than 1VP for 7G.
  const t = strategyTable(15);
  t.players[0].gold = 8;
  t.players[0].influence[3] = 3;
  assert.deepEqual(decide(t), { type: "place", id: "support3" });
  // Earlier in the game a rival would win it back, so the gold buys points instead.
  t.round = 5;
  t.players[0].influence = [3, 3, 0, 3, 0];
  t.players[0].investments = 3;
  t.players[0].skills = ["8", "7"];
  assert.deepEqual(decide(t), { type: "place", id: "vp0" });
});

// A market where seat 0 holds the given opening hand. The others are dealt the low cards, so
// the deck keeps the high ones for sale.
function marketTable(hand: string[], round = 1) {
  const s = newGame(1);
  s.round = round;
  s.order = [0, 1, 2, 3];
  s.active = 0;
  const mine = hand.map(card);
  const rest = [...cards, card("jokerI"), card("jokerII")].filter((c) => !hand.includes(c.id));
  rest.sort(
    (a, b) =>
      (a.rank === "JK" ? 0 : cards.indexOf(a) % 13) - (b.rank === "JK" ? 0 : cards.indexOf(b) % 13),
  );
  s.players.forEach((p, i) => (p.hand = i ? rest.splice(0, 9) : mine));
  s.pool = rest;
  s.stock = cards.filter((c) => rest.includes(c)).map((c) => c.id);
  s.contest = { name: "定例会", prizes: [20, 12, 10, 8] };
  return s;
}
await test("賞金の厚い試合では手札と組になる札を買い、組にならない最も価値の低い札を山へ戻す", () => {
  const hand = ["♠2", "♥A", "♦A", "♣9", "♥9", "♠Q", "♣Q", "♥4", "♦6"];
  const s = marketTable(hand);
  s.contest = { name: "頂上決戦", prizes: [32, 12, 6, 4] };
  const a = decide(s);
  assert.ok(a?.type === "reserve");
  assert.ok(hand.some((id) => card(id).rank === card(a.id).rank));
  // With revolutions always possible, a middle card is worth less than a 4.
  assert.equal(a.out, "♦6");
  // A thin first prize does not pay for the card and the worker.
  assert.deepEqual(decide(marketTable(hand)), { type: "pass" });
  // The last workers are kept for the strategy phase.
  const short = marketTable(hand);
  short.contest = s.contest;
  short.players[0].workers = 3;
  assert.deepEqual(decide(short), { type: "pass" });
});

await test("最終ラウンドの戦略配置では、最後の賞金で得点するワーカーを残す", () => {
  const s = strategyTable(15);
  s.players[0].gold = 20;
  // 20G and a prize of about 12G pay for about four purchases; at most three workers stay.
  s.players[0].workers = 4;
  assert.deepEqual(decide(s), { type: "place", id: "bank" });
  s.players[0].workers = 3;
  assert.deepEqual(decide(s), { type: "pass" });
});

await test("8切りはほかに持っている人が1人以下のときに買い、続けて7渡しを買う", () => {
  const s = strategyTable(2);
  s.players[0].gold = 30;
  s.players[0].investments = 3;
  assert.deepEqual(decide(s), { type: "place", id: "skill8" });
  s.players[1].skills = ["8"];
  s.players[2].skills = ["8"];
  assert.deepEqual(decide(s), { type: "place", id: "skill7" });
});

await test("第1ラウンドの CPU は別々の派閥を支援し、ライバルが手をつけた派閥を避ける", () => {
  let s = strategyTable(1);
  // Investments, the 8 cut and the 7 pass are already bought, so the first placements go to
  // factions.
  s.players.forEach((p) => {
    p.gold = 30;
    p.investments = 3;
    p.skills = ["8", "7"];
  });
  const chosen: number[] = [];
  for (const seat of [1, 2, 3]) {
    s.active = seat;
    const a = decide(s);
    assert.ok(a?.type === "place" && /^(support|diplomacy)\d$/.test(a.id), JSON.stringify(a));
    chosen.push(Number(a.id.slice(-1)));
    s = transition(s, a);
  }
  assert.equal(new Set(chosen).size, 3);
  const t = strategyTable(1);
  t.players[1].gold = 30;
  t.players[1].investments = 3;
  t.players[1].skills = ["8"];
  for (const [seat, f] of [
    [0, 0],
    [2, 2],
    [3, 4],
  ])
    t.players[seat].influence[f] = 1;
  t.active = 1;
  const a = decide(t);
  assert.ok(a?.type === "place" && !["0", "2", "4"].includes(a.id.slice(-1)), JSON.stringify(a));
});

await test("序盤は投資し、増員には金を使わない", () => {
  const s = strategyTable(1);
  s.players[0].gold = 30;
  assert.deepEqual(decide(s), { type: "place", id: "invest" });
  let t: GameState = s;
  for (let i = 0; i < 5 && t.active === 0 && t.phase === "strategy"; i++) {
    const a = decide(t);
    assert.notDeepEqual(a, { type: "place", id: "worker" });
    t = transition(t, a);
    t.active = 0;
  }
});

await test("契約は銀行と配当が増える商業ギルドを優先し、諜報で弱い札を見えている強い札と替える", () => {
  const s = newGame(1);
  s.phase = "contract";
  s.active = 0;
  s.players[0].influence = [3, 0, 2, 0, 1];
  assert.deepEqual(decide(s), { type: "contract", id: 2 });
  s.phase = "scout";
  s.players[0].contract = 4;
  s.players[0].level = 2;
  s.players[0].hand = ["♠3", "♥9", "♦9", "♣K"].map(card);
  s.pool = [card("♠2"), card("♦4")];
  assert.deepEqual(decide(s), { type: "swap", id: "♠3", slot: 0 });
});

// Seat-rotated games against a player who only buys general points each round.
function direct(view: PlayerView): Action | undefined {
  if (view.phase !== "strategy") return cpuAction(view);
  const id = ["vp2", "vp1", "vp0", "bank"].find((id) =>
    strategyOffers(view).some((o) => o.id === id && o.enabled),
  );
  return id ? { type: "place", id } : { type: "pass" };
}
await test("席を入れ替えても、毎回一般VPを買うだけの相手より多く得点する", () => {
  let ahead = 0;
  for (const seed of [11, 12])
    for (let seat = 0; seat < 4; seat++) {
      let s = newGame(seed);
      while (s.phase !== "finished") {
        const view = playerView(s, s.active);
        s = transition(s, s.active === seat ? cpuAction(view) : direct(view));
      }
      const scores = s.players.map((_, i) => score(s, i));
      if (scores[seat] > Math.max(...scores.filter((_, i) => i !== seat))) ahead++;
    }
  assert.ok(ahead >= 7, ahead + "/8");
});

// A match position where seat 2 holds ♣J and ♣Q, seat 1 has gone out, and every card seat 2
// cannot see is a J or higher.
function backEndgame() {
  const s = table([["♠K"], [], ["♣J", "♣Q"], ["♥K", "♥J", "♦A"]]);
  const m = s.match!;
  m.ranking = [1];
  s.pool = [card("♠A"), card("♣K")];
  const live = new Set([...s.players.flatMap((p) => p.hand), ...s.pool].map((c) => c.id));
  m.discard = [...cards, card("jokerI"), card("jokerII")].filter((c) => !live.has(c.id));
  m.trickStart = m.discard.length;
  s.active = 2;
  return s;
}
await test("強いCPUは先読みで、Jの11バックで場を取ってから上がる筋を見つける", () => {
  const s = backEndgame();
  // The plan leads the Q, which the A answers, and finishes last.
  assert.deepEqual(ids(decide(s)), ["♣Q"]);
  // No unseen card is below a J, so the J's back holds the trick and the Q then goes out.
  s.difficulty = "strong";
  assert.deepEqual(ids(decide(s)), ["♣J"]);
});

await test("強いCPUは同じ局面で毎回同じ合法手を選ぶ", () => {
  let s = newGame(5, { difficulty: "strong" });
  while (s.phase !== "match")
    s = transition(s, cpuAction(playerView(s, s.active)) ?? { type: "pass" });
  for (let turn = 0; turn < 6 && s.phase === "match"; turn++) {
    const view = playerView(s, s.active);
    const a = cpuAction(view);
    assert.deepEqual(cpuAction(view), a);
    const next = transition(s, a);
    assert.notEqual(next, s, JSON.stringify(a));
    s = next;
  }
});

await test("先読みの配り直しは、見えない札を相手の枚数どおりに配り、確保札は買った人に残す", () => {
  let s = newGame(9);
  while (s.phase !== "match")
    s = transition(s, cpuAction(playerView(s, s.active)) ?? { type: "pass" });
  // The next seat bought a card that is still in its hand.
  const me = s.active,
    rival = (me + 1) % 4;
  const bought = s.players[rival].hand[0];
  s.players[rival].reserved = [bought];
  const view = playerView(s, me);
  let random = 0.37;
  const world = sample(view, () => (random = (random * 9301 + 0.49297) % 1));
  assert.deepEqual(world.players[me].hand, view.players[me].hand);
  world.players.forEach((p, i) => assert.equal(p.hand.length, view.players[i].count));
  assert.ok(world.players[rival].hand.some((c) => c.id === bought.id));
  const all = [...world.players.flatMap((p) => p.hand), ...world.pool].map((c) => c.id);
  assert.equal(new Set(all).size, all.length);
  assert.equal(all.length, 54);
});

await test("未定義の難易度ではゲームを始めない", () => {
  assert.throws(() => newGame(1, { difficulty: "hard" }));
  assert.equal(newGame(1).difficulty, "normal");
  assert.equal(playerView(newGame(1, { difficulty: "strong" }), 0).difficulty, "strong");
});

await test("CPUは最強の札だけが残る出し方を避け、2やジョーカーを先に使う", () => {
  // Leading with the 4 would leave only the 2, which could only go out on a foul.
  const s = table([
    ["♠2", "♣4"],
    ["♦9", "♦J"],
    ["♣9", "♣J"],
    ["♥9", "♥J"],
  ]);
  assert.deepEqual(ids(decide(s)), ["♠2"]);
  // With a joker and a 5 left, the joker goes first.
  const t = table([
    ["jokerI", "♣5"],
    ["♦9", "♦J"],
    ["♣9", "♣J"],
    ["♥9", "♥J"],
  ]);
  assert.deepEqual(ids(decide(t)), ["jokerI"]);
});
