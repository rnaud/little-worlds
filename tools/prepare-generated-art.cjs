// Turns the Nano Banana 3 sources in assets/generated-v2/ into native-resolution
// runtime atlases:
//   public/art/generated-worlds/  nine 320x180 worlds + six parallax planes
//   public/art/generated-sprites/ objects, creatures and terrain tiles
// Sources are area-averaged down to the native grid (magenta #FF00FF is the
// transparency key), alpha is made binary and every asset is reduced to a
// small median-cut palette, so the runtime draws crisp 1:1 native pixels.
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");

const ROOT = path.resolve(__dirname, "..");
const SRC = path.join(ROOT, "assets/generated-v2");
const catalogue = JSON.parse(fs.readFileSync(path.join(SRC, "prompts.json")));
const file = (id) =>
  fs.readdirSync(SRC).find((f) => f.replace(/\.(png|jpe?g|webp)$/, "") === id);

// Native sizes. Objects match the stencil sizes the games were tuned for.
const OBJECT_SIZES = {
  beacon: [24, 32],
  "goal-flag": [24, 32],
  bananas: [16, 16],
  cottage: [48, 40],
  "amber-lantern": [14, 22],
  "woodland-key": [14, 20],
  "root-gate": [24, 28],
  shrine: [36, 36],
  "seedling-pot": [16, 22],
  "pink-pot": [18, 24],
  "gold-pot": [20, 24],
  hedge: [24, 16],
  "festival-drum": [24, 26],
  "festival-lantern": [16, 28],
  "brass-paddle": [48, 16],
  "clockwork-gem": [16, 16],
  "keepsake-ribbon": [24, 24],
  "keepsake-seeds": [24, 24],
  "keepsake-compass": [24, 24],
  "dog-biscuit": [24, 16],
  "flower-spring": [24, 24],
  "leaf-ferry": [48, 16],
  "picnic-basket": [32, 28],
  "keepsake-album": [32, 24],
  "brick-amber": [30, 10],
  "brick-teal": [30, 10],
  "brick-cobalt": [30, 10],
  "splash-wall": [17, 17],
  "splash-hedge": [15, 15],
  "splash-gate": [15, 15],
  "garden-wall": [17, 17],
  "garden-target": [15, 15],
  "summit-ledge": [60, 10],
  "meadow-ledge": [60, 10],
  "soap-ledge": [60, 10],
  "flower-dry": [12, 15],
  "flower-wet": [13, 16],
  "water-balloon": [12, 13],
};
for (const id of [
  "palm",
  "olive",
  "crystal",
  "succulent",
  "lotus",
  "fern",
  "gear",
  "lantern",
])
  OBJECT_SIZES["flora-" + id] = [32, 40];
// Objects that are stretched at runtime fill their whole box instead of
// keeping their aspect ratio.
const FILL = new Set([
  "brick-amber",
  "brick-teal",
  "brick-cobalt",
  "summit-ledge",
  "meadow-ledge",
  "soap-ledge",
  "brass-paddle",
  "leaf-ferry",
  "splash-wall",
  "splash-hedge",
  "splash-gate",
  "garden-wall",
  "garden-target",
]);
const CREATURE_SIZES = {
  "leaf-slime": [
    [24, 24],
    [16, 16],
  ],
  "fern-spirit": [
    [24, 24],
    [16, 16],
  ],
  "crystal-rock": [
    [24, 24],
    [16, 16],
  ],
  "winged-unicorn": [
    [40, 28],
    [28, 20],
  ],
  "moon-keeper": [
    [48, 40],
    [32, 28],
  ],
};
const TILES = [
  "summit-ground",
  "summit-fill",
  "meadow-ground",
  "meadow-fill",
  "moss",
  "root",
];
const WORLDS = [
  "summit",
  "meadow",
  "forest",
  "rally",
  "bricks",
  "garden",
  "space",
  "bubbles",
  "splash",
];

(async () => {
  const sources = {};
  for (const a of catalogue.assets) {
    const f = file(a.id);
    if (!f)
      throw new Error(`Missing source for ${a.id}; run tools/generate-art.mjs`);
    sources[a.id] =
      `data:image/${f.endsWith("png") ? "png" : "jpeg"};base64,${fs
        .readFileSync(path.join(SRC, f))
        .toString("base64")}`;
  }
  const familySheets = Object.fromEntries(
    catalogue.assets.filter((a) => a.character).map((a) => [a.id, a.grid]),
  );
  const sheets = catalogue.assets
    .filter((a) => a.grid && !a.character)
    .map((a) => ({
      id: a.id,
      grid: a.grid,
      cells: a.cells.map((c) => c.split(":")[0].trim()),
    }));
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.BROWSER_EXECUTABLE,
  });
  try {
    const page = await browser.newPage();
    const result = await page.evaluate(
      async ({
        sources,
        sheets,
        familySheets,
        OBJECT_SIZES,
        FILL,
        CREATURE_SIZES,
        TILES,
        WORLDS,
      }) => {
        const fill = new Set(FILL);
        const decoded = {};
        for (const [id, src] of Object.entries(sources)) {
          const image = new Image();
          image.src = src;
          await image.decode();
          const c = document.createElement("canvas");
          c.width = image.width;
          c.height = image.height;
          const ctx = c.getContext("2d");
          ctx.drawImage(image, 0, 0);
          decoded[id] = ctx.getImageData(0, 0, c.width, c.height);
        }
        // How strongly a source pixel reads as the magenta key colour.
        const keyness = (d, i) => Math.min(d[i], d[i + 2]) - d[i + 1];
        const KEY = 70;

        // Area-average a source rectangle onto a w x h native grid.
        // Pixels near the key colour count as transparent coverage and never
        // tint the result, which removes magenta fringes left by compression.
        function downsample(img, sx, sy, sw, sh, w, h, keyed) {
          const out = new ImageData(w, h),
            o = out.data,
            d = img.data;
          for (let ty = 0; ty < h; ty++)
            for (let tx = 0; tx < w; tx++) {
              const x0 = Math.floor(sx + (tx * sw) / w),
                x1 = Math.max(x0 + 1, Math.floor(sx + ((tx + 1) * sw) / w)),
                y0 = Math.floor(sy + (ty * sh) / h),
                y1 = Math.max(y0 + 1, Math.floor(sy + ((ty + 1) * sh) / h));
              let r = 0,
                g = 0,
                b = 0,
                weight = 0,
                fringe = 0,
                total = 0;
              for (let y = y0; y < y1; y++)
                for (let x = x0; x < x1; x++) {
                  if (x < 0 || y < 0 || x >= img.width || y >= img.height)
                    continue;
                  const i = (y * img.width + x) * 4;
                  total++;
                  const k = keyed ? keyness(d, i) : -999;
                  if (k > KEY) continue;
                  // Partially keyed fringe pixels add coverage but not colour.
                  if (k > 25) {
                    fringe++;
                    continue;
                  }
                  r += d[i];
                  g += d[i + 1];
                  b += d[i + 2];
                  weight++;
                }
              if (!weight || (weight + fringe / 2) / total < 0.5) continue;
              const at = (ty * w + tx) * 4;
              o[at] = r / weight;
              o[at + 1] = g / weight;
              o[at + 2] = b / weight;
              o[at + 3] = 255;
            }
          return out;
        }

        // Median-cut palette shared by a list of ImageData, applied in place.
        function quantize(list, colours) {
          const histogram = new Map();
          for (const img of list) {
            const d = img.data;
            for (let i = 0; i < d.length; i += 4)
              if (d[i + 3]) {
                const key =
                  (d[i] >> 3) * 1024 + (d[i + 1] >> 3) * 32 + (d[i + 2] >> 3);
                let h = histogram.get(key);
                if (!h) histogram.set(key, (h = [0, 0, 0, 0]));
                for (let k = 0; k < 3; k++) h[k] += d[i + k];
                h[3]++;
              }
          }
          const points = [...histogram.values()].map((h) => [
            h[0] / h[3],
            h[1] / h[3],
            h[2] / h[3],
            h[3],
          ]);
          if (!points.length) return [];
          const boxes = [points];
          const range = (box) =>
            [0, 1, 2].map((k) => {
              let lo = Infinity,
                hi = -Infinity;
              for (const p of box) {
                lo = Math.min(lo, p[k]);
                hi = Math.max(hi, p[k]);
              }
              return hi - lo;
            });
          while (boxes.length < colours) {
            let chosen = -1,
              score = -1;
            boxes.forEach((box, n) => {
              if (box.length < 2) return;
              const s =
                Math.max(...range(box)) *
                Math.sqrt(box.reduce((a, p) => a + p[3], 0));
              if (s > score) {
                score = s;
                chosen = n;
              }
            });
            if (chosen < 0) break;
            const box = boxes.splice(chosen, 1)[0],
              ranges = range(box),
              axis = ranges.indexOf(Math.max(...ranges));
            box.sort((a, b) => a[axis] - b[axis]);
            const half = box.reduce((a, p) => a + p[3], 0) / 2;
            let split = 1,
              total = box[0][3];
            while (split < box.length - 1 && total < half)
              total += box[split++][3];
            boxes.push(box.slice(0, split), box.slice(split));
          }
          const palette = boxes.map((box) => {
            const total = box.reduce((a, p) => a + p[3], 0);
            return [0, 1, 2].map((k) =>
              Math.round(box.reduce((a, p) => a + p[k] * p[3], 0) / total),
            );
          });
          for (const img of list) {
            const d = img.data,
              cache = new Map();
            for (let i = 0; i < d.length; i += 4)
              if (d[i + 3]) {
                const key = d[i] * 65536 + d[i + 1] * 256 + d[i + 2];
                let colour = cache.get(key);
                if (!colour) {
                  let best = Infinity;
                  for (const p of palette) {
                    const dist =
                      (d[i] - p[0]) ** 2 +
                      (d[i + 1] - p[1]) ** 2 +
                      (d[i + 2] - p[2]) ** 2;
                    if (dist < best) {
                      best = dist;
                      colour = p;
                    }
                  }
                  cache.set(key, colour);
                }
                for (let k = 0; k < 3; k++) d[i + k] = colour[k];
              }
          }
          return palette;
        }

        // Bounding box of the sprite inside a sheet cell, ignoring specks.
        // `focus` keeps only the main figure and pieces touching it, dropping
        // detached dust puffs and motion marks around character poses.
        function bounds(img, cx, cy, cw, ch, focus = false) {
          const d = img.data,
            seen = new Uint8Array(cw * ch);
          const solid = (x, y) =>
            keyness(d, ((cy + y) * img.width + cx + x) * 4) <= KEY;
          const parts = [];
          const minArea = cw * ch * 0.0015;
          for (let y = 0; y < ch; y++)
            for (let x = 0; x < cw; x++) {
              if (seen[y * cw + x] || !solid(x, y)) continue;
              const q = [y * cw + x];
              seen[q[0]] = 1;
              let x0 = x,
                x1 = x,
                y0 = y,
                y1 = y;
              for (let n = 0; n < q.length; n++) {
                const px = q[n] % cw,
                  py = (q[n] - px) / cw;
                x0 = Math.min(x0, px);
                x1 = Math.max(x1, px);
                y0 = Math.min(y0, py);
                y1 = Math.max(y1, py);
                for (const [nx, ny] of [
                  [px - 1, py],
                  [px + 1, py],
                  [px, py - 1],
                  [px, py + 1],
                ])
                  if (
                    nx >= 0 &&
                    ny >= 0 &&
                    nx < cw &&
                    ny < ch &&
                    !seen[ny * cw + nx] &&
                    solid(nx, ny)
                  ) {
                    seen[ny * cw + nx] = 1;
                    q.push(ny * cw + nx);
                  }
              }
              if (q.length >= minArea)
                parts.push({ x0, y0, x1, y1, area: q.length });
            }
          if (!parts.length) throw new Error("Empty sheet cell");
          const merge = (a, b) => ({
            x0: Math.min(a.x0, b.x0),
            y0: Math.min(a.y0, b.y0),
            x1: Math.max(a.x1, b.x1),
            y1: Math.max(a.y1, b.y1),
          });
          let box;
          if (!focus) box = parts.reduce(merge);
          else {
            parts.sort((a, b) => b.area - a.area);
            box = parts[0];
            const m = Math.round(Math.min(cw, ch) * 0.02);
            for (const p of parts.slice(1))
              if (
                p.area >= parts[0].area * 0.15 ||
                (p.x1 >= box.x0 - m &&
                  p.x0 <= box.x1 + m &&
                  p.y1 >= box.y0 - m &&
                  p.y0 <= box.y1 + m)
              )
                box = merge(box, p);
          }
          return {
            x: cx + box.x0,
            y: cy + box.y0,
            w: box.x1 - box.x0 + 1,
            h: box.y1 - box.y0 + 1,
          };
        }

        // Fit a source rectangle into a w x h box: stretched, or contained and
        // bottom-centred so feet and pot bases stay on the old baseline.
        function fit(img, b, w, h, stretch, scale) {
          const out = new ImageData(w, h);
          let dw = w,
            dh = h;
          if (!stretch) {
            const s = scale || Math.min(w / b.w, (h - 1) / b.h);
            dw = Math.max(1, Math.min(w, Math.round(b.w * s)));
            dh = Math.max(1, Math.min(h, Math.round(b.h * s)));
          }
          const part = downsample(img, b.x, b.y, b.w, b.h, dw, dh, true);
          const ox = Math.floor((w - dw) / 2),
            oy = stretch ? 0 : h - 1 - dh;
          for (let y = 0; y < dh; y++)
            for (let x = 0; x < dw; x++) {
              const i = (y * dw + x) * 4,
                j = ((oy + y) * w + ox + x) * 4;
              if (oy + y < 0) continue;
              for (let k = 0; k < 4; k++) out.data[j + k] = part.data[i + k];
            }
          return out;
        }

        const frames = []; // { group, id, img } in atlas order
        const worldFrames = [];

        // ---------- Worlds ----------
        const W = 320,
          H = 180;
        const opaque = (id) => {
          const img = decoded[id];
          return downsample(img, 0, 0, img.width, img.height, W, H, false);
        };
        const layer = (id, offset, fog, amount) => {
          const img = decoded[id],
            down = downsample(img, 0, 0, img.width, img.height, W, H, true),
            out = new ImageData(W, H);
          for (let y = 0; y < H - offset; y++)
            for (let x = 0; x < W; x++) {
              const i = (y * W + x) * 4,
                j = ((y + offset) * W + x) * 4;
              if (!down.data[i + 3]) continue;
              for (let k = 0; k < 3; k++)
                out.data[j + k] = Math.round(
                  down.data[i + k] * (1 - amount) + fog[k] * amount,
                );
              out.data[j + 3] = 255;
            }
          // Keep only scenery connected to the bottom edge; drop floating specks.
          const d = out.data,
            seen = new Uint8Array(W * H),
            q = [];
          for (let x = 0; x < W; x++)
            if (d[((H - 1) * W + x) * 4 + 3]) {
              seen[(H - 1) * W + x] = 1;
              q.push((H - 1) * W + x);
            }
          for (let n = 0; n < q.length; n++) {
            const at = q[n],
              x = at % W;
            for (const to of [
              at - W,
              at + W,
              ...(x ? [at - 1] : []),
              ...(x < W - 1 ? [at + 1] : []),
            ])
              if (to >= 0 && to < seen.length && !seen[to] && d[to * 4 + 3]) {
                seen[to] = 1;
                q.push(to);
              }
          }
          for (let n = 0; n < seen.length; n++) if (!seen[n]) d[n * 4 + 3] = 0;
          return out;
        };
        const palettes = {};
        for (const id of WORLDS) {
          let planes;
          if (id === "summit")
            planes = [
              opaque("summit-sky"),
              layer("summit-far", 6, [78, 84, 124], 0.4),
              layer("summit-near", 10, [78, 84, 124], 0.42),
            ];
          else if (id === "meadow")
            planes = [
              opaque("meadow-sky"),
              layer("meadow-far", 6, [150, 172, 168], 0.25),
              layer("meadow-near", 10, [150, 172, 168], 0.34),
            ];
          else planes = [opaque(id)];
          palettes[id] = quantize(planes, 32);
          const c = document.createElement("canvas");
          c.width = W;
          c.height = H;
          const ctx = c.getContext("2d");
          for (const p of planes) {
            const t = document.createElement("canvas");
            t.width = W;
            t.height = H;
            t.getContext("2d").putImageData(p, 0, 0);
            ctx.drawImage(t, 0, 0);
          }
          worldFrames.push({
            group: "worlds",
            id,
            img: ctx.getImageData(0, 0, W, H),
          });
          if (planes.length === 3)
            ["sky", "far", "near"].forEach((name, n) =>
              worldFrames.push({
                group: "parallax",
                id: `${id}-${name}`,
                img: planes[n],
              }),
            );
        }

        // ---------- Objects ----------
        for (const sheet of sheets) {
          const img = decoded[sheet.id],
            [cols, rows] = sheet.grid,
            cw = img.width / cols,
            ch = img.height / rows;
          sheet.cells.forEach((id, n) => {
            const size = OBJECT_SIZES[id];
            if (!size) throw new Error("No native size for " + id);
            const b = bounds(
              img,
              Math.round((n % cols) * cw),
              Math.round(Math.floor(n / cols) * ch),
              Math.round(cw),
              Math.round(ch),
            );
            const out = fit(img, b, size[0], size[1], fill.has(id));
            quantize([out], 20);
            frames.push({ group: "objects", id, img: out });
          });
        }

        // ---------- Creatures ----------
        for (const [id, sizes] of Object.entries(CREATURE_SIZES)) {
          const img = decoded[id],
            cw = Math.round(img.width / 2),
            ch = Math.round(img.height / 2);
          // One union box (cell-relative) keeps motion between frames.
          const boxes = [0, 1, 2, 3].map((n) => {
            const cx = (n % 2) * cw,
              cy = Math.floor(n / 2) * ch,
              b = bounds(img, cx, cy, cw, ch);
            return { ...b, x: b.x - cx, y: b.y - cy };
          });
          const u = {
            x: Math.min(...boxes.map((b) => b.x)),
            y: Math.min(...boxes.map((b) => b.y)),
          };
          u.w = Math.max(...boxes.map((b) => b.x + b.w)) - u.x;
          u.h = Math.max(...boxes.map((b) => b.y + b.h)) - u.y;
          sizes.forEach(([w, h], small) => {
            const scale = Math.min(w / u.w, (h - 1) / u.h);
            const set = [0, 1, 2, 3].map((n) =>
              fit(
                img,
                {
                  x: (n % 2) * cw + u.x,
                  y: Math.floor(n / 2) * ch + u.y,
                  w: u.w,
                  h: u.h,
                },
                w,
                h,
                false,
                scale,
              ),
            );
            quantize(set, small ? 12 : 16);
            set.forEach((out, n) =>
              frames.push({
                group: small ? "creaturesSmall" : "creatures",
                id,
                frame: n,
                img: out,
              }),
            );
          });
        }

        // ---------- Tiles ----------
        for (const id of TILES) {
          const img = decoded[id],
            out = downsample(img, 0, 0, img.width, img.height, 32, 32, false);
          // Overhead forest floor stays calm and dark under the actors.
          const tint = {
            moss: [[22, 61, 66], 0.45],
            root: [[20, 44, 53], 0.2],
          }[id];
          if (tint)
            for (let i = 0; i < out.data.length; i += 4)
              for (let k = 0; k < 3; k++)
                out.data[i + k] =
                  out.data[i + k] * (1 - tint[1]) + tint[0][k] * tint[1];
          quantize([out], 12);
          frames.push({ group: "tiles", id, img: out });
        }

        // ---------- Family ----------
        // Frame slots follow src/animation.js: 0-15 core moves, 16-21
        // top-down walks, 22-25 riding, 26-30 push/carry, 31-36 wand/wall.
        // REF cells are plain standing poses that fix each sheet's scale so
        // every pose matches the current in-game height and foot baseline.
        const FAMILY = {
          gaia: { w: 32, stand: 30 },
          bean: { w: 40, stand: 21 },
          nur: { w: 32, stand: 31 },
          arnaud: { w: 32, stand: 32 },
        };
        const LAYOUT = {
          core: Array.from({ length: 16 }, (_, n) => n),
          directions: ["ref", 16, 17, 18, "ref", 19, 20, 21],
          riders: ["ref", 22, 23, 24, 25, "ref"],
          actions: ["ref", 26, 27, 28, 29, 30],
          skills: ["ref", 31, 32, 33, 34, 35, 36, "ref"],
        };
        const BASELINE = 38,
          familyFrames = [];
        const cellBoxes = (id) => {
          const img = decoded[id],
            [cols, rows] = familySheets[id],
            cw = Math.floor(img.width / cols),
            ch = Math.floor(img.height / rows);
          return Array.from({ length: cols * rows }, (_, n) =>
            bounds(
              img,
              (n % cols) * cw,
              Math.floor(n / cols) * ch,
              cw,
              ch,
              true,
            ),
          );
        };
        const place = (img, b, s, w, top) => {
          const dw = Math.max(1, Math.round(b.w * s)),
            dh = Math.max(1, Math.round(b.h * s)),
            part = downsample(img, b.x, b.y, b.w, b.h, dw, dh, true),
            out = new ImageData(w, 40),
            ox = Math.round((w - dw) / 2),
            oy = top ?? BASELINE - dh;
          for (let y = 0; y < dh; y++)
            for (let x = 0; x < dw; x++) {
              if (oy + y < 0 || oy + y >= 40 || ox + x < 0 || ox + x >= w)
                continue;
              const i = (y * dw + x) * 4,
                j = ((oy + y) * w + ox + x) * 4;
              for (let k = 0; k < 4; k++) out.data[j + k] = part.data[i + k];
            }
          return out;
        };
        for (const [cid, { w, stand }] of Object.entries(FAMILY)) {
          const poses = new Array(37);
          for (const [sheet, slots] of Object.entries(LAYOUT)) {
            const id = `${cid}-${sheet}`,
              boxes = cellBoxes(id),
              refs = slots
                .map((slot, n) =>
                  slot === "ref" || slot === 0 ? boxes[n].h : 0,
                )
                .filter(Boolean)
                .sort((a, b) => a - b),
              scale = stand / refs[Math.floor(refs.length / 2)];
            slots.forEach((slot, n) => {
              if (slot === "ref") return;
              const b = boxes[n],
                s = Math.min(scale, (w - 2) / b.w, (BASELINE - 1) / b.h);
              poses[slot] = place(decoded[id], b, s, w);
            });
          }
          quantize(poses, cid === "bean" ? 16 : 24);
          poses.forEach((img) =>
            familyFrames.push({ group: "characters", id: cid, img }),
          );
        }
        for (const cid of Object.keys(FAMILY)) {
          const id = `${cid}-kart`,
            boxes = cellBoxes(id),
            body = Math.max(...boxes.slice(0, 3).map((b) => b.h)),
            s = Math.min(
              28 / Math.max(...boxes.map((b) => b.w)),
              31 / body,
              36 / boxes[3].h,
            ),
            karts = boxes.map((b) => place(decoded[id], b, s, 32, 2));
          quantize(karts, 24);
          karts.forEach((img) =>
            familyFrames.push({ group: "karts", id: cid, img }),
          );
        }

        // ---------- Pack ----------
        const pack = (list, width) => {
          let x = 0,
            y = 0,
            row = 0;
          const cells = list.map((f) => {
            if (x + f.img.width > width) {
              x = 0;
              y += row + 1;
              row = 0;
            }
            const cell = { x, y, w: f.img.width, h: f.img.height };
            x += f.img.width + 1;
            row = Math.max(row, f.img.height);
            return cell;
          });
          const atlas = document.createElement("canvas");
          atlas.width = width;
          atlas.height = y + row;
          const ctx = atlas.getContext("2d");
          const manifest = { version: 2, groups: {} };
          list.forEach((f, n) => {
            ctx.putImageData(f.img, cells[n].x, cells[n].y);
            const group = (manifest.groups[f.group] ||= {});
            (group[f.id] ||= []).push(cells[n]);
          });
          return { manifest, png: atlas.toDataURL().split(",")[1] };
        };
        const worlds = pack(worldFrames, 962);
        worlds.manifest.palettes = palettes;
        return {
          worlds,
          sprites: pack(frames, 512),
          family: pack(familyFrames, 512),
        };
      },
      {
        sources,
        sheets,
        familySheets,
        OBJECT_SIZES,
        FILL: [...FILL],
        CREATURE_SIZES,
        TILES,
        WORLDS,
      },
    );
    const write = (dir, name, { manifest, png }) => {
      const out = path.join(ROOT, "public/art", dir);
      fs.mkdirSync(out, { recursive: true });
      for (const f of fs.readdirSync(out))
        if (f.endsWith(".png")) fs.rmSync(path.join(out, f));
      manifest.image = name;
      manifest.source = `assets/generated-v2 (${catalogue.model})`;
      fs.writeFileSync(path.join(out, name), Buffer.from(png, "base64"));
      fs.writeFileSync(
        path.join(out, "manifest.json"),
        JSON.stringify(manifest, null, 2) + "\n",
      );
    };
    write("generated-worlds", "atlas-v2.png", result.worlds);
    write("generated-sprites", "atlas-v1.png", result.sprites);
    write("generated-family", "atlas-v2.png", result.family);
    const count = (g) =>
      Object.keys(result.sprites.manifest.groups[g] || {}).length;
    console.log(
      `Prepared ${Object.keys(result.worlds.manifest.groups.worlds).length} worlds, ` +
        `${Object.keys(result.worlds.manifest.groups.parallax).length} parallax planes, ` +
        `${count("objects")} objects, ${count("creatures")} creatures and ${count("tiles")} tiles.`,
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
