import type { PlayerView } from "../model.ts";
import type { StrategyOffer } from "../economy.ts";
import type { Command, ClearingTrick, Layout, Piece } from "./types.ts";
import { contestLine, effectNames, eventName, ruleLine } from "./presentation.ts";
import { matchOf, trickCards } from "../match.ts";
import { ranks } from "../market.ts";
import {
  marketOffers,
  strategyOffers,
  score,
  factions,
  skills,
  slots,
  level,
  thresholds,
} from "../economy.ts";
import { surface, paper, box, plaque, text, shadow, frame, inks, seedRandom } from "./print.ts";
export const groups = ["経済・勝利点", "共有ルール・スキル", "派閥・外交"];
const titles = {
  market: ["Card Market", "手札を見てカード確保"],
  dealt: ["Deal & Reveal", "手札の確認"],
  scout: ["Intelligence", "未配布札との交換"],
  strategy: ["Strategy Board", "戦略配置"],
  contract: ["Faction Council", "主契約の選択"],
  equip: ["Skill Loadout", "スキル装備"],
  match: ["Daifugo", "大富豪の場"],
  settlement: ["Match Rewards", "順位賞金の精算"],
  final: ["Final Placement", "最後の賞金で得点"],
  finished: ["Final Scores", "最終得点"],
};
const boardWidth = 1400,
  boardDepth = 850;
export const seats: [number, number][] = [
  [-900, -227],
  [900, -227],
  [-900, 220],
  [900, 220],
];
export const matSize = [336, 376] as const;

function ribbon(c: CanvasRenderingContext2D, label: string, y: number) {
  const center = c.canvas.width / 2;
  // The plaque widens to hold a long label, such as this round's contest and its prizes.
  c.font = 'bold 23px Cinzel, Georgia, "Yu Mincho", "Noto Serif CJK JP", serif';
  const width = Math.min(c.canvas.width - 140, Math.max(390, c.measureText(label).width + 64));
  c.strokeStyle = "#ae8954";
  c.lineWidth = 1.5;
  for (const side of [-1, 1]) {
    c.beginPath();
    c.moveTo(center + side * (width / 2 + 10), y);
    c.lineTo(center + side * (center - 54), y);
    c.stroke();
    text(c, "❖", center + side * (center - 48), y, 17, "#997445");
  }
  plaque(c, center, y - 22, width, 44, label, 23);
}
const parchment = new Map<number, HTMLCanvasElement>();
function title(c: CanvasRenderingContext2D, s: PlayerView) {
  const w = c.canvas.width;
  if (!parchment.has(w)) parchment.set(w, surface(w, boardDepth, paper));
  c.drawImage(parchment.get(w)!, 0, 0);
  text(c, "✦", w / 2, 43, 22, "#997539");
  text(c, titles[s.phase][0], w / 2, 105, w < 1000 ? 56 : 67, "#302c26");
  // The market shows what this round's match is worth.
  ribbon(c, s.phase === "market" ? contestLine(s, w < 1000) : titles[s.phase][1], 185);
}
function tile(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  fill: string,
) {
  box(c, x + 2, y + 6, w, h, 8, "#8a6946");
  box(c, x, y, w, h, 8, fill, "#aa8756", 2);
  box(c, x + 4, y + 4, w - 8, h - 8, 5, null, "#fcf4d8", 1.5);
}
function footer(c: CanvasRenderingContext2D, line: string) {
  c.strokeStyle = "#af8d5c";
  c.beginPath();
  c.moveTo(34, 750);
  c.lineTo(c.canvas.width - 34, 750);
  c.stroke();
  text(
    c,
    line,
    c.canvas.width / 2,
    791,
    Math.min(25, (c.canvas.width - 60) / Math.max(1, line.length)),
    "#4b392a",
  );
}
function addPiece(layout: Layout, x: number, y: number, piece: Piece) {
  layout.pieces.push({ x: x - layout.width / 2, z: y - boardDepth / 2, ...piece });
}
function target(
  layout: Layout,
  x: number,
  y: number,
  w: number,
  h: number,
  label: string,
  command: Command,
  disabled = false,
  height = 21,
) {
  layout.targets.push({
    x: x - layout.width / 2,
    z: y - boardDepth / 2,
    w,
    h,
    label,
    command,
    disabled,
    height,
  });
}
function drawMarket(c: CanvasRenderingContext2D, s: PlayerView, layout: Layout) {
  const order = ranks,
    rows = ["♠", "♥", "♦", "♣"];
  const grid = marketOffers(s),
    cw = layout.portrait ? 54 : 92,
    ch = 78,
    left = layout.portrait ? 52 : 120,
    top = 306;
  order.forEach((r, i) => {
    const x = left + i * cw;
    box(c, x, 234, cw - 6, 58, 7, "#374047", "#a38152", 2);
    text(
      c,
      r === "A" ? "A/1" : r,
      x + (cw - 6) / 2,
      265,
      r === "A" ? (layout.portrait ? 25 : 31) : 38,
      "#fff0c8",
    );
  });
  // This round's shared rules sit in the row below the four suits. Jokers are never sold.
  const ruleY = top + 4 * (ch + 8) + ch / 2;
  text(
    c,
    "今回の共有ルール　" + ruleLine(s) + (s.event ? "　＋ イベント " + eventName(s) : ""),
    left + (13 * cw - 6) / 2,
    ruleY - (layout.portrait ? 0 : 12),
    layout.portrait ? 24 : 30,
    "#4a3a2a",
    undefined,
    undefined,
    13 * cw - 20,
  );
  if (!layout.portrait)
    text(
      c,
      "抽選で無料。戦略配置で追加購入できます",
      left + (13 * cw - 6) / 2,
      ruleY + 22,
      20,
      "#7a6444",
    );
  rows.forEach((suit, row) => {
    const y = top + row * (ch + 8),
      ink = ["♥", "♦"].includes(suit) ? "#9b3c35" : "#29383a";
    text(c, suit, layout.portrait ? 30 : 74, y + ch / 2, layout.portrait ? 30 : 42, ink);
    order.forEach((r, col) => {
      const id = suit + r;
      const x = left + col * cw,
        o = grid.find((o) => o.id === id)!,
        owner = s.players.findIndex((p) => p.name === o.owner);
      // Bought cards show the buyer's piece; dealt cards are out of the market.
      tile(
        c,
        x,
        y,
        cw - 6,
        ch,
        owner >= 0
          ? "#d1b680"
          : o.held
            ? "#cfe0c4"
            : o.dealt
              ? "#bdb3a0"
              : o.enabled
                ? "#f5e4bc"
                : "#d7c9ab",
      );
      if (owner >= 0) {
        shadow(c, x + cw / 2, y + 44, cw * 0.42, 21);
        addPiece(layout, x + (cw - 6) / 2, y + 48, {
          type: "worker",
          seat: owner,
          size: layout.portrait ? 40 : 62,
        });
      } else text(c, suit, x + (cw - 6) / 2, y + 27, 36, ink);
      text(
        c,
        owner >= 0
          ? "P" + (owner + 1)
          : o.held
            ? "手札"
            : o.dealt
              ? layout.portrait
                ? "済"
                : "配布済"
              : o.cost + " G",
        x + (cw - 6) / 2,
        y + 60,
        layout.portrait ? 19 : 21,
        "#675033",
      );
      target(
        layout,
        x,
        y,
        cw - 6,
        ch,
        o.id + (o.held ? " 手札" : o.dealt ? " 配布済" : " " + o.cost + "Gで確保"),
        { ui: "buy", id: o.id },
        !o.enabled,
      );
    });
  });
  footer(
    c,
    s.players[0].reserved.length
      ? "確保札　" + s.players[0].reserved.map((c) => c.id).join("　")
      : "手札と組になる札を選び、山へ戻す手札と入れ替える",
  );
}
function factionTracks(
  c: CanvasRenderingContext2D,
  s: PlayerView,
  layout: Layout,
  offers: StrategyOffer[],
) {
  const colors = ["#314760", "#803e3c", "#345b46", "#5f4267", "#3f6263"];
  text(c, "影響力（★は +1 VP）", 485, 319, 22, "#664f31");
  ["支援", "外交", "同盟"].forEach((heading, i) =>
    text(c, heading, 780 + i * 150, 319, 22, "#664f31"),
  );
  factions.forEach((name, f) => {
    const y = 349 + f * 75;
    plaque(c, 164, y, 227, 57, name, 25, colors[f]);
    for (let n = 0; n <= 5; n++) {
      const x = 300 + n * 65,
        mark = thresholds.includes(n);
      box(c, x, y, 59, 55, 5, mark ? "#f0d48c" : "#e2cfa8", mark ? "#a87b2c" : "#ac8c5d");
      text(c, (n === 5 ? "5+" : n) + (mark ? "★" : ""), x + 30, y + 16, 18, "#775e3c");
      const seats = s.players.flatMap((p, i) => (Math.min(5, p.influence[f]) === n ? [i] : []));
      seats.forEach((seat, i) =>
        addPiece(layout, x + 30 + (i - (seats.length - 1) / 2) * 12, y + 40, {
          type: "marker",
          seat,
          size: 15,
        }),
      );
    }
    offers.slice(f * 2, f * 2 + 2).forEach((o, i) => {
      const x = 718 + i * 150;
      tile(c, x, y, 125, 55, o.enabled ? "#f8e9c3" : "#d7c8aa");
      text(c, o.cost + " G", x + 62, y + 28, 23, "#51402d");
      target(
        layout,
        x,
        y,
        125,
        55,
        o.label + " " + o.cost + "G",
        { type: "place", id: o.id },
        !o.enabled,
      );
    });
    const ally = s.allies[f];
    text(c, ally === null ? "—" : "P" + (ally + 1) + " +2VP", 1080, y + 28, 22, "#51402d");
  });
  footer(c, "影響力2と4で +1 VP。同盟は影響力4以上の首位が持ち、保持中は +2 VP");
}
function drawStrategy(c: CanvasRenderingContext2D, s: PlayerView, layout: Layout, group: number) {
  // Economy and points, then rules and skills, then four spaces for each faction.
  const all = strategyOffers(s),
    rules = all.findIndex((o) => o.rule),
    support = all.findIndex((o) => o.id === "support0"),
    sets = [all.slice(0, rules), all.slice(rules, support), all.slice(support)],
    offers = sets[group];
  groups.forEach((name, i) => {
    const tw = layout.portrait ? 232 : 273;
    const x = layout.portrait ? 27 + i * 244 : 200 + i * 363;
    plaque(
      c,
      x + tw / 2,
      228,
      tw,
      60,
      name,
      layout.portrait ? 22 : 24,
      i === group ? "#29584e" : "#494039",
    );
    target(layout, x, 228, tw, 60, name, { group: i });
  });
  if (group === 2) {
    if (layout.portrait) {
      ["支援", "外交", "同盟"].forEach((n, i) => text(c, n, 297 + i * 126, 320, 21, "#675233"));
      factions.forEach((name, f) => {
        const y = 346 + f * 75;
        text(c, name, 128, y + 17, 27, "#423726");
        text(
          c,
          s.players.map((p, i) => "P" + (i + 1) + "·" + p.influence[f]).join(" "),
          128,
          y + 45,
          17,
          "#665639",
        );
        const ally = s.allies[f];
        text(c, ally === null ? "—" : "P" + (ally + 1), 549, y + 29, 24, "#51402d");
        offers.slice(f * 2, f * 2 + 2).forEach((o, i) => {
          const x = 242 + i * 126;
          tile(c, x, y, 109, 59, o.enabled ? "#f8e9c3" : "#d7c8aa");
          text(c, o.cost + " G", x + 54, y + 29, 24, "#51402d");
          target(
            layout,
            x,
            y,
            109,
            59,
            o.label + " " + o.cost + "G",
            { type: "place", id: o.id },
            !o.enabled,
          );
        });
      });
      footer(c, "影響力2と4で +1VP。同盟（4以上の首位）は +2VP");
    } else factionTracks(c, s, layout, offers);
    return;
  }
  // Seven shared rules and four skills share a tab, in three rows.
  const cols = layout.portrait ? (group === 1 ? 3 : 2) : group === 0 ? 3 : 4;
  const w = (layout.width - (layout.portrait ? 54 : 140)) / cols - 12,
    rows = Math.ceil(offers.length / cols),
    h = Math.min(150, 390 / rows - 10);
  offers.forEach((o, i) => {
    const x = (layout.portrait ? 33 : 74) + (i % cols) * (w + 12),
      y = 326 + Math.floor(i / cols) * (h + 10);
    tile(c, x, y, w, h, o.enabled ? "#f6e4bc" : "#dbccaf");
    text(c, o.label, x + w / 2, y + h * 0.34, 28, "#382f27");
    const active = o.rule !== undefined && s.rules.includes(o.rule);
    text(
      c,
      active
        ? s.drawn.includes(o.rule!)
          ? "抽選で有効"
          : "有効"
        : o.cost +
            " G" +
            (o.points ? "  /  " + o.points + " VP" : "") +
            (o.income ? "  /  +" + o.income + " G" : ""),
      x + w / 2,
      y + h * 0.7,
      23,
      "#745333",
    );
    const owners = s.occupied[o.space] ?? [];
    owners.forEach((seat, n) =>
      addPiece(layout, x + w - 24 - n * 21, y + h - 12, { type: "worker", seat, size: 30 }),
    );
    target(
      layout,
      x,
      y,
      w,
      h,
      o.label + " " + o.cost + "G",
      { type: "place", id: o.id },
      !o.enabled || (o.rule !== undefined && s.rules.includes(o.rule)),
    );
  });
  footer(
    c,
    "残りワーカー　" +
      s.players[0].workers +
      " / " +
      s.players[0].totalWorkers +
      "　　◆　　所持金　" +
      s.players[0].gold +
      " G",
  );
}
let felt: HTMLCanvasElement;
function matchCloth(c: CanvasRenderingContext2D, w: number, h: number) {
  const gradient = c.createRadialGradient(w * 0.48, h * 0.43, 20, w / 2, h / 2, w * 0.61);
  gradient.addColorStop(0, "#35675b");
  gradient.addColorStop(0.64, "#234c45");
  gradient.addColorStop(1, "#122e2c");
  c.fillStyle = gradient;
  c.fillRect(0, 0, w, h);
  const random = seedRandom(864);
  for (let n = 0; n < 34000; n++) {
    c.fillStyle = n % 2 ? "rgba(235,242,203,.055)" : "rgba(3,16,14,.1)";
    c.fillRect(random() * w, random() * h, 2, 1);
  }
  frame(c, w, h, "#ba9e62");
  for (const inset of [27, 35])
    box(c, inset, inset, w - inset * 2, h - inset * 2, 36, null, "#879373", 2);
  c.save();
  c.setLineDash([6, 8]);
  box(c, 54, 55, w - 108, h - 110, 40, null, "#899677", 1.5);
  c.restore();
  for (const x of [227, w - 227]) {
    for (const y of [252, h - 252]) {
      c.save();
      c.translate(x, y);
      c.rotate(Math.PI / 4);
      for (const r of [34, 43]) box(c, -r, -r, r * 2, r * 2, 6, null, "#587665", 2);
      c.restore();
    }
  }
  text(c, "♠", 227, 252, 37, "#69836a");
  text(c, "♥", w - 227, 252, 37, "#69836a");
  text(c, "♣", 227, h - 252, 37, "#69836a");
  text(c, "♦", w - 227, h - 252, 37, "#69836a");
}
function drawMatch(
  c: CanvasRenderingContext2D,
  s: PlayerView,
  layout: Layout,
  clearing: ClearingTrick | null,
) {
  felt ??= surface(boardWidth, boardDepth, matchCloth);
  const mid = layout.width / 2;
  const match = matchOf(s);
  c.drawImage(felt, 0, 0, layout.width, boardDepth);
  text(c, "D A I F U G O", mid, 92, 38, "#ddc68c");
  text(c, contestLine(s), mid, 130, layout.portrait ? 19 : 22, "#cdb98a");
  const top = clearing?.top ?? match.top?.cards ?? [],
    pile = clearing?.pile ?? trickCards(match);
  const effects = (clearing?.effects ?? match.lastEffects ?? []).map((id) => effectNames[id]);
  const last = top.map((card) => card.id.replace("joker", "JK ")).join("   ");
  const player = top.length && match.last !== null ? s.players[match.last].name : "";
  text(
    c,
    !top.length
      ? "新しい場"
      : effects.length
        ? player + "　✦ " + effects.join("・")
        : player + " の場札",
    mid,
    169,
    32,
    effects.length && top.length ? "#ffe394" : "#ede8cd",
  );
  const older = pile.length - top.length;
  const count = top.length;
  // Pack older cards close to the centre. The newest combination keeps its corners exposed.
  const step = Math.min(72, (layout.width * 0.57) / Math.max(1, count - 1));
  pile.forEach((card, i) => {
    const old = i < older,
      offset = i - older - (count - 1) / 2;
    addPiece(
      layout,
      old ? mid - 28 + Math.sin(i * 5.7) * 30 : mid + 14 + offset * step,
      old ? 404 + Math.cos(i * 3.3) * 20 : 398 + Math.abs(offset) * 4,
      {
        type: "card",
        card,
        size: 196,
        turn: old ? -13 + ((i * 7) % 25) : 4 - offset * 3,
        zone: "played",
        layer: i,
      },
    );
  });
  if (!pile.length) {
    box(c, mid - 96, 268, 192, 262, 14, null, "#759583", 2);
    text(c, "♛", mid, 400, 84, "#76917a");
  } else shadow(c, mid + 10, 432, 176 + (step * (count - 1)) / 2, 160);
  text(c, last || "最初の札を出してください", mid, 622, last ? 34 : 27, "#f5e8be");
  const conditions = [
    s.rules.length ? ruleLine(s) : "基本ルール",
    eventName(s),
    match.revolution ? "革命中" : "通常",
    match.back && "11バック",
    match.lock && "縛り " + match.lock,
    match.direction === -1 && "逆回り",
    match.cut && "4で8切りを止められる",
  ];
  text(
    c,
    clearing ? "場が流れます" : conditions.filter(Boolean).join("　 / 　"),
    mid,
    698,
    29,
    "#e0d2a6",
    undefined,
    undefined,
    layout.width - 40,
  );
}
function drawHand(c: CanvasRenderingContext2D, s: PlayerView, layout: Layout, selected: string[]) {
  const p = s.players[0];
  if (s.phase === "equip") {
    p.skills.forEach((id, i) => {
      const x = layout.portrait
        ? layout.width / 2 +
          ((i % 3) - (Math.min(3, p.skills.length - Math.floor(i / 3) * 3) - 1) / 2) * 225
        : 700 + (i - (p.skills.length - 1) / 2) * 225;
      const dy = layout.portrait ? Math.floor(i / 3) * 172 : 0;
      tile(c, x - 102, 292 + dy, 204, 155, selected.includes(id) ? "#b6cba6" : "#efddb7");
      text(c, id, x, 342 + dy, 61, "#51402d");
      text(c, skills[id], x, 405 + dy, 26, "#46392d");
      target(
        layout,
        x - 102,
        292 + dy,
        204,
        155,
        skills[id] + "を選択",
        { pick: id },
        !selected.includes(id) && selected.length >= slots(p),
      );
    });
    text(
      c,
      "装備枠　" + selected.length + " / " + slots(p),
      layout.width / 2,
      layout.portrait ? 671 : 493,
      26,
      "#624d39",
    );
  } else if (s.phase === "scout") {
    s.pool.forEach((card, i) => {
      const x = layout.width / 2 - 120 + i * 240;
      shadow(c, x + 7, 367, 78, 93);
      if (card) addPiece(layout, x, 355, { type: "card", card, size: 119 });
      else addPiece(layout, x, 355, { type: "back", size: 119 });
      text(c, card ? card.id : "非公開札", x, 482, 25, "#624d39");
      target(
        layout,
        x - 70,
        255,
        140,
        205,
        "未配布札 " + (i + 1) + " と交換",
        { type: "swap", id: selected[0], slot: i },
        selected.length !== 1 || (i === 1 && level(p, 4) < 5),
      );
    });
  } else {
    addPiece(layout, layout.width / 2, 359, { type: "deck", size: 119 });
    shadow(c, layout.width / 2 + 5, 374, 100, 100);
    text(c, "DRAW PILE", layout.width / 2, 484, 21, "#664c32");
  }
  footer(
    c,
    s.phase === "scout"
      ? "手前の手札を1枚選び、交換する未配布札を押します"
      : s.phase === "equip"
        ? "この試合で使う特殊技能を選んでください"
        : "あなたの手札　" + p.count + " 枚",
  );
}
function drawResults(c: CanvasRenderingContext2D, s: PlayerView, layout: Layout) {
  const final = s.phase === "finished",
    results = final
      ? s.players.map((_, id) => id).sort((a, b) => score(s, b) - score(s, a))
      : s.receipts.map((r) => r.id);
  results.forEach((id, i) => {
    const compact = layout.portrait,
      x = compact ? 51 + (i % 2) * 346 : 89 + i * 312;
    const y = compact ? 235 + Math.floor(i / 2) * 246 : 285;
    const w = compact ? 322 : 281,
      cx = x + w / 2;
    const v = final ? score(s, id) : s.receipts[i].base + s.receipts[i].bonus;
    tile(c, x, y, w, compact ? 231 : 350, "#efddb6");
    plaque(c, cx, y + 16, w - 42, compact ? 47 : 59, s.players[id].name, 27, inks[id]);
    const rank = final ? 1 + results.filter((seat) => score(s, seat) > score(s, id)).length : i + 1;
    text(c, rank + "位", cx, y + (compact ? 95 : 129), compact ? 35 : 45, "#694c29");
    if (!final)
      text(
        c,
        "賞金 " +
          s.receipts[i].base +
          " ＋ 連敗 " +
          s.receipts[i].bonus +
          (s.receipts[i].vp ? " ・ +" + s.receipts[i].vp + "VP" : ""),
        cx,
        y + (compact ? 136 : 179),
        21,
        "#694c29",
      );
    addPiece(layout, compact ? cx - 81 : cx, y + (compact ? 186 : 228), {
      type: "coins",
      count: 4 - i,
      size: compact ? 39 : 62,
    });
    text(
      c,
      (final ? "" : "+") + v + (final ? " VP" : " G"),
      compact ? cx + 17 : cx,
      y + (compact ? 185 : 307),
      compact ? 32 : 39,
      "#53412b",
    );
  });
  footer(
    c,
    final
      ? results
          .filter((id) => score(s, id) === score(s, results[0]))
          .map((id) => s.players[id].name)
          .join("・") + " の優勝"
      : "次回の配置順　" + results.map((id) => s.players[id].name).join(" → "),
  );
}
export function centerBoard(
  s: PlayerView,
  group: number,
  selected: string[],
  portrait = false,
  clearing: ClearingTrick | null = null,
) {
  const layout: Layout = { width: portrait ? 780 : boardWidth, portrait, pieces: [], targets: [] };
  const print = surface(layout.width, boardDepth, (c) => {
    if (s.phase === "match") return drawMatch(c, s, layout, clearing);
    title(c, s);
    if (s.phase === "market") drawMarket(c, s, layout);
    else if (s.phase === "strategy" || s.phase === "final") drawStrategy(c, s, layout, group);
    else if (["dealt", "scout", "equip"].includes(s.phase)) drawHand(c, s, layout, selected);
    else if (s.phase === "contract") {
      factions.forEach((f, i) => {
        const x = portrait ? 26 + (i % 3) * 248 : 75 + i * 252;
        const y = portrait ? 254 + Math.floor(i / 3) * 204 : 324;
        tile(c, x, y, 235, portrait ? 187 : 250, "#f2deac");
        text(c, ["♛", "⚑", "♜", "✦", "◈"][i], x + 117, y + 51, 47, "#765533");
        text(c, f, x + 117, y + 106, 26, "#3e3227");
        text(
          c,
          "影響力 " + s.players[0].influence[i],
          x + 117,
          y + (portrait ? 154 : 199),
          25,
          "#725331",
        );
        target(
          layout,
          x,
          y,
          235,
          portrait ? 187 : 250,
          f,
          { type: "contract", id: i },
          !s.players[0].influence[i],
        );
      });
      footer(c, "主契約の効果はこのラウンド中に適用されます");
    } else drawResults(c, s, layout);
  });
  return { ...layout, print };
}

export function seatBoard(s: PlayerView, seat: number) {
  const p = s.players[seat],
    w = matSize[0],
    h = matSize[1];
  return surface(w, h, (c) => {
    const g = c.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, inks[seat]);
    g.addColorStop(1, "#21252a");
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    c.strokeStyle = "rgba(255,235,190,.06)";
    c.lineWidth = 1;
    for (let i = -h; i < w + h; i += 8) {
      c.beginPath();
      c.moveTo(i, 0);
      c.lineTo(i + h, h);
      c.stroke();
    }
    frame(c, w, h);
    plaque(c, w / 2, 17, 240, 63, "P" + (seat + 1) + "  ·  " + p.name, 27, inks[seat]);
    text(c, p.workers + " WORKERS", w / 2, 115, 16, "#f0dfb6");
    // Painted shadows only sit under pieces that are actually on the mat.
    if (p.workers) shadow(c, 170, 162, 115, 21);
    if (p.count || s.phase === "market") shadow(c, 236, 262, 65, 75);
    if (p.gold > 0) shadow(c, 82, 243, 61, 40);
    text(c, p.gold + " G", 90, 324, 28, "#ffe0a0");
    text(c, score(s, seat) + " VP", 239, 324, 27, "#e8d4a8");
  });
}
