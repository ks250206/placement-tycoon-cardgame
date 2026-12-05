import type { Action, Card, GameState, Player, TableState } from "./model.ts";
import { wares } from "./market.ts";
import { legalPlays, matchOf, resolvePlay } from "./match.ts";

// Looks ahead in a match by sampling the cards this player cannot see. Each sample deals the
// unseen cards to the rivals by their hand counts, keeping the cards they bought in the
// market with them. Every candidate is then played in that sample, and the match is finished
// with the given policy for all players. The candidate with the best total value wins.
//
// The samples come from a generator seeded by the position, so the same position always
// gives the same choice: replays and the worker that thinks for the board agree.
export function lookAhead(
  view: TableState,
  candidates: Action[],
  policy: (s: TableState) => Action | undefined,
  value: (s: GameState, id: number) => number,
  budget = 160,
): Action {
  if (candidates.length <= 1) return candidates[0];
  const samples = Math.max(6, Math.min(24, Math.floor(budget / candidates.length)));
  const random = generator(view);
  const totals = candidates.map(() => 0);
  for (let k = 0; k < samples; k++) {
    const world = sample(view, random);
    candidates.forEach((a, i) => {
      const s = structuredClone(world);
      apply(s, a);
      for (let guard = 0; s.phase === "match" && guard < 600; guard++) apply(s, policy(s));
      totals[i] += value(s, view.active);
    });
  }
  let best = 0;
  totals.forEach((total, i) => {
    if (total > totals[best]) best = i;
  });
  return candidates[best];
}

// One full table consistent with what the active player can see.
export function sample(view: TableState, random: () => number): GameState {
  const me = view.active,
    m = matchOf(view);
  const seen = new Set(
    [
      ...view.players[me].hand,
      ...m.discard,
      ...(m.top?.cards ?? []),
      ...view.pool.filter((c): c is Card => !!c),
    ].map((c) => c.id),
  );
  const unseen = wares.filter((c) => !seen.has(c.id));
  const count = (p: Player, i: number) =>
    i === me ? p.hand.length : ((p as { count?: number }).count ?? p.hand.length);
  // Cards bought in the market are public, so they stay with their buyers until played.
  const kept = view.players.map((p, i) =>
    i === me
      ? []
      : p.reserved.filter((c) => unseen.some((u) => u.id === c.id)).slice(0, count(p, i)),
  );
  const rest = unseen.filter((c) => !kept.some((k) => k.some((x) => x.id === c.id)));
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [rest[i], rest[j]] = [rest[j], rest[i]];
  }
  const s = structuredClone({ ...view, log: [] }) as unknown as GameState;
  s.players.forEach((p, i) => {
    delete (p as { count?: number }).count;
    if (i !== me)
      p.hand = [...kept[i], ...rest.splice(0, count(view.players[i], i) - kept[i].length)];
  });
  s.pool = view.pool.map((c) => c ?? rest.shift()!);
  s.seed = 0;
  s.rng = 0;
  s.queue = [];
  s.contests = [];
  return s;
}

function apply(s: GameState, a: Action | undefined) {
  if (a?.type === "play") {
    const play = legalPlays(s.players[s.active].hand, matchOf(s), s.rules).find(
      (p) => p.cards.map((c) => c.id).join() === a.ids.join(),
    );
    if (!play) throw Error("先読みで不正な手: " + a.ids.join(" "));
    resolvePlay(s, play, a.skill, a.chosen, a.call);
  } else resolvePlay(s, null);
}

// A small generator seeded from the public position and the player's own hand.
function generator(view: TableState) {
  let h = 2166136261;
  const key = [
    view.round,
    view.log.length,
    view.active,
    ...view.players[view.active].hand.map((c) => c.id),
  ].join("|");
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619) >>> 0;
  return () => {
    h = (Math.imul(h, 1664525) + 1013904223) >>> 0;
    return h / 4294967296;
  };
}
