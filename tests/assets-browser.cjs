const { chromium } = require("playwright");
const assert = require("node:assert/strict");

(async () => {
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.BROWSER_EXECUTABLE,
    args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-webgl"],
  });
  const reports = [];
  try {
    for (const failure of ["atlas", "worlds", "sprites", "all-art"]) {
      const page = await browser.newPage(),
        errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.route(
        failure === "atlas"
          ? "**/art/generated-family/**"
          : failure === "worlds"
            ? "**/art/generated-worlds/**"
            : failure === "sprites"
              ? "**/art/generated-sprites/**"
              : "**/art/**",
        (route) => route.abort(),
      );
      await page.goto(process.env.ARCADE_URL || "http://127.0.0.1:5174");
      await page.waitForFunction(() => window.arcade);
      const art = await page.evaluate(() => window.arcade.snapshot());
      assert.equal(art.characterArtwork.loaded, true);
      assert.equal(
        art.characterArtwork.prepared,
        failure === "worlds" || failure === "sprites",
      );
      assert.equal(
        art.artwork.prepared,
        ["atlas", "sprites"].includes(failure),
      );
      assert.equal(
        art.objectArtwork.prepared,
        ["atlas", "worlds"].includes(failure),
      );
      for (const id of [
        "summit",
        "meadow",
        "forest",
        "rally",
        "bricks",
        "garden",
        "space",
        "bubbles",
        "splash",
      ]) {
        await page.locator(`[data-game="${id}"]`).click();
        await page.locator("#overlay-action").click();
        await page.waitForFunction(() => window.arcade.snapshot().time > 0.1);
        const state = await page.evaluate(() => window.arcade.snapshot());
        assert.equal(state.mode, "playing");
        assert.ok(state.renderer.calls > 0);
        await page.locator("#back").click();
      }
      assert.deepEqual(errors, []);
      reports.push({
        failure,
        gamesPlayable: 9,
        artwork: art.characterArtwork.prepared
          ? "generated family; native world fallback"
          : "native character fallback",
      });
      await page.close();
    }
    console.log(JSON.stringify({ result: "PASS", reports }));
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
