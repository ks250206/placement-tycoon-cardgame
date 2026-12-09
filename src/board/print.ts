import type { Card } from "../model.ts";

export function context2D(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const context = canvas.getContext("2d");
  if (!context) throw Error("印刷面を作成できません");
  return context;
}
// Printed surfaces share a coordinate system with the wooden pieces placed on them.
export const inks = ["#215586", "#8b3034", "#276242", "#663b78"];
export const lacquers = ["#307cc4", "#c3443d", "#36975a", "#9751b1"];
export const gold = "#d5aa5d";
export function surface(
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D, width: number, height: number) => void,
) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(w);
  canvas.height = Math.ceil(h);
  const ctx = context2D(canvas);
  draw(ctx, w, h);
  return canvas;
}
export function seedRandom(seed: number) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}
export function box(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill?: string | CanvasGradient | null,
  stroke?: string | CanvasGradient | null,
  line = 2,
) {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  if (fill) {
    c.fillStyle = fill;
    c.fill();
  }
  if (stroke) {
    c.strokeStyle = stroke;
    c.lineWidth = line;
    c.stroke();
  }
}
export function text(
  c: CanvasRenderingContext2D,
  value: string | number,
  x: number,
  y: number,
  size: number,
  color: string | CanvasGradient,
  font = 'Cinzel, Georgia, "Yu Mincho", "Noto Serif CJK JP", serif',
  weight = "bold",
  maxWidth?: number,
) {
  c.font = weight + " " + size + "px " + font;
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.fillStyle = color;
  c.fillText(String(value), x, y, maxWidth);
}
function engraving(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  flipX: number,
  flipY: number,
  color: string,
) {
  c.save();
  c.translate(x, y);
  c.scale(flipX * scale, flipY * scale);
  c.strokeStyle = color;
  c.fillStyle = color;
  c.lineWidth = 1.8;
  c.beginPath();
  c.moveTo(0, 52);
  c.bezierCurveTo(0, 27, 5, 15, 22, 15);
  c.bezierCurveTo(34, 15, 27, 32, 20, 24);
  c.bezierCurveTo(15, 17, 22, 7, 47, 4);
  c.stroke();
  c.beginPath();
  c.moveTo(3, 4);
  c.quadraticCurveTo(16, 5, 15, 15);
  c.quadraticCurveTo(5, 15, 3, 4);
  c.fill();
  for (let i = 0; i < 4; i++) {
    c.beginPath();
    c.ellipse(34 + i * 5, 6 - i, 4, 1.6, -0.45, 0, 2 * Math.PI);
    c.fill();
  }
  c.restore();
}
export function frame(c: CanvasRenderingContext2D, w: number, h: number, color = gold) {
  for (const inset of [7, 12])
    box(c, inset, inset, w - 2 * inset, h - 2 * inset, 10, null, color, inset === 7 ? 3 : 1.3);
  for (const [x, y, fx, fy] of [
    [16, 16, 1, 1],
    [w - 16, 16, -1, 1],
    [16, h - 16, 1, -1],
    [w - 16, h - 16, -1, -1],
  ])
    engraving(c, x, y, 0.8, fx, fy, color);
}
function grain(c: CanvasRenderingContext2D, w: number, h: number, amount: number) {
  const random = seedRandom(210);
  for (let i = 0; i < amount; i++) {
    c.fillStyle = i % 2 ? "rgba(69,41,18,.08)" : "rgba(255,246,208,.13)";
    c.fillRect(random() * w, random() * h, random() * 2 + 1, 1);
  }
}
export function paper(c: CanvasRenderingContext2D, w: number, h: number) {
  const g = c.createRadialGradient(w * 0.42, h * 0.35, 10, w * 0.48, h * 0.48, w * 0.68);
  g.addColorStop(0, "#fff1cf");
  g.addColorStop(0.66, "#e8d1a3");
  g.addColorStop(1, "#ba9468");
  c.fillStyle = g;
  c.fillRect(0, 0, w, h);
  grain(c, w, h, (w * h) / 36);
  frame(c, w, h, "#936f40");
}
export function plaque(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  label: string,
  size = 26,
  color = "#24333c",
) {
  box(c, x - w / 2 + 2, y + 4, w, h, 7, "#927342");
  box(c, x - w / 2, y, w, h, 7, color, "#c39651", 3);
  box(c, x - w / 2 + 5, y + 5, w - 10, h - 10, 4, null, "#af925a", 1);
  text(c, "◆", x - w / 2 + 17, y + h / 2, 10, "#d4b573");
  text(c, "◆", x + w / 2 - 17, y + h / 2, 10, "#d4b573");
  text(c, label, x, y + h * 0.53, size, "#fff0c9");
}
export function shadow(c: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number) {
  c.save();
  c.translate(x, y);
  c.scale(rx, ry);
  const g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
  g.addColorStop(0, "rgba(30,16,7,.62)");
  g.addColorStop(0.48, "rgba(49,25,10,.26)");
  g.addColorStop(1, "rgba(47,24,9,0)");
  c.fillStyle = g;
  c.fillRect(-1, -1, 2, 2);
  c.restore();
}
// Vector suit marks keep every card identical, whichever fonts the device has.
export function suitPath(
  c: CanvasRenderingContext2D,
  suit: string,
  x: number,
  y: number,
  size: number,
) {
  c.save();
  c.translate(x - size / 2, y - size / 2);
  c.scale(size, size);
  c.beginPath();
  if (suit === "♥") {
    c.moveTo(0.5, 0.95);
    c.bezierCurveTo(0.2, 0.72, 0.02, 0.52, 0.04, 0.3);
    c.bezierCurveTo(0.06, 0.1, 0.33, 0.0, 0.5, 0.2);
    c.bezierCurveTo(0.67, 0.0, 0.94, 0.1, 0.96, 0.3);
    c.bezierCurveTo(0.98, 0.52, 0.8, 0.72, 0.5, 0.95);
  } else if (suit === "♦") {
    c.moveTo(0.5, 0.02);
    c.quadraticCurveTo(0.68, 0.3, 0.9, 0.5);
    c.quadraticCurveTo(0.68, 0.7, 0.5, 0.98);
    c.quadraticCurveTo(0.32, 0.7, 0.1, 0.5);
    c.quadraticCurveTo(0.32, 0.3, 0.5, 0.02);
  } else if (suit === "♠") {
    c.moveTo(0.5, 0.02);
    c.bezierCurveTo(0.64, 0.24, 0.98, 0.38, 0.96, 0.6);
    c.bezierCurveTo(0.94, 0.8, 0.66, 0.84, 0.54, 0.68);
    c.quadraticCurveTo(0.57, 0.88, 0.72, 0.98);
    c.lineTo(0.28, 0.98);
    c.quadraticCurveTo(0.43, 0.88, 0.46, 0.68);
    c.bezierCurveTo(0.34, 0.84, 0.06, 0.8, 0.04, 0.6);
    c.bezierCurveTo(0.02, 0.38, 0.36, 0.24, 0.5, 0.02);
  } else if (suit === "♣") {
    for (const [cx, cy] of [
      [0.5, 0.27],
      [0.26, 0.56],
      [0.74, 0.56],
    ]) {
      c.moveTo(cx + 0.21, cy);
      c.arc(cx, cy, 0.21, 0, Math.PI * 2);
    }
    c.moveTo(0.42, 0.45);
    c.lineTo(0.58, 0.45);
    c.lineTo(0.58, 0.62);
    c.quadraticCurveTo(0.6, 0.88, 0.74, 0.98);
    c.lineTo(0.26, 0.98);
    c.quadraticCurveTo(0.4, 0.88, 0.42, 0.62);
    c.closePath();
  } else {
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? 0.2 : 0.5,
        a = -Math.PI / 2 + (i * Math.PI) / 5;
      c[i ? "lineTo" : "moveTo"](0.5 + Math.cos(a) * r, 0.53 + Math.sin(a) * r);
    }
    c.closePath();
  }
  c.restore();
}
export function pip(
  c: CanvasRenderingContext2D,
  suit: string,
  x: number,
  y: number,
  size: number,
  fill: string | CanvasGradient,
  shade = true,
) {
  if (shade) {
    c.save();
    c.shadowColor = "rgba(40,20,5,.28)";
    c.shadowBlur = size * 0.08;
    c.shadowOffsetY = size * 0.03;
    suitPath(c, suit, x, y, size);
    c.fillStyle = fill;
    c.fill();
    c.restore();
  }
  suitPath(c, suit, x, y, size);
  c.fillStyle = fill;
  c.fill();
}
export const display = 'Cinzel, Georgia, "Yu Mincho", "Noto Serif CJK JP", serif';
function inkFor(c: CanvasRenderingContext2D, red: boolean, y0: number, y1: number) {
  const g = c.createLinearGradient(0, y0, 0, y1);
  g.addColorStop(0, red ? "#cf3f34" : "#2f4a54");
  g.addColorStop(1, red ? "#8c211d" : "#14232a");
  return g;
}
function foil(c: CanvasRenderingContext2D, w: number, h: number, bright = false) {
  const g = c.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, bright ? "#fff0b0" : "#e9cf8a");
  g.addColorStop(0.3, bright ? "#f3c34d" : "#b88e45");
  g.addColorStop(0.55, bright ? "#fff4c4" : "#f1dc9d");
  g.addColorStop(0.8, bright ? "#d4932a" : "#a7792f");
  g.addColorStop(1, bright ? "#ffe08a" : "#d8b66b");
  return g;
}
// Card art is drawn on a 216 x 300 grid and printed at 1.5x, sharp on high-density screens.
export function cardFace(card: Card, effect = "") {
  const k = 1.5;
  return surface(216 * k, 300 * k, (c) => {
    c.scale(k, k);
    const w = 216,
      h = 300;
    const red = card.suit === "♥" || card.suit === "♦",
      joker = card.rank === "JK",
      court = ["J", "Q", "K"].includes(card.rank),
      royal = ["A", "2"].includes(card.rank) || joker;
    const ink = inkFor(c, red, 0, h);
    const flat = red ? "#a82c25" : "#1e333b";
    const g = c.createLinearGradient(0, 0, w * 0.6, h);
    g.addColorStop(0, effect ? "#fff6cf" : "#fffdf6");
    g.addColorStop(0.55, effect ? "#fff4d6" : "#fbf4e2");
    g.addColorStop(1, effect ? "#f2d888" : "#efe2c4");
    box(c, 0, 0, w, h, 12, g);
    const random = seedRandom(card.id.length * 977 + card.id.charCodeAt(0) * 31);
    c.save();
    c.beginPath();
    c.roundRect(0, 0, w, h, 12);
    c.clip();
    for (let i = 0; i < 900; i++) {
      c.fillStyle = i % 3 ? "rgba(120,90,40,.045)" : "rgba(255,255,255,.35)";
      c.fillRect(random() * w, random() * h, 1 + random() * 2, 1);
    }
    c.restore();
    box(
      c,
      1.5,
      1.5,
      w - 3,
      h - 3,
      11,
      null,
      effect ? foil(c, w, h, true) : "#7a6247",
      effect ? 4 : 2.2,
    );
    box(
      c,
      8,
      8,
      w - 16,
      h - 16,
      8,
      null,
      foil(c, w, h, Boolean(effect) || royal),
      royal || effect ? 2.4 : 1.4,
    );
    box(c, 12, 12, w - 24, h - 24, 6, null, red ? "rgba(168,44,37,.22)" : "rgba(30,51,59,.2)", 1);
    function corner() {
      if (joker) {
        c.save();
        c.font = "700 19px " + display;
        c.fillStyle = "#5b2a7c";
        c.textAlign = "center";
        c.textBaseline = "middle";
        "JOKER".split("").forEach((ch, i) => c.fillText(ch, 27, 30 + i * 20));
        c.restore();
        return;
      }
      text(c, card.rank, 29, 36, card.rank === "10" ? 33 : 40, flat, display, "700");
      pip(c, card.suit, 29, 70, 24, ink, false);
    }
    corner();
    c.save();
    c.translate(w, h);
    c.rotate(Math.PI);
    corner();
    c.restore();
    const cx = w / 2,
      cy = h / 2 - 4;
    if (joker) {
      const burst = c.createRadialGradient(cx, cy, 6, cx, cy, 86);
      burst.addColorStop(0, "rgba(255,226,140,.95)");
      burst.addColorStop(0.5, "rgba(214,160,255,.35)");
      burst.addColorStop(1, "rgba(214,160,255,0)");
      c.fillStyle = burst;
      c.fillRect(cx - 90, cy - 90, 180, 180);
      c.save();
      c.translate(cx, cy);
      for (let i = 0; i < 16; i++) {
        c.rotate(Math.PI / 8);
        c.fillStyle = i % 2 ? "rgba(122,62,160,.5)" : "rgba(214,160,60,.55)";
        c.beginPath();
        c.moveTo(0, -18);
        c.lineTo(5, -78);
        c.lineTo(-5, -78);
        c.fill();
      }
      c.restore();
      const star = c.createLinearGradient(0, cy - 50, 0, cy + 50);
      star.addColorStop(0, "#9d5bd0");
      star.addColorStop(1, "#4a1f6e");
      pip(c, "★", cx, cy, 104, star);
      c.lineWidth = 2;
      c.strokeStyle = "#f6d77c";
      suitPath(c, "★", cx, cy, 104);
      c.stroke();
      text(c, card.id.slice(5), cx, cy + 74, 22, "#5b2a7c", display, "700");
    } else if (court) {
      const r = 60;
      const halo = c.createRadialGradient(cx, cy, r * 0.4, cx, cy, r * 1.45);
      halo.addColorStop(0, "rgba(255,232,170,.75)");
      halo.addColorStop(1, "rgba(255,232,170,0)");
      c.fillStyle = halo;
      c.fillRect(cx - r * 1.5, cy - r * 1.5, r * 3, r * 3);
      const disc = c.createRadialGradient(cx - 14, cy - 18, 6, cx, cy, r);
      disc.addColorStop(0, red ? "#d9584a" : "#3e6470");
      disc.addColorStop(1, red ? "#7a1c18" : "#142730");
      c.beginPath();
      c.arc(cx, cy, r, 0, Math.PI * 2);
      c.fillStyle = disc;
      c.fill();
      c.lineWidth = 4;
      c.strokeStyle = foil(c, w, h, true);
      c.stroke();
      c.beginPath();
      c.arc(cx, cy, r - 7, 0, Math.PI * 2);
      c.lineWidth = 1.2;
      c.strokeStyle = "rgba(255,230,170,.7)";
      c.stroke();
      // A small crown sits above the letter.
      c.save();
      c.translate(cx, cy - 30);
      c.beginPath();
      c.moveTo(-16, 8);
      c.lineTo(-18, -8);
      c.lineTo(-8, 0);
      c.lineTo(0, -12);
      c.lineTo(8, 0);
      c.lineTo(18, -8);
      c.lineTo(16, 8);
      c.closePath();
      c.fillStyle = "#f4d27a";
      c.fill();
      c.restore();
      text(c, card.rank, cx + 1, cy + 11, 54, "rgba(20,10,0,.35)", display, "700");
      text(c, card.rank, cx, cy + 9, 54, "#fff1c8", display, "700");
      pip(c, card.suit, cx, cy + r + 22, 30, ink);
    } else {
      if (royal) {
        c.save();
        c.translate(cx, cy);
        for (let i = 0; i < 24; i++) {
          c.rotate(Math.PI / 12);
          c.fillStyle = "rgba(201,150,60,.2)";
          c.beginPath();
          c.moveTo(-2, -36);
          c.lineTo(0, -96);
          c.lineTo(2, -36);
          c.fill();
        }
        c.restore();
        c.beginPath();
        c.arc(cx, cy, 64, 0, Math.PI * 2);
        c.lineWidth = 1.6;
        c.strokeStyle = "rgba(184,142,69,.75)";
        c.stroke();
      } else {
        // Laurel sprays frame the pip on number cards.
        c.save();
        c.translate(cx, cy + 4);
        for (const side of [-1, 1]) {
          c.save();
          c.scale(side, 1);
          c.strokeStyle = "#c0a265";
          c.lineWidth = 1.6;
          c.beginPath();
          c.moveTo(8, 70);
          c.bezierCurveTo(58, 48, 68, 2, 46, -50);
          c.stroke();
          for (let i = 0; i < 7; i++) {
            const y = 50 - i * 14,
              x = 58 - (y - 4) ** 2 / 160;
            c.save();
            c.translate(x, y);
            c.rotate(-0.5 + i * 0.12);
            c.beginPath();
            c.moveTo(0, 0);
            c.quadraticCurveTo(1, -11, 8, -17);
            c.quadraticCurveTo(11, -5, 0, 0);
            c.fillStyle = i % 2 ? "#c8ab6c" : "#b39352";
            c.fill();
            c.restore();
          }
          c.restore();
        }
        c.restore();
      }
      pip(c, card.suit, cx, cy, royal ? 96 : 78, ink);
      if (royal)
        text(c, card.rank === "A" ? "ACE" : "DEUCE", cx, cy + 84, 13, "#8a6a35", display, "700");
    }
    if (effect) {
      const rw = Math.min(150, 40 + effect.length * 22);
      const ribbon = c.createLinearGradient(0, h - 64, 0, h - 34);
      ribbon.addColorStop(0, "#8b5f1c");
      ribbon.addColorStop(1, "#5d3c10");
      box(c, w / 2 - rw / 2, h - 66, rw, 30, 8, ribbon, "#f0c862", 1.8);
      text(c, "✦ " + effect, w / 2, h - 50.5, 17, "#fff2c6", sans, "800");
    }
  });
}
const sans = '"Noto Sans CJK JP", "Hiragino Kaku Gothic ProN", "Yu Gothic", sans-serif';
export function back() {
  const k = 1.5;
  return surface(160 * k, 218 * k, (c) => {
    c.scale(k, k);
    const w = 160,
      h = 218;
    box(c, 0, 0, w, h, 9, "#efe0ac");
    const field = c.createRadialGradient(w / 2, h * 0.45, 10, w / 2, h / 2, h * 0.7);
    field.addColorStop(0, "#284563");
    field.addColorStop(1, "#111d2e");
    box(c, 4, 4, w - 8, h - 8, 7, field);
    c.save();
    c.beginPath();
    c.rect(15, 15, w - 30, h - 30);
    c.clip();
    c.strokeStyle = "rgba(214,178,98,.28)";
    c.lineWidth = 0.8;
    for (let x = -240; x < 420; x += 11) {
      for (const sign of [-1, 1]) {
        c.beginPath();
        c.moveTo(x, 0);
        c.lineTo(x + h * sign, h);
        c.stroke();
      }
    }
    for (let x = 15; x < w; x += 22)
      for (let y = 15; y < h; y += 22) {
        c.fillStyle = "rgba(240,205,120,.35)";
        c.beginPath();
        c.arc(x + ((y / 22) % 2) * 11, y, 1.3, 0, Math.PI * 2);
        c.fill();
      }
    c.restore();
    frame(c, w, h, "#d8b66b");
    const medal = c.createRadialGradient(w / 2 - 8, h / 2 - 14, 4, w / 2, h / 2, 60);
    medal.addColorStop(0, "#21354f");
    medal.addColorStop(1, "#0c1626");
    c.beginPath();
    c.ellipse(w / 2, h / 2, 46, 64, 0, 0, 2 * Math.PI);
    c.fillStyle = medal;
    c.fill();
    c.strokeStyle = foil(c, w, h, true);
    c.lineWidth = 2.4;
    c.stroke();
    c.beginPath();
    c.ellipse(w / 2, h / 2, 40, 58, 0, 0, 2 * Math.PI);
    c.strokeStyle = "rgba(240,205,120,.55)";
    c.lineWidth = 0.9;
    c.stroke();
    text(c, "♛", w / 2, h / 2 - 27, 30, "#f0cf7d");
    pip(c, "♠", w / 2, h / 2 + 6, 38, foil(c, w, h, true));
    text(c, "TYCOON", w / 2, h / 2 + 41, 10, "#e8c878", display, "700");
  });
}
export function coinFace() {
  return surface(100, 100, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, 80, 90);
    g.addColorStop(0, "#ffdf80");
    g.addColorStop(0.45, "#eab956");
    g.addColorStop(1, "#b57c2f");
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    for (const r of [42, 37]) {
      c.beginPath();
      c.arc(50, 50, r, 0, 2 * Math.PI);
      c.lineWidth = 2.8;
      c.strokeStyle = "#9d6d2e";
      c.stroke();
    }
    text(c, "G", 50, 52, 48, "#966221");
    text(c, "G", 49, 50, 48, "#ffe4a0");
  });
}
export function wood() {
  return surface(1536, 1024, (c, w, h) => {
    const data = c.createImageData(w, h),
      random = seedRandom(7789),
      fibers = [];
    for (let i = 0; i < h + 128; i++) fibers.push(random());
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const plank = Math.floor(y / 147),
          seam = y % 147;
        const bend = y + 5 * Math.sin(x / 250 + plank * 2.3) + 3 * Math.sin(x / 98 + y / 95);
        const fine = fibers[Math.floor(bend + 50)] || 0;
        const rings = Math.sin(bend * 0.39 + 2.9 * Math.sin(x / 280) + 0.7 * Math.sin(x / 74));
        const gain =
          1 +
          (fine - 0.5) * 0.18 +
          rings * 0.043 +
          0.08 * Math.sin(y / 26 + plank * 2.2) +
          random() * 0.045 +
          (plank % 3) * 0.045 -
          (seam < 3 ? 0.42 : seam < 5 ? 0.13 : 0);
        const i = (y * w + x) * 4;
        data.data[i] = 91 * gain;
        data.data[i + 1] = 54 * gain;
        data.data[i + 2] = 33 * gain;
        data.data[i + 3] = 255;
      }
    c.putImageData(data, 0, 0);
  });
}
