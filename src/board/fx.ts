import type { Point, Rect } from "./types.ts";
import {
  BLEND_MODES,
  Container,
  Graphics,
  Sprite,
  Text,
  TextStyle,
  Texture,
  type ITextStyle,
} from "pixi.js";
import { surface } from "./print.ts";

// Screen-space effects drawn with PixiJS sprites. `world` sits between the 3D table and the
// HUD; `top` covers the HUD. Both use CSS pixels, like the hit areas.
const sans = '"Noto Sans CJK JP","Hiragino Kaku Gothic ProN","Yu Gothic",sans-serif';
const display = 'Cinzel,"Hiragino Mincho ProN","Yu Mincho","Noto Serif CJK JP",Georgia,serif';
export const seatHues = [0x6fc3ef, 0xf08f78, 0x8fd27c, 0xc993e0];

const ease = {
  out: (t: number) => 1 - (1 - t) ** 3,
  inOut: (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2),
  back: (t: number) => 1 + 2.4 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2,
};
const clamp01 = (t: number) => Math.max(0, Math.min(1, t));

function texture(size: number, draw: (c: CanvasRenderingContext2D, s: number) => void) {
  return Texture.from(surface(size, size, (c) => draw(c, size)));
}
function makeTextures() {
  return {
    glow: texture(64, (c, s) => {
      const g = c.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
      g.addColorStop(0, "rgba(255,255,255,1)");
      g.addColorStop(0.25, "rgba(255,255,255,.55)");
      g.addColorStop(1, "rgba(255,255,255,0)");
      c.fillStyle = g;
      c.fillRect(0, 0, s, s);
    }),
    spark: texture(64, (c, s) => {
      const m = s / 2;
      const g = c.createRadialGradient(m, m, 0, m, m, m);
      g.addColorStop(0, "rgba(255,255,255,1)");
      g.addColorStop(0.18, "rgba(255,255,255,.5)");
      g.addColorStop(0.5, "rgba(255,255,255,0)");
      c.fillStyle = g;
      c.fillRect(0, 0, s, s);
      c.fillStyle = "#fff";
      c.beginPath();
      c.moveTo(m, 0);
      c.quadraticCurveTo(m + 2, m - 2, s, m);
      c.quadraticCurveTo(m + 2, m + 2, m, s);
      c.quadraticCurveTo(m - 2, m + 2, 0, m);
      c.quadraticCurveTo(m - 2, m - 2, m, 0);
      c.fill();
    }),
    ring: texture(128, (c, s) => {
      const m = s / 2;
      const g = c.createRadialGradient(m, m, m * 0.62, m, m, m);
      g.addColorStop(0, "rgba(255,255,255,0)");
      g.addColorStop(0.55, "rgba(255,255,255,.95)");
      g.addColorStop(1, "rgba(255,255,255,0)");
      c.fillStyle = g;
      c.fillRect(0, 0, s, s);
    }),
    chip: texture(16, (c, s) => {
      c.fillStyle = "#fff";
      c.fillRect(2, 4, s - 4, s - 8);
    }),
    coin: texture(64, (c, s) => {
      const m = s / 2;
      const g = c.createLinearGradient(0, 0, s, s);
      g.addColorStop(0, "#fff0a8");
      g.addColorStop(0.45, "#f0c050");
      g.addColorStop(1, "#a86f1f");
      c.fillStyle = g;
      c.beginPath();
      c.arc(m, m, m - 2, 0, Math.PI * 2);
      c.fill();
      c.lineWidth = 3;
      c.strokeStyle = "#8a5a1a";
      c.beginPath();
      c.arc(m, m, m - 8, 0, Math.PI * 2);
      c.stroke();
      c.font = "bold 30px Georgia, serif";
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillStyle = "#8a5a1a";
      c.fillText("G", m + 1, m + 2);
      c.fillStyle = "#fff3c4";
      c.fillText("G", m, m);
    }),
    streak: Texture.from(
      surface(256, 32, (c, w, h) => {
        const g = c.createLinearGradient(0, 0, w, 0);
        g.addColorStop(0, "rgba(255,255,255,0)");
        g.addColorStop(0.5, "rgba(255,255,255,1)");
        g.addColorStop(1, "rgba(255,255,255,0)");
        c.fillStyle = g;
        const v = c.createLinearGradient(0, 0, 0, h);
        c.fillRect(0, 0, w, h);
        v.addColorStop(0, "rgba(0,0,0,1)");
        v.addColorStop(0.5, "rgba(0,0,0,0)");
        v.addColorStop(1, "rgba(0,0,0,1)");
        c.globalCompositeOperation = "destination-out";
        c.fillStyle = v;
        c.fillRect(0, 0, w, h);
      }),
    ),
    vignette: Texture.from(
      surface(256, 256, (c, w, h) => {
        const g = c.createRadialGradient(w / 2, h * 0.47, w * 0.2, w / 2, h / 2, w * 0.74);
        g.addColorStop(0, "rgba(8,4,2,0)");
        g.addColorStop(0.62, "rgba(8,4,2,.16)");
        g.addColorStop(1, "rgba(5,2,1,.62)");
        c.fillStyle = g;
        c.fillRect(0, 0, w, h);
      }),
    ),
    lamp: texture(256, (c, s) => {
      const m = s / 2;
      const g = c.createRadialGradient(m, m, 0, m, m, m);
      g.addColorStop(0, "rgba(255,214,150,.34)");
      g.addColorStop(0.45, "rgba(255,190,110,.12)");
      g.addColorStop(1, "rgba(255,170,90,0)");
      c.fillStyle = g;
      c.fillRect(0, 0, s, s);
    }),
    rays: texture(512, (c, s) => {
      const m = s / 2;
      c.translate(m, m);
      for (let i = 0; i < 18; i++) {
        c.rotate((Math.PI * 2) / 18);
        const g = c.createLinearGradient(0, 0, m, 0);
        g.addColorStop(0, "rgba(255,236,180,.5)");
        g.addColorStop(1, "rgba(255,236,180,0)");
        c.fillStyle = g;
        c.beginPath();
        c.moveTo(0, 0);
        c.lineTo(m, -m * 0.07);
        c.lineTo(m, m * 0.07);
        c.closePath();
        c.fill();
      }
    }),
  };
}
type Textures = ReturnType<typeof makeTextures>;

interface Particle {
  sprite: Sprite;
  vx: number;
  vy: number;
  ay: number;
  drag: number;
  spin: number;
  life: number;
  age: number;
  delay: number;
  s0: number;
  s1: number;
  a0: number;
  a1: number;
  sway?: number;
  phase?: number;
  flatten?: number;
}
interface Tween {
  start: number;
  duration: number;
  update(t: number, now: number): void;
  done?(): void;
  // A still tween only needs drawing when it starts and ends, so it never asks for frames
  // between them. Waits and the reduced-motion notices are still.
  still?: boolean;
}
export interface BurstOptions {
  count?: number;
  colors?: number[];
  speed?: number;
  size?: number;
  life?: number;
  gravity?: number;
  texture?: "spark" | "glow" | "chip" | "coin";
  layer?: "world" | "top";
  spread?: number;
  angle?: number;
  add?: boolean;
  flatten?: number;
}

export function createFx(reducedMotion: () => boolean) {
  const tex = makeTextures();
  const world = new Container(),
    top = new Container();
  const backdrop = new Container(),
    lamp = new Sprite(tex.lamp),
    vignette = new Sprite(tex.vignette);
  const worldParticles = new Container(),
    motes = new Container(),
    highlightWorld = new Graphics();
  lamp.anchor.set(0.5);
  lamp.blendMode = BLEND_MODES.ADD;
  backdrop.addChild(lamp, motes, vignette);
  world.addChild(backdrop, highlightWorld, worldParticles);
  const activeFrame = new Graphics(),
    dots = new Container(),
    highlightTop = new Graphics(),
    toasts = new Container(),
    topParticles = new Container(),
    floating = new Container(),
    callouts = new Container(),
    flash = new Sprite(Texture.WHITE),
    tooltip = new Container();
  flash.alpha = 0;
  top.addChild(
    activeFrame,
    dots,
    highlightTop,
    toasts,
    floating,
    topParticles,
    callouts,
    tooltip,
    flash,
  );
  for (let i = 0; i < 3; i++) {
    const dot = new Sprite(tex.glow);
    dot.anchor.set(0.5);
    dot.tint = 0xffe3a0;
    dots.addChild(dot);
  }
  const tooltipBox = new Graphics(),
    tooltipText = new Text("", {
      fontFamily: sans,
      fontSize: 13,
      fontWeight: "700",
      fill: 0xfff3d6,
    });
  tooltipText.anchor.set(0.5);
  tooltip.addChild(tooltipBox, tooltipText);
  tooltip.visible = false;

  let width = 1,
    height = 1,
    particles: Particle[] = [],
    tweens: Tween[] = [],
    activeRect: Rect | null = null,
    thinking = false,
    highlightShape: { layer: "world" | "top"; draw: (g: Graphics, pulse: number) => void } | null =
      null,
    shakeUntil = 0,
    shakeStart = 0,
    shakePower = 0,
    ambientUntil = 0,
    lastTick = 0;
  const moteData: { s: Sprite; x: number; y: number; v: number; p: number; r: number }[] = [];

  function resize(w: number, h: number) {
    width = w;
    height = h;
    vignette.width = w;
    vignette.height = h;
    flash.width = w;
    flash.height = h;
    if (!moteData.length)
      for (let i = 0; i < 34; i++) {
        const s = new Sprite(tex.glow);
        s.anchor.set(0.5);
        s.blendMode = BLEND_MODES.ADD;
        s.tint = 0xffd9a0;
        motes.addChild(s);
        moteData.push({
          s,
          x: Math.random(),
          y: Math.random(),
          v: 0.4 + Math.random(),
          p: Math.random() * 7,
          r: 1.5 + Math.random() * 2.5,
        });
      }
  }
  function setLamp(x: number, y: number, radius: number, strength = 1) {
    lamp.position.set(x, y);
    lamp.width = radius * 2;
    lamp.height = radius * 1.4;
    lamp.alpha = strength;
  }
  function layerOf(name: "world" | "top" = "top") {
    return name === "world" ? worldParticles : topParticles;
  }
  function spawn(
    layer: Container,
    texture: Texture,
    p: Omit<Particle, "sprite" | "age">,
    x: number,
    y: number,
    tint: number,
    add: boolean,
  ) {
    const sprite = new Sprite(texture);
    sprite.anchor.set(0.5);
    sprite.position.set(x, y);
    sprite.tint = tint;
    sprite.alpha = 0;
    if (add) sprite.blendMode = BLEND_MODES.ADD;
    layer.addChild(sprite);
    particles.push({ sprite, age: 0, ...p });
    return sprite;
  }
  function burst(x: number, y: number, o: BurstOptions = {}) {
    if (reducedMotion()) return;
    const count = o.count ?? 18,
      colors = o.colors ?? [0xfff1b8, 0xffd36a, 0xffb347],
      speed = o.speed ?? 260,
      size = o.size ?? 18,
      life = o.life ?? 0.8;
    const texture = tex[o.texture ?? "spark"];
    for (let i = 0; i < count; i++) {
      const angle = (o.angle ?? 0) + (Math.random() - 0.5) * (o.spread ?? Math.PI * 2);
      const v = speed * (0.35 + Math.random() * 0.75);
      const scale = (size / 64) * (0.6 + Math.random() * 0.8);
      spawn(
        layerOf(o.layer),
        texture,
        {
          vx: Math.cos(angle) * v,
          vy: Math.sin(angle) * v * (o.flatten ?? 1),
          ay: o.gravity ?? 260,
          drag: 2.2,
          spin: (Math.random() - 0.5) * 8,
          life: life * (0.6 + Math.random() * 0.6),
          delay: Math.random() * 0.06,
          s0: scale,
          s1: scale * 0.2,
          a0: 1,
          a1: 0,
        },
        x,
        y,
        colors[i % colors.length],
        o.add ?? o.texture !== "chip",
      );
    }
  }
  function ring(
    x: number,
    y: number,
    color = 0xffe08a,
    size = 90,
    layer: "world" | "top" = "world",
    flatten = 0.55,
  ) {
    if (reducedMotion()) return;
    const s = spawn(
      layerOf(layer),
      tex.ring,
      {
        vx: 0,
        vy: 0,
        ay: 0,
        drag: 0,
        spin: 0,
        life: 0.6,
        delay: 0,
        s0: 0.15,
        s1: size / 64,
        a0: 0.95,
        a1: 0,
        flatten,
      },
      x,
      y,
      color,
      true,
    );
    s.scale.y = flatten;
  }
  function tween(t: Tween) {
    tweens.push(t);
    return t;
  }
  function textStyle(size: number, fill: string | string[], extra: Partial<ITextStyle> = {}) {
    return new TextStyle({
      fontFamily: sans,
      fontSize: size,
      fontWeight: "800",
      fill,
      stroke: "#1b120a",
      strokeThickness: Math.max(3, size * 0.16),
      lineJoin: "round",
      dropShadow: true,
      dropShadowColor: "#000000",
      dropShadowAlpha: 0.55,
      dropShadowBlur: size * 0.25,
      dropShadowDistance: 2,
      ...extra,
    });
  }
  function floatText(
    x: number,
    y: number,
    value: string,
    color: string | string[],
    size = 20,
    rise = 46,
  ) {
    // Seat tiles on a phone are about half as wide as on a desktop, so labels shrink with them.
    const fit = Math.max(0.72, Math.min(1, width / 760));
    const text = new Text(value, textStyle(Math.round(size * fit), color));
    text.anchor.set(0.5);
    text.position.set(x, y);
    rise *= fit;
    floating.addChild(text);
    const reduced = reducedMotion();
    tween({
      start: performance.now(),
      duration: reduced ? 1300 : 1350,
      still: reduced,
      update(t) {
        const pop = reduced ? 1 : t < 0.15 ? ease.back(t / 0.15) : 1;
        text.scale.set(0.6 + 0.4 * pop);
        text.y = y - (reduced ? 0 : ease.out(t) * rise);
        text.alpha = reduced ? 1 : t < 0.08 ? t / 0.08 : t > 0.65 ? 1 - (t - 0.65) / 0.35 : 1;
      },
      done: () => text.destroy(true),
    });
  }
  function callout(
    title: string,
    sub = "",
    palette: string[] = ["#fffbe8", "#ffd86b", "#d8962a"],
    accent = 0xffcf5a,
  ) {
    const reduced = reducedMotion();
    for (const child of callouts.removeChildren()) child.destroy({ children: true });
    const group = new Container();
    group.position.set(width / 2, height * 0.44);
    callouts.addChild(group);
    const size = Math.min(110, width * 0.15);
    const glow = new Sprite(tex.glow);
    glow.anchor.set(0.5);
    glow.tint = accent;
    glow.blendMode = BLEND_MODES.ADD;
    glow.width = Math.min(width * 0.95, size * 9);
    glow.height = size * 2.4;
    const rays = new Sprite(tex.rays);
    rays.anchor.set(0.5);
    rays.tint = accent;
    rays.blendMode = BLEND_MODES.ADD;
    rays.width = rays.height = size * 5;
    const streaks = [0, 1].map((i) => {
      const s = new Sprite(tex.streak);
      s.anchor.set(0.5);
      s.blendMode = BLEND_MODES.ADD;
      s.tint = accent;
      s.width = width * 1.1;
      s.height = size * (i ? 0.12 : 0.3);
      s.y = size * (i ? 0.62 : -0.62);
      return s;
    });
    const main = new Text(
      title,
      textStyle(size, palette, {
        fontFamily: display,
        fontWeight: "900",
        stroke: "#2a1604",
        strokeThickness: size * 0.12,
        dropShadowBlur: size * 0.4,
        dropShadowDistance: size * 0.05,
        letterSpacing: size * 0.04,
      }),
    );
    main.anchor.set(0.5);
    const caption = new Text(
      sub,
      textStyle(Math.max(15, size * 0.24), "#fff4d4", { fontWeight: "700" }),
    );
    caption.anchor.set(0.5);
    caption.y = size * 0.82;
    group.addChild(glow, rays, ...streaks, main, caption);
    const duration = reduced ? 1500 : 1650;
    tween({
      start: performance.now(),
      duration,
      still: reduced,
      update(t, now) {
        // A newer callout replaces this one and frees it before this tween ends.
        if (group.destroyed) return;
        const ms = t * duration;
        const enter = reduced ? 1 : clamp01(ms / 240),
          exit = reduced ? 0 : clamp01((ms - (duration - 320)) / 320);
        group.alpha = enter * (1 - exit);
        const scale = reduced ? 1 : (1.7 - 0.7 * ease.back(enter)) * (1 + exit * 0.12);
        main.scale.set(scale);
        caption.alpha = reduced ? 1 : clamp01((ms - 180) / 200);
        rays.rotation = reduced ? 0 : now / 2400;
        rays.alpha = 0.5 * (1 - exit);
        glow.alpha = 0.55 + 0.25 * Math.sin(ms / 90) * (1 - enter);
        streaks.forEach((s, i) => {
          s.x = reduced ? 0 : (i ? -1 : 1) * (1 - ease.out(enter)) * width * 0.6;
          s.alpha = 0.7 * (1 - exit);
        });
      },
      done: () => {
        if (!group.destroyed) group.destroy({ children: true });
      },
    });
  }
  function flashScreen(color = 0xffffff, alpha = 0.55, duration = 420) {
    if (reducedMotion()) return;
    flash.tint = color;
    tween({
      start: performance.now(),
      duration,
      update(t) {
        flash.alpha = alpha * (1 - ease.out(t));
      },
      done: () => (flash.alpha = 0),
    });
  }
  function shake(power = 7, duration = 420) {
    if (reducedMotion()) return;
    shakeStart = performance.now();
    shakeUntil = shakeStart + duration;
    shakePower = power;
  }
  function shakeOffset(now: number) {
    if (now >= shakeUntil) return { x: 0, y: 0 };
    const t = (now - shakeStart) / (shakeUntil - shakeStart),
      k = shakePower * (1 - t) ** 2;
    return { x: Math.sin(now * 0.09) * k, y: Math.cos(now * 0.113) * k * 0.7 };
  }
  function toast(value: string, seat: number, anchorY: number) {
    const reduced = reducedMotion();
    const label = new Text(value, {
      fontFamily: sans,
      fontSize: width < 630 ? 12 : 14,
      fontWeight: "700",
      fill: 0xf8efd9,
      wordWrap: true,
      wordWrapWidth: Math.min(300, width * 0.62),
      breakWords: true,
    });
    const w = label.width + 34,
      h = label.height + 14;
    const card = new Container();
    const bg = new Graphics();
    bg.beginFill(0x0d1f1e, 0.9)
      .lineStyle(1.2, 0xc8a560, 0.9)
      .drawRoundedRect(0, 0, w, h, 8)
      .endFill();
    bg.lineStyle(0)
      .beginFill(seatHues[seat] ?? 0xffffff)
      .drawRoundedRect(6, 6, 4, h - 12, 2)
      .endFill();
    label.position.set(20, 7);
    card.addChild(bg, label);
    const pad = width < 630 ? 7 : 16;
    card.position.set(width - pad - w, anchorY);
    toasts.addChild(card);
    const shown = performance.now();
    // Newer notices push the older ones down; at most four stay on screen.
    const cards = toasts.children as Container[];
    while (cards.length > 4) cards[0].destroy({ children: true });
    card.y = anchorY - (reduced ? 0 : 12);
    tween({
      start: shown,
      duration: 3200,
      still: reduced,
      update(t) {
        if (card.destroyed) return;
        const ms = t * 3200,
          enter = reduced ? 1 : ease.out(clamp01(ms / 260));
        let y = anchorY;
        for (let i = cards.length - 1; i > cards.indexOf(card); i--) y += cards[i].height + 6;
        card.y += (y - card.y) * (reduced ? 1 : 0.25);
        card.x = width - pad - w + (1 - enter) * (w + pad);
        card.alpha = !reduced && ms > 2800 ? 1 - (ms - 2800) / 400 : 1;
      },
      done: () => {
        if (!card.destroyed) card.destroy({ children: true });
      },
    });
  }
  function confetti(count = 140) {
    if (reducedMotion()) return;
    const colors = [0xffd166, 0xef476f, 0x06d6a0, 0x4cc9f0, 0xf8f4e3, 0xc77dff];
    for (let i = 0; i < count; i++) {
      const s = spawn(
        topParticles,
        tex.chip,
        {
          vx: (Math.random() - 0.5) * 120,
          vy: 60 + Math.random() * 140,
          ay: 90,
          drag: 0.3,
          spin: (Math.random() - 0.5) * 10,
          life: 3.2 + Math.random() * 1.6,
          delay: Math.random() * 1.2,
          s0: 0.7 + Math.random() * 0.7,
          s1: 0.7,
          a0: 1,
          a1: 0.6,
          sway: 40 + Math.random() * 60,
          phase: Math.random() * 6,
        },
        Math.random() * width,
        -20 - Math.random() * 80,
        colors[i % colors.length],
        false,
      );
      s.scale.y = 0.6;
    }
  }
  function coins(from: Point, to: Point, count: number, arrive?: (i: number) => void) {
    if (reducedMotion()) {
      for (let i = 0; i < Math.min(count, 1); i++) arrive?.(i);
      return;
    }
    const start = performance.now();
    for (let i = 0; i < count; i++) {
      const s = new Sprite(tex.coin);
      s.anchor.set(0.5);
      s.scale.set(0.42);
      s.alpha = 0;
      topParticles.addChild(s);
      const sx = from.x + (Math.random() - 0.5) * 40,
        sy = from.y + (Math.random() - 0.5) * 20;
      const cx = (sx + to.x) / 2 + (Math.random() - 0.5) * 160,
        cy = Math.min(sy, to.y) - 80 - Math.random() * 60;
      tween({
        start: start + i * 70,
        duration: 620,
        update(t) {
          const e = ease.inOut(t),
            u = 1 - e;
          s.alpha = 1;
          s.x = u * u * sx + 2 * u * e * cx + e * e * to.x;
          s.y = u * u * sy + 2 * u * e * cy + e * e * to.y;
          s.scale.set(
            0.42 * (1 - 0.35 * e),
            0.42 * Math.abs(Math.cos(t * 9)) * (1 - 0.35 * e) + 0.05,
          );
        },
        done() {
          s.destroy();
          arrive?.(i);
          burst(to.x, to.y, { count: 5, speed: 120, size: 14, life: 0.4, gravity: 0 });
        },
      });
    }
  }
  function roundRectGlow(g: Graphics, r: Rect, color: number, pulse: number, radius = 8) {
    for (const [grow, a] of [
      [7, 0.1],
      [4, 0.2],
      [1.5, 0.55],
    ])
      g.lineStyle(grow * 2, color, a * pulse).drawRoundedRect(
        r.x - grow / 2,
        r.y - grow / 2,
        r.w + grow,
        r.h + grow,
        radius + grow,
      );
    g.lineStyle(2, 0xfff6d8, 0.9 * pulse).drawRoundedRect(r.x, r.y, r.w, r.h, radius);
  }
  function highlight(
    target: { points?: Point[]; rect?: Rect; keyboard?: boolean; card?: boolean } | null,
  ) {
    highlightWorld.clear();
    highlightTop.clear();
    highlightShape = null;
    if (!target) return;
    const color = target.keyboard ? 0xfff1a5 : 0xffd877;
    if (target.points && target.points.length > 2) {
      const pts = target.points;
      highlightShape = {
        layer: "world",
        draw(g, pulse) {
          g.beginFill(0xffe9a8, 0.12 + 0.06 * pulse);
          g.drawPolygon(pts.flatMap((p) => [p.x, p.y]));
          g.endFill();
          for (const [w, a] of [
            [11, 0.12],
            [6, 0.24],
            [2.5, 0.9],
          ]) {
            g.lineStyle(w, color, a * (0.7 + 0.3 * pulse));
            g.drawPolygon(pts.flatMap((p) => [p.x, p.y]));
          }
        },
      };
    } else if (target.rect) {
      const r = target.rect;
      highlightShape = {
        layer: "top",
        draw(g, pulse) {
          g.beginFill(0xfff3c8, 0.07 + 0.04 * pulse)
            .drawRoundedRect(r.x, r.y, r.w, r.h, 6)
            .endFill();
          roundRectGlow(g, r, color, 0.75 + 0.25 * pulse, 6);
        },
      };
    }
    drawHighlight(performance.now());
  }
  function drawHighlight(now: number) {
    if (!highlightShape) return;
    const g = highlightShape.layer === "world" ? highlightWorld : highlightTop;
    g.clear();
    highlightShape.draw(g, reducedMotion() ? 1 : 0.5 + 0.5 * Math.sin(now / 260));
  }
  function showTooltip(value: string | null, anchor?: Rect) {
    if (!value || !anchor) {
      tooltip.visible = false;
      return;
    }
    tooltipText.text = value;
    const w = tooltipText.width + 22,
      h = tooltipText.height + 12;
    tooltipBox.clear();
    tooltipBox
      .beginFill(0x0c1a19, 0.94)
      .lineStyle(1.2, 0xd9b86c, 1)
      .drawRoundedRect(-w / 2, -h / 2, w, h, 7)
      .endFill();
    tooltipBox
      .lineStyle(0)
      .beginFill(0x0c1a19, 0.94)
      .drawPolygon([-6, h / 2 - 0.5, 6, h / 2 - 0.5, 0, h / 2 + 6])
      .endFill();
    const x = Math.max(w / 2 + 6, Math.min(width - w / 2 - 6, anchor.x + anchor.w / 2));
    const y = Math.max(h / 2 + 6, anchor.y - h / 2 - 9);
    tooltip.position.set(x, y);
    tooltip.visible = true;
  }
  function setActive(rect: Rect | null, isThinking: boolean) {
    activeRect = rect;
    thinking = isThinking && Boolean(rect);
    drawActive(performance.now());
  }
  function drawActive(now: number) {
    activeFrame.clear();
    dots.visible = thinking;
    if (!activeRect) return;
    const pulse = reducedMotion() ? 1 : 0.6 + 0.4 * Math.sin(now / 340);
    roundRectGlow(activeFrame, activeRect, 0xf5cf72, pulse, 6);
    if (thinking) {
      const r = activeRect;
      dots.children.forEach((d, i) => {
        const bounce = reducedMotion() ? 0 : Math.max(0, Math.sin(now / 160 - i * 0.9));
        d.position.set(r.x + r.w - 58 + i * 9, r.y + 13 - bounce * 4);
        d.scale.set(0.13 + bounce * 0.04);
        d.alpha = 0.55 + bounce * 0.45;
      });
    }
  }
  function schedule(ms: number, run: () => void) {
    tween({ start: performance.now() + ms, duration: 1, still: true, update() {}, done: run });
  }
  // The title page covers the table, so its drifting dust moves above it.
  function setTitle(on: boolean) {
    (on ? top : backdrop).addChildAt(motes, on ? 0 : 1);
    if (on) {
      setActive(null, false);
      highlight(null);
      showTooltip(null);
    }
  }
  function wake(ms = 20000) {
    ambientUntil = Math.max(ambientUntil, performance.now() + ms);
  }
  function tick(now: number) {
    const dt = Math.min(0.05, Math.max(0, (now - (lastTick || now)) / 1000));
    lastTick = now;
    particles = particles.filter((p) => {
      if (p.delay > 0) {
        p.delay -= dt;
        return true;
      }
      p.age += dt;
      const t = p.age / p.life;
      if (t >= 1) {
        p.sprite.destroy();
        return false;
      }
      const damp = Math.exp(-p.drag * dt);
      p.vx *= damp;
      p.vy = p.vy * damp + p.ay * dt;
      p.sprite.x += p.vx * dt + (p.sway ? Math.sin(p.age * 3 + (p.phase ?? 0)) * p.sway * dt : 0);
      p.sprite.y += p.vy * dt;
      p.sprite.rotation += p.spin * dt;
      const s = p.s0 + (p.s1 - p.s0) * t;
      p.sprite.scale.set(
        s,
        s *
          (p.flatten ??
            (p.sprite.texture === tex.chip
              ? Math.abs(Math.cos(p.age * 5 + (p.phase ?? 0))) * 0.8 + 0.15
              : 1)),
      );
      p.sprite.alpha = t < 0.1 ? (t / 0.1) * p.a0 : p.a0 + (p.a1 - p.a0) * t;
      return true;
    });
    let moving = false;
    // Callbacks can start new tweens, which land in the fresh list rather than being dropped.
    const current = tweens;
    tweens = [];
    const kept = current.filter((tw) => {
      if (now < tw.start) return true;
      const t = clamp01((now - tw.start) / tw.duration);
      // One failing tween is dropped on its own. Left to throw, it would end this frame with
      // every other tween lost, freezing whatever they were animating on screen.
      try {
        tw.update(t, now);
        if (t >= 1) {
          tw.done?.();
          return false;
        }
      } catch (e) {
        console.error("演出を中断しました", e);
        return false;
      }
      moving ||= !tw.still;
      return true;
    });
    tweens = kept.concat(tweens);
    moving ||= tweens.some((tw) => !tw.still && tw.start <= now);
    const ambient = now < ambientUntil && !reducedMotion();
    motes.visible = ambient;
    if (ambient)
      for (const m of moteData) {
        m.y -= (m.v * dt) / 40;
        if (m.y < -0.05) m.y = 1.05;
        m.s.position.set((m.x + Math.sin(now / 3000 + m.p) * 0.02) * width, m.y * height);
        m.s.scale.set(m.r / 32);
        m.s.alpha = 0.25 + 0.25 * Math.sin(now / 700 + m.p);
      }
    if (activeRect && ambient) drawActive(now);
    if (highlightShape && ambient) drawHighlight(now);
    const shaking = now < shakeUntil;
    const offset = shakeOffset(now);
    world.position.set(offset.x, offset.y);
    return particles.length > 0 || moving || shaking || ambient;
  }
  // The next time a waiting or still tween needs a frame, for a loop that has gone idle.
  function due() {
    let at = Infinity;
    for (const tw of tweens)
      at = Math.min(at, tw.start > lastTick ? tw.start : tw.start + tw.duration);
    return at;
  }
  return {
    world,
    top,
    resize,
    setLamp,
    burst,
    ring,
    floatText,
    callout,
    flash: flashScreen,
    shake,
    shakeOffset,
    toast,
    confetti,
    coins,
    highlight,
    tooltip: showTooltip,
    setActive,
    schedule,
    setTitle,
    wake,
    tick,
    busy: () => particles.length > 0 || tweens.some((tw) => !tw.still),
    due,
    destroy() {
      world.destroy({ children: true });
      top.destroy({ children: true });
      for (const t of Object.values(tex) as Textures[keyof Textures][]) t.destroy(true);
    },
  };
}
export type Fx = ReturnType<typeof createFx>;
