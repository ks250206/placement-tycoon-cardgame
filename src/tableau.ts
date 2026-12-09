import type { Card, Difficulty, Phase, PlayerView, Skill, TableEffect } from "./model.ts";
import type {
  BoardModel,
  ClearingTrick,
  Point,
  Rect,
  ScreenHit,
  Tableau,
  Target,
  TitlePage,
} from "./board/types.ts";
import type { GameEvent } from "./board/events.ts";
import { refreshCanvasTexture } from "./board/texture.ts";
import { Application, BaseTexture, type Renderer, utils } from "pixi.js";
import {
  Camera,
  Color,
  Container3D,
  Light,
  LightType,
  LightingEnvironment,
  Mesh3D,
  MeshGeometry3D,
  Point3D,
  StandardMaterial,
  StandardMaterialAlphaMode,
  StandardMaterialTexture,
} from "pixi3d/pixi7";
import { clearedTrick, hasTurn } from "./board/presentation.ts";
import { foreground } from "./board/foreground.ts";
import { createFx, seatHues } from "./board/fx.ts";
import { gameEvents } from "./board/events.ts";
import { seatRect } from "./board/hud.ts";
import { play as sfx, type Cue } from "./board/sound.ts";
import { factions } from "./economy.ts";
import { defaultSetup } from "./game.ts";
// The round tracker spreads the default number of rounds over the same printed strip.
const roundStep = 868 / (defaultSetup.rounds - 1);
import { centerBoard, seatBoard, matSize, seats } from "./board/layout.ts";
import {
  surface,
  wood,
  back,
  coinFace,
  cardFace,
  lacquers,
  shadow,
  box,
  text,
  frame as printedFrame,
} from "./board/print.ts";

// Extrude the silhouette with a chamfer on both faces, in local X/Y with feet at Y=0.
function workerGeometry() {
  const outline = [
    [-0.43, 0],
    [-0.5, 0.08],
    [-0.28, 0.44],
    [-0.46, 0.37],
    [-0.57, 0.49],
    [-0.32, 0.7],
    [-0.16, 0.73],
    [-0.18, 0.86],
    [-0.13, 0.97],
    [0, 1.02],
    [0.13, 0.97],
    [0.18, 0.86],
    [0.16, 0.73],
    [0.32, 0.7],
    [0.57, 0.49],
    [0.46, 0.37],
    [0.28, 0.44],
    [0.5, 0.08],
    [0.43, 0],
    [0.18, 0],
    [0, 0.25],
    [-0.18, 0],
  ];
  const positions: number[] = [],
    normals: number[] = [];
  function tri(a: number[], b: number[], c: number[]) {
    const u = b.map((n, i) => n - a[i]),
      v = c.map((n, i) => n - a[i]),
      n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const len = Math.hypot(...n);
    positions.push(...a, ...b, ...c);
    for (let i = 0; i < 3; i++) normals.push(...n.map((k) => k / len));
  }
  const rings = [
    [-0.17, 0.93],
    [-0.13, 1],
    [0.13, 1],
    [0.17, 0.93],
  ].map(([z, k]) => outline.map(([x, y]) => [x * k, (y - 0.49) * k + 0.49, z]));
  const indices = utils.earcut(outline.flat());
  for (let j = 0; j < indices.length; j += 3) {
    const [a, b, c] = indices.slice(j, j + 3);
    tri(rings[3][a], rings[3][b], rings[3][c]);
    tri(rings[0][c], rings[0][b], rings[0][a]);
  }
  for (let j = 0; j < 3; j++)
    for (let i = 0; i < outline.length; i++) {
      const k = (i + 1) % outline.length;
      tri(rings[j][i], rings[j + 1][k], rings[j][k]);
      tri(rings[j][i], rings[j + 1][i], rings[j + 1][k]);
    }
  const geometry = new MeshGeometry3D();
  geometry.positions = { buffer: new Float32Array(positions), normalized: false };
  geometry.normals = { buffer: new Float32Array(normals), normalized: false };
  geometry.indices = {
    buffer: Uint16Array.from({ length: positions.length / 3 }, (_, i) => i),
    normalized: false,
  };
  return geometry;
}
// Clip projected table and hand hit areas where the opaque status and action panels cover them.
function clipAtY(points: Point[], boundary: number, sign: number): Point[] {
  const clipped = [];
  for (let i = 0; i < points.length; i++) {
    const a = points[(i + points.length - 1) % points.length],
      b = points[i];
    const inside = sign * (b.y - boundary) >= 0;
    if (inside !== sign * (a.y - boundary) >= 0) {
      const t = (boundary - a.y) / (b.y - a.y);
      clipped.push({ x: a.x + t * (b.x - a.x), y: boundary });
    }
    if (inside) clipped.push(b);
  }
  return clipped;
}
// SwiftShader and llvmpipe run WebGL on the CPU, where every pixel and every lit surface costs
// time that a GPU would not spend.
const glOf = (app: Application) => (app.renderer as Renderer).gl;
function softwareRendered(gl: WebGLRenderingContext) {
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  const name = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : "";
  return /swiftshader|llvmpipe|softpipe|software/i.test(name);
}
export function mountTableau(
  host: HTMLElement,
  onTargets: (hits: Target[], description: string) => void,
): Tableau {
  const app = new Application<HTMLCanvasElement>({
    width: 1440,
    height: 620,
    backgroundColor: 0x422a1c,
    antialias: true,
    autoStart: false,
    resolution: Math.min(devicePixelRatio, 2),
    powerPreference: "low-power",
  });
  // Without a GPU the table keeps play responsive by drawing one pixel per CSS pixel and
  // leaving its wooden slabs unlit. Some browsers hide the renderer's name, so the first
  // frame is drawn again once its shaders and textures are ready, and timed until its pixels
  // exist. A GPU finishes that frame in a few milliseconds.
  const gl = glOf(app);
  let software = softwareRendered(gl),
    calibrated = software;
  if (software) app.renderer.resolution = 1;
  function calibrate() {
    if (calibrated) return;
    calibrated = true;
    const pixel = new Uint8Array(4);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
    const start = performance.now();
    app.render();
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
    if (performance.now() - start < 20) return;
    software = true;
    app.renderer.resolution = 1;
    app.renderer.resize(app.screen.width, app.screen.height);
    app.render();
  }
  const frontRoot = new Container3D();
  const front = foreground(app, frontRoot);
  const fx = createFx(() => front.reduced.matches);
  const camera = Camera.main,
    materials = new Map<string, StandardMaterial>(),
    geometries = new Map<string, MeshGeometry3D>(),
    revisions = new Map<string, string | HTMLCanvasElement>(),
    root = new Container3D(),
    dynamicRoot = new Container3D();
  // 2D effects sit between the table and the HUD, and again above the HUD.
  app.stage.addChild(root, fx.world, frontRoot, fx.top);
  root.addChild(dynamicRoot);
  const lights: Light[] = [];
  function light(x: number, y: number, z: number, intensity: number) {
    const l = new Light();
    l.type = LightType.directional;
    l.position.set(x, y, z);
    l.transform.updateTransform();
    l.transform.lookAt(new Point3D(0, 0, 0));
    l.intensity = intensity;
    root.addChild(l);
    LightingEnvironment.main.lights.push(l);
    lights.push(l);
  }
  light(-7, 11, 7, 3.1);
  light(4, 8, -3, 1.4);
  function paint(hex: string, lit = false) {
    const key = hex + lit;
    const cached = materials.get(key);
    if (cached) return cached;
    const m = new StandardMaterial();
    m.doubleSided = true;
    m.unlit = !lit;
    m.baseColor = Color.fromHex(hex);
    if (lit) {
      m.baseColor.r **= 2.2;
      m.baseColor.g **= 2.2;
      m.baseColor.b **= 2.2;
    }
    m.roughness = 0.61;
    m.metallic = 0;
    materials.set(key, m);
    return m;
  }
  function printed(key: string, make: () => HTMLCanvasElement) {
    const cached = materials.get(key);
    if (cached) return cached;
    const m = new StandardMaterial();
    m.doubleSided = true;
    m.unlit = true;
    m.baseColorTexture = new StandardMaterialTexture(BaseTexture.from(make()));
    materials.set(key, m);
    return m;
  }
  // Soft contact shadows ground the pieces on printed surfaces.
  function shade() {
    const cached = materials.get("shade");
    if (cached) return cached;
    const m = new StandardMaterial();
    m.doubleSided = true;
    m.unlit = true;
    m.alphaMode = StandardMaterialAlphaMode.blend;
    m.depthMask = false;
    m.baseColorTexture = new StandardMaterialTexture(
      BaseTexture.from(
        surface(128, 128, (c, w, h) => {
          const g = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
          g.addColorStop(0, "rgba(22,11,4,.62)");
          g.addColorStop(0.45, "rgba(22,11,4,.32)");
          g.addColorStop(1, "rgba(22,11,4,0)");
          c.fillStyle = g;
          c.fillRect(0, 0, w, h);
        }),
      ),
    );
    materials.set("shade", m);
    return m;
  }
  function blob(parent: Container3D, x: number, y: number, z: number, w: number, d: number) {
    return sheet(parent, shade(), x, y, z, w, d);
  }
  function reprint(
    key: string,
    revision: string | HTMLCanvasElement,
    draw: () => HTMLCanvasElement,
  ) {
    if (!materials.has(key)) {
      revisions.set(key, revision);
      return printed(key, draw);
    }
    const material = materials.get(key)!;
    if (revisions.get(key) !== revision) {
      refreshCanvasTexture(material.baseColorTexture!.baseTexture, draw());
      revisions.set(key, revision);
    }
    return material;
  }
  function shape(
    parent: Container3D,
    type: "cube" | "plane" | "worker" | "coin" | "disc",
    material: StandardMaterial,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    angle = 0,
  ) {
    if (!geometries.has(type)) {
      if (type === "worker") geometries.set(type, workerGeometry());
      else {
        const prototype =
          type === "plane"
            ? Mesh3D.createPlane(material)
            : type === "coin"
              ? Mesh3D.createCylinder(material, { radialSegments: 40 })
              : type === "disc"
                ? Mesh3D.createCircle(material, { segments: 40 })
                : Mesh3D.createCube(material);
        geometries.set(type, prototype.geometry);
        prototype.destroy();
      }
    }
    const mesh = new Mesh3D(geometries.get(type)!, material);
    mesh.position.set(x / 100, y / 100, z / 100);
    mesh.scale.set(w / 100, h / 100, d / 100);
    if (angle) mesh.rotationQuaternion.setEulerAngles(0, angle, 0);
    parent.addChild(mesh);
    return mesh;
  }
  function slab(
    parent: Container3D,
    x: number,
    y: number,
    z: number,
    w: number,
    height: number,
    d: number,
    color: string,
    angle = 0,
  ) {
    return shape(
      parent,
      "cube",
      paint(color, !software),
      x,
      y + height / 2,
      z,
      w / 2,
      height / 2,
      d / 2,
      angle,
    );
  }
  function sheet(
    parent: Container3D,
    mat: StandardMaterial,
    x: number,
    y: number,
    z: number,
    w: number,
    d: number,
    angle = 0,
  ) {
    return shape(parent, "plane", mat, x, y, z, w / 2, 1, d / 2, angle);
  }
  function token(
    parent: Container3D,
    x: number,
    z: number,
    base: number,
    size: number,
    seat: number,
    angle = 0,
  ) {
    return shape(
      parent,
      "worker",
      paint(lacquers[seat], true),
      x,
      base,
      z,
      size,
      size,
      size,
      angle,
    );
  }
  function coins(
    parent: Container3D,
    x: number,
    z: number,
    base: number,
    size: number,
    count: number,
  ) {
    // A ridged edge and a separately stamped face keep the stacks readable from each camera angle.
    const side = printed("coin-edge-" + count, () =>
      surface(128, count * 9, (c, w, h) => {
        const g = c.createLinearGradient(0, 0, w, 0);
        g.addColorStop(0, "#a46f2e");
        g.addColorStop(0.37, "#edc367");
        g.addColorStop(0.68, "#b28234");
        g.addColorStop(1, "#926424");
        c.fillStyle = g;
        c.fillRect(0, 0, w, h);
        for (let y = 0; y < h; y += 9) {
          c.fillStyle = "#7c5327";
          c.fillRect(0, y, w, 2);
          c.fillStyle = "#e7c372";
          c.fillRect(0, y + 2, w, 1);
        }
        c.fillStyle = "#ffdc9740";
        for (let x = 0; x < w; x += 4) c.fillRect(x, 0, 1, h);
      }),
    );
    shape(parent, "coin", side, x, base + count * 3, z, size / 2, count * 6, size / 2);
    shape(
      parent,
      "disc",
      printed("coin", coinFace),
      x,
      base + count * 6 + 0.8,
      z,
      size * 0.5,
      size * 0.5,
      1,
    ).rotationQuaternion.setEulerAngles(90, 0, 0);
  }
  function deck(parent: Container3D, x: number, z: number, base: number, size: number) {
    const h = size * 1.36;
    for (let i = 0; i < 4; i++) {
      slab(parent, x, base + i * 4, z, size, 3, h, "#c6af80", -7);
      slab(parent, x, base + i * 4 + 3, z, size, 1, h, "#5a4733", -7);
    }
    sheet(parent, printed("back", back), x, base + 16.5, z, size, h, -7);
  }
  function card(
    parent: Container3D,
    p: { card: Card; size: number; x: number; z: number; turn?: number },
    base: number,
  ) {
    const group = new Container3D();
    parent.addChild(group);
    group.position.set(p.x / 100, base / 100, p.z / 100);
    slab(group, 0, 0, 0, p.size, 3, p.size * 1.36, "#a4895e", p.turn ?? 0);
    sheet(
      group,
      printed(p.card.id, () => cardFace(p.card)),
      0,
      3.3,
      0,
      p.size,
      p.size * 1.36,
      p.turn ?? 0,
    );
    return group;
  }
  const timber = wood();
  const portraitSeats = [
    [-455, -756],
    [455, -756],
    [-455, 794],
    [455, 794],
  ];
  const isPortrait = () => host.clientWidth / host.clientHeight < 1.12;
  const currentSeats = () => (isPortrait() ? portraitSeats : seats);
  const playerBoards: Container3D[] = [];
  let roundMarker: Container3D;
  function floorArt(portrait: boolean) {
    return surface(2040, 1260, (c) => {
      const w = 3400,
        h = 2100;
      c.scale(0.6, 0.6);
      c.drawImage(timber, 0, 0, w, h);
      const shade = c.createRadialGradient(1040, 490, 50, 1200, 700, 1400);
      shade.addColorStop(0, "rgba(255,208,121,.10)");
      shade.addColorStop(0.7, "rgba(29,16,15,.04)");
      shade.addColorStop(1, "rgba(18,10,9,.60)");
      c.fillStyle = shade;
      c.fillRect(0, 0, w, h);
      const under = (x: number, z: number, w: number, d: number) => {
        c.save();
        c.shadowColor = "rgba(23,11,7,.86)";
        c.shadowBlur = 17;
        c.shadowOffsetY = 13;
        c.fillStyle = "#3d291e";
        c.fillRect(1700 + x - w / 2, 1050 + z - d / 2, w, d);
        c.restore();
      };
      under(0, 0, 1404, 853);
      under(0, portrait ? -505 : -527, 1170, 105);
      shadow(c, 2650, 442, 180, 90);
      shadow(c, 620, 438, 173, 86);
      (portrait ? portraitSeats : seats).forEach(([x, z]) => under(x, z, ...matSize));
    });
  }
  sheet(
    root,
    printed("surround", () => timber),
    0,
    -9,
    0,
    5200,
    4200,
  );
  const floor = sheet(
    root,
    printed("table", () => floorArt(false)),
    0,
    -6,
    0,
    3400,
    2100,
  );
  const boardBase = new Container3D();
  root.addChild(boardBase);
  slab(boardBase, 0, -4, 0, 1407, 15, 858, "#633c21");
  slab(boardBase, 0, 11, 0, 1404, 5, 855, "#cfa466");
  slab(boardBase, 0, 16, 0, 1400, 4, 850, "#88683f");
  // A leather-bound ledger and a porcelain cup sit beyond the four player boards.
  const book = new Container3D();
  root.addChild(book);
  book.position.set(-10.6, 0, -6.8);
  book.rotationQuaternion.setEulerAngles(0, 18, 0);
  slab(book, 0, 0, 0, 292, 8, 315, "#55352a");
  slab(book, 0, 8, 0, 280, 34, 306, "#c09a66");
  slab(book, 0, 42, 0, 292, 8, 315, "#673e2d");
  sheet(
    book,
    printed("leather", () =>
      surface(292, 315, (c, w, h) => {
        c.fillStyle = "#663d2d";
        c.fillRect(0, 0, w, h);
        printedFrame(c, w, h);
        text(c, "♜", w / 2, h * 0.45, 63, "#bf955c");
        text(c, "LEDGER", w / 2, h * 0.65, 23, "#e0c391");
      }),
    ),
    0,
    51,
    0,
    292,
    315,
  );
  const cupX = 1075,
    cupZ = -650;
  shape(root, "coin", paint("#bead88", true), cupX, 3, cupZ, 123, 9, 116);
  shape(root, "coin", paint("#efdfba", true), cupX, 10, cupZ, 119, 9, 112);
  shape(root, "coin", paint("#c6a15e", true), cupX, 17, cupZ, 86, 10, 83);
  shape(root, "coin", paint("#ece1c9", true), cupX, 58, cupZ, 82, 90, 82);
  shape(root, "coin", paint("#c69e5c", true), cupX, 105, cupZ, 84, 7, 84);
  shape(root, "coin", paint("#f3e3c6"), cupX, 109, cupZ, 81, 3, 81);
  shape(
    root,
    "disc",
    printed("coffee", () =>
      surface(160, 160, (c, w, h) => {
        const g = c.createRadialGradient(72, 68, 18, 80, 80, 78);
        g.addColorStop(0, "#311d15");
        g.addColorStop(0.85, "#502a17");
        g.addColorStop(1, "#a47748");
        c.fillStyle = g;
        c.fillRect(0, 0, w, h);
        c.strokeStyle = "#bc9166";
        c.lineWidth = 2;
        c.beginPath();
        c.arc(80, 80, 71, 0.05, 0.81);
        c.stroke();
      }),
    ),
    cupX,
    111,
    cupZ,
    75,
    75,
    1,
  ).rotationQuaternion.setEulerAngles(90, 0, 0);
  shape(root, "coin", paint("#e0cfae", true), cupX + 87, 83, cupZ, 34, 12, 24);
  shape(root, "coin", paint("#543827"), cupX + 90, 90, cupZ, 18, 2, 11);
  const tracker = new Container3D();
  root.addChild(tracker);
  slab(tracker, 0, 1, -527, 1170, 13, 105, "#634629");
  sheet(
    tracker,
    printed("tracker", () =>
      surface(1170, 105, (c, w, h) => {
        c.fillStyle = "#303c3d";
        c.fillRect(0, 0, w, h);
        printedFrame(c, w, h);
        text(c, "ROUND", 104, 53, 23, "#e7cf99");
        for (let i = 0; i < defaultSetup.rounds; i++) {
          const x = 221 + i * roundStep;
          box(c, x - 24, 27, 48, 49, 8, "#243235", "#9a855b");
          text(c, i + 1, x, 54, 23, "#ebd3a1");
        }
      }),
    ),
    0,
    15,
    -527,
    1170,
    105,
  );
  host.append(app.view);
  app.view.setAttribute("aria-hidden", "true");
  interface Pose {
    angle: number;
    spread: number;
    back: number;
    edge: number;
    zoom: number;
  }
  interface Flight {
    mesh: Container3D;
    x: number;
    z: number;
    lift: number;
    rest: [number, number, number];
    start: number;
    duration: number;
    kind: "card" | "worker" | "plain";
    spin: number;
    scale: number;
    landed?: boolean;
    reveal?: boolean;
    land?: () => void;
  }
  let layout: ReturnType<typeof centerBoard>,
    state: PlayerView,
    ui: BoardModel,
    frontLayout: ReturnType<typeof front.update>,
    targets: Target[] = [],
    lastPhase: Phase | null = null,
    lastRound = 0;
  let flat = false,
    ended = false,
    frame = 0,
    waiting: ReturnType<typeof setTimeout> | undefined,
    previous = new Set<string>(),
    animated: Flight[] = [];
  let panX = 0,
    panY = 0,
    lastDraw = 0,
    shaking = false;
  let hoveredCard: string | null = null;
  let titlePage: TitlePage | null = null,
    titleDifficulty: Difficulty = "normal";
  // A game started from the title is new even when its first view matches the old one.
  let fresh = true;
  let titleLayout: ReturnType<typeof front.showTitle>;
  let clearing: (ClearingTrick & { since: number }) | null = null;
  let movingPile: Container3D;
  let pose: Pose | null = null,
    poseFrom: Pose | null = null,
    poseTo: Pose | null = null,
    poseStart = 0,
    screenKey = "";
  const poseKeys = ["angle", "spread", "back", "edge", "zoom"] as const;
  const motion = () => !front.reduced.matches;

  function stageProps() {
    const { width, height } = app.screen;
    const portrait = width / height < 1.12,
      match = state.phase === "match";
    const places = currentSeats();
    playerBoards.forEach((mat, i) => {
      mat.visible = !portrait;
      mat.position.set(places[i][0] / 100, 0, places[i][1] / 100);
    });
    tracker.visible = !portrait && !match;
    roundMarker.visible = tracker.visible;
    tracker.z = 0;
    roundMarker.z = 0;
    floor.material = printed(portrait || match ? "bare-table" : "table", () =>
      portrait || match ? timber : floorArt(false),
    );
  }
  function targetPose(): Pose {
    const { width, height } = app.screen;
    const portrait = width / height < 1.12;
    return {
      angle: flat ? 6 : state.phase === "match" ? 39 : 31,
      spread: portrait ? layout.width / 200 + 0.04 : 10.96,
      back: tracker.visible ? -5.89 : -4.34,
      edge: state.phase === "market" ? 5.77 : 4.31,
      zoom: ui.zoom ? 1.52 : 1,
    };
  }
  // Phase changes glide the camera between framings instead of cutting.
  function currentPose(now: number): Pose {
    if (!poseTo || !poseFrom) return pose!;
    const t = Math.min(1, (now - poseStart) / 760);
    if (t >= 1) {
      pose = poseTo;
      poseTo = poseFrom = null;
      return pose;
    }
    const e = t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2,
      from = poseFrom,
      to = poseTo;
    const mix = (k: (typeof poseKeys)[number]) => from[k] + (to[k] - from[k]) * e;
    pose = {
      angle: mix("angle"),
      spread: mix("spread"),
      back: mix("back"),
      edge: mix("edge"),
      zoom: mix("zoom"),
    };
    return pose;
  }
  function applyCamera(p: Pose, now = performance.now()) {
    const { width, height } = app.screen,
      m = frontLayout.metrics;
    const dist = 36,
      angle = (p.angle * Math.PI) / 180;
    camera.near = 14;
    camera.far = 78;
    camera.aspect = width / height;
    camera.position.set(0, dist * Math.cos(angle), dist * Math.sin(angle));
    camera.transform.updateTransform();
    camera.transform.lookAt(new Point3D(0, 0, 0));
    camera.obliqueness = { x: 0, y: 0 };
    camera.fieldOfView = 40;
    const corners = [
      [-p.spread, p.back],
      [p.spread, p.back],
      [-p.spread, p.edge],
      [p.spread, p.edge],
    ];
    const screen = () => corners.map(([x, z]) => camera.worldToScreen(x, 0.14, z));
    const pts = screen(),
      xs = pts.map((q) => q.x),
      ys = pts.map((q) => q.y);
    const factor =
      Math.min(
        (width - (width / height < 1.12 ? 3 : 18)) / (Math.max(...xs) - Math.min(...xs)),
        (m.boardBottom - m.boardTop) / (Math.max(...ys) - Math.min(...ys)),
      ) * p.zoom;
    camera.fieldOfView = (2 * Math.atan(Math.tan(Math.PI / 9) / factor) * 180) / Math.PI;
    const y = screen().map((q) => q.y);
    const shake = fx.shakeOffset(now);
    camera.obliqueness = {
      x: (-2 * (panX + shake.x)) / width,
      y:
        (m.boardTop + m.boardBottom - Math.min(...y) - Math.max(...y) + 2 * (panY + shake.y)) /
        height,
    };
    const c = camera.worldToScreen(0, 0.2, 0),
      e = camera.worldToScreen(6.5, 0.2, 0);
    fx.setLamp(
      c.x,
      c.y,
      Math.max(170, Math.abs(e.x - c.x) * 1.55),
      state.phase === "match" ? 1 : 0.7,
    );
  }
  function fitCamera(now = performance.now()) {
    stageProps();
    const target = targetPose(),
      size = app.screen.width + "x" + app.screen.height;
    if (!pose || !motion() || size !== screenKey) {
      pose = target;
      poseTo = poseFrom = null;
    } else if (poseKeys.some((k) => Math.abs(target[k] - (poseTo ?? pose!)[k]) > 1e-6)) {
      poseFrom = { ...currentPose(now) };
      poseTo = target;
      poseStart = now;
    }
    screenKey = size;
    applyCamera(currentPose(now), now);
  }
  function projectTargets() {
    const { width, height } = app.screen;
    const world: ScreenHit[] =
      titlePage || ui.page
        ? []
        : layout.targets.map((t) => ({
            ...t,
            board: true,
            disabled: t.disabled || (state.active !== 0 && !(t.command && "group" in t.command)),
            corners: [
              [0, 0],
              [1, 0],
              [1, 1],
              [0, 1],
            ].map(([a, b]) =>
              camera.worldToScreen((t.x + t.w * a) / 100, t.height / 100, (t.z + t.h * b) / 100),
            ),
          }));
    const overlay = titlePage ? titleLayout : frontLayout;
    targets = [...world, ...overlay.hits].flatMap((t) => {
      let points: Point[] | undefined;
      let bounds: Rect;
      if ("corners" in t) {
        const corners = t.card === hoveredCard && t.raisedCorners ? t.raisedCorners : t.corners;
        points = clipAtY(
          clipAtY(corners, frontLayout.metrics.headerH, 1),
          height - frontLayout.metrics.footH,
          -1,
        );
        if (points.length < 3) return [];
        const xs = points.map((p) => p.x),
          ys = points.map((p) => p.y);
        const x = Math.min(...xs),
          y = Math.min(...ys);
        bounds = { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
      } else bounds = t;
      const { x, y, w, h } = bounds;
      return {
        ...t,
        x,
        y,
        w,
        h,
        points,
        style: {
          left: (x / width) * 100 + "%",
          top: (y / height) * 100 + "%",
          width: (w / width) * 100 + "%",
          height: (h / height) * 100 + "%",
          clipPath: points
            ? "polygon(" +
              points
                .map((p) => ((p.x - x) / w) * 100 + "% " + ((p.y - y) / h) * 100 + "%")
                .join(",") +
              ")"
            : undefined,
        },
      };
    });
    onTargets(targets, overlay.reading);
  }
  // The market card being bought stays marked while a hand card is chosen for it.
  function buyingMark() {
    const hit =
      !titlePage && ui?.buying
        ? targets.find(
            (t) =>
              t.command &&
              "ui" in t.command &&
              t.command.ui === "buy" &&
              t.command.id === ui.buying,
          )
        : undefined;
    return hit ? (hit.points ? { points: hit.points } : { rect: hit }) : null;
  }
  function project() {
    if (ended) return;
    fx.resize(app.screen.width, app.screen.height);
    if (titlePage) {
      titleLayout = front.showTitle(titlePage, titleDifficulty);
      fx.highlight(null);
      projectTargets();
      drawFrame(performance.now());
      return;
    }
    if (!layout) return;
    if (layout.portrait !== isPortrait()) rebuildWorld(state, ui.group, ui.selected);
    hoveredCard = ui.inspected;
    frontLayout = front.update(state, ui);
    fitCamera();
    front.noteFocus(null);
    fx.highlight(null);
    fx.tooltip(null);
    fx.top.visible = !ui.page;
    fx.setActive(
      hasTurn(state) && !ui.page ? seatRect(frontLayout.metrics, state.active) : null,
      state.active !== 0,
    );
    projectTargets();
    fx.highlight(buyingMark());
    drawFrame(performance.now());
  }
  function resize(force = false) {
    const w = Math.round(host.clientWidth),
      h = Math.round(host.clientHeight);
    if (!w || !h) return;
    if (app.screen.width !== w || app.screen.height !== h) {
      app.renderer.resize(w, h);
      project();
    } else if (force === true) project();
  }
  function release(m: StandardMaterial) {
    m.baseColorTexture?.destroy(true);
    m.destroy();
  }
  function travel(
    mesh: Container3D,
    x: number,
    z: number,
    lift: number,
    o: Partial<Pick<Flight, "kind" | "spin" | "duration" | "land">> & { delay?: number } = {},
  ) {
    // A delayed piece stays hidden at its destination until its flight begins.
    if (o.delay) mesh.visible = false;
    animated.push({
      reveal: Boolean(o.delay),
      mesh,
      x,
      z,
      lift,
      rest: [mesh.position.x, mesh.position.y, mesh.position.z],
      start: performance.now() + (o.delay ?? 0),
      duration: o.duration ?? 400,
      kind: o.kind ?? "card",
      spin: o.spin ?? 0,
      scale: mesh.scale.x,
      land: o.land,
    });
  }
  function screenAt(x: number, y: number, z: number) {
    const p = camera.worldToScreen(x, y, z);
    return { x: p.x, y: p.y };
  }
  function drawFrame(now: number) {
    cancelAnimationFrame(frame);
    clearTimeout(waiting);
    frame = 0;
    if (ended) return;
    if (titlePage) {
      const busy = front.titleTick(now);
      const pending = fx.tick(now) || busy;
      app.render();
      calibrate();
      lastDraw = now;
      queueNext(pending);
      return;
    }
    if (!frontLayout) return;
    let pending = front.tick(now);
    if (clearing) {
      const t = (now - clearing.since) / (ui.fast ? 440 : 900);
      if (t >= 1) {
        clearing = null;
        rebuildWorld(state, ui.group, ui.selected);
        fitCamera();
      } else if (!movingPile.destroyed) {
        pending = true;
        const exit = front.reduced.matches ? 0 : Math.max(0, (t - 0.65) / 0.35) ** 2;
        movingPile.position.set(exit * 4, -exit * 1.1, -exit * 6);
        movingPile.scale.set(1 - exit * 0.84);
        movingPile.rotationQuaternion.setEulerAngles(0, exit * 35, 0);
      }
    }
    animated = animated.filter((a) => {
      // A rebuild during this frame, as a landing piece can start, frees the meshes in flight.
      if (a.mesh.destroyed) return false;
      const raw = (now - a.start) / a.duration;
      if (raw < 0) return true;
      if (a.reveal) {
        a.mesh.visible = true;
        a.reveal = false;
      }
      const t = Math.min(1, raw),
        ease = 1 - (1 - t) ** 3;
      const [x, y, z] = a.rest;
      a.mesh.position.set(
        a.x + (x - a.x) * ease,
        y + Math.sin(t * Math.PI) * a.lift,
        a.z + (z - a.z) * ease,
      );
      if (a.kind === "card")
        a.mesh.rotationQuaternion.setEulerAngles(-32 * (1 - ease), a.spin * (1 - ease), 0);
      else if (a.kind === "worker") {
        // Squash slightly as the piece lands, then settle back to its carved shape.
        const squash = t > 0.74 ? Math.sin(((t - 0.74) / 0.26) * Math.PI) * 0.22 : 0;
        a.mesh.scale.set(
          a.scale * (1 + squash * 0.5),
          a.scale * (1 - squash),
          a.scale * (1 + squash * 0.5),
        );
      }
      if (t >= 1 && !a.landed) {
        a.landed = true;
        a.land?.();
      }
      return t < 1;
    });
    pending ||= animated.length > 0;
    const tweening = poseTo !== null,
      offset = fx.shakeOffset(now),
      shakeNow = offset.x !== 0 || offset.y !== 0;
    if (tweening || shakeNow || shaking) {
      applyCamera(currentPose(now), now);
      if (tweening && !poseTo) projectTargets();
      pending ||= poseTo !== null || shakeNow;
    }
    shaking = shakeNow;
    pending = fx.tick(now) || pending;
    app.render();
    calibrate();
    lastDraw = now;
    queueNext(pending);
  }
  // Software rendering makes every frame costly, so an idle table sleeps until the next
  // scheduled effect instead of drawing frames that show nothing new.
  function queueNext(pending: boolean) {
    if (document.hidden) return;
    if (pending) frame = requestAnimationFrame(nextFrame);
    else {
      const at = fx.due();
      if (at < Infinity)
        waiting = setTimeout(
          () => drawFrame(performance.now()),
          Math.max(0, at - performance.now()),
        );
    }
  }
  function nextFrame(now: number) {
    const smooth = fx.busy() || animated.length > 0 || clearing !== null || poseTo !== null;
    if (now - lastDraw >= (smooth ? 15 : 32)) drawFrame(now);
    else frame = requestAnimationFrame(nextFrame);
  }
  function visible() {
    if (document.hidden) {
      cancelAnimationFrame(frame);
      clearTimeout(waiting);
    } else drawFrame(performance.now());
  }
  document.addEventListener("visibilitychange", visible);
  const specials: Record<
    Skill | TableEffect,
    {
      title: string;
      sub: string;
      cue: Cue;
      accent: number;
      palette: string[];
      shake?: number;
      flash?: number;
    }
  > = {
    8: {
      title: "8切り",
      sub: "場を流す",
      cue: "slash",
      accent: 0xffcf5a,
      palette: ["#fffdf0", "#ffe07a", "#d99a2b"],
      flash: 0xfff4c8,
      shake: 4,
    },
    back: {
      title: "11バック",
      sub: "強さが一時的に逆転",
      cue: "magic",
      accent: 0x7fc8ff,
      palette: ["#f3fbff", "#a6dcff", "#4b8fd4"],
    },
    skip: {
      title: "5スキップ",
      sub: "出した枚数だけ次の人を飛ばす",
      cue: "magic",
      accent: 0x9be7d8,
      palette: ["#f2fffb", "#b5f2e4", "#3c9c86"],
    },
    reverse: {
      title: "9リバース",
      sub: "回る向きが逆に",
      cue: "magic",
      accent: 0xc9b2ff,
      palette: ["#f8f4ff", "#d6c6ff", "#6f52b8"],
    },
    sandstorm: {
      title: "砂嵐",
      sub: "3の3枚出しで場を流す",
      cue: "slash",
      accent: 0xe8c48a,
      palette: ["#fffaf0", "#f0d6a4", "#b2843c"],
      flash: 0xf5e2bd,
      shake: 10,
    },
    foul: {
      title: "反則上がり",
      sub: "最強の札で上がって最下位に",
      cue: "slash",
      accent: 0xff6b5a,
      palette: ["#fff1ee", "#ff9d8c", "#b3261e"],
      flash: 0xff8a7a,
      shake: 6,
    },
    stop: {
      title: "4止め",
      sub: "8切りを止めて親を奪う",
      cue: "slash",
      accent: 0x8fd0ff,
      palette: ["#f2faff", "#b9e2ff", "#3f84c0"],
      flash: 0xd6efff,
      shake: 5,
    },
    7: {
      title: "7渡し",
      sub: "出した枚数だけ次の人へ",
      cue: "magic",
      accent: 0xf3a0ff,
      palette: ["#fff4ff", "#f1b7ff", "#a856c2"],
    },
    10: {
      title: "10捨て",
      sub: "出した枚数だけ手札を捨てる",
      cue: "magic",
      accent: 0x8fe39a,
      palette: ["#f3fff2", "#b3f0b0", "#3f9c55"],
    },
    Q: {
      title: "Qボンバー",
      sub: "全員が指名の数字を捨てる",
      cue: "slash",
      accent: 0xffb36b,
      palette: ["#fff8ef", "#ffcf96", "#d1782b"],
      flash: 0xffe0b8,
      shake: 8,
    },
    revolution: {
      title: "革命",
      sub: "カードの強さが逆転！",
      cue: "revolution",
      accent: 0xff4d4d,
      palette: ["#fff2ef", "#ff8f7a", "#b3261e"],
      shake: 14,
      flash: 0xff5a3c,
    },
    counter: {
      title: "♠3返し",
      sub: "ジョーカーを討つ",
      cue: "slash",
      accent: 0xb8d8ff,
      palette: ["#ffffff", "#cfe4ff", "#5d86c4"],
      flash: 0xdbe9ff,
      shake: 5,
    },
    lock: {
      title: "縛り",
      sub: "同じスートだけ出せる",
      cue: "magic",
      accent: 0xc79bff,
      palette: ["#faf4ff", "#d9bcff", "#7b4fc0"],
    },
  };
  function tileCenter(i: number) {
    const r = seatRect(frontLayout.metrics, i);
    return { x: r.x + r.w / 2, y: r.y + r.h * 0.55, r };
  }
  // Translate state changes into sound, light and motion. Events that coincide with a phase
  // banner wait until the banner has cleared.
  function react(events: GameEvent[]) {
    if (!events.length || !frontLayout || ended) return;
    const s = state,
      m = frontLayout.metrics,
      moving = motion();
    const name = (i: number) => s.players[i].name;
    const wait = events.some((e) => e.kind === "phase") ? 1300 : 0;
    const center = screenAt(0, 0.3, 0);
    let callouts = 0;
    const announce = (
      title: string,
      sub: string,
      palette?: string[],
      accent?: number,
      extra?: () => void,
    ) => {
      fx.schedule(wait + callouts++ * 950, () => {
        fx.callout(title, sub, palette, accent);
        extra?.();
      });
    };
    for (const e of events)
      switch (e.kind) {
        case "phase":
          sfx("whoosh");
          fx.burst(m.w / 2, m.h / 2, {
            count: 34,
            speed: 520,
            gravity: 0,
            size: 22,
            life: 0.9,
            flatten: 0.3,
          });
          break;
        case "turn":
          if (e.seat === 0 && s.phase !== "dealt") sfx("turn", wait / 1000);
          break;
        case "reserve":
        case "place":
          sfx("worker", moving ? 0.38 : 0);
          break;
        case "pass": {
          if (s.phase !== "match" && s.phase !== "settlement") break;
          const a = tileCenter(e.seat);
          fx.floatText(a.x, a.y, "パス", ["#f1f4ee", "#9fb0a8"], 19, 24);
          sfx("pass");
          break;
        }
        case "play": {
          sfx("card", moving ? 0.4 : 0);
          for (const effect of e.effects) {
            const fxSpec = specials[effect];
            announce(
              fxSpec.title,
              name(e.seat) + "　" + fxSpec.sub,
              fxSpec.palette,
              fxSpec.accent,
              () => {
                sfx(fxSpec.cue);
                if (fxSpec.flash) fx.flash(fxSpec.flash, effect === "revolution" ? 0.5 : 0.35);
                if (fxSpec.shake) fx.shake(fxSpec.shake, effect === "revolution" ? 700 : 380);
                fx.burst(m.w / 2, m.h * 0.44, {
                  count: effect === "revolution" ? 60 : 36,
                  speed: effect === "revolution" ? 700 : 480,
                  gravity: 140,
                  size: 24,
                  life: 1.1,
                  colors: [0xffffff, fxSpec.accent, 0xfff0b0],
                });
              },
            );
          }
          break;
        }
        case "clear":
          sfx("clear", moving ? 0.55 : 0);
          if (moving)
            fx.schedule(520, () =>
              fx.burst(center.x, center.y, {
                count: 16,
                speed: 300,
                gravity: -40,
                size: 16,
                life: 0.7,
                layer: "world",
                colors: [0xe6f3dc, 0xbfe0c4],
              }),
            );
          break;
        case "out": {
          const a = tileCenter(e.seat);
          if (e.rank > 3) {
            fx.schedule(wait, () =>
              fx.floatText(a.x, a.y, e.rank + "位", ["#e3e6de", "#a4aca2"], 18, 22),
            );
            break;
          }
          if (e.seat === 0)
            announce("あがり！", e.rank + "位で抜けました", undefined, 0xffd36a, () => {
              sfx("out");
              fx.burst(a.x, a.y, { count: 30, speed: 320, gravity: 200, size: 20, life: 1 });
            });
          else
            fx.schedule(wait, () => {
              sfx("out");
              fx.floatText(a.x, a.y, e.rank + "位 あがり", ["#fff5d0", "#f0c35a"], 18, 30);
              fx.burst(a.x, a.y, { count: 16, speed: 220, gravity: 160, size: 16, life: 0.8 });
            });
          break;
        }
        case "gold": {
          const a = tileCenter(e.seat),
            label = (e.delta > 0 ? "+" : "−") + Math.abs(e.delta) + " G",
            colors = e.delta > 0 ? ["#fff6c9", "#f2c14e"] : ["#ffe3d8", "#e8836b"];
          if (e.delta > 0 && s.phase === "settlement") {
            const n = Math.min(8, Math.max(2, Math.round(e.delta / 3)));
            fx.schedule(wait * 0.7 + e.seat * 160, () =>
              fx.coins(center, a, n, (i) => {
                sfx("coin");
                if (i === n - 1 || !moving) fx.floatText(a.x, a.y, label, colors, 21, 34);
              }),
            );
          } else {
            fx.floatText(a.x, a.y, label, colors, 19, 30);
            if (e.seat === 0) sfx(e.delta > 0 ? "coin" : "spend");
          }
          break;
        }
        case "vp": {
          const a = tileCenter(e.seat);
          fx.schedule(e.delta > 0 ? 280 : 0, () => {
            fx.floatText(
              a.x + 46,
              a.y,
              (e.delta > 0 ? "+" : "−") + Math.abs(e.delta) + " VP",
              e.delta > 0 ? ["#fff8d8", "#ffcf4a", "#e48a1a"] : ["#ffe0e0", "#e06b6b"],
              21,
              36,
            );
            if (e.delta > 0) {
              fx.burst(a.x + 46, a.y, {
                count: 14,
                speed: 200,
                gravity: 60,
                size: 18,
                life: 0.8,
                colors: [0xfff2b0, 0xffc94a],
              });
              if (e.seat === 0) sfx("magic");
            }
          });
          break;
        }
        case "alliance": {
          const a = tileCenter(e.seat);
          if (e.seat === 0)
            announce("同盟獲得", factions[e.faction] + "　+2 VP", undefined, 0x9fe0c0, () =>
              sfx("magic"),
            );
          else
            fx.floatText(
              a.x,
              a.y - 14,
              factions[e.faction] + " 同盟",
              ["#effff6", "#8fd6b0"],
              16,
              26,
            );
          break;
        }
        case "log":
          if (
            e.seat !== 0 &&
            !["match", "settlement", "finished"].includes(s.phase) &&
            !/^(順位賞金|投資配当)/.test(e.text)
          )
            fx.toast(name(e.seat) + "　" + e.text, e.seat, m.headerH + 8);
          break;
        case "settle":
          fx.schedule(wait * 0.6, () => sfx("fanfare"));
          break;
        case "finished": {
          const won = e.winners.includes(0);
          announce(
            won ? "優勝" : e.rank + "位",
            won
              ? e.winners.length > 1
                ? "共同優勝　おめでとうございます"
                : "おめでとうございます"
              : e.winners.map(name).join("・") + " の優勝",
            won ? undefined : ["#f4f6f2", "#c7d0cc", "#7c8a86"],
            won ? 0xffd36a : 0x9fb6c4,
            () => {
              sfx(won ? "victory" : "defeat");
              if (won) {
                fx.confetti(170);
                fx.flash(0xfff0c0, 0.4, 700);
              }
            },
          );
          break;
        }
        default:
          break;
      }
    drawFrame(performance.now());
  }
  function rebuildWorld(s: PlayerView, group: number, selected: string[]) {
    animated = [];
    for (const child of dynamicRoot.removeChildren()) child.destroy({ children: true });

    movingPile = new Container3D();
    dynamicRoot.addChild(movingPile);
    layout = centerBoard(s, group, selected, isPortrait(), clearing);
    boardBase.scale.x = layout.width / 1400;
    sheet(
      dynamicRoot,
      reprint("central-board", layout.print, () => layout.print),
      0,
      20.15,
      0,
      layout.width,
      850,
    );
    const roundX = -585 + 221 + (s.round - 1) * roundStep;
    roundMarker = new Container3D();
    dynamicRoot.addChild(roundMarker);
    coins(roundMarker, roundX, -527, 16, 37, 1);
    // The round coin hops one space along the tracker when a new round begins.
    if (lastRound && lastRound !== s.round && motion())
      travel(
        roundMarker,
        ((s.round > lastRound ? -roundStep : 0) * (s.round - lastRound)) / 100,
        0,
        0.7,
        {
          kind: "plain",
          duration: 620,
        },
      );
    lastRound = s.round;
    playerBoards.length = 0;
    seats.forEach(([x, z], i) => {
      const p = s.players[i],
        parent = new Container3D();
      parent.position.set(x / 100, 0, z / 100);
      playerBoards.push(parent);
      dynamicRoot.addChild(parent);
      parent.rotationQuaternion.setEulerAngles(0, (i % 2 ? 1 : -1) * (i < 2 ? 2 : -2), 0);
      slab(parent, 0, -2, 0, matSize[0] + 4, 12, matSize[1] + 4, "#543726");
      slab(parent, 0, 10, 0, matSize[0] + 1, 4, matSize[1] + 1, "#c3a064");
      sheet(
        parent,
        reprint("seat-" + i, [p.workers, p.gold, p.vp, s.allies.join(",")].join("/"), () =>
          seatBoard(s, i),
        ),
        0,
        14.2,
        0,
        ...matSize,
      );
      for (let n = 0; n < p.workers; n++)
        token(
          parent,
          (n - (p.workers - 1) / 2) * Math.min(47, 270 / p.workers),
          -24,
          14,
          47,
          i,
          -6 + n * 3,
        );
      const stacks = Math.min(3, Math.ceil(p.gold / 5));
      for (let n = 0; n < stacks; n++)
        coins(
          parent,
          -106 + (n % 2) * 43,
          -3 + 45 + Math.floor(n / 2) * 33,
          15,
          45,
          Math.max(1, Math.min(5, p.gold - n * 5)),
        );
      if (i !== 0 && p.count && s.phase !== "market") {
        const count = Math.min(p.count, 5);
        for (let n = 0; n < count; n++) {
          const offset = n - (count - 1) / 2,
            ang = offset * 10;
          slab(
            parent,
            66 + offset * 14,
            15 + n * 4,
            49 + Math.abs(offset) * 7,
            65,
            3,
            89,
            "#ac8d5b",
            ang,
          );
          sheet(
            parent,
            printed("back", back),
            66 + offset * 14,
            19 + n * 4,
            49 + Math.abs(offset) * 7,
            65,
            89,
            ang,
          );
        }
      } else if (p.count || s.phase === "market") deck(parent, 71, 49, 15, 81);
    });
    const current = new Set<string>();
    const moving = motion();
    let flights = 0;
    for (const p of layout.pieces) {
      if (p.type === "marker") {
        blob(dynamicRoot, p.x + 1, 21.25, p.z + 1.5, 15, 12);
        shape(dynamicRoot, "coin", paint(lacquers[p.seat], true), p.x, 26, p.z, 8, 9, 8);
      } else if (p.type === "worker") {
        const key = [p.seat, p.x, p.z].join();
        if (s.phase !== "market")
          blob(dynamicRoot, p.x + 3, 21.3, p.z + 5, p.size * 1.35, p.size * 0.62);
        const mesh = token(dynamicRoot, p.x, p.z, 21, p.size, p.seat, -12);
        current.add(key);
        if (lastPhase === s.phase && !previous.has(key) && moving) {
          const seat = p.seat,
            rest = [p.x / 100, 0.21, p.z / 100] as const;
          travel(mesh, currentSeats()[seat][0] / 100, currentSeats()[seat][1] / 100, 1.1, {
            kind: "worker",
            duration: 440,
            land: () => {
              const at = screenAt(...rest);
              fx.ring(at.x, at.y, seatHues[seat], p.size > 50 ? 70 : 46);
              fx.burst(at.x, at.y, {
                count: 9,
                speed: 110,
                gravity: 40,
                size: 12,
                life: 0.5,
                layer: "world",
                flatten: 0.4,
                colors: [0xf3e2bd, 0xd9b98a, seatHues[seat]],
              });
            },
          });
        }
      } else if (p.type === "back") {
        slab(dynamicRoot, p.x, 21, p.z, p.size, 3, p.size * 1.36, "#a4895e");
        sheet(dynamicRoot, printed("back", back), p.x, 24.5, p.z, p.size, p.size * 1.36);
      } else if (p.type === "deck") deck(dynamicRoot, p.x, p.z, 21, p.size);
      else if (p.type === "coins") {
        blob(dynamicRoot, p.x + 4, 21.3, p.z + 6, p.size * 1.7, p.size * 1.2);
        coins(dynamicRoot, p.x, p.z, 21, p.size, p.count);
      } else {
        const mesh = card(
            p.zone === "played" ? movingPile : dynamicRoot,
            p,
            21 + (p.layer ?? 0) * 4,
          ),
          key = p.zone + p.card.id;
        current.add(key);
        if (moving && p.zone === "played" && !previous.has(key) && s.match?.last != null) {
          // Your own cards rise from the hand at the bottom edge; rivals throw from their seats.
          const from =
            s.match.last === 0 ? [0, 6.4] : currentSeats()[s.match.last].map((v) => v / 100);
          const first = flights++ === 0,
            rest = [mesh.position.x, mesh.position.y, mesh.position.z] as const;
          travel(mesh, from[0], from[1], 1.4, {
            spin: (s.match.last % 2 ? -1 : 1) * (60 + flights * 14),
            duration: 430 + flights * 40,
            land: first
              ? () => {
                  const at = screenAt(...rest);
                  fx.ring(at.x, at.y, 0xffe6a0, 120);
                  fx.burst(at.x, at.y, {
                    count: 22,
                    speed: 280,
                    gravity: 120,
                    size: 16,
                    life: 0.7,
                    layer: "world",
                    flatten: 0.5,
                  });
                }
              : undefined,
          });
        }
      }
    }
    previous = current;
    lastPhase = s.phase;
  }
  function update(s: PlayerView, model: BoardModel) {
    const before = fresh ? undefined : state;
    fresh = false;
    titlePage = null;
    root.visible = true;
    fx.setTitle(false);
    fx.wake();
    if (state !== s) {
      const trick = clearedTrick(before, s);
      clearing = trick ? { ...trick, since: performance.now() } : null;
    }
    if (!ui || ui.zoom !== model.zoom || state.phase !== s.phase) panX = panY = 0;
    if (
      state !== s ||
      ui.group !== model.group ||
      (["equip", "scout"].includes(s.phase) && ui.selected !== model.selected)
    ) {
      rebuildWorld(s, model.group, model.selected);
    }
    state = s;
    ui = model;
    flat = ui.flat;
    resize(true);
    if (before !== s) react(gameEvents(before, s));
  }
  const observer = new ResizeObserver(() => resize());
  observer.observe(host);
  return {
    showTitle(page, difficulty) {
      titlePage = page;
      titleDifficulty = difficulty;
      fresh = true;
      root.visible = false;
      fx.setTitle(true);
      fx.wake(600000);
      resize(true);
    },
    update,
    focus(label, keyboard) {
      if ((!titlePage && !ui) || ended) return;
      const hit = label ? targets.find((t) => t.label === label) : null;
      fx.wake();
      front.noteFocus(hit, keyboard);
      if (hit && !hit.card) {
        fx.highlight(hit.points ? { points: hit.points, keyboard } : { rect: hit, keyboard });
        fx.tooltip(hit.board ? hit.label + (hit.disabled ? "（選択不可）" : "") : null, hit);
        if (!keyboard && !hit.board && !hit.disabled) sfx("hover");
      } else {
        fx.highlight(buyingMark());
        fx.tooltip(null);
      }
      if (!titlePage) {
        const id = hit?.card ?? ui.inspected;
        if (id !== hoveredCard) {
          hoveredCard = id;
          projectTargets();
        }
      }
      drawFrame(performance.now());
    },
    pan(dx, dy) {
      if (!ui?.zoom || ui.page) return;
      panX = Math.max(-app.screen.width * 0.57, Math.min(app.screen.width * 0.57, panX + dx));
      panY = Math.max(-app.screen.height * 0.5, Math.min(app.screen.height * 0.5, panY + dy));
      fx.wake();
      fitCamera();
      projectTargets();
      drawFrame(performance.now());
    },
    destroy() {
      if (ended) return;
      ended = true;
      observer.disconnect();
      document.removeEventListener("visibilitychange", visible);
      clearTimeout(waiting);
      fx.destroy();
      front.destroy();
      cancelAnimationFrame(frame);
      const env = LightingEnvironment.main;
      for (const l of lights) {
        const i = env.lights.indexOf(l);
        if (i >= 0) env.lights.splice(i, 1);
      }
      app.stage.removeChild(root);
      root.destroy({ children: true });

      materials.forEach(release);
      geometries.forEach((g) => g.destroy());
      app.destroy(true, { children: true });
    },
  };
}
