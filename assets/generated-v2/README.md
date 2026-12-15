# Generated art sources (v2, Nano Banana 3)

Every image here was generated with Google's **Nano Banana 3** model
(`gemini-nano-banana-3`) from the prompts in `prompts.json`. These sources are
kept unchanged, outside the website build.

- **Worlds:** the nine game backgrounds, plus separate sky, far and near
  parallax planes for Cloudberry Climb and Banana Meadows.
- **Sprite sheets:** `objects-a` … `objects-f` hold props, collectibles, bricks,
  maze blocks, ledges and flowers, laid out on a grid.
- **Creatures:** one sheet per creature, with four animation frames in a 2×2 grid.
- **Tiles:** seamless 32×32 terrain for platform ground and fill, forest moss and roots.
- **Family:** six sheets each for Gaia, Bean, Nur and Arnaud. `core` has idle, run,
  jump, dash, wand and celebrate poses; `directions` has top-down walks; then
  `riders`, `actions` (push and carry), `skills` (wand and wall) and `kart`
  (four rear views). Each sheet was generated with that character's earlier
  approved sheet in `assets/characters/generated/` attached as a likeness
  reference. Cells marked REF are standing poses used only to set each
  sheet's scale.

Parallax planes and sprites are drawn on flat magenta (`#FF00FF`), which the
preparation step treats as transparent.

## Rebuild

```sh
GEMINI_API_KEY=… npm run generate:art            # only missing images
GEMINI_API_KEY=… npm run generate:art -- --force forest objects-e  # regenerate some
npm run prepare:generated
```

`prepare:generated` (`tools/prepare-generated-art.cjs`) area-averages each
source down to the native grid. It then makes alpha binary and reduces colours
with median cut: 32 per world, 20 per object and 16 per creature. Output goes to:

- `public/art/generated-worlds/`: 320×180 worlds and parallax planes.
- `public/art/generated-sprites/`: objects, creatures (normal and small) and tiles.
- `public/art/generated-family/`: 37 poses per family member, in the frame
  order used by `src/animation.js`, plus four kart frames each. Poses keep the
  previous standing heights and foot baseline.

Native sizes match the original stencils, so collisions and layout are unchanged.
If either atlas fails to load, the games fall back to the code-drawn pixel art.
