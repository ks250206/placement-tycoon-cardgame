import { ranks, suits } from "../market.js";
import { marketOffers, strategyOffers, score, factions, skills, slots, level } from "../economy.js";
import { surface, paper, box, plaque, text, shadow, frame, inks, gold } from "./print.js";
export const groups = ["経済・勝利点", "共有ルール・スキル", "派閥・外交"];
const titles = {
  market: ["Card Market", "配布前のカード確保"],
  dealt: ["Deal & Reveal", "手札の確認"],
  scout: ["Intelligence", "未配布札との交換"],
  strategy: ["Strategy Board", "戦略配置"],
  contract: ["Faction Council", "主契約の選択"],
  equip: ["Skill Loadout", "スキル装備"],
  match: ["Daifugo", "大富豪の場"],
  settlement: ["Match Rewards", "順位賞金の精算"],
  finished: ["Final Scores", "最終得点"],
};
const boardWidth = 1400,
  boardDepth = 850;
export const seats = [
  [-900, -227],
  [900, -227],
  [-900, 220],
  [900, 220],
];
export const matSize = [336, 376];

function ribbon(c, label, y) {
  const center = boardWidth / 2;
  c.strokeStyle = "#ae8954";
  c.lineWidth = 1.5;
  for (const side of [-1, 1]) {
    c.beginPath();
    c.moveTo(center + side * 205, y);
    c.lineTo(center + side * 547, y);
    c.stroke();
    text(c, "❖", center + side * 553, y, 17, "#997445");
  }
  plaque(c, center, y - 22, 390, 44, label, 23);
}
let parchment;
function title(c, s) {
  parchment ??= surface(boardWidth, boardDepth, paper);
  c.drawImage(parchment, 0, 0);
  text(c, "✦", 700, 44, 22, "#997539");
  text(c, titles[s.phase][0], 700, 105, 67, "#302c26");
  ribbon(c, titles[s.phase][1], 185);
}
function tile(c, x, y, w, h, fill) {
  box(c, x + 2, y + 6, w, h, 8, "#8a6946");
  box(c, x, y, w, h, 8, fill, "#aa8756", 2);
  box(c, x + 4, y + 4, w - 8, h - 8, 5, null, "#fcf4d8", 1.5);
}
function footer(c, line) {
  c.strokeStyle = "#af8d5c";
  c.beginPath();
  c.moveTo(85, 750);
  c.lineTo(1315, 750);
  c.stroke();
  text(c, line, 700, 791, 25, "#4b392a");
}
function addPiece(layout, type, x, y, details = {}) {
  layout.pieces.push({ type, x: x - boardWidth / 2, z: y - boardDepth / 2, ...details });
}
function target(layout, x, y, w, h, label, command, disabled = false, height = 21) {
  layout.targets.push({
    x: x - boardWidth / 2,
    z: y - boardDepth / 2,
    w,
    h,
    label,
    command,
    disabled,
    height,
  });
}
function drawMarket(c, s, layout) {
  const order = ["A", "2", ...ranks.slice(0, 11)],
    rows = ["♠", "♥", "♦", "♣"];
  const grid = marketOffers(s),
    cw = 92,
    ch = 89,
    left = 120,
    top = 310;
  order.forEach((r, i) => {
    const x = left + i * cw;
    box(c, x, 234, cw - 6, 58, 7, "#374047", "#a38152", 2);
    text(c, r, x + (cw - 6) / 2, 265, 38, "#fff0c8");
  });
  rows.forEach((suit, row) => {
    const y = top + row * (ch + 9),
      ink = ["♥", "♦"].includes(suit) ? "#9b3c35" : "#29383a";
    text(c, suit, 74, y + ch / 2, 42, ink);
    order.forEach((r, col) => {
      const x = left + col * cw,
        o = grid.find((o) => o.id === suit + r),
        owner = s.players.findIndex((p) => p.name === o.owner);
      tile(c, x, y, cw - 6, ch, owner >= 0 ? "#d1b680" : o.enabled ? "#f5e4bc" : "#d7c9ab");
      if (owner >= 0) {
        shadow(c, x + 48, y + 49, 39, 23);
        addPiece(layout, "worker", x + 41, y + 55, { seat: owner, size: 70 });
      } else text(c, suit, x + (cw - 6) / 2, y + 30, 40, ink);
      text(
        c,
        owner >= 0 ? "P" + (owner + 1) : o.cost + " G",
        x + (cw - 6) / 2,
        y + 68,
        22,
        "#675033",
      );
      target(
        layout,
        x,
        y,
        cw - 6,
        ch,
        o.id + " " + o.cost + "Gで確保",
        { type: "reserve", id: o.id },
        !o.enabled,
      );
    });
  });
  footer(
    c,
    s.players[0].reserved.length
      ? "確保札　" + s.players[0].reserved.map((c) => c.id).join("　")
      : "確保するカードのマスを選んでください",
  );
}
function factionTracks(c, s, layout, offers) {
  const colors = ["#314760", "#803e3c", "#345b46", "#5f4267", "#3f6263"];
  text(c, "影響力", 485, 319, 22, "#664f31");
  ["支援", "外交", "2 VP", "3 VP"].forEach((heading, i) =>
    text(c, heading, 780 + i * 150, 319, 22, "#664f31"),
  );
  factions.forEach((name, f) => {
    const y = 349 + f * 75;
    plaque(c, 164, y, 227, 57, name, 25, colors[f]);
    for (let n = 0; n <= 5; n++) {
      const x = 300 + n * 65;
      box(c, x, y, 59, 55, 5, "#e2cfa8", "#ac8c5d");
      text(c, n === 5 ? "5+" : n, x + 30, y + 16, 18, "#775e3c");
      const seats = s.players.flatMap((p, i) => (Math.min(5, p.influence[f]) === n ? [i] : []));
      seats.forEach((seat, i) =>
        addPiece(layout, "marker", x + 30 + (i - (seats.length - 1) / 2) * 12, y + 40, {
          seat,
          size: 15,
        }),
      );
    }
    offers.slice(f * 4, f * 4 + 4).forEach((o, i) => {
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
  });
  footer(c, "同盟は影響力4以上で獲得。首位の保持中は +2 VP");
}
function drawStrategy(c, s, layout, group) {
  const all = strategyOffers(s),
    sets = [all.slice(0, 6), all.slice(6, 14), all.slice(14)],
    offers = sets[group];
  groups.forEach((name, i) => {
    const x = 204 + i * 363;
    plaque(c, x + 132, 228, 273, 60, name, 24, i === group ? "#29584e" : "#494039");
    target(layout, x - 4, 228, 273, 60, name, { group: i });
  });
  if (group === 2) {
    factionTracks(c, s, layout, offers);
    return;
  }
  const cols = group === 0 ? 3 : 4;
  const w = 1260 / cols - 12,
    rows = Math.ceil(offers.length / cols),
    h = Math.min(150, 390 / rows - 10);
  offers.forEach((o, i) => {
    const x = 74 + (i % cols) * (w + 12),
      y = 326 + Math.floor(i / cols) * (h + 10);
    tile(c, x, y, w, h, o.enabled ? "#f6e4bc" : "#dbccaf");
    text(c, o.label, x + w / 2, y + h * 0.34, 28, "#382f27");
    text(
      c,
      o.cost +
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
      addPiece(layout, "worker", x + w - 24 - n * 21, y + h - 12, { seat, size: 30 }),
    );
    target(
      layout,
      x,
      y,
      w,
      h,
      o.label + " " + o.cost + "G",
      { type: "place", id: o.id },
      !o.enabled || s.rules.includes(o.rule),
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
function drawHand(c, s, layout, selected, match) {
  const p = s.players[0],
    hand = p.hand
      .slice()
      .sort(
        (a, b) =>
          ranks.indexOf(a.rank) - ranks.indexOf(b.rank) ||
          suits.indexOf(a.suit) - suits.indexOf(b.suit),
      );
  if (match) {
    box(c, 300, 238, 800, 230, 23, "#713d36", "#a48148", 5);
    box(c, 313, 250, 774, 205, 16, null, "#caa869", 2);
    if (!s.match.top) {
      text(c, "♛", 700, 320, 62, "#986b50");
      text(c, "空の場", 700, 393, 25, "#e8d5ae");
    }
    const top = s.match.top?.cards ?? [];
    top.forEach((card, i) =>
      addPiece(layout, "card", 700 + (i - (top.length - 1) / 2) * 72, 354, {
        card,
        size: 110,
        turn: (i - (top.length - 1) / 2) * 3,
        zone: "played",
        layer: i,
      }),
    );
    text(
      c,
      [
        s.match.revolution ? "革命中" : "通常",
        s.match.back ? "11バック" : null,
        s.match.lock ? "縛り " + s.match.lock : null,
        s.match.direction === 1 ? "時計回り" : "反時計回り",
      ]
        .filter(Boolean)
        .join("　/　"),
      700,
      502,
      23,
      "#563e2a",
    );
  } else if (s.phase === "equip") {
    p.skills.forEach((id, i) => {
      const x = 700 + (i - (p.skills.length - 1) / 2) * 225;
      tile(c, x - 102, 292, 204, 155, selected.includes(id) ? "#b6cba6" : "#efddb7");
      text(c, id, x, 342, 61, "#51402d");
      text(c, skills[id], x, 405, 26, "#46392d");
      target(
        layout,
        x - 102,
        292,
        204,
        155,
        skills[id] + "を選択",
        { pick: id },
        !selected.includes(id) && selected.length >= slots(p),
      );
    });
    text(c, "装備枠　" + selected.length + " / " + slots(p), 700, 493, 26, "#624d39");
  } else if (s.phase === "scout") {
    s.pool.forEach((card, i) => {
      const x = 580 + i * 240;
      shadow(c, x + 7, 367, 78, 93);
      if (card) addPiece(layout, "card", x, 355, { card, size: 119 });
      else addPiece(layout, "back", x, 355, { size: 119 });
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
    addPiece(layout, "deck", 700, 359, { size: 119 });
    shadow(c, 705, 374, 100, 100);
    text(c, "DRAW PILE", 700, 484, 21, "#664c32");
  }
  const w = Math.min(128, 1220 / Math.max(1, hand.length) - 4),
    gap = Math.min(155, w + 8);
  hand.forEach((card, i) => {
    const x = 700 + (i - (hand.length - 1) / 2) * gap,
      chosen = selected.includes(card.id);
    const y = 626 - (chosen ? 23 : 0);
    shadow(c, x + 6, y + 12, w * 0.67, w * 0.82);
    if (chosen)
      box(c, x - w / 2 - 5, y - w * 0.68 - 6, w + 10, w * 1.36 + 12, 7, "#b18229", "#6c481e", 3);
    addPiece(layout, "card", x, y, { card, size: w, zone: "hand" });
    if (match || s.phase === "scout")
      target(
        layout,
        x - w / 2,
        y - w * 0.68,
        w,
        w * 1.36,
        card.id + "を選択",
        { pick: card.id },
        false,
        25,
      );
  });
  footer(
    c,
    match
      ? "手札を選び、卓の下の「場に出す」で提出します"
      : s.phase === "scout"
        ? "交換する手札を選び、上の未配布札を押します"
        : "あなたの手札　" + hand.length + " 枚",
  );
}
function drawResults(c, s, layout) {
  const final = s.phase === "finished",
    results = final
      ? s.players.map((_, id) => id).sort((a, b) => score(s, b) - score(s, a))
      : s.receipts.map((r) => r.id);
  results.forEach((id, i) => {
    const x = 89 + i * 312,
      v = final ? score(s, id) : s.receipts[i].base + s.receipts[i].bonus;
    tile(c, x, 285, 281, 350, "#efddb6");
    plaque(c, x + 140, 310, 234, 59, s.players[id].name, 29, inks[id]);
    text(
      c,
      final
        ? 1 + results.filter((seat) => score(s, seat) > score(s, id)).length + "位"
        : i + 1 + "位",
      x + 140,
      414,
      45,
      "#694c29",
    );
    addPiece(layout, "coins", x + 140, 513, { count: 4 - i, size: 62 });
    text(c, (final ? "" : "+") + v + (final ? " VP" : " G"), x + 140, 592, 39, "#53412b");
  });
  footer(
    c,
    final
      ? "配置VP ＋ 現在の同盟VP"
      : "次回の配置順　" + results.map((id) => s.players[id].name).join(" → "),
  );
}
export function centerBoard(s, group, selected) {
  const layout = { pieces: [], targets: [] };
  layout.print = surface(boardWidth, boardDepth, (c) => {
    title(c, s);
    if (s.phase === "market") drawMarket(c, s, layout);
    else if (s.phase === "strategy") drawStrategy(c, s, layout, group);
    else if (["match", "dealt", "scout", "equip"].includes(s.phase))
      drawHand(c, s, layout, selected, s.phase === "match");
    else if (s.phase === "contract") {
      factions.forEach((f, i) => {
        const x = 75 + i * 252;
        tile(c, x, 324, 235, 250, "#f2deac");
        text(c, ["♛", "⚑", "♜", "✦", "◈"][i], x + 117, 386, 47, "#765533");
        text(c, f, x + 117, 455, 26, "#3e3227");
        text(c, "影響力 " + s.players[0].influence[i], x + 117, 523, 25, "#725331");
        target(
          layout,
          x,
          324,
          235,
          250,
          f,
          { type: "contract", id: i },
          !s.players[0].influence[i],
        );
      });
      footer(c, "主契約の効果はこのラウンド中に適用されます");
    } else drawResults(c, s, layout);
  });
  return layout;
}

export function seatBoard(s, seat) {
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
    shadow(c, 170, 162, 115, 21);
    shadow(c, 236, 262, 65, 75);
    shadow(c, 82, 243, 61, 40);
    text(c, p.gold + " G", 90, 324, 28, "#ffe0a0");
    text(c, score(s, seat) + " VP", 239, 324, 27, "#e8d4a8");
  });
}
