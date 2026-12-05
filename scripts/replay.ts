import { readFileSync } from "node:fs";
import { newGame, humanAction, advanceCPU } from "../src/game.ts";
import { score } from "../src/economy.ts";
const replay: unknown = JSON.parse(readFileSync(process.argv[2], "utf8"));
if (
  typeof replay !== "object" ||
  replay === null ||
  !("version" in replay) ||
  (replay.version !== 4 && replay.version !== 5) ||
  !("seed" in replay) ||
  typeof replay.seed !== "number" ||
  !Number.isInteger(replay.seed) ||
  !("actions" in replay) ||
  !Array.isArray(replay.actions)
)
  throw Error("リプレイ形式が無効です");
// Version 4 replays predate the choice of CPU strength and were all played at the normal one.
const difficulty = "difficulty" in replay ? String(replay.difficulty) : "normal";
let s = advanceCPU(newGame(replay.seed, { difficulty }));
for (const a of replay.actions) {
  const next = humanAction(s, a);
  if (next === s) throw Error("無効な行動");
  s = next;
}
console.log(s.log.join("\n"));
console.table(s.players.map((p, i) => ({ 名前: p.name, 得点: score(s, i) })));
