import { NATIVE_OBJECT_SPECS, drawNativeObject } from "./native-objects.js";
import { drawingCanvas } from "./native-actors.js";
import {
  generatedSprite,
  generatedSpriteStatus,
  loadGeneratedSprites,
  scaleSprite,
  sliceSprite,
} from "./generated-sprites.js";
export const OBJECT_SPECS = NATIVE_OBJECT_SPECS;
export const objectArtStatus = {
  loaded: false,
  error: null,
  prepared: false,
  authored: "native-pixel-stencils",
};
// Wide pieces stretch with fixed end caps instead of squashing.
const SLICED = /-(ledge|paddle|ferry)$|^brick-|^brass-paddle$|^leaf-ferry$/;
const frames = new Map(),
  variants = new Map();
export async function loadObjectArt() {
  for (const [id] of OBJECT_SPECS)
    frames.set(id, drawingCanvas(drawNativeObject(id)));
  variants.clear();
  objectArtStatus.prepared = false;
  objectArtStatus.authored = "native-pixel-stencils";
  if (await loadGeneratedSprites()) {
    objectArtStatus.prepared = true;
    objectArtStatus.authored = "image-generated-sprites";
  }
  objectArtStatus.loaded = true;
  objectArtStatus.error = generatedSpriteStatus.error;
}
export function objectFrame(id) {
  return generatedSprite("objects", id) || frames.get(id) || null;
}
export function objectVariant(id, size = 1) {
  const generated = generatedSprite("objects", id),
    source = generated || frames.get(id);
  if (!source) return null;
  const width =
    typeof size === "number"
      ? Math.max(1, Math.round(source.width * size))
      : Math.max(1, Math.round(size.width));
  const height =
    typeof size === "number"
      ? Math.max(1, Math.round(source.height * size))
      : Math.max(1, Math.round(size.height));
  if (width === source.width && height === source.height) return source;
  const key = `${generated ? "g" : "n"}:${id}:${width}:${height}`;
  if (variants.has(key)) return variants.get(key);
  const canvas = generated
    ? SLICED.test(id)
      ? sliceSprite(generated, width, height)
      : scaleSprite(generated, width, height)
    : drawingCanvas(drawNativeObject(id, width, height));
  variants.set(key, canvas);
  return canvas;
}
