import { readFileSync } from "node:fs";
import { newGame, humanAction, advanceCPU } from "../src/game.js";
import { score } from "../src/economy.js";
const replay = JSON.parse(readFileSync(process.argv[2], "utf8"));
if (replay.version !== 1 || !Number.isInteger(replay.seed) || !Array.isArray(replay.actions))
  throw Error("リプレイ形式が無効です");
let s = advanceCPU(newGame(replay.seed));
for (const a of replay.actions) {
  const next = humanAction(s, a);
  if (next === s) throw Error("無効な行動");
  s = next;
}
console.log(s.log.join("\n"));
console.table(s.players.map((p, i) => ({ 名前: p.name, 得点: score(s, i) })));
