import { CanvasResource, type BaseTexture } from "pixi.js";
import { context2D } from "./print.ts";

export function refreshCanvasTexture(base: BaseTexture, image: HTMLCanvasElement) {
  const resource = base.resource;
  if (!(resource instanceof CanvasResource) || !(resource.source instanceof HTMLCanvasElement))
    throw Error("盤面のキャンバステクスチャがありません");
  const canvas = resource.source;
  if (canvas.width !== image.width || canvas.height !== image.height) {
    canvas.width = image.width;
    canvas.height = image.height;
    resource.resize(canvas.width, canvas.height);
  }
  const ctx = context2D(canvas);
  // The previous painter may have scaled to device pixels. Copy the new bitmap 1:1.
  ctx.reset();
  ctx.drawImage(image, 0, 0);
  base.update();
}
