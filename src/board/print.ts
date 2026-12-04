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
  stroke?: string | null,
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
  color: string,
  font = 'Georgia, "Yu Mincho", serif',
  weight = "bold",
) {
  c.font = weight + " " + size + "px " + font;
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.fillStyle = color;
  c.fillText(String(value), x, y);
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
export function cardFace(card: Card, effect = "") {
  return surface(216, 300, (c, w, h) => {
    const isRed = card.suit === "♥" || card.suit === "♦";
    const ink = isRed ? "#923d38" : "#243c42";
    const trim = effect ? "#c18b24" : "#b8a67d";
    const g = c.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, effect ? "#fff2b5" : "#fff9e8");
    g.addColorStop(0.5, "#fffaf0");
    g.addColorStop(1, effect ? "#edca70" : "#e2d4b5");
    box(c, 0, 0, w, h, 10, g, effect ? "#ffd569" : "#826d50", 4);
    box(c, 6, 6, w - 12, h - 12, 7, null, trim, effect ? 4 : 1.8);
    const suit = card.suit,
      joker = card.rank === "JK";
    function corner() {
      text(c, card.rank, 29, 33, joker ? 33 : 41, ink);
      text(c, suit, 29, 67, 28, ink);
    }
    corner();
    c.save();
    c.translate(w, h);
    c.rotate(Math.PI);
    corner();
    c.restore();
    c.save();
    c.translate(w / 2, h / 2);
    for (const side of [-1, 1]) {
      c.save();
      c.scale(side, 1);
      c.strokeStyle = trim;
      c.lineWidth = 1.8;
      c.beginPath();
      c.moveTo(5, 75);
      c.bezierCurveTo(57, 51, 69, 3, 48, -49);
      c.stroke();
      for (let i = 0; i < 7; i++) {
        const y = 48 - i * 13,
          x = 59 - (y - 4) ** 2 / 160;
        c.save();
        c.translate(x, y);
        c.rotate(-0.5 + i * 0.12);
        c.beginPath();
        c.moveTo(0, 0);
        c.quadraticCurveTo(1, -11, 8, -17);
        c.quadraticCurveTo(11, -5, 0, 0);
        c.fillStyle = trim;
        c.fill();
        c.restore();
      }
      c.restore();
    }
    text(c, ["J", "Q", "K"].includes(card.rank) ? "♛" : "✦", 0, -61, 25, trim);
    text(c, suit, 0, -2, 77, ink);
    text(c, joker ? card.id.slice(5) : card.rank, 0, 49, 24, ink);
    c.restore();
    if (effect) {
      box(c, w / 2 - 65, h - 57, 130, 28, 10, "#78551e", "#e6bc5b", 1.6);
      text(c, "✦ " + effect, w / 2, h - 42, 17, "#fff2c6");
      text(c, "✦", 26, 96, 21, "#a67921");
    }
  });
}
export function back() {
  return surface(160, 218, (c, w, h) => {
    c.fillStyle = "#efe0ac";
    c.fillRect(0, 0, w, h);
    box(c, 4, 4, w - 8, h - 8, 7, "#1e2f45");
    frame(c, w, h);
    c.save();
    c.beginPath();
    c.rect(17, 17, w - 34, h - 34);
    c.clip();
    c.strokeStyle = "#586173";
    c.lineWidth = 0.8;
    for (let x = -240; x < 420; x += 12) {
      for (const sign of [-1, 1]) {
        c.beginPath();
        c.moveTo(x, 0);
        c.lineTo(x + h * sign, h);
        c.stroke();
      }
    }
    c.restore();
    c.fillStyle = "#1c2c3e";
    c.beginPath();
    c.ellipse(80, 109, 46, 64, 0, 0, 2 * Math.PI);
    c.fill();
    c.strokeStyle = gold;
    c.lineWidth = 2;
    c.stroke();
    text(c, "♛", 80, 83, 38, gold);
    text(c, "♠", 80, 117, 45, "#e8ca86");
    text(c, "TYCOON", 80, 148, 11, gold);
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
