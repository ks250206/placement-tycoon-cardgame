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
import { centerBoard, seatBoard, matSize, seats } from "./board/layout.js";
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
} from "./board/print.js";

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
  const positions = [],
    normals = [];
  function tri(a, b, c) {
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
  return Object.assign(new MeshGeometry3D(), {
    positions: { buffer: new Float32Array(positions) },
    normals: { buffer: new Float32Array(normals) },
    indices: { buffer: Uint16Array.from({ length: positions.length / 3 }, (_, i) => i) },
  });
}
export function mountTableau(host, onTargets) {
  const app = new Application({
    width: 1440,
    height: 620,
    backgroundColor: 0x422a1c,
    antialias: true,
    autoStart: false,
    resolution: Math.min(devicePixelRatio, 1.75),
    powerPreference: "low-power",
  });
  const camera = Camera.main,
    materials = new Map(),
    geometries = new Map(),
    revisions = new Map(),
    root = new Container3D(),
    dynamicRoot = new Container3D();
  app.stage.addChild(root);
  root.addChild(dynamicRoot);
  const lights = [];
  function light(x, y, z, intensity) {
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
  function paint(hex, lit = false) {
    const key = hex + lit;
    if (materials.has(key)) return materials.get(key);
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
  function printed(key, make) {
    if (materials.has(key)) return materials.get(key);
    const m = new StandardMaterial();
    m.doubleSided = true;
    m.unlit = true;
    m.baseColorTexture = new StandardMaterialTexture(BaseTexture.from(make()));
    materials.set(key, m);
    return m;
  }
  function reprint(key, revision, draw) {
    if (!materials.has(key)) {
      revisions.set(key, revision);
      return printed(key, draw);
    }
    const material = materials.get(key);
    if (revisions.get(key) !== revision) {
      const base = material.baseColorTexture.baseTexture;
      base.resource.source.getContext("2d").drawImage(draw(), 0, 0);
      base.update();
      revisions.set(key, revision);
    }
    return material;
  }
  function shape(parent, type, material, x, y, z, w, h, d, angle = 0) {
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
    const mesh = new Mesh3D(geometries.get(type), material);
    mesh.position.set(x / 100, y / 100, z / 100);
    mesh.scale.set(w / 100, h / 100, d / 100);
    if (angle) mesh.rotationQuaternion.setEulerAngles(0, angle, 0);
    parent.addChild(mesh);
    return mesh;
  }
  function slab(parent, x, y, z, w, height, d, color, angle = 0) {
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
  function sheet(parent, mat, x, y, z, w, d, angle = 0) {
    return shape(parent, "plane", mat, x, y, z, w / 2, 1, d / 2, angle);
  }
  function token(parent, x, z, base, size, seat, angle = 0) {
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
  function coins(parent, x, z, base, size, count) {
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
  function deck(parent, x, z, base, size) {
    const h = size * 1.36;
    for (let i = 0; i < 4; i++) {
      slab(parent, x, base + i * 4, z, size, 3, h, "#c6af80", -7);
      slab(parent, x, base + i * 4 + 3, z, size, 1, h, "#5a4733", -7);
    }
    sheet(parent, printed("back", back), x, base + 16.5, z, size, h, -7);
  }
  function card(parent, p, base) {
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
  const currentSeats = () => (host.clientWidth / host.clientHeight < 1.5 ? portraitSeats : seats);
  const playerBoards = [];
  let roundMarker;
  function floorArt(portrait) {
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
      const under = (x, z, w, d) => {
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
  slab(root, 0, -4, 0, 1407, 15, 858, "#633c21");
  slab(root, 0, 11, 0, 1404, 5, 855, "#cfa466");
  slab(root, 0, 16, 0, 1400, 4, 850, "#88683f");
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
  let layout,
    flat = false,
    ended = false,
    frame = 0,
    previous = new Set(),
    lastPhase = null,
    animated = [];
  function project() {
    if (!layout) return;
    const { width, height } = app.screen;
    const portrait = width / height < 1.5;
    const places = currentSeats();
    playerBoards.forEach((mat, i) => mat.position.set(places[i][0] / 100, 0, places[i][1] / 100));
    tracker.z = portrait ? 0.22 : 0;
    if (roundMarker) roundMarker.z = tracker.z;
    floor.material = printed(portrait ? "portrait-table" : "table", () => floorArt(portrait));
    const dist = 34,
      angle = ((flat ? 8 : 33) * Math.PI) / 180;
    camera.near = 16;
    camera.far = 70;
    camera.position.set(0, dist * Math.cos(angle), dist * Math.sin(angle));
    camera.transform.updateTransform();
    camera.transform.lookAt(new Point3D(0, 0, 0.12));
    camera.aspect = width / height;
    // Fit all four seats including the thicker, nearer front edge in perspective.
    camera.fieldOfView =
      (2 *
        Math.atan(
          Math.max(
            (portrait ? 7.45 : 11.1) / camera.aspect,
            portrait ? (flat ? 10.3 : 9.1) : flat ? 4.68 : 3.93,
          ) /
            (dist - 3.15),
        ) *
        180) /
      Math.PI;
    app.render();
    const projection = (x, z, h) => camera.worldToScreen(x / 100, h / 100, z / 100);
    onTargets(
      layout.targets.map((t) => {
        const corners = [
          [0, 0],
          [1, 0],
          [1, 1],
          [0, 1],
        ].map(([a, b]) => projection(t.x + t.w * a, t.z + t.h * b, t.height));
        const xs = corners.map((p) => p.x),
          ys = corners.map((p) => p.y),
          left = Math.min(...xs),
          top = Math.min(...ys),
          w = Math.max(...xs) - left,
          h = Math.max(...ys) - top;
        return {
          ...t,
          style: {
            left: (left / width) * 100 + "%",
            top: (top / height) * 100 + "%",
            width: (w / width) * 100 + "%",
            height: (h / height) * 100 + "%",
            clipPath:
              "polygon(" +
              corners
                .map((p) => ((p.x - left) / w) * 100 + "% " + ((p.y - top) / h) * 100 + "%")
                .join(",") +
              ")",
          },
        };
      }),
    );
  }
  function resize() {
    const w = Math.round(host.clientWidth),
      h = Math.round(host.clientHeight);
    if (w && h) {
      if (app.screen.width !== w || app.screen.height !== h) app.renderer.resize(w, h);
      project();
    }
  }
  function release(m) {
    m.baseColorTexture?.destroy(true);
    m.destroy();
  }
  function travel(mesh, x, z, lift, delay = 0) {
    animated.push({
      mesh,
      x,
      z,
      lift,
      rest: [mesh.position.x, mesh.position.y, mesh.position.z],
      start: performance.now() + delay,
    });
  }
  function drop(now) {
    let pending = false;
    for (const a of animated) {
      const t = Math.max(0, Math.min(1, (now - a.start) / 360)),
        ease = 1 - (1 - t) ** 3;
      const [x, y, z] = a.rest;
      a.mesh.position.set(
        a.x + (x - a.x) * ease,
        y + Math.sin(t * Math.PI) * a.lift,
        a.z + (z - a.z) * ease,
      );
      if (t < 1) pending = true;
    }
    app.render();
    frame = pending ? requestAnimationFrame(drop) : 0;
  }
  function update(s, group, selected, topDown) {
    cancelAnimationFrame(frame);
    animated = [];
    flat = topDown;
    for (const child of dynamicRoot.removeChildren()) child.destroy({ children: true });

    layout = centerBoard(s, group, selected);
    sheet(
      dynamicRoot,
      reprint("central-board", layout.print, () => layout.print),
      0,
      20.15,
      0,
      1400,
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
    if (s.phase === "market" || s.phase === "strategy") {
      const reserved = s.phase === "market",
        cards = reserved ? s.players[0].reserved : s.players[0].hand;
      const slots = reserved ? 7 : 13,
        w = reserved ? 980 : 1310;
      slab(dynamicRoot, 0, -1, 514, w, 11, 111, "#62432c");
      sheet(
        dynamicRoot,
        printed(reserved ? "reserve-rack" : "hand-rack", () =>
          surface(w, 111, (c, width, height) => {
            c.fillStyle = "#304340";
            c.fillRect(0, 0, width, height);
            printedFrame(c, width, height);
            text(c, reserved ? "確保札" : "手札", 114, 57, 29, "#f5ddb0");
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
    const current = new Set();
    const motion = !matchMedia("(prefers-reduced-motion: reduce)").matches;
    let dealtIndex = 0;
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
        const mesh = card(dynamicRoot, p, 21 + (p.layer ?? 0) * 4),
          key = p.zone + p.card.id;
        current.add(key);
        if (motion && s.phase === "dealt" && lastPhase === "market")
          travel(mesh, 0, -0.65, 0.72, dealtIndex++ * 26);
        if (motion && p.zone === "played" && !previous.has(key)) {
          const seat = currentSeats()[s.match.last];
          travel(mesh, seat[0] / 100, seat[1] / 100, 0.8);
        }
      }
    }
    previous = current;
    lastPhase = s.phase;
    resize();
    if (animated.length) frame = requestAnimationFrame(drop);
  }
  const observer = new ResizeObserver(resize);
  observer.observe(host);
  return {
    update,
    destroy() {
      if (ended) return;
      ended = true;
      observer.disconnect();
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
