import type { Card, Phase, PlayerView } from "./model.ts";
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
import { refreshCanvasTexture } from "./board/texture.ts";
import { Application, BaseTexture, utils } from "pixi.js";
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
  StandardMaterialTexture,
} from "pixi3d/pixi7";
import { clearedTrick } from "./board/presentation.ts";
import { foreground } from "./board/foreground.ts";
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
  const frontRoot = new Container3D();
  const front = foreground(app, frontRoot);
  const camera = Camera.main,
    materials = new Map<string, StandardMaterial>(),
    geometries = new Map<string, MeshGeometry3D>(),
    revisions = new Map<string, string | HTMLCanvasElement>(),
    root = new Container3D(),
    dynamicRoot = new Container3D();
  app.stage.addChild(root, frontRoot);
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
      paint(color),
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
        for (let i = 0; i < 15; i++) {
          const x = 221 + i * 62;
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
  let layout: ReturnType<typeof centerBoard>,
    state: PlayerView,
    ui: BoardModel,
    frontLayout: ReturnType<typeof front.update>,
    targets: Target[] = [],
    lastPhase: Phase | null = null;
  let flat = false,
    ended = false,
    frame = 0,
    previous = new Set<string>(),
    animated: {
      mesh: Container3D;
      x: number;
      z: number;
      lift: number;
      rest: [number, number, number];
      start: number;
    }[] = [];
  let panX = 0,
    panY = 0,
    lastDraw = 0;
  let hoveredCard: string | null = null;
  let titlePage: TitlePage | null = null;
  let titleLayout: ReturnType<typeof front.showTitle>;
  let clearing: (ClearingTrick & { since: number }) | null = null;
  let movingPile: Container3D;

  function fitCamera() {
    const { width, height } = app.screen,
      m = frontLayout.metrics;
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
    const dist = 36,
      angle = ((flat ? 6 : match ? 39 : 31) * Math.PI) / 180;
    camera.near = 14;
    camera.far = 78;
    camera.aspect = width / height;
    camera.position.set(0, dist * Math.cos(angle), dist * Math.sin(angle));
    camera.transform.updateTransform();
    camera.transform.lookAt(new Point3D(0, 0, 0));
    camera.obliqueness = { x: 0, y: 0 };
    camera.fieldOfView = 40;
    const spread = portrait ? layout.width / 200 + 0.04 : 10.96;
    const back = tracker.visible ? -5.89 : -4.34;
    const edge = state.phase === "market" ? 5.77 : 4.31;
    const corners = [
      [-spread, back],
      [spread, back],
      [-spread, edge],
      [spread, edge],
    ];
    const screen = () => corners.map(([x, z]) => camera.worldToScreen(x, 0.14, z));
    const pts = screen(),
      xs = pts.map((p) => p.x),
      ys = pts.map((p) => p.y);
    const factor =
      Math.min(
        (width - (portrait ? 3 : 18)) / (Math.max(...xs) - Math.min(...xs)),
        (m.boardBottom - m.boardTop) / (Math.max(...ys) - Math.min(...ys)),
      ) * (ui.zoom ? 1.52 : 1);
    camera.fieldOfView = (2 * Math.atan(Math.tan(Math.PI / 9) / factor) * 180) / Math.PI;
    const y = screen().map((p) => p.y);
    camera.obliqueness = {
      x: (-2 * panX) / width,
      y: (m.boardTop + m.boardBottom - Math.min(...y) - Math.max(...y) + 2 * panY) / height,
    };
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
  function project() {
    if (ended) return;
    if (titlePage) {
      titleLayout = front.showTitle(titlePage);
      projectTargets();
      app.render();
      return;
    }
    if (!layout) return;
    if (layout.portrait !== isPortrait()) rebuildWorld(state, ui.group, ui.selected);
    hoveredCard = ui.inspected;
    frontLayout = front.update(state, ui);
    fitCamera();
    front.noteFocus(null);
    projectTargets();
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
  function travel(mesh: Container3D, x: number, z: number, lift: number, delay = 0) {
    animated.push({
      mesh,
      x,
      z,
      lift,
      rest: [mesh.position.x, mesh.position.y, mesh.position.z],
      start: performance.now() + delay,
    });
  }
  function drawFrame(now: number) {
    cancelAnimationFrame(frame);
    frame = 0;
    if (ended) return;
    if (titlePage) {
      app.render();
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
      } else {
        pending = true;
        const exit = front.reduced.matches ? 0 : Math.max(0, (t - 0.65) / 0.35) ** 2;
        movingPile.position.set(exit * 4, -exit * 1.1, -exit * 6);
        movingPile.scale.set(1 - exit * 0.84);
      }
    }
    animated = animated.filter((a) => {
      const t = Math.max(0, Math.min(1, (now - a.start) / 360)),
        ease = 1 - (1 - t) ** 3;
      const [x, y, z] = a.rest;
      a.mesh.position.set(
        a.x + (x - a.x) * ease,
        y + Math.sin(t * Math.PI) * a.lift,
        a.z + (z - a.z) * ease,
      );
      return t < 1;
    });
    pending ||= animated.length > 0;
    app.render();
    lastDraw = now;
    if (pending && !document.hidden) frame = requestAnimationFrame(nextFrame);
  }
  function nextFrame(now: number) {
    if (now - lastDraw >= 32) drawFrame(now);
    else frame = requestAnimationFrame(nextFrame);
  }
  function visible() {
    if (document.hidden) cancelAnimationFrame(frame);
    else drawFrame(performance.now());
  }
  document.addEventListener("visibilitychange", visible);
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
    const roundX = -585 + 221 + (s.round - 1) * 62;
    roundMarker = new Container3D();
    dynamicRoot.addChild(roundMarker);
    coins(roundMarker, roundX, -527, 16, 37, 1);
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
    if (s.phase === "market") {
      const cards = s.players[0].reserved,
        slots = 7,
        w = layout.portrait ? 742 : 980;
      slab(dynamicRoot, 0, -1, 514, w, 11, 111, "#62432c");
      sheet(
        dynamicRoot,
        printed("reserve-rack-" + w, () =>
          surface(w, 111, (c, width, height) => {
            c.fillStyle = "#304340";
            c.fillRect(0, 0, width, height);
            printedFrame(c, width, height);
            text(c, "確保札", 114, 57, 29, "#f5ddb0");
            const stride = (w - 236) / slots;
            for (let i = 0; i < slots; i++)
              box(c, 210 + i * stride, 21, 58, 70, 4, null, "#9e946c", 1.5);
          }),
        ),
        0,
        11,
        514,
        w,
        111,
      );
      cards.forEach((item, i) =>
        card(
          dynamicRoot,
          { card: item, size: 63, x: -w / 2 + 238 + (i * (w - 236)) / slots, z: 514, turn: 0 },
          12,
        ),
      );
    }
    const current = new Set<string>();
    const motion = !matchMedia("(prefers-reduced-motion: reduce)").matches;
    for (const p of layout.pieces) {
      if (p.type === "marker") {
        shape(dynamicRoot, "coin", paint(lacquers[p.seat], true), p.x, 26, p.z, 8, 9, 8);
      } else if (p.type === "worker") {
        const key = [p.seat, p.x, p.z].join();
        const mesh = token(dynamicRoot, p.x, p.z, 21, p.size, p.seat, -12);
        current.add(key);
        if (lastPhase === s.phase && !previous.has(key) && motion)
          travel(mesh, currentSeats()[p.seat][0] / 100, currentSeats()[p.seat][1] / 100, 0.9);
      } else if (p.type === "back") {
        slab(dynamicRoot, p.x, 21, p.z, p.size, 3, p.size * 1.36, "#a4895e");
        sheet(dynamicRoot, printed("back", back), p.x, 24.5, p.z, p.size, p.size * 1.36);
      } else if (p.type === "deck") deck(dynamicRoot, p.x, p.z, 21, p.size);
      else if (p.type === "coins") coins(dynamicRoot, p.x, p.z, 21, p.size, p.count);
      else {
        const mesh = card(
            p.zone === "played" ? movingPile : dynamicRoot,
            p,
            21 + (p.layer ?? 0) * 4,
          ),
          key = p.zone + p.card.id;
        current.add(key);
        if (motion && p.zone === "played" && !previous.has(key) && s.match?.last != null) {
          const seat = currentSeats()[s.match.last];
          travel(mesh, seat[0] / 100, seat[1] / 100, 0.8);
        }
      }
    }
    previous = current;
    lastPhase = s.phase;
  }
  function update(s: PlayerView, model: BoardModel) {
    titlePage = null;
    root.visible = true;
    if (state !== s) {
      const trick = clearedTrick(state, s);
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
  }
  const observer = new ResizeObserver(() => resize());
  observer.observe(host);
  return {
    showTitle(page) {
      titlePage = page;
      root.visible = false;
      resize(true);
    },
    update,
    focus(label, keyboard) {
      if ((!titlePage && !ui) || ended) return;
      const hit = label ? targets.find((t) => t.label === label) : null;
      front.noteFocus(hit, keyboard);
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
      fitCamera();
      projectTargets();
      drawFrame(performance.now());
    },
    destroy() {
      if (ended) return;
      ended = true;
      observer.disconnect();
      document.removeEventListener("visibilitychange", visible);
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
