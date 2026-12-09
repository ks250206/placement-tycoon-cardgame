import type { Card, GameState } from "../src/model.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { newGame, transition, playerView, cpuAction, actions } from "../src/game.ts";
import { matchStart } from "../src/match.ts";
import { cards } from "../src/market.ts";
import { gameEvents, sameGame } from "../src/board/events.ts";
import { strategyOffers } from "../src/economy.ts";

const card = (id: string): Card => cards.find((c) => c.id === id) ?? { id, rank: "JK", suit: "★" };
const view = (s: GameState) => playerView(s, 0);
function kinds(before: GameState, after: GameState) {
  return gameEvents(view(before), view(after)).map((e) => e.kind);
}

await test("最初の表示と新しい対局はフェーズと手番だけを知らせる", () => {
  const s = newGame(5);
  assert.deepEqual(
    gameEvents(undefined, view(s)).map((e) => e.kind),
    ["phase", "turn"],
  );
  let t = s;
  while (t.active !== 0 || t.log.length === 0)
    t = transition(t, cpuAction(playerView(t, t.active)));
  assert.equal(sameGame(view(t), view(newGame(6))), false);
  assert.deepEqual(
    gameEvents(view(t), view(newGame(6))).map((e) => e.kind),
    ["phase", "turn"],
  );
  // A fresh game has an empty log, which is a prefix of any later log.
  let later = newGame(5);
  while (later.round < 3) later = transition(later, cpuAction(playerView(later, later.active)));
  assert.equal(sameGame(view(s), view(later)), false);
});

await test("カード確保は確保・資金・行動記録・手番の移動を検出する", () => {
  const s = newGame(1);
  s.active = 0;
  s.order = [0, 1, 2, 3];
  const buy = s.stock[0],
    out = s.players[0].hand[0].id;
  const after = transition(s, { type: "reserve", id: buy, out });
  const events = gameEvents(view(s), view(after));
  assert.deepEqual(
    events.find((e) => e.kind === "reserve"),
    { kind: "reserve", seat: 0, card: buy },
  );
  assert.deepEqual(
    events.find((e) => e.kind === "gold"),
    { kind: "gold", seat: 0, delta: after.players[0].gold - 12 },
  );
  assert.ok(
    events.some((e) => e.kind === "log" && e.seat === 0 && e.text.startsWith("確保 " + buy)),
  );
  assert.deepEqual(events.at(-1), { kind: "turn", seat: 1 });
});

await test("配置で得点・技能・共有ルールを検出する", () => {
  const s = newGame(1);
  s.phase = "strategy";
  s.active = 0;
  s.order = [0, 1, 2, 3];
  s.players[0].gold = 60;
  let after = transition(s, { type: "place", id: "vp0" });
  let list = gameEvents(view(s), view(after));
  assert.ok(list.some((e) => e.kind === "place" && e.space === "vp0"));
  assert.ok(list.some((e) => e.kind === "vp" && e.delta === 1));
  after.active = 0;
  const next = transition(after, { type: "place", id: "skill8" });
  list = gameEvents(view(after), view(next));
  assert.ok(list.some((e) => e.kind === "skill" && e.skill === "8"));
  next.active = 0;
  const open = strategyOffers(next).find((o) => o.rule && o.enabled)!;
  const rule = transition(next, { type: "place", id: open.id });
  assert.ok(kinds(next, rule).includes("rule"));
});

await test("大富豪の提出・8切り・パス・あがりを検出する", () => {
  const s = newGame(2);
  matchStart(s);
  s.active = 0;
  s.players[0].hand = [card("♠8"), card("♥8"), card("♣4")];
  s.players[0].equipped = ["8"];
  s.players[1].hand = [card("♠9")];
  s.players[2].hand = [card("♠10")];
  s.players[3].hand = [card("♠J")];
  const cut = actions(view(s)).find(
    (a) => a.type === "play" && a.skill === "8" && a.ids.length === 2,
  )!;
  const after = transition(s, cut);
  const list = gameEvents(view(s), view(after));
  const played = list.find((e) => e.kind === "play");
  assert.ok(played && played.kind === "play");
  assert.deepEqual(
    played.cards.map((c) => c.id),
    ["♠8", "♥8"],
  );
  assert.deepEqual(played.effects, ["8"]);
  assert.ok(list.some((e) => e.kind === "clear"));
  const lead = transition(after, { type: "play", ids: ["♣4"] });
  const out = gameEvents(view(after), view(lead));
  assert.ok(out.some((e) => e.kind === "out" && e.seat === 0 && e.rank === 1));
  const pass = transition(lead, { type: "pass" });
  const passed = gameEvents(view(lead), view(pass));
  assert.ok(passed.some((e) => e.kind === "pass" && e.seat === lead.active));
});
