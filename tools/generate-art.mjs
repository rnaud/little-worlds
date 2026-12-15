// Generates Little Worlds source artwork with Google's Nano Banana 3 image model.
//
//   GEMINI_API_KEY=... node tools/generate-art.mjs [--force] [id ...]
//
// Prompts live in assets/generated-v2/prompts.json. Each image is written to
// assets/generated-v2/<id>.<ext> exactly as returned; existing files are kept
// unless --force is passed. `npm run prepare:generated` turns the sources into
// the native-resolution runtime atlases under public/art/.
import fs from "node:fs";
import path from "node:path";

const MODEL = "gemini-nano-banana-3";
const ROOT = path.resolve(
  path.dirname(new URL(import.meta.url).pathname),
  "..",
);
const DIR = path.join(ROOT, "assets/generated-v2");
const catalogue = JSON.parse(fs.readFileSync(path.join(DIR, "prompts.json")));
const args = process.argv.slice(2);
const force = args.includes("--force");
const only = args.filter((a) => !a.startsWith("--"));
const key = process.env.GEMINI_API_KEY;
if (!key) throw new Error("Set GEMINI_API_KEY");

const existing = (id) =>
  fs.readdirSync(DIR).find((f) => f.replace(/\.(png|jpe?g|webp)$/, "") === id);

function promptFor(asset) {
  const style = catalogue.styles[asset.style];
  const grid = asset.grid
    ? `\nLAYOUT: a strict invisible grid of exactly ${asset.grid[0]} columns by ${asset.grid[1]} rows of equal cells. ` +
      `Exactly one item centered in each cell, reading left to right, top to bottom: ` +
      asset.cells.map((c, n) => `(${n + 1}) ${c}`).join("; ") +
      `. Every item fully inside its own cell with wide empty margins; items never touch, overlap or cross cell borders. Same pixel scale and lighting for every item.`
    : "";
  return `${style}\n${asset.prompt}${grid}`;
}

async function generate(asset) {
  const body = {
    contents: [
      {
        parts: [
          // Optional likeness/design references, relative to the repository.
          ...(asset.references || []).map((file) => ({
            inlineData: {
              mimeType: file.endsWith(".png") ? "image/png" : "image/jpeg",
              data: fs.readFileSync(path.join(ROOT, file)).toString("base64"),
            },
          })),
          { text: promptFor(asset) },
        ],
      },
    ],
    generationConfig: {
      responseModalities: ["IMAGE"],
      imageConfig: { aspectRatio: asset.aspect || "16:9" },
    },
  };
  for (let attempt = 1; attempt <= 4; attempt++) {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`,
      {
        method: "POST",
        headers: { "x-goog-api-key": key, "content-type": "application/json" },
        body: JSON.stringify(body),
      },
    );
    const json = await response.json().catch(() => ({}));
    const part = json.candidates?.[0]?.content?.parts?.find(
      (p) => p.inlineData,
    );
    if (response.ok && part) {
      const ext = part.inlineData.mimeType.split("/")[1].replace("jpeg", "jpg");
      const old = existing(asset.id);
      if (old) fs.rmSync(path.join(DIR, old));
      fs.writeFileSync(
        path.join(DIR, `${asset.id}.${ext}`),
        Buffer.from(part.inlineData.data, "base64"),
      );
      return `${asset.id}.${ext}`;
    }
    console.warn(
      `${asset.id}: attempt ${attempt} failed (${response.status})`,
      JSON.stringify(
        json.error || json.candidates?.[0]?.finishReason || "",
      ).slice(0, 200),
    );
    await new Promise((r) => setTimeout(r, 4000 * attempt));
  }
  throw new Error(`${asset.id}: generation failed`);
}

const queue = catalogue.assets.filter(
  (a) =>
    (only.length ? only.includes(a.id) : true) && (force || !existing(a.id)),
);
console.log(`Generating ${queue.length} image(s) with ${MODEL}`);
let failures = 0;
await Promise.all(
  Array.from({ length: 4 }, async () => {
    while (queue.length) {
      const asset = queue.shift();
      try {
        console.log("✓", await generate(asset));
      } catch (error) {
        failures++;
        console.error("✗", error.message);
      }
    }
  }),
);
if (failures) process.exit(1);
