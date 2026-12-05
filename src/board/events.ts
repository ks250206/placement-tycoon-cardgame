import type { Card, Phase, Skill, TableEffect, TableState } from "../model.ts";
import { score } from "../economy.ts";

// Each transition applies one action for the seat that was active before it.
// Comparing the two public views tells the table what to animate and announce.
export type GameEvent =
  | { kind: "phase"; phase: Phase; round: number; newRound: boolean }
  | { kind: "turn"; seat: number }
  | { kind: "reserve"; seat: number; card: string }
  | { kind: "place"; seat: number; space: string }
  | { kind: "pass"; seat: number }
  | { kind: "play"; seat: number; cards: Card[]; effects: (Skill | TableEffect)[] }
  | { kind: "clear"; seat: number | null }
  | { kind: "out"; seat: number; rank: number }
  | { kind: "gold"; seat: number; delta: number }
  | { kind: "vp"; seat: number; delta: number }
  | { kind: "alliance"; seat: number; faction: number }
  | { kind: "rule"; rule: string }
  | { kind: "skill"; seat: number; skill: Skill }
  | { kind: "log"; seat: number; text: string }
  | { kind: "settle"; ranking: number[] }
  | { kind: "finished"; winners: number[]; rank: number };

const tableCards = (s: TableState) =>
  s.match ? [...s.match.discard, ...(s.match.top?.cards ?? [])] : [];

// The log only grows during a game, so a restart shows up as a log that is not extended.
// One action moves the game on by at most one round.
export function sameGame(before: TableState | undefined, after: TableState) {
  return Boolean(
    before &&
    before.rounds === after.rounds &&
    before.round <= after.round &&
    after.round <= before.round + 1 &&
    before.log.length <= after.log.length &&
    before.log.every((line, i) => after.log[i] === line),
  );
}

export function gameEvents(before: TableState | undefined, after: TableState): GameEvent[] {
  const events: GameEvent[] = [];
  if (!before || !sameGame(before, after)) {
    events.push({ kind: "phase", phase: after.phase, round: after.round, newRound: true });
    if (after.phase !== "finished" && after.phase !== "settlement")
      events.push({ kind: "turn", seat: after.active });
    return events;
  }
  const phaseChanged = before.phase !== after.phase || before.round !== after.round;
  const actor = before.active;
  if (phaseChanged)
    events.push({
      kind: "phase",
      phase: after.phase,
      round: after.round,
      newRound: before.round !== after.round,
    });
  for (const line of after.log.slice(before.log.length)) {
    const body = line.replace(/^R\d+ /, "");
    const seat = after.players.findIndex((p) => body.startsWith(p.name + "　"));
    if (seat >= 0)
      events.push({ kind: "log", seat, text: body.slice(after.players[seat].name.length + 1) });
  }
  const p0 = before.players[actor],
    p1 = after.players[actor];
  if (before.phase === "market" && p1) {
    if (p1.reserved.length > p0.reserved.length)
      events.push({ kind: "reserve", seat: actor, card: p1.reserved.at(-1)!.id });
    else if (!p0.passed && p1.passed) events.push({ kind: "pass", seat: actor });
  }
  if (before.phase === "strategy") {
    let placed = false;
    for (const [space, seats] of Object.entries(after.occupied)) {
      const old = before.occupied[space]?.length ?? 0;
      if (seats.length > old && seats.at(-1) === actor) {
        events.push({ kind: "place", seat: actor, space });
        placed = true;
      }
    }
    if (!placed && !p0.passed && p1.passed) events.push({ kind: "pass", seat: actor });
    for (const rule of after.rules.filter((r) => !before.rules.includes(r)))
      events.push({ kind: "rule", rule });
    for (const skill of p1.skills.filter((k) => !p0.skills.includes(k)))
      events.push({ kind: "skill", seat: actor, skill });
  }
  if (before.phase === "match" && before.match && after.match) {
    const m0 = before.match,
      m1 = after.match;
    const old = tableCards(before).length,
      now = tableCards(after);
    if (now.length > old)
      events.push({
        kind: "play",
        seat: actor,
        cards: now.slice(old),
        effects: m1.lastEffects ?? [],
      });
    else if (!m0.passed.includes(actor)) events.push({ kind: "pass", seat: actor });
    if ((m1.trickStart ?? 0) > (m0.trickStart ?? 0)) events.push({ kind: "clear", seat: m1.last });
    m1.ranking
      .slice(m0.ranking.length)
      .forEach((seat, i) => events.push({ kind: "out", seat, rank: m0.ranking.length + i + 1 }));
  }
  after.allies.forEach((seat, faction) => {
    if (seat !== null && before.allies[faction] !== seat)
      events.push({ kind: "alliance", seat, faction });
  });
  after.players.forEach((p, seat) => {
    const gold = p.gold - before.players[seat].gold,
      vp = score(after, seat) - score(before, seat);
    if (gold) events.push({ kind: "gold", seat, delta: gold });
    if (vp) events.push({ kind: "vp", seat, delta: vp });
  });
  if (phaseChanged && after.phase === "settlement")
    events.push({ kind: "settle", ranking: after.receipts.map((r) => r.id) });
  if (phaseChanged && after.phase === "finished") {
    const scores = after.players.map((_, i) => score(after, i)),
      best = Math.max(...scores);
    events.push({
      kind: "finished",
      winners: scores.flatMap((v, i) => (v === best ? [i] : [])),
      rank: 1 + scores.filter((v) => v > scores[0]).length,
    });
  }
  const turnPhase = !["settlement", "finished"].includes(after.phase);
  if (turnPhase && after.active !== before.active)
    events.push({ kind: "turn", seat: after.active });
  else if (turnPhase && phaseChanged) events.push({ kind: "turn", seat: after.active });
  return events;
}
