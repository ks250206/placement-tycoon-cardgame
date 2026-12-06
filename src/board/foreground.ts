import type { Application } from "pixi.js";
import type { Difficulty, PlayerView } from "../model.ts";
import type { BoardModel, Command, ScreenHit, Target, TitlePage } from "./types.ts";
import type { HudLayout } from "./hud.ts";
import { refreshCanvasTexture } from "./texture.ts";
import { BaseTexture, BLEND_MODES, Renderer } from "pixi.js";
import {
  Camera,
  Container3D,
  Mesh3D,
  StandardMaterial,
  StandardMaterialAlphaMode,
  StandardMaterialTexture,
} from "pixi3d/pixi7";
import { surface, cardFace, back, box } from "./print.ts";
import { titleLayout, titleFace, titleCards } from "./title.ts";
import { header, footer, modal, phaseBanner, hudLayout, roundBanner } from "./hud.ts";
import { sortedHand } from "./presentation.ts";
import { play as sfx } from "./sound.ts";

interface Pose2D {
  x: number;
  y: number;
  z: number;
  rot: number;
  scale: number;
}
interface HandCard {
  group: Container3D;
  id: string;
  tilt: number;
  rest: Pose2D;
  target: Pose2D;
  offset: Pose2D;
  start: number;
  duration: number;
  shown: Pose2D;
}
const zero = (): Pose2D => ({ x: 0, y: 0, z: 0, rot: 0, scale: 0 });

function destroyChildren(parent: Container3D) {
  for (const item of parent.removeChildren()) item.destroy({ children: true });
}
function glitter() {
  return surface(64, 64, (c) => {
    const g = c.createRadialGradient(32, 32, 1, 32, 32, 31);
    g.addColorStop(0, "#fffbe6");
    g.addColorStop(0.2, "#ffe597");
    g.addColorStop(0.5, "#e7ba571c");
    g.addColorStop(1, "#dfad4500");
    c.fillStyle = g;
    c.fillRect(0, 0, 64, 64);
    c.beginPath();
    c.moveTo(32, 1);
    c.quadraticCurveTo(33, 28, 41, 29);
    c.lineTo(61, 32);
    c.quadraticCurveTo(34, 34, 34, 41);
    c.lineTo(32, 63);
    c.quadraticCurveTo(29, 35, 24, 34);
    c.lineTo(1, 32);
    c.quadraticCurveTo(29, 30, 30, 23);
    c.closePath();
    c.fillStyle = "#fff2ae";
    c.fill();
  });
}
function rounded(c: CanvasRenderingContext2D, w: number, h: number, fill: string, stroke?: string) {
  box(c, 1, 1, w - 2, h - 2, 9, fill, stroke, 3);
}
export function foreground(app: Application<HTMLCanvasElement>, root: Container3D) {
  if (!(app.renderer instanceof Renderer)) throw Error("3D描画にはWebGLが必要です");
  const camera = new Camera(app.renderer);
  camera.orthographic = true;
  camera.near = 1;
  camera.far = 4500;
  camera.position.set(0, 0, 1000);
  camera.transform.updateTransform();
  const fixed = new Container3D(),
    hand = new Container3D(),
    popup = new Container3D(),
    announcement = new Container3D(),
    focus = new Container3D();
  [fixed, hand, popup, announcement, focus].forEach((c) => root.addChild(c));
  const cache = new Map<string, { mat: StandardMaterial; base: BaseTexture; revision?: object }>();
  const proto = Mesh3D.createQuad(),
    quad = proto.geometry;
  proto.material?.destroy();
  proto.destroy();
  // The card edge material is shared by cubes and quads. Pixi3D caches its shader per material.
  quad.tangents = {
    normalized: false,
    buffer: new Float32Array([1, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 1]),
  };
  const block = Mesh3D.createCube(),
    cube = block.geometry;
  block.material?.destroy();
  block.destroy();
  function ink(key: string, make: () => HTMLCanvasElement, revision?: object, blend = false) {
    let entry = cache.get(key);
    if (!entry) {
      const mat = new StandardMaterial();
      mat.unlit = true;
      mat.doubleSided = true;
      mat.camera = camera;
      mat.alphaMode = blend ? StandardMaterialAlphaMode.blend : StandardMaterialAlphaMode.mask;
      mat.alphaCutoff = 0.09;
      const base = BaseTexture.from(make());
      mat.baseColorTexture = new StandardMaterialTexture(base);
      entry = { mat, base, revision };
      cache.set(key, entry);
    } else if (entry.revision !== revision) {
      refreshCanvasTexture(entry.base, make());
      entry.revision = revision;
    }
    return entry.mat;
  }
  function releaseInk(key: string) {
    const entry = cache.get(key);
    if (!entry) return;
    entry.mat.baseColorTexture?.destroy(true);
    entry.mat.destroy();
    cache.delete(key);
  }
  function plane(
    parent: Container3D,
    material: StandardMaterial,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
  ) {
    const mesh = new Mesh3D(quad, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(w / 2, h / 2, 1);
    parent.addChild(mesh);
    return mesh;
  }
  let m: HudLayout,
    s: PlayerView,
    ui: BoardModel,
    cards: HandCard[] = [],
    stars: { node: Mesh3D; k: number; i: number; width: number; height: number }[] = [],
    activeBanner: Mesh3D,
    bannerSheen: Mesh3D,
    bannerKey: string,
    bannerTime = -Infinity,
    handKey = "",
    titleCardsShown: { group: Container3D; x: number; y: number; z: number; i: number }[] = [];
  // Where each hand card was last drawn, so a new layout can glide from there.
  let shownCards = new Map<string, Pose2D>();
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  function place(card: HandCard, now: number) {
    const t = card.duration ? Math.max(0, Math.min(1, (now - card.start) / card.duration)) : 1;
    const k = 1 - (t < 0 ? 0 : 1 - (1 - t) ** 3);
    const p = card.target,
      o = card.offset;
    const shown = {
      x: p.x + o.x * k,
      y: p.y + o.y * k,
      z: p.z,
      rot: p.rot + o.rot * k,
      scale: p.scale + o.scale * k,
    };
    card.shown = shown;
    card.group.position.set(shown.x - m.w / 2, m.h / 2 - shown.y, shown.z);
    card.group.rotationQuaternion.setEulerAngles(card.tilt, 0, shown.rot);
    card.group.scale.set(shown.scale);
    return t < 1;
  }
  function retarget(card: HandCard, next: Pose2D, duration: number, now = performance.now()) {
    const from = card.shown;
    card.target = next;
    card.offset = {
      x: from.x - next.x,
      y: from.y - next.y,
      z: 0,
      rot: from.rot - next.rot,
      scale: from.scale - next.scale,
    };
    card.start = now;
    card.duration = reduced.matches ? 0 : duration;
    place(card, now);
  }
  const shadowInk = () =>
    ink(
      "card-shadow",
      () =>
        surface(240, 320, (c) => {
          c.shadowColor = "rgba(10,5,2,.62)";
          c.shadowBlur = 16;
          c.shadowOffsetX = 1000;
          c.shadowOffsetY = 4;
          box(c, 22 - 1000, 22, 196, 272, 16, "#000");
        }),
      undefined,
      true,
    );
  function stamp(
    parent: Container3D,
    key: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    draw: (c: CanvasRenderingContext2D) => void,
  ) {
    const d = Math.min(app.renderer.resolution, 2, 3072 / w, 3072 / h);
    const mat = ink(
      key,
      () =>
        surface(w * d, h * d, (c) => {
          c.scale(d, d);
          draw(c);
        }),
      {},
    );
    return plane(
      parent,
      mat,
      x + w / 2 - app.screen.width / 2,
      app.screen.height / 2 - y - h / 2,
      z,
      w,
      h,
    );
  }
  function inspectionLift() {
    return m.short ? 11 : Math.min(23, m.handH * 0.15);
  }
  function makeHands(hits: ScreenHit[]) {
    if (!m.handH) {
      shownCards = new Map();
      return;
    }
    const ordered = sortedHand(s.players[0].hand),
      n = ordered.length;
    const now = performance.now();
    // A fresh deal flies in from the draw pile in the middle of the table.
    const key = s.round + "/" + (s.phase === "contract" ? "" : "hand");
    const dealing = key !== handKey && !reduced.matches && n > 0 && shownCards.size === 0;
    handKey = key;
    const pile = { x: m.w / 2, y: m.boardTop + (m.boardBottom - m.boardTop) * 0.42 };
    const width = m.cardW,
      height = m.handH,
      radius = Math.max(width * 7.5, m.w * 0.99);
    const span = Math.max(
      0,
      Math.min((n - 1) * width * 0.58, m.w - width * 1.38 - 2 * m.pad, m.w * 0.77),
    );
    const angle = Math.asin(span / (2 * radius)),
      sag = radius * (1 - Math.cos(angle));
    const baseline = m.h - m.footH - height * 0.49 - Math.min(16, sag * 0.3);
    ordered.forEach((card, i) => {
      const theta = n > 1 ? ((i / (n - 1)) * 2 - 1) * angle : 0;
      const x = m.w / 2 + Math.sin(theta) * radius,
        y = baseline + radius * (1 - Math.cos(theta));
      // While a skill waits for its choice, the set to play and the cards chosen stand raised.
      const selected = ui.selected.includes(card.id) || !!ui.choice?.chosen.includes(card.id),
        effects = ui.choice ? [] : (ui.effects.get(card.id) ?? []);
      const group = new Container3D();
      hand.addChild(group);
      const tilt = 5,
        rot = (-theta * 180) / Math.PI;
      group.rotationQuaternion.setEulerAngles(tilt, 0, rot);
      plane(group, shadowInk(), width * 0.05, -height * 0.05, -0.6, width * 1.12, height * 1.1);
      const edged = selected || effects.length;
      const rim = ink("rim-" + (selected ? "jade" : edged ? "gold" : "plain"), () =>
        surface(216, 300, (c, w, h) =>
          rounded(c, w, h, selected ? "#b6f5d0" : edged ? "#ffce5b" : "#9e8054"),
        ),
      );
      const edge = new Mesh3D(cube, rim);
      edge.scale.set(width * 0.493, height * 0.491, 1.6);
      group.addChild(edge);
      plane(group, rim, 0, 0, 1.8, width + (edged ? 6 : 1), height + (edged ? 6 : 1));
      const personal = effects.find((v) => v !== "縛り" && v !== "革命") ?? effects[0] ?? "";
      const face = ink("hand-" + card.id + "-" + personal, () => cardFace(card, personal));
      plane(group, face, 0, 0, 2.3, width, height);
      const lift = selected ? (m.short ? 12 : 20) : 0;
      const rest = { x, y: y - lift, z: 10 + i * 3, rot, scale: 1 };
      const entry: HandCard = {
        group,
        id: card.id,
        tilt,
        rest,
        target: rest,
        offset: zero(),
        start: now,
        duration: 0,
        shown: rest,
      };
      cards.push(entry);
      const before = shownCards.get(card.id);
      if (dealing) {
        entry.shown = {
          x: pile.x,
          y: pile.y,
          z: rest.z,
          rot: rot + (i % 2 ? 24 : -18),
          scale: 0.45,
        };
        retarget(entry, rest, 460, now + i * 55);
        sfx("deal", (i * 55 + 120) / 1000);
      } else if (before) {
        entry.shown = before;
        retarget(entry, rest, 300, now);
      } else if (shownCards.size && !reduced.matches) {
        entry.shown = { ...rest, y: rest.y + height * 0.8, scale: 0.9 };
        retarget(entry, rest, 380, now);
      } else place(entry, now);
      if (selected) {
        const jade = ink(
          "card-jade",
          () =>
            surface(248, 332, (c, w, h) => {
              c.shadowBlur = 16;
              c.shadowColor = "#6dffc0";
              box(c, 16, 16, w - 32, h - 32, 12, null, "#a8ffd8", 7);
            }),
          undefined,
          true,
        );
        jade.blendMode = BLEND_MODES.ADD;
        jade.depthMask = false;
        plane(group, jade, 0, 0, -0.9, width * 1.18, height * 1.14);
      }
      if (effects.length) {
        const halo = ink(
          "card-aura",
          () =>
            surface(248, 332, (c, w, h) => {
              c.shadowBlur = 12;
              c.shadowColor = "#ffca46";
              c.lineWidth = 6;
              box(c, 15, 15, w - 30, h - 30, 11, null, "#f9c551", 6);
            }),
          undefined,
          true,
        );
        halo.blendMode = BLEND_MODES.ADD;
        halo.depthMask = false;
        plane(group, halo, 0, 0, -1, width * 1.16, height * 1.12);
        const spark = ink("spark", glitter, undefined, true);
        spark.blendMode = BLEND_MODES.ADD;
        spark.depthMask = false;
        for (let k = 0; k < 3; k++) {
          const node = plane(group, spark, 0, 0, 3.1, 12, 12);
          stars.push({ node, k, i, width, height });
        }
      }
      const canPick = s.active === 0 && ["scout", "match"].includes(s.phase);
      const swap = ui.swaps.find((a) => a.out === card.id);
      // In a skill choice only the cards outside the set can be picked; for a Q bomber, only
      // those whose rank can be called.
      const choosable =
        !!ui.choice &&
        !ui.selected.includes(card.id) &&
        (ui.choice.skill !== "Q" || ui.variants.some((a) => a.call === card.rank));
      const command: Command | undefined = ui.choice
        ? choosable
          ? { pick: card.id }
          : undefined
        : ui.buying
          ? swap
          : canPick
            ? { pick: card.id }
            : { ui: "inspect", id: card.id };
      const verb = ui.choice
        ? { "7": "を渡す", "10": "を捨てる", Q: "のランクを指名", "8": "" }[ui.choice.skill]
        : ui.buying
          ? "を山へ戻す"
          : canPick
            ? "を選択"
            : "を確認";
      const label = card.id + verb + (effects.length ? "、発動可能 " + effects.join("・") : "");
      const cs = Math.cos(theta),
        sn = Math.sin(theta),
        cy = y - lift;
      const corners = [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ].map(([a, b]) => {
        const dx = (a * width) / 2,
          dy = ((b * height) / 2) * Math.cos((tilt * Math.PI) / 180);
        return { x: x + dx * cs - dy * sn, y: cy + dx * sn + dy * cs };
      });
      // Retain the resting footprint as the inspected card rises under the pointer.
      const raisedCorners = corners.map((p, index) =>
        index < 2
          ? {
              x: x + (p.x - x) * 1.055,
              y: cy + (p.y - cy) * 1.055 - inspectionLift(),
            }
          : p,
      );
      hits.push({
        corners,
        raisedCorners,
        label,
        command,
        disabled: !command,
        card: card.id,
        pressed: canPick ? selected : undefined,
      });
    });
  }
  function prepare() {
    const { width: w, height: h } = app.screen;
    camera.aspect = w / h;
    camera.orthographicSize = h / 2;
    shownCards = new Map(cards.map((c) => [c.id, c.shown]));
    for (const layer of [fixed, hand, popup, announcement, focus]) destroyChildren(layer);
    cards = [];
    stars = [];
    titleCardsShown = [];
  }
  function showTitle(page: TitlePage, difficulty: Difficulty) {
    prepare();
    const { width: w, height: h } = app.screen;
    const menu = titleLayout(w, h, page, difficulty);
    stamp(fixed, "title", 0, 0, 0, w, h, (c) => titleFace(c, menu));
    if (!menu.guide) {
      const cw = menu.cardWidth * menu.scale,
        ch = cw * 1.389;
      const gilding = ink("title-card-edge", () =>
        surface(2, 2, (c) => {
          c.fillStyle = "#ad8e56";
          c.fillRect(0, 0, 2, 2);
        }),
      );
      titleCards.forEach((card, i) => {
        const offset = i - 1.5;
        const x = menu.x + menu.fanX * menu.scale + offset * cw * 0.34;
        const y = menu.y + menu.fanY * menu.scale + (offset * offset * 0.06 + offset * 0.03) * cw;
        const group = new Container3D();
        hand.addChild(group);
        group.position.set(x - w / 2, h / 2 - y, 62 + i * cw * 0.18);
        group.rotationQuaternion.setEulerAngles(13, -9 + i * 3, 4 - offset * 15);
        titleCardsShown.push({ group, x: x - w / 2, y: h / 2 - y, z: 62 + i * cw * 0.18, i });
        const shadow = shadowInk();
        plane(group, shadow, cw * 0.06, -ch * 0.06, -2.5, cw * 1.14, ch * 1.12);
        const edge = new Mesh3D(cube, gilding);
        edge.scale.set(cw * 0.49, ch * 0.49, 1.7);
        group.addChild(edge);
        const face = card
          ? ink("hand-" + card.id + "-", () => cardFace(card))
          : ink("title-back", back);
        plane(group, face, 0, 0, 2, cw, ch);
      });
    }
    return { hits: menu.hits, reading: menu.reading };
  }
  function update(state: PlayerView, model: BoardModel) {
    s = state;
    ui = model;
    prepare();
    if (cache.has("title"))
      for (const key of ["title", "title-back", "title-card-edge"]) releaseInk(key);
    const { width: w, height: h } = app.screen;
    m = hudLayout(w, h, s, ui);
    const hits: ScreenHit[] = [];
    let reading = "";
    stamp(fixed, "header", 0, 0, 205, w, m.headerH, (c) => header(c, m, s, hits));
    makeHands(hits);
    stamp(fixed, "footer", 0, h - m.footH, 207, w, m.footH, (c) => footer(c, m, s, ui, hits));
    if (ui.page === "round") {
      // The round's banner spans the screen over a lighter veil; a tap anywhere closes it.
      plane(
        popup,
        ink(
          "veil-light",
          () =>
            surface(2, 2, (c) => {
              c.fillStyle = "rgba(7,18,18,.42)";
              c.fillRect(0, 0, 2, 2);
            }),
          undefined,
          true,
        ),
        0,
        0,
        320,
        w,
        h,
      );
      hits.length = 0;
      const bh = Math.min(h * 0.4, m.short ? 170 : 260, w * 0.6);
      stamp(popup, "round", 0, (h - bh) / 2, 400, w, bh, (c) => {
        reading = roundBanner(c, w, bh, s);
      });
      hits.push({ x: 0, y: 0, w, h, label: "カードドラフトへ", command: { ui: "close" } });
    } else if (ui.page) {
      // A screen-sized mesh occludes the game and captures input while the folio is open.
      plane(
        popup,
        ink(
          "veil",
          () =>
            surface(2, 2, (c) => {
              c.fillStyle = "rgba(7,18,18,.74)";
              c.fillRect(0, 0, 2, 2);
            }),
          undefined,
          true,
        ),
        0,
        0,
        320,
        w,
        h,
      );
      hits.length = 0;
      const mw = Math.min(w - 14, 650),
        mh = Math.min(h - 14, ui.page === "menu" ? (m.short ? 252 : 322) : 428);
      const rect = { x: (w - mw) / 2, y: (h - mh) / 2, w: mw, h: mh };
      stamp(popup, "menu", rect.x, rect.y, 400, mw, mh, (c) => {
        reading = modal(c, m, s, ui, hits, rect);
      });
    }
    // The phase banner waits for the round's announcement to close.
    const key = ui.page === "round" ? bannerKey : s.round + "/" + s.phase;
    if (key !== bannerKey) {
      bannerTime = performance.now();
      bannerKey = key;
    }
    const bw = Math.min(w * 0.86, 557),
      bh = Math.min(m.short ? 82 : 114, bw * 0.26);
    activeBanner = stamp(announcement, "phase", (w - bw) / 2, (h - bh) / 2, 490, bw, bh, (c) =>
      phaseBanner(c, bw, bh, s),
    );
    const sheen = ink(
      "banner-sheen",
      () =>
        surface(160, 128, (c, sw, sh) => {
          const g = c.createLinearGradient(0, 0, sw, 0);
          g.addColorStop(0, "rgba(255,240,200,0)");
          g.addColorStop(0.5, "rgba(255,244,214,.55)");
          g.addColorStop(1, "rgba(255,240,200,0)");
          c.fillStyle = g;
          c.fillRect(0, 0, sw, sh);
        }),
      undefined,
      true,
    );
    sheen.blendMode = BLEND_MODES.ADD;
    sheen.depthMask = false;
    bannerSheen = plane(announcement, sheen, 0, 0, 495, bh * 0.9, bh * 0.86);
    tick(performance.now());
    return { hits, metrics: m, reading };
  }
  // Keyboard focus and pointer hover raise a card; the glow for other targets is drawn by the FX layer.
  function noteFocus(hit: Target | null | undefined, _keyboard = false) {
    const id = hit?.card ?? null;
    const now = performance.now();
    for (const p of cards) {
      const on = p.id === id || (ui.inspected === p.id && !id);
      const next = on
        ? { ...p.rest, y: p.rest.y - inspectionLift(), z: 103, scale: 1.055 }
        : p.rest;
      if (next.y !== p.target.y || next.scale !== p.target.scale || next.z !== p.target.z)
        retarget(p, next, 140, now);
    }
  }
  function titleTick(now: number) {
    if (reduced.matches || !titleCardsShown.length) return false;
    for (const c of titleCardsShown) {
      const k = now / 1000 + c.i * 0.9;
      c.group.position.set(c.x + Math.sin(k * 0.7) * 3, c.y + Math.sin(k * 1.1) * 7, c.z);
      const offset = c.i - 1.5;
      c.group.rotationQuaternion.setEulerAngles(
        13 + Math.sin(k * 0.8) * 2.5,
        -9 + c.i * 3 + Math.sin(k * 0.6) * 4,
        4 - offset * 15 + Math.sin(k * 0.9) * 1.6,
      );
    }
    return true;
  }
  function tick(now: number) {
    if (!m || !activeBanner) return false;
    let moving = false;
    for (const c of cards) moving = place(c, now) || moving;
    const age = now - bannerTime,
      duration = reduced.matches ? 1150 : 1490;
    const showing = !ui.page && age >= 0 && age < duration;
    activeBanner.visible = showing;
    bannerSheen.visible = showing && !reduced.matches;
    if (showing) {
      const full = Math.min(m.short ? 82 : 114, Math.min(m.w * 0.86, 557) * 0.26) / 2,
        bw = Math.min(m.w * 0.86, 557);
      const enter = Math.min(1, age / 260),
        exit = Math.max(0, (age - (duration - 220)) / 220);
      const back = 1 + 2.2 * (enter - 1) ** 3 + 1.2 * (enter - 1) ** 2;
      activeBanner.scale.y = reduced.matches
        ? full
        : full * Math.max(0.02, Math.min(1.04, back) * (1 - exit));
      activeBanner.scale.x = reduced.matches
        ? bw / 2
        : (bw / 2) * (0.82 + 0.18 * Math.min(1, back)) * (1 + exit * 0.06);
      const sweep = Math.max(0, Math.min(1, (age - 220) / 620));
      bannerSheen.position.x = (sweep - 0.5) * bw * 1.05;
      bannerSheen.position.y = activeBanner.position.y;
      bannerSheen.visible &&= sweep > 0 && sweep < 1;
    }
    const dynamic = stars.length > 0 && !ui.page && !reduced.matches;
    if (dynamic || reduced.matches) {
      for (const a of stars) {
        const t = (reduced.matches ? 0.36 : now / 1150) + a.i * 0.21 + a.k * 0.31;
        const p = ((t % 1) + 1) % 1,
          strength = 0.32 + 0.68 * Math.sin(Math.PI * p) ** 2;
        const size = (a.width * 0.2 + 10) * strength;
        // Keep two glints above the cards, where the next card in the fan cannot cover them.
        const x = a.k === 1 ? (-0.27 + 0.67 * p) * a.width : -a.width * 0.45;
        const y =
          a.k === 0
            ? a.height * 0.51 + 3 * strength
            : a.k === 1
              ? a.height * 0.505
              : (0.43 - 0.65 * p) * a.height;
        a.node.position.set(x, y, 3.2);
        a.node.scale.set(size / 2, size / 2, 1);
      }
    }
    return showing || dynamic || moving;
  }
  return {
    showTitle,
    titleTick,
    update,
    tick,
    noteFocus,
    reduced,
    destroy() {
      for (const p of [fixed, hand, popup, announcement, focus]) p.destroy({ children: true });
      for (const key of cache.keys()) releaseInk(key);
      quad.destroy();
      cube.destroy();
      camera.destroy();
    },
  };
}
