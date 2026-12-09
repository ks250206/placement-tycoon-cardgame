import type { Difficulty } from "../model.ts";
import type { Rect, TitlePage } from "./types.ts";
import { cards } from "../market.ts";
import { defaultSetup } from "../game.ts";
import { button, line, sans, serif } from "./hud.ts";
import { frame, seedRandom, shadow, surface } from "./print.ts";

const rules = [
  [
    "カードを確保",
    "配られた" + defaultSetup.opening + "枚を見て、山に残る札を買います。",
    "手札1枚と入れ替え、後で" + defaultSetup.hand + "枚まで補充されます。",
  ],
  [
    "ワーカーを配置",
    "残った駒で資金や技能、派閥の影響力を獲得します。",
    "影響力が2と4に届くたびに勝利点が入ります。",
  ],
  [
    "大富豪で対局",
    "同じ種類・枚数で、より強い札を重ねます。",
    "順位で賞金と勝利点を得て、全" + defaultSetup.rounds + "ラウンドで競います。",
  ],
];
export const titleCards = [
  null,
  ...["♦K", "♥8", "♠A"].map((id) => cards.find((card) => card.id === id)!),
];
let cloth: HTMLCanvasElement | undefined;
type TitleButton = Rect & {
  label: string;
  command: { ui: "start" | "close" | "difficulty" } | { ui: "menu"; page: "help" };
};

export const difficultyNames: Record<Difficulty, string> = { normal: "ふつう", strong: "強い" };
export function titleLayout(w: number, h: number, page: TitlePage, difficulty: Difficulty) {
  const wide = w > h * 1.22;
  const width = wide ? 1000 : 370,
    height = wide ? 465 : 606;
  const sideMargin = wide ? Math.min(w * 0.1, 112) : 26;
  const scale = Math.min((w - sideMargin) / width, (h - 24) / height, 1.55);
  const x = (w - width * scale) / 2,
    y = (h - height * scale) / 2;
  const guide = page === "help";
  const left = wide ? (guide ? 110 : 18) : 37;
  const top = wide ? 371 : 470,
    bh = Math.max(56, 44 / scale);
  const buttons: TitleButton[] = [
    { x: left, y: top, w: wide ? 216 : 296, h: bh, label: "ゲーム開始", command: { ui: "start" } },
    {
      x: wide ? left + 230 : left,
      y: wide ? top : top + bh + 11,
      // On a phone the help shares its row with the CPU strength.
      w: wide ? 171 : guide ? 296 : 142,
      h: bh,
      label: guide ? "タイトルに戻る" : "遊び方",
      command: guide ? { ui: "close" } : { ui: "menu", page: "help" },
    },
    // The CPU strength is chosen before a game starts and kept for its whole length.
    ...(guide
      ? []
      : [
          {
            x: wide ? left + 415 : left + 154,
            y: wide ? top : top + bh + 11,
            w: wide ? 171 : 142,
            h: bh,
            label: "CPU：" + difficultyNames[difficulty],
            command: { ui: "difficulty" } as const,
          },
        ]),
  ];
  const hits = buttons.map((b) => ({
    ...b,
    x: x + b.x * scale,
    y: y + b.y * scale,
    w: b.w * scale,
    h: b.h * scale,
  }));
  const reading = guide
    ? ["遊び方", ...rules.flat()].join("　")
    : "Placement Tycoon。大富豪 × ワーカープレイスメント。1人とCPU3人で全" +
      defaultSetup.rounds +
      "ラウンド。CPUの強さは" +
      difficultyNames[difficulty] +
      "。";
  return {
    w,
    h,
    wide,
    guide,
    x,
    y,
    scale,
    buttons,
    hits,
    reading,
    fanX: wide ? 744 : 185,
    fanY: wide ? 228 : 113,
    cardWidth: wide ? 181 : 121,
  };
}

export function titleFace(c: CanvasRenderingContext2D, m: ReturnType<typeof titleLayout>) {
  const { w, h, wide, guide } = m;
  const glow = c.createRadialGradient(
    w * 0.57,
    h * 0.34,
    0,
    w * 0.53,
    h * 0.42,
    Math.max(w, h) * 0.7,
  );
  glow.addColorStop(0, "#315954");
  glow.addColorStop(0.52, "#1c3c38");
  glow.addColorStop(1, "#0a201e");
  c.fillStyle = glow;
  c.fillRect(0, 0, w, h);
  cloth ??= surface(64, 64, (p) => {
    const random = seedRandom(19);
    for (let i = 0; i < 800; i++) {
      p.fillStyle = i % 2 ? "#f3e6b50c" : "#051c182b";
      p.fillRect(random() * 64, random() * 64, 1 + random() * 2, 1);
    }
  });
  const grain = c.createPattern(cloth, "repeat");
  if (grain) {
    c.fillStyle = grain;
    c.fillRect(0, 0, w, h);
  }
  c.save();
  const inset = Math.min(w, h) * 0.016;
  c.translate(inset, inset);
  frame(c, w - 2 * inset, h - 2 * inset, "#b3965b");
  c.restore();
  c.save();
  c.translate(m.x, m.y);
  c.scale(m.scale, m.scale);
  if (guide) {
    const left = wide ? 110 : 18,
      top = wide ? 50 : 48;
    line(c, "遊び方", left, top, wide ? 43 : 36, "#f7eccf", "left", serif, 700);
    rules.forEach(([name, first, second], i) => {
      const y = top + (wide ? 61 : 83) + i * (wide ? 87 : 108);
      c.fillStyle = "#b99a5b";
      c.fillRect(left, y - 12, 3, 25);
      line(c, name, left + 14, y, 21, "#f2d08c", "left", serif, 700);
      line(
        c,
        first,
        left + 14,
        y + 29,
        wide ? 16 : 14,
        "#e4e4d1",
        "left",
        sans,
        500,
        wide ? 730 : 321,
      );
      line(
        c,
        second,
        left + 14,
        y + 51,
        wide ? 16 : 14,
        "#e4e4d1",
        "left",
        sans,
        500,
        wide ? 730 : 321,
      );
    });
  } else {
    shadow(c, m.fanX + 12, m.fanY + m.cardWidth * 0.5, m.cardWidth * 1.45, m.cardWidth * 0.44);
    const x = wide ? 18 : 185,
      align = wide ? "left" : "center";
    const size = wide ? 72 : 46;
    line(c, "Placement", x + (wide ? 4 : 0), wide ? 118 : 268, size, "#f6ecd5", align, serif, 700);
    const gilt = c.createLinearGradient(0, wide ? 150 : 300, 0, wide ? 240 : 352);
    gilt.addColorStop(0, "#fff1c4");
    gilt.addColorStop(0.5, "#e8c06a");
    gilt.addColorStop(1, "#b5863a");
    c.save();
    c.shadowColor = "rgba(0,0,0,.45)";
    c.shadowBlur = 18;
    c.shadowOffsetY = 4;
    line(c, "Tycoon", x, wide ? 196 : 327, wide ? 104 : 70, "#edcf91", align, serif, 900);
    c.restore();
    c.font = "900 " + (wide ? 104 : 70) + "px " + serif;
    c.textAlign = align;
    c.textBaseline = "middle";
    c.fillStyle = gilt;
    c.fillText("Tycoon", x, wide ? 196 : 327);
    line(
      c,
      "大富豪 × ワーカープレイスメント",
      x,
      wide ? 279 : 394,
      wide ? 21 : 17,
      "#efdfbb",
      align,
      serif,
      600,
    );
    line(
      c,
      "1人用  ·  CPU 3人  ·  全" + defaultSetup.rounds + "ラウンド",
      x,
      wide ? 320 : 428,
      wide ? 16 : 14,
      "#bfc9b6",
      align,
      sans,
      500,
    );
  }
  for (const b of m.buttons) button(c, b.x, b.y, b.w, b.h, b.label, b.command.ui === "start", 19);
  c.restore();
}
