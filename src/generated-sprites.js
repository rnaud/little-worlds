// Nano Banana 3 sprite atlas (objects, creatures, terrain tiles), prepared at
// native resolution by tools/prepare-generated-art.cjs. Games fall back to the
// code-drawn stencils whenever this atlas is unavailable.
import { assetPath } from "./asset-path.js";
const groups = new Map();
export const generatedSpriteStatus = { loaded: false, error: null };
let loading;
export function loadGeneratedSprites() {
  return (loading ||= (async () => {
    try {
      const response = await fetch(
        assetPath("art/generated-sprites/manifest.json"),
      );
      if (!response.ok) throw new Error("Sprite atlas manifest unavailable");
      const manifest = await response.json();
      const image = new Image();
      image.src = assetPath("art/generated-sprites/" + manifest.image);
      await image.decode();
      for (const [group, ids] of Object.entries(manifest.groups)) {
        const map = new Map();
        for (const [id, cells] of Object.entries(ids))
          map.set(
            id,
            cells.map((cell) => {
              const c = document.createElement("canvas");
              c.width = cell.w;
              c.height = cell.h;
              const ctx = c.getContext("2d");
              ctx.imageSmoothingEnabled = false;
              ctx.drawImage(
                image,
                cell.x,
                cell.y,
                cell.w,
                cell.h,
                0,
                0,
                cell.w,
                cell.h,
              );
              return c;
            }),
          );
        groups.set(group, map);
      }
      generatedSpriteStatus.loaded = true;
      generatedSpriteStatus.error = null;
    } catch (error) {
      groups.clear();
      generatedSpriteStatus.loaded = false;
      generatedSpriteStatus.error = String(error);
    }
    return generatedSpriteStatus.loaded;
  })());
}
export const generatedFrames = (group, id) =>
  groups.get(group)?.get(id) || null;
export const generatedSprite = (group, id, frame = 0) =>
  generatedFrames(group, id)?.[frame] || null;

// Stretch a sprite to any size: the outer quarter columns are kept as end
// caps, the middle repeats, and rows are resampled nearest-neighbour.
export function sliceSprite(source, width, height) {
  const c = document.createElement("canvas");
  c.width = width;
  c.height = height;
  const ctx = c.getContext("2d");
  ctx.imageSmoothingEnabled = false;
  const cap = Math.min(Math.floor(source.width / 4), Math.floor(width / 2)),
    middle = source.width - cap * 2;
  ctx.drawImage(source, 0, 0, cap, source.height, 0, 0, cap, height);
  ctx.drawImage(
    source,
    source.width - cap,
    0,
    cap,
    source.height,
    width - cap,
    0,
    cap,
    height,
  );
  for (let x = cap; x < width - cap; x += middle) {
    const w = Math.min(middle, width - cap - x);
    ctx.drawImage(source, cap, 0, w, source.height, x, 0, w, height);
  }
  return c;
}
// Nearest-neighbour resize that keeps hard pixel edges.
export function scaleSprite(source, width, height) {
  const c = document.createElement("canvas");
  c.width = width;
  c.height = height;
  const ctx = c.getContext("2d");
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(source, 0, 0, width, height);
  return c;
}
