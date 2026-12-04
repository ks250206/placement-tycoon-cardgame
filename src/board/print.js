// Printed surfaces share a coordinate system with the wooden pieces placed on them.
export const inks = ["#215586", "#8b3034", "#276242", "#663b78"];
export const lacquers = ["#307cc4", "#c3443d", "#36975a", "#9751b1"];
export const gold = "#d5aa5d";
export function surface(w, h, draw) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(w);
  canvas.height = Math.ceil(h);
  const ctx = canvas.getContext("2d");
  draw(ctx, w, h);
  return canvas;
}
export function seedRandom(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}
export function box(c, x, y, w, h, r, fill, stroke, line = 2) {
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
  c,
  value,
  x,
  y,
  size,
  color,
  font = 'Georgia, "Yu Mincho", serif',
  weight = "bold",
) {
  c.font = weight + " " + size + "px " + font;
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.fillStyle = color;
  c.fillText(value, x, y);
}
function engraving(c, x, y, scale, flipX, flipY, color) {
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
export function frame(c, w, h, color = gold) {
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
function grain(c, w, h, amount) {
  const random = seedRandom(210);
  for (let i = 0; i < amount; i++) {
    c.fillStyle = i % 2 ? "rgba(69,41,18,.08)" : "rgba(255,246,208,.13)";
    c.fillRect(random() * w, random() * h, random() * 2 + 1, 1);
  }
}
export function paper(c, w, h) {
  const g = c.createRadialGradient(w * 0.42, h * 0.35, 10, w * 0.48, h * 0.48, w * 0.68);
  g.addColorStop(0, "#fff1cf");
  g.addColorStop(0.66, "#e8d1a3");
  g.addColorStop(1, "#ba9468");
  c.fillStyle = g;
  c.fillRect(0, 0, w, h);
  grain(c, w, h, (w * h) / 36);
  frame(c, w, h, "#936f40");
}
export function plaque(c, x, y, w, h, label, size = 26, color = "#24333c") {
  box(c, x - w / 2 + 2, y + 4, w, h, 7, "#927342");
  box(c, x - w / 2, y, w, h, 7, color, "#c39651", 3);
  box(c, x - w / 2 + 5, y + 5, w - 10, h - 10, 4, null, "#af925a", 1);
  text(c, "◆", x - w / 2 + 17, y + h / 2, 10, "#d4b573");
  text(c, "◆", x + w / 2 - 17, y + h / 2, 10, "#d4b573");
  text(c, label, x, y + h * 0.53, size, "#fff0c9");
}
export function shadow(c, x, y, rx, ry) {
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
export function cardFace(card) {
  return surface(160, 218, (c, w, h) => {
    paper(c, w, h);
    box(c, 5, 5, w - 10, h - 10, 7, "#fff7e1", "#9b7d54");
    box(c, 10, 10, w - 20, h - 20, 5, null, "#c3a675", 1);
    const ink = ["♥", "♦"].includes(card.suit) ? "#983f39" : "#243135";
    text(c, card.rank, 26, 29, 26, ink);
    text(c, card.suit, 26, 53, 20, ink);
    text(c, card.rank, w / 2, h * 0.43, 65, ink);
    text(c, card.suit, w / 2, h * 0.7, 58, ink);
    c.translate(w, h);
    c.rotate(Math.PI);
    text(c, card.rank, 26, 29, 26, ink);
    text(c, card.suit, 26, 53, 20, ink);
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
