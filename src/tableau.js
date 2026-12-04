import { Application, Texture } from "pixi.js";
import { Camera, Sprite3D } from "pixi3d/pixi7";

function face(rank, suit, ink) {
  const canvas = document.createElement("canvas");
  canvas.width = 260;
  canvas.height = 360;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#f8f0d9";
  ctx.beginPath();
  ctx.roundRect(2, 2, 256, 356, 14);
  ctx.fill();
  ctx.strokeStyle = "#ba9f68";
  ctx.lineWidth = 2;
  ctx.strokeRect(12, 12, 236, 336);
  ctx.strokeRect(17, 17, 226, 326);
  ctx.save();
  ctx.translate(130, 180);
  for (let i = 0; i < 64; i++) {
    ctx.rotate(Math.PI / 32);
    ctx.beginPath();
    ctx.moveTo(64, 0);
    ctx.lineTo(i % 2 ? 82 : 91, 0);
    ctx.stroke();
  }
  ctx.restore();
  ctx.fillStyle = ink;
  ctx.textAlign = "center";
  ctx.font = "115px Georgia, serif";
  ctx.fillText(suit, 130, 216);
  for (let i = 0; i < 2; i++) {
    ctx.font = "bold 43px Georgia, serif";
    ctx.fillText(rank, 42, 61);
    ctx.font = "26px Georgia, serif";
    ctx.fillText(suit, 42, 89);
    ctx.translate(260, 360);
    ctx.rotate(Math.PI);
  }
  return Texture.from(canvas);
}

export function mountTableau(host) {
  const app = new Application({
    width: 460,
    height: 230,
    backgroundAlpha: 0,
    antialias: true,
    autoStart: false,
    resolution: Math.min(devicePixelRatio, 2),
  });
  try {
    Camera.main.orthographic = true;
    Camera.main.orthographicSize = 2.5;
    const fan = [
      ["K", "♣", "#204638", -1.65, 20],
      ["Q", "♥", "#a14739", 0, 0],
      ["A", "♠", "#213d31", 1.55, -17],
    ];
    fan.forEach(([rank, suit, ink, x, angle], i) => {
      const card = new Sprite3D(face(rank, suit, ink));
      card.anchor.set(0.5);
      card.pixelsPerUnit = 93;
      card.position.set(x, i === 1 ? 0.17 : -0.14, i * 0.1);
      card.rotationQuaternion.setEulerAngles(7, -9, angle);
      app.stage.addChild(card);
    });
    app.render();
    host.append(app.view);
    return () => app.destroy(true, { children: true, texture: true, baseTexture: true });
  } catch (error) {
    app.destroy(true, { children: true, texture: true, baseTexture: true });
    throw error;
  }
}
