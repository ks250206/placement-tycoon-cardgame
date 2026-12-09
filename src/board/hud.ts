import type { PlayerView } from "../model.ts";
import type { BoardModel, Command, Page, Rect, ScreenHit } from "./types.ts";
import { factions, rules, score, skills } from "../economy.ts";
import {
  contestLine,
  eventName,
  phases,
  ruleLine,
  turnName,
  hasTurn,
  seatInfo,
  wouldFoul,
} from "./presentation.ts";
import { box, context2D, text } from "./print.ts";
import { eventLine } from "../matchEvents.ts";
import { defaultSetup } from "../game.ts";

export const sans = '"Noto Sans CJK JP","Hiragino Kaku Gothic ProN","Yu Gothic",sans-serif';
export const serif = 'Cinzel,Georgia,"Yu Mincho","Noto Serif CJK JP",serif';
const light = "#f8efd9",
  muted = "#c1c4b1",
  gold = "#eac777";
const seatColors = ["#84c8e5", "#ef9f85", "#a8d294", "#d6a6df"];
const seatBases = ["#203d4d", "#543432", "#2f4738", "#48394e"];
let measure: CanvasRenderingContext2D;
function widthOf(value: string, size: number, weight = 600) {
  measure ??= context2D(document.createElement("canvas"));
  measure.font = weight + " " + size + "px " + sans;
  return Math.ceil(measure.measureText(value).width);
}
export function line(
  c: CanvasRenderingContext2D,
  value: string | number,
  x: number,
  y: number,
  size: number,
  color = light,
  align: CanvasTextAlign = "left",
  font = sans,
  weight = 600,
  max?: number,
) {
  c.font = weight + " " + size + "px " + font;
  c.fillStyle = color;
  c.textAlign = align;
  c.textBaseline = "middle";
  c.fillText(String(value), x, y, max);
}
function gradient(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  a: string,
  b: string,
) {
  const g = c.createLinearGradient(x, y, x + w, y + h);
  g.addColorStop(0, a);
  g.addColorStop(1, b);
  return g;
}
function lineAcross(c: CanvasRenderingContext2D, x: number, y: number, w: number, color: string) {
  c.fillStyle = color;
  c.fillRect(x, y, w, 1);
}
export function button(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  caption: string,
  primary = false,
  fontSize = 15,
) {
  // A darker lip below and a bright bevel above make the buttons read as pressable.
  box(c, x, y + 2, w, h, 6, primary ? "#7a5520" : "#0c1513");
  const fill = primary
    ? gradient(c, x, y, 0, h, "#ffe7a8", "#c8963f")
    : gradient(c, x, y, 0, h, "#3a4d49", "#1d2d2a");
  box(c, x, y, w, h, 6, fill, primary ? "#fff0c0" : "#8a8e72", 1.2);
  c.save();
  c.beginPath();
  c.roundRect(x + 1.5, y + 1.5, w - 3, h * 0.46, [5, 5, 2, 2]);
  c.fillStyle = primary ? "rgba(255,255,240,.32)" : "rgba(255,255,255,.07)";
  c.fill();
  c.restore();
  line(
    c,
    caption,
    x + w / 2,
    y + h / 2,
    Math.min(fontSize, h * 0.46),
    primary ? "#302719" : light,
    "center",
    sans,
    700,
    w - 8,
  );
}
export type StatIcon = "worker" | "coin" | "star" | "cards";
export function statIcon(
  c: CanvasRenderingContext2D,
  kind: StatIcon,
  x: number,
  y: number,
  size: number,
) {
  c.save();
  c.translate(x, y);
  const r = size / 2;
  if (kind === "coin") {
    const g = c.createLinearGradient(-r, -r, r, r);
    g.addColorStop(0, "#fff0a8");
    g.addColorStop(0.5, "#eab84c");
    g.addColorStop(1, "#a06a1d");
    c.beginPath();
    c.arc(0, 0, r, 0, Math.PI * 2);
    c.fillStyle = g;
    c.fill();
    c.beginPath();
    c.arc(0, 0, r * 0.62, 0, Math.PI * 2);
    c.strokeStyle = "rgba(120,72,18,.8)";
    c.lineWidth = Math.max(1, size * 0.09);
    c.stroke();
  } else if (kind === "star") {
    c.beginPath();
    for (let i = 0; i < 10; i++) {
      const k = i % 2 ? r * 0.45 : r,
        a = -Math.PI / 2 + (i * Math.PI) / 5;
      c.lineTo(Math.cos(a) * k, Math.sin(a) * k + r * 0.06);
    }
    c.closePath();
    const g = c.createLinearGradient(0, -r, 0, r);
    g.addColorStop(0, "#fff3b0");
    g.addColorStop(1, "#e59a26");
    c.fillStyle = g;
    c.fill();
  } else if (kind === "cards") {
    for (const [dx, rot, fill] of [
      [-r * 0.25, -0.22, "#c9b48a"],
      [r * 0.2, 0.14, "#f6eedb"],
    ] as const) {
      c.save();
      c.translate(dx, 0);
      c.rotate(rot);
      box(c, -r * 0.55, -r * 0.8, r * 1.1, r * 1.6, r * 0.18, fill, "#6d5a3c", 1);
      c.restore();
    }
  } else {
    c.beginPath();
    c.arc(0, -r * 0.52, r * 0.34, 0, Math.PI * 2);
    c.moveTo(-r * 0.85, r);
    c.quadraticCurveTo(-r * 0.75, -r * 0.1, 0, -r * 0.12);
    c.quadraticCurveTo(r * 0.75, -r * 0.1, r * 0.85, r);
    c.closePath();
    c.fillStyle = "#d9e2d2";
    c.fill();
  }
  c.restore();
}
function region(
  x: number,
  y: number,
  w: number,
  h: number,
  label: string,
  command: Command,
): ScreenHit {
  return { x, y, w, h, label, command };
}

export function hudLayout(w: number, h: number, s: PlayerView, ui: BoardModel) {
  const narrow = w < 630,
    short = h < 520;
  const pad = Math.round(Math.max(7, Math.min(26, w * 0.018)));
  const gap = short ? 4 : narrow ? 5 : 9;
  const cols = narrow && h > w ? 2 : 4;
  const inset = Math.max(pad, (w - 1510) / 2);
  const tileW = (w - inset * 2 - (cols - 1) * gap) / cols;
  const topBar = short ? 35 : narrow ? 45 : 59;
  const font = short ? 10 : narrow ? 11 : 12;
  const badgeH = font + 5;
  const rows = s.players.map((p) => {
    const lines: { name: string; width: number }[][] = [[]];
    let used = 0;
    for (const id of p.equipped) {
      const name = skills[id],
        width = widthOf(name, font) + 11;
      if (used && used + width > tileW - 17 - 25) {
        lines.push([]);
        used = 0;
      }
      lines.at(-1)!.push({ name, width });
      used += width + 4;
    }
    return lines;
  });
  const namesY = short ? 10 : 14,
    statsY = short ? 27 : 36;
  const badgeY = short ? 36 : 49;
  const tileH = badgeY + badgeH * Math.max(...rows.map((r) => r.length)) + (short ? 3 : 8);
  const gridY = topBar + (short ? 3 : 6);
  const headerH = gridY + (tileH + gap) * (4 / cols) + 1;
  const buttonWidths = ui.buttons.map((b) =>
    Math.max(51, widthOf(b.label, narrow ? 13 : 15, 700) + (narrow ? 16 : 27)),
  );
  const total =
    buttonWidths.reduce((a, b) => a + b, 0) + Math.max(0, buttonWidths.length - 1) * gap;
  const twoRows = narrow && total + 115 > w - pad * 2;
  const footH = short ? (twoRows ? 57 : 40) : twoRows ? 77 : narrow ? 53 : 64;
  const available = Math.max(80, h - headerH - footH);
  const handPhase = ["market", "dealt", "strategy", "scout", "equip", "match"].includes(s.phase);
  const cardW = Math.min(
    narrow ? 97 : 165,
    Math.max(short ? 54 : 76, available * (short ? 0.26 : 0.235)),
    w * 0.215,
  );
  const handH = handPhase && s.players[0].count ? cardW * 1.389 : 0;
  const boardTop = headerH + (short ? 1 : 7);
  const boardBottom = Math.max(
    boardTop + 48,
    h - footH - handH * (s.phase === "match" ? 0.61 : 0.75),
  );
  return {
    w,
    h,
    narrow,
    short,
    pad,
    gap,
    inset,
    tileW,
    tileH,
    cols,
    rows,
    font,
    badgeH,
    namesY,
    statsY,
    badgeY,
    gridY,
    topBar,
    headerH,
    footH,
    buttonWidths,
    total,
    twoRows,
    handH,
    cardW,
    boardTop,
    boardBottom,
  };
}
export type HudLayout = ReturnType<typeof hudLayout>;
export function seatRect(m: HudLayout, i: number): Rect {
  return {
    x: m.inset + (i % m.cols) * (m.tileW + m.gap),
    y: m.gridY + Math.floor(i / m.cols) * (m.tileH + m.gap),
    w: m.tileW,
    h: m.tileH,
  };
}
export function header(
  c: CanvasRenderingContext2D,
  m: HudLayout,
  s: PlayerView,
  hits: ScreenHit[],
) {
  const { w, pad, topBar, tileW, tileH, narrow, short } = m;
  c.fillStyle = gradient(c, 0, 0, w, topBar, "#142e2e", "#142321");
  c.fillRect(0, 0, w, topBar);
  lineAcross(c, 0, topBar - 2, w, "#a88b50");
  const [number, phase] = phases[s.phase];
  const crest = narrow || short ? 0 : 43;
  if (crest) {
    const mid = topBar / 2;
    c.beginPath();
    c.arc(pad + 17, mid, 16, 0, Math.PI * 2);
    c.strokeStyle = "#b99b59";
    c.stroke();
    text(c, "♛", pad + 17, mid, 22, gold);
  }
  const left = pad + crest;
  line(
    c,
    "ROUND  " + String(s.round).padStart(2, "0") + " / " + s.rounds + "   ·   " + number,
    left,
    topBar * 0.28,
    short ? 9 : 10,
    gold,
    "left",
    serif,
    700,
  );
  line(c, phase, left, topBar * 0.69, short ? 15 : narrow ? 16 : 21, light, "left", serif);
  const turnW = Math.min(narrow ? 130 : 237, w * 0.33);
  const turnH = topBar * 0.67,
    tx = (w - turnW) / 2,
    ty = (topBar - turnH) / 2;
  box(c, tx, ty, turnW, turnH, turnH / 2, s.active === 0 ? "#3f4c37" : "#30423e", "#bd9e59", 1.4);
  line(
    c,
    (hasTurn(s) ? "◆  " : "") + turnName(s),
    w / 2,
    topBar / 2,
    narrow || short ? 13 : 19,
    "#fddf91",
    "center",
    sans,
    700,
    turnW - 10,
  );
  const mw = narrow || short ? 69 : 116,
    mx = w - pad - mw;
  button(c, mx, ty, mw, turnH, narrow || short ? "メニュー" : "☰  卓メニュー");
  hits.push(region(mx, ty, mw, turnH, "卓メニュー", { ui: "menu", page: "menu" }));
  s.players.forEach((p, i) => {
    const { x, y } = seatRect(m, i);
    const info = seatInfo(s, i),
      active = hasTurn(s) && i === s.active;
    box(
      c,
      x + 1,
      y + 1,
      tileW - 2,
      tileH - 2,
      6,
      gradient(c, x, y, tileW, tileH, seatBases[i], "#1c2b2a"),
      active ? gold : "#777963",
      active ? 2.6 : 1,
    );
    box(c, x + 4, y + 6, 3, tileH - 12, 1.5, active ? gold : seatColors[i]);
    const px = x + (short ? 10 : 13),
      labelX = px + (tileW < 115 ? 0 : 24);
    if (labelX !== px)
      line(c, "P" + (i + 1), px, y + m.namesY, 10, seatColors[i], "left", serif, 700);
    line(c, p.name, labelX, y + m.namesY, short ? 12 : narrow ? 14 : 17, light);
    const scores = s.players.map((_, j) => score(s, j));
    if (scores[i] > 0 && scores[i] === Math.max(...scores)) {
      const nx = labelX + widthOf(p.name, short ? 12 : narrow ? 14 : 17) + 6;
      text(c, "♛", nx + 7, y + m.namesY, short ? 12 : 15, gold);
    }
    if (info.state) {
      const sw = short ? 31 : 36;
      box(c, x + tileW - sw - 7, y + 4, sw, short ? 14 : 19, 4, active ? "#e2c57e" : "#39453e");
      line(
        c,
        info.state,
        x + tileW - sw / 2 - 7,
        y + (short ? 11 : 13.5),
        short ? 10 : 11,
        active ? "#28302b" : muted,
        "center",
      );
    }
    const showCards = ["match", "dealt", "equip", "scout", "settlement", "finished"].includes(
      s.phase,
    );
    const infoLine =
      (showCards ? "手札 " + info.count + "枚" : "駒 " + info.workers) +
      "   ·   " +
      info.gold +
      " G   ·   " +
      info.vp +
      " VP";
    // Icons carry the units, so each figure stays legible on the narrow phone tiles.
    const size = short ? 10 : narrow ? 11 : 13,
      icon = size + 3;
    let sx = px;
    const stats: [StatIcon, string, string][] = [
      [
        showCards ? "cards" : "worker",
        String(showCards ? info.count : info.workers),
        showCards ? "枚" : "",
      ],
      ["coin", String(info.gold), "G"],
      ["star", String(info.vp), "VP"],
    ];
    for (const [kind, value, unit] of stats) {
      if (sx > x + tileW - 30) break;
      statIcon(c, kind, sx + icon / 2, y + m.statsY, icon);
      sx += icon + 4;
      line(c, value, sx, y + m.statsY, size + 1, "#f4f0de", "left", sans, 700);
      sx += widthOf(value, size + 1, 700) + 2;
      if (unit) {
        line(c, unit, sx, y + m.statsY + 1, size - 2, "#b9bea9", "left", sans, 600);
        sx += widthOf(unit, size - 2) + 2;
      }
      sx += narrow ? 9 : 16;
    }
    let bx = px + 25,
      by = y + m.badgeY;
    line(c, "装備", px, by + m.badgeH / 2, m.font - 1, muted);
    if (!p.equipped.length) line(c, "なし", bx, by + m.badgeH / 2, m.font, muted);
    m.rows[i].forEach((row) => {
      bx = px + 25;
      for (const badge of row) {
        box(c, bx, by, badge.width, m.badgeH - 1, 3, "#e5ca8c");
        line(c, badge.name, bx + badge.width / 2, by + m.badgeH / 2, m.font, "#38301e", "center");
        bx += badge.width + 4;
      }
      by += m.badgeH;
    });
    hits.push(
      region(
        x,
        y,
        tileW,
        tileH,
        p.name +
          "の情報、" +
          (info.state ? info.state + "、" : "") +
          infoLine +
          "、有効技能 " +
          (info.equipped.join("、") || "なし"),
        { ui: "menu", page: `seat${i}` },
      ),
    );
  });
}
function hint(s: PlayerView, ui: BoardModel): string {
  if (s.phase === "finished") return "最終得点  ·  配置VP ＋ 同盟VP";
  if (s.phase === "settlement") return "順位賞金と連敗ボーナス";
  if (s.active !== 0) return s.players[s.active].name + " が考えています";
  if (ui.choice)
    return ui.choice.skill === "Q"
      ? "Qボンバー  ·  全員が捨てるランクを手札から選択"
      : (ui.choice.skill === "7" ? "7渡し  ·  渡す" : "10捨て  ·  捨てる") +
          "手札を" +
          ui.choice.need +
          "枚選択（" +
          ui.choice.chosen.length +
          "/" +
          ui.choice.need +
          "）";
  if (ui.buying)
    return (
      (ui.buying.startsWith("joker") ? "ジョーカー" : ui.buying) +
      " を確保  ·  山へ戻す手札を1枚選択"
    );
  if (s.phase === "match") {
    if (ui.selected.length) {
      const names = [...new Set(ui.selected.flatMap((id) => ui.effects.get(id) ?? []))];
      const legal = ui.buttons.some((b) => "type" in b.command && b.command.type === "play");
      const shown = ui.selected.map((id) => (id.startsWith("joker") ? "JK" : id)).join("  ");
      if (legal && wouldFoul(s, ui.selected)) return shown + "　⚠ 上がると反則で最下位";
      return legal
        ? shown + (names.length ? "   ✦ " + names.join("・") : "")
        : shown + "　組み合わせを選択";
    }
    return ui.options.some((a) => a.type === "play")
      ? ui.effects.size
        ? "✦ 光る札は効果を発動できます"
        : "場に出す手札を選択"
      : "出せる札がありません";
  }
  return {
    market: "欲しいカードのマスを選択",
    strategy: "ワーカーを置くマスを選択",
    dealt: "配られた手札を確認",
    scout: "交換する手札を1枚選択",
    equip: "この試合の技能を選択",
    contract: "主契約する派閥を選択",
    final: "最後の賞金で得点マスを選択",
  }[s.phase];
}
export function footer(
  c: CanvasRenderingContext2D,
  m: HudLayout,
  s: PlayerView,
  ui: BoardModel,
  hits: ScreenHit[],
) {
  const { w, h, footH, pad, gap, short, narrow } = m;
  c.fillStyle = gradient(c, 0, 0, w, footH, "#162c2b", "#202b24");
  c.fillRect(0, 0, w, footH);
  lineAcross(c, 0, 1, w, "#b69b61");
  const label = hint(s, ui);
  const textW = m.twoRows ? w - 2 * pad : w - 2 * pad - m.total - (m.total ? gap * 2 : 0);
  const cy = m.twoRows ? (short ? 12 : 17) : footH / 2;
  if (!short && !narrow) {
    line(
      c,
      s.phase === "match" ? "YOUR HAND   /   " + s.players[0].count : "PLACEMENT TYCOON",
      pad,
      cy - 12,
      10,
      gold,
      "left",
      serif,
    );
    line(c, label, pad, cy + 8, 15, light, "left", sans, 600, textW);
  } else line(c, label, pad, cy, short ? 12 : 13, light, "left", sans, 600, textW);
  let x = w - pad - m.total;
  const bh = short ? 29 : 36,
    y = m.twoRows ? footH - bh - (short ? 3 : 7) : (footH - bh) / 2;
  ui.buttons.forEach((b, i) => {
    const bw = m.buttonWidths[i];
    button(c, x, y, bw, bh, b.label, b.primary);
    hits.push(region(x, y + h - footH, bw, bh, b.label, b.command));
    x += bw + gap;
  });
}
const help = [
  "4人で" +
    defaultSetup.rounds +
    "ラウンド遊び、最終VPが最も高い人が優勝します。同点は共同優勝です。",
  defaultSetup.hand === 13
    ? "9枚が配られた後、ドラフトで山に残る札を確保できます。左の3から右の2へ強くなります。1枚ごとにワーカー1人と表示額のGを使い、手札の1枚を山へ戻します。"
    : "7枚が配られた後、ドラフトで山に残る札を確保できます。左の3から右の2へ強くなります。1枚ごとにワーカー1人と表示額のGを使い、手札の1枚を山へ戻します。",
  defaultSetup.hand +
    "枚まで補充した後、残った駒を銀行、投資、技能、派閥" +
    (defaultSetup.generalVP ? "、一般VP" : "") +
    "に配置します。",
  "VPは派閥の影響力から得ます。各派閥で影響力2と4に届くたびに +1 VP。影響力4以上で首位の人は同盟を持ち、保持中は +2 VP。中盤以降の試合カードは、1位（終盤は2位も）にVPを出します。",
  "毎ラウンド、共有ルールが0〜2個抽選で無料になります（ラウンドの初めに大きく表示し、売り場の★の行にも表示）。ほかのルールは戦略配置で追加購入でき、買った人が試合の親になります。",
  "大富豪では同じ枚数・種類でより強い札を重ねます。Jを出すと場が流れるまで強弱が逆転します。ジョーカーはどの札の代わりにもなり、ペアや階段にも使えます。同じ数字の4枚出しはいつでも革命です。パスすると場が流れるまで待機します。",
  "最強の札（2、革命中は3）やジョーカーを含む出し方で上がると反則上がりで、その試合は最下位になります。",
  "光る手札は効果を使える組み合わせに含まれます。個人技能は対応する数字の組だけで発動します。7渡し・10捨ては手放す札を、Qボンバーは全員に捨てさせるランクを手札から選びます。",
  "装備中の技能は上の4席に表示されます。席を押すと、所有技能や確保札も確認できます。",
  "CPUの強さはタイトルで選べます。「強い」CPUは、見えない札を何通りも配り直して先を読んで出します。",
  "約3割のラウンドでは試合イベント（革命スタート、カード献上、下剋上、ジャックポット、カード回し、ラッキースート、スペ3の夜、親は最下位から）が起き、ラウンドの初めに表示されます。",
  "試合の賞金はラウンドごとの試合カードで決まり、次回へ持ち越します。共有ルールを買った人は試合の親として最初に出し、革命派の影響力を得ます。",
  "VPは配置と同盟で獲得します。最終ラウンドの得点マスは、最後の試合の後に順位順で開きます。",
];
function pageCopy(page: Page, s: PlayerView): [string, string[]] {
  if (page === "help") return ["遊び方", help];
  if (page === "log")
    return ["行動履歴", s.log.length ? [...s.log].reverse() : ["まだ行動はありません。"]];
  if (page.startsWith("seat")) {
    const i = Number(page.slice(4)),
      p = s.players[i];
    return [
      p.name + " の情報",
      [
        "所持金　" + p.gold + " G　　　手札　" + p.count + " 枚",
        "ワーカー　" +
          p.workers +
          " / " +
          p.totalWorkers +
          " 人" +
          (p.upgrade ? "（次回増員）" : ""),
        "得点　" + score(s, i) + " VP　（配置 " + p.vp + " ＋ 同盟 " + (score(s, i) - p.vp) + "）",
        "有効技能　" + (p.equipped.map((k) => skills[k]).join("・") || "なし"),
        "所有技能　" + (p.skills.map((k) => skills[k]).join("・") || "なし"),
        "確保札　" + (p.reserved.map((card) => card.id).join("　") || "なし"),
        "主契約　" + (p.contract === null ? "なし" : factions[p.contract]),
        "投資 " + p.investments + " 件　　　" + p.streak + " 連敗",
      ],
    ];
  }
  return [
    "派閥・共有ルール",
    [
      "配置順　" + s.order.map((id) => s.players[id].name).join(" → "),
      "CPUの強さ　" +
        (s.difficulty === "strong"
          ? "強い（見えない札を推測して先を読む）"
          : "ふつう（手順どおりに出す）"),
      "共有ルール　" +
        (s.rules.map((k) => rules[k] + (s.drawn.includes(k) ? "（抽選）" : "")).join("・") ||
          "基本ルール"),
      "試合イベント　" + (eventLine(s) || "なし"),
      ...(s.pool.some(Boolean)
        ? ["未配布札　" + s.pool.map((c) => c?.id ?? "非公開").join("・")]
        : []),
      ...factions.map(
        (f, i) =>
          f +
          "　" +
          s.players.map((p, j) => "P" + (j + 1) + " " + p.influence[i]).join(" / ") +
          "　同盟 " +
          (s.allies[i] === null ? "なし" : s.players[s.allies[i]].name) +
          "　" +
          (s.shared[i]
            ? "共有有効"
            : s.players.reduce((n, p) => n + p.influence[i], 0) >= 6
              ? "次回解禁"
              : "未解禁"),
      ),
    ],
  ];
}
// Closing punctuation stays at the end of the line before, as Japanese typesetting expects.
const noLineStart = "、。，．・：；？！）」』】〕ー";
function wrap(value: string, width: number, size: number) {
  const result = [];
  let buf = "";
  for (const ch of value) {
    if (buf && !noLineStart.includes(ch) && widthOf(buf + ch, size) > width) {
      result.push(buf);
      buf = ch;
    } else buf += ch;
  }
  if (buf) result.push(buf);
  return result;
}
// The banner that opens each round, before its card draft: the shared rules the draw turned
// on, large, between the round number and what the round's match pays.
export function roundBanner(c: CanvasRenderingContext2D, w: number, h: number, s: PlayerView) {
  const mid = w / 2;
  const band = c.createLinearGradient(0, 0, 0, h);
  band.addColorStop(0, "rgba(16,38,40,.96)");
  band.addColorStop(0.5, "rgba(30,62,56,.97)");
  band.addColorStop(1, "rgba(16,38,40,.96)");
  c.fillStyle = band;
  c.fillRect(0, 6, w, h - 12);
  // A warm glow behind the rule names.
  const glow = c.createRadialGradient(mid, h * 0.52, 0, mid, h * 0.52, Math.max(w * 0.42, h));
  glow.addColorStop(0, "rgba(255,214,120,.28)");
  glow.addColorStop(1, "rgba(255,214,120,0)");
  c.fillStyle = glow;
  c.fillRect(0, 6, w, h - 12);
  for (const [y, size] of [
    [6, 3],
    [h - 9, 3],
    [13, 1],
    [h - 14, 1],
  ] as const) {
    c.fillStyle = size > 1 ? "#e3c27a" : "rgba(227,194,122,.55)";
    c.fillRect(0, y, w, size);
  }
  const names = s.drawn.map((r) => rules[r]);
  // A match event takes a line of its own below the rule names, which move up to make room.
  const event = eventLine(s),
    at = event ? 0.42 : 0.5;
  line(
    c,
    "ROUND " + String(s.round).padStart(2, "0") + " / " + s.rounds + "　·　今回のルール",
    mid,
    h * (event ? 0.16 : 0.2),
    h * 0.085,
    gold,
    "center",
    serif,
    600,
    w * 0.9,
  );
  const text = names.length ? names.join(" ・ ") : "基本ルール";
  // The names fill most of the width at most, so two rules still fit on a phone.
  const size = Math.min(h * (event ? 0.24 : 0.3), (w * 0.8) / Math.max(4, text.length * 0.9));
  c.save();
  c.font = "900 " + size + "px " + serif;
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.lineJoin = "round";
  c.lineWidth = size * 0.12;
  c.strokeStyle = "#2a1604";
  c.shadowColor = "rgba(0,0,0,.5)";
  c.shadowBlur = size * 0.3;
  c.strokeText(text, mid, h * at, w * 0.92);
  c.shadowBlur = 0;
  const fill = c.createLinearGradient(0, h * at - size / 2, 0, h * at + size / 2);
  fill.addColorStop(0, names.length ? "#fff3c6" : "#f4f0e2");
  fill.addColorStop(0.55, names.length ? "#efc566" : "#d9d3c0");
  fill.addColorStop(1, names.length ? "#c08a35" : "#a9a390");
  c.fillStyle = fill;
  c.fillText(text, mid, h * at, w * 0.92);
  c.restore();
  if (event) {
    // The event sits on a red plate, its name first.
    const plate = Math.min(w * 0.9, Math.max(w * 0.5, h * 0.065 * event.length * 1.05));
    c.fillStyle = "rgba(122,28,22,.88)";
    c.fillRect(mid - plate / 2, h * 0.62, plate, h * 0.12);
    c.fillStyle = "#e3c27a";
    c.fillRect(mid - plate / 2, h * 0.62, plate, 1.5);
    c.fillRect(mid - plate / 2, h * 0.74 - 1.5, plate, 1.5);
    line(
      c,
      "EVENT　" + event,
      mid,
      h * 0.68,
      h * 0.065,
      "#ffe7b0",
      "center",
      sans,
      800,
      plate - 12,
    );
  }
  line(
    c,
    contestLine(s, w < 600),
    mid,
    h * (event ? 0.85 : 0.8),
    h * 0.075,
    light,
    "center",
    sans,
    700,
    w * 0.9,
  );
  return (
    "第" +
    s.round +
    "ラウンド 今回のルール　" +
    (names.length ? names.join("・") : "基本ルール") +
    (event ? "　試合イベント　" + event : "") +
    "　" +
    contestLine(s)
  );
}
export function modal(
  c: CanvasRenderingContext2D,
  m: HudLayout,
  s: PlayerView,
  ui: BoardModel,
  hits: ScreenHit[],
  rect: Rect,
) {
  const { w, h, x, y } = rect,
    pad = m.short ? 14 : 20,
    font = m.short ? 13 : 15;
  const menu = ui.page === "menu";
  const [title, copy] = ui.page && !menu ? pageCopy(ui.page, s) : ["卓メニュー", []];
  box(c, 1, 1, w - 2, h - 2, 10, gradient(c, 0, 0, w, h, "#213d39", "#172926"), "#d8b671", 2);
  box(c, 6, 6, w - 12, h - 12, 7, null, "#74816a", 1);
  line(c, title, pad, pad + 13, m.short ? 19 : 23, gold, "left", serif);
  const close = (
    cx: number,
    cy: number,
    cw: number,
    ch: number,
    label: string,
    cmd: Command,
    primary = false,
  ) => {
    button(c, cx, cy, cw, ch, label, primary);
    hits.push(region(x + cx, y + cy, cw, ch, label, cmd));
  };
  close(w - pad - 67, pad - 1, 67, 29, "閉じる", { ui: "close" });
  const top = pad + 43,
    bottom = h - pad - 36;
  lineAcross(c, pad, top - 6, w - 2 * pad, "#7c805f");
  if (menu) {
    const items: [string, Command][] = [
      ["遊び方", { ui: "menu", page: "help" }],
      ["派閥・共有ルール", { ui: "menu", page: "factions" }],
      ["行動履歴", { ui: "menu", page: "log" }],
      ["CPU早送り " + (ui.fast ? "ON" : "OFF"), { ui: "fast" }],
      ["自動パス " + (ui.autoPass ? "ON" : "OFF"), { ui: "autoPass" }],
      ["スキル自動装備 " + (ui.autoEquip ? "ON" : "OFF"), { ui: "autoEquip" }],
      [ui.flat ? "斜め視点へ" : "真上から見る", { ui: "flat" }],
      [ui.zoom ? "全景に戻す" : "盤面を拡大", { ui: "zoom" }],
      ["効果音 " + (ui.sound ? "ON" : "OFF"), { ui: "sound" }],
      ["タイトルへ戻る", { ui: "title" }],
    ];
    const gap = 8,
      rows = Math.ceil(items.length / 2),
      cw = (w - pad * 2 - gap) / 2,
      ch = Math.min(49, (h - top - pad - 16) / rows - gap * 0.75);
    items.forEach(([label, cmd], i) =>
      close(pad + (i % 2) * (cw + gap), top + Math.floor(i / 2) * (ch + gap), cw, ch, label, cmd),
    );
    return title;
  }
  const lh = font * 1.65,
    per = Math.max(1, Math.floor((bottom - top - 8) / lh));
  // A page breaks between paragraphs, unless one paragraph alone is longer than a page.
  const sheets: string[][] = [[]];
  for (const paragraph of copy) {
    const rows = wrap(paragraph, w - pad * 2, font);
    let sheet = sheets[sheets.length - 1];
    if (sheet.length && sheet.length + Math.min(rows.length, per) > per) sheets.push((sheet = []));
    for (const row of rows) {
      if (sheet.length === per) sheets.push((sheet = []));
      sheet.push(row);
    }
  }
  const pages = sheets.length,
    page = Math.min(ui.index, pages - 1);
  const shown = sheets[page];
  shown.forEach((value, i) =>
    line(c, value, pad, top + 12 + i * lh, font, light, "left", sans, 500),
  );
  close(pad, h - pad - 29, 66, 29, "メニュー", { ui: "menu", page: "menu" });
  if (pages > 1) {
    const right = w - pad;
    line(c, page + 1 + " / " + pages, right - 95, h - pad - 14, 13, muted, "center");
    if (page > 0)
      close(right - 179, h - pad - 29, 58, 29, "前へ", { ui: "index", index: page - 1 });
    if (page + 1 < pages)
      close(right - 63, h - pad - 29, 63, 29, "次へ", { ui: "index", index: page + 1 });
  }
  return [title, ...shown].join("　");
}
export function phaseBanner(c: CanvasRenderingContext2D, w: number, h: number, s: PlayerView) {
  const [number, name, english] = phases[s.phase];
  const cut = Math.min(27, w * 0.055);
  c.beginPath();
  c.moveTo(cut, 3);
  c.lineTo(w - cut, 3);
  c.lineTo(w - 2, h / 2);
  c.lineTo(w - cut, h - 3);
  c.lineTo(cut, h - 3);
  c.lineTo(2, h / 2);
  c.closePath();
  c.fillStyle = gradient(c, 0, 0, w, h, "#162f35", "#24413a");
  c.fill();
  c.lineWidth = 3;
  c.strokeStyle = "#debd77";
  c.stroke();
  lineAcross(c, cut + 11, 9, w - 2 * cut - 22, "#968453");
  lineAcross(c, cut + 11, h - 10, w - 2 * cut - 22, "#968453");
  line(
    c,
    "ROUND " + String(s.round).padStart(2, "0") + "   ·   PHASE " + number,
    w / 2,
    h * 0.24,
    h * 0.115,
    gold,
    "center",
    serif,
  );
  line(c, name, w / 2, h * 0.52, h * 0.31, light, "center", serif, 700, w - 2 * cut - 16);
  // A new round opens on the market, announcing the contest its match plays for.
  if (s.phase === "market")
    line(
      c,
      contestLine(s, true) +
        (s.drawn.length ? "　＋ " + ruleLine(s) : "") +
        (s.event ? "　＋ " + eventName(s) : ""),
      w / 2,
      h * 0.79,
      h * 0.13,
      gold,
      "center",
      sans,
      700,
      w - 2 * cut - 16,
    );
  else line(c, english.toUpperCase(), w / 2, h * 0.78, h * 0.11, gold, "center", serif, 600);
}
