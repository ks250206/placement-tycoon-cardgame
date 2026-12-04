import test from "node:test";
import assert from "node:assert/strict";
import { newGame, transition, playerView } from "../src/game.ts";
function start() {
  const s = newGame(1);
  s.order = [0, 1, 2, 3];
  s.active = 0;
  return s;
}
await test("全員が異なる2を確保でき、占有済み・同ランク・予算外を拒否する", () => {
  let s = start();
  for (const suit of ["♠", "♥", "♣", "♦"]) {
    if (s.active) assert.equal(transition(s, { type: "reserve", id: "♠2" }), s);
    s = transition(s, { type: "reserve", id: suit + "2" });
  }
  assert.ok(s.players.every((p) => p.gold === 6 && p.workers === 4));
  assert.equal(transition(s, { type: "reserve", id: "♠2" }), s);
  s.players[0].gold = 0;
  assert.equal(transition(s, { type: "reserve", id: "♥4" }), s);
});
await test("予約3枚から13枚へ補充し、残り2ワーカーを維持", () => {
  let s = start();
  for (let i = 0; i < 3; i++) {
    s = transition(s, { type: "reserve", id: ["♥3", "♥4", "♥5"][i] });
    while (s.active !== 0) s = transition(s, { type: "pass" });
  }
  s = transition(s, { type: "pass" });
  assert.equal(s.phase, "dealt");
  assert.equal(s.players[0].workers, 2);
  assert.equal(transition(s, { type: "reserve", id: "♥7" }), s);
  for (const p of s.players) {
    assert.equal(p.hand.length, 13);
    assert.ok(p.reserved.every((c) => p.hand.some((x) => x.id === c.id)));
  }
  const view = playerView(s, 0);
  assert.ok(view.players.slice(1).every((p) => !p.hand.length));
  assert.deepEqual(view.pool, [null, null]);
  assert.equal(Object.hasOwn(view, "seed"), false);
  assert.equal(Object.hasOwn(view, "rng"), false);
});
