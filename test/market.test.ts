import test from "node:test";
import assert from "node:assert/strict";
import { newGame, transition, playerView, actions } from "../src/game.ts";
import { marketOffers } from "../src/economy.ts";
import { cards, handSize, opening } from "../src/market.ts";
function start() {
  const s = newGame(1);
  s.order = [0, 1, 2, 3];
  s.active = 0;
  return s;
}
const ids = (list: { id: string }[]) => list.map((c) => c.id);

await test("開局で9枚ずつ配り、山に残った札だけを売る", () => {
  const s = start();
  assert.ok(s.players.every((p) => p.hand.length === opening));
  assert.equal(s.pool.length, 54 - 4 * opening);
  const dealt = new Set(s.players.flatMap((p) => ids(p.hand)));
  // Jokers are dealt but never sold.
  assert.deepEqual(s.stock, ids(cards.filter((c) => !dealt.has(c.id))));
  const offers = marketOffers(s);
  const mine = offers.filter((o) => o.held);
  assert.deepEqual(ids(mine).sort(), ids(s.players[0].hand.filter((c) => c.rank !== "JK")).sort());
  assert.ok(offers.filter((o) => o.dealt).every((o) => !o.enabled));
  assert.ok(offers.filter((o) => s.stock.includes(o.id)).every((o) => o.enabled));
  // The deck stays face down: the view shows what the market sells, not the deck itself.
  const view = playerView(s, 0);
  assert.deepEqual(view.pool, []);
  assert.deepEqual(view.stock, s.stock);
  assert.ok(view.players.slice(1).every((p) => !p.hand.length && p.count === opening));
});

await test("確保は札を手札に入れ、選んだ札を山へ戻す。戻した札はほかの人も買える", () => {
  let s = start();
  const buy = s.stock[0],
    give = s.players[0].hand.find((c) => c.rank !== "JK")!.id;
  const cost = marketOffers(s).find((o) => o.id === buy)!.cost;
  s = transition(s, { type: "reserve", id: buy, out: give });
  const p = s.players[0];
  assert.equal(p.hand.length, opening);
  assert.ok(p.hand.some((c) => c.id === buy));
  assert.ok(!p.hand.some((c) => c.id === give));
  assert.deepEqual(ids(p.reserved), [buy]);
  assert.equal(p.gold, 12 - cost);
  assert.equal(p.workers, 4);
  assert.ok(s.stock.includes(give) && !s.stock.includes(buy));
  assert.ok(s.pool.some((c) => c.id === give));
  assert.equal(s.active, 1);
  const out = s.players[1].hand[0].id;
  s = transition(s, { type: "reserve", id: give, out });
  assert.ok(s.players[1].hand.some((c) => c.id === give));
  assert.match(s.log.at(-1)!, new RegExp("確保 " + give + " .*" + out + "を山へ戻す"));
});

await test("確保済みの札・配られた札・同ランク・予算外の確保と、確保した札の手放しを拒否する", () => {
  let s = start();
  const [first, ...rest] = s.stock;
  const give = s.players[0].hand[0].id;
  s = transition(s, { type: "reserve", id: first, out: give });
  s.active = 0;
  const twin = rest.find((id) => cards.find((c) => c.id === id)!.rank === first.slice(1));
  const other = rest.find((id) => id.slice(1) !== first.slice(1))!;
  const keep = s.players[0].hand.find((c) => c.id !== first)!.id;
  if (twin) assert.equal(transition(s, { type: "reserve", id: twin, out: keep }), s);
  assert.equal(transition(s, { type: "reserve", id: other, out: first }), s);
  assert.equal(transition(s, { type: "reserve", id: give, out: keep }) === s, false);
  const dealt = ids(s.players[1].hand)[0];
  assert.equal(transition(s, { type: "reserve", id: dealt, out: keep }), s);
  s.players[0].gold = 0;
  assert.equal(transition(s, { type: "reserve", id: other, out: keep }), s);
  assert.ok(actions(playerView(s, 0)).every((a) => a.type !== "reserve"));
});

await test("確保を終えると13枚まで補充し、確保札は手札に残り、ワーカーは配置へ持ち越す", () => {
  let s = start();
  for (let i = 0; i < 3; i++) {
    const p = s.players[0];
    const buy = s.stock.find((id) => !p.reserved.some((c) => c.id.slice(1) === id.slice(1)))!;
    const out = p.hand.find((c) => !p.reserved.some((r) => r.id === c.id))!.id;
    s = transition(s, { type: "reserve", id: buy, out });
    while (s.active !== 0) s = transition(s, { type: "pass" });
  }
  s = transition(s, { type: "pass" });
  assert.equal(s.phase, "dealt");
  assert.equal(s.players[0].workers, 2);
  assert.deepEqual(s.stock, []);
  for (const p of s.players) {
    assert.equal(p.hand.length, handSize);
    assert.ok(p.reserved.every((c) => p.hand.some((x) => x.id === c.id)));
  }
  const deck = [...s.pool, ...s.burned, ...s.players.flatMap((p) => p.hand)];
  assert.equal(new Set(ids(deck)).size, 54);
  const view = playerView(s, 0);
  assert.ok(view.players.slice(1).every((p) => !p.hand.length));
  assert.deepEqual(view.pool, [null, null]);
  assert.equal(Object.hasOwn(view, "seed"), false);
  assert.equal(Object.hasOwn(view, "rng"), false);
});

await test("王党派の契約は最初のK・A・2を割り引き、KとAは0Gにもなる", () => {
  let s = start();
  const p = s.players[0];
  p.contract = 0;
  p.level = 2;
  const king = s.stock.find((id) => id.endsWith("K"));
  const two = s.stock.find((id) => id.endsWith("2"));
  const offer = (id: string) => marketOffers(s).find((o) => o.id === id)!;
  if (king) assert.equal(offer(king).cost, 0);
  if (two) assert.equal(offer(two).cost, 1);
  // Only the first royal purchase of the round is discounted.
  const first = king ?? two!;
  s = transition(s, { type: "reserve", id: first, out: p.hand[0].id });
  s.active = 0;
  const next = s.stock.find((id) => /[KA2]$/.test(id) && id.slice(1) !== first.slice(1))!;
  assert.equal(offer(next).cost, cards.find((c) => c.id === next)!.price);
  assert.ok(king || two);
});

await test("ジョーカーは山に残っても売らず、手札から山へ戻しても売り場に並ばない", () => {
  let s = start();
  // Make sure one joker is in the deck and the other in the first player's hand.
  for (const id of ["jokerI", "jokerII"]) {
    const owner = s.players.find((p) => p.hand.some((c) => c.id === id));
    if (owner) {
      const i = owner.hand.findIndex((c) => c.id === id);
      const swap = s.pool.findIndex((c) => c.rank !== "JK");
      [owner.hand[i], s.pool[swap]] = [s.pool[swap], owner.hand[i]];
    }
  }
  const j = s.pool.findIndex((c) => c.id === "jokerII");
  const k = s.players[0].hand.findIndex((c) => c.rank !== "JK");
  [s.players[0].hand[k], s.pool[j]] = [s.pool[j], s.players[0].hand[k]];
  s.stock = ids(cards.filter((c) => s.pool.some((x) => x.id === c.id)));
  assert.ok(!marketOffers(s).some((o) => o.id.startsWith("joker")));
  assert.ok(!actions(s).some((a) => a.type === "reserve" && a.id.startsWith("joker")));
  // Giving a joker back puts it in the deck, still not for sale.
  const buy = actions(s).find((a) => a.type === "reserve" && a.out === "jokerII")!;
  s = transition(s, buy);
  assert.ok(s.pool.some((c) => c.id === "jokerII"));
  assert.ok(!s.stock.includes("jokerII"));
  // The spade 3 answers a lone joker and costs as much as a 2.
  assert.equal(cards.find((c) => c.id === "♠3")!.price, 3);
});
