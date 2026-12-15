import { drawNativeCreature } from "./native-creatures.js";
import { drawingCanvas } from "./native-actors.js";
import { generatedFrames, loadGeneratedSprites } from "./generated-sprites.js";
export const CREATURE_IDS = [
  "leaf-slime",
  "fern-spirit",
  "winged-unicorn",
  "crystal-rock",
  "moon-keeper",
];
export const creatureArtStatus = {
  loaded: false,
  error: null,
  frames: 0,
  authored: "native-pixel-stencils",
};
const sheets = new Map(),
  smallSheets = new Map();
export async function loadCreatureArt() {
  for (const id of CREATURE_IDS) {
    sheets.set(
      id,
      Array.from({ length: 4 }, (_, n) =>
        drawingCanvas(drawNativeCreature(id, n)),
      ),
    );
    smallSheets.set(
      id,
      Array.from({ length: 4 }, (_, n) =>
        drawingCanvas(drawNativeCreature(id, n, true)),
      ),
    );
  }
  creatureArtStatus.authored = "native-pixel-stencils";
  if (await loadGeneratedSprites()) {
    for (const id of CREATURE_IDS) {
      const large = generatedFrames("creatures", id),
        small = generatedFrames("creaturesSmall", id);
      if (large?.length === 4) sheets.set(id, large);
      if (small?.length === 4) smallSheets.set(id, small);
    }
    creatureArtStatus.authored = "image-generated-sprites";
  }
  creatureArtStatus.loaded = true;
  creatureArtStatus.frames = CREATURE_IDS.length * 4;
  creatureArtStatus.error = null;
}
export function creatureFrame(id, time = 0) {
  return (
    sheets.get(id)?.[Math.floor(time * (id === "crystal-rock" ? 3 : 8)) % 4] ||
    null
  );
}
export function creatureVariant(id, time, width, height) {
  const frame = Math.floor(time * (id === "crystal-rock" ? 3 : 8)) % 4,
    canvas = (
      width < (id === "moon-keeper" ? 36 : id === "winged-unicorn" ? 32 : 21)
        ? smallSheets
        : sheets
    ).get(id)?.[frame];
  return canvas ? { canvas, frame } : null;
}
export function creatureDebugFrames(id, small = false) {
  return (small ? smallSheets : sheets).get(id) || [];
}
