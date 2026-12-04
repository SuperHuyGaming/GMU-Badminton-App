#!/usr/bin/env node
/**
 * Showcase image optimiser
 * ========================
 * Makes small WebP copies of the showcase stills so the signed-out landing page loads fast on
 * phones. Run it after `record-clips.cjs` (which writes the JPEG sources):
 *
 *   node test-automation/showcase/optimize-media.cjs
 *
 * Writes, next to the sources in client/public/showcase/:
 *   - hero-640.webp, hero-1280.webp           (from hero.jpg; the page uses srcset)
 *   - clips/<slug>-poster.webp, 960px wide     (from clips/<slug>-poster.jpg)
 *
 * Encoding uses the Chromium that Playwright already installed (canvas.toBlob "image/webp"),
 * so there is nothing extra to install.
 */
const fs = require("fs");
const path = require("path");
const { chromium } = require("@playwright/test");

const SHOWCASE = path.resolve(__dirname, "../../client/public/showcase");
const QUALITY = 0.8;

const jobs = [
	{ src: "hero.jpg", out: "hero-640.webp", width: 640 },
	{ src: "hero.jpg", out: "hero-1280.webp", width: 1280 },
	...fs
		.readdirSync(path.join(SHOWCASE, "clips"))
		.filter((f) => f.endsWith("-poster.jpg"))
		.map((f) => ({ src: `clips/${f}`, out: `clips/${f.replace(/\.jpg$/, ".webp")}`, width: 960 })),
];

(async () => {
	const browser = await chromium.launch();
	const page = await browser.newPage();
	await page.setContent("<!doctype html><title>encode</title>");

	for (const job of jobs) {
		const input = fs.readFileSync(path.join(SHOWCASE, job.src)).toString("base64");
		const b64 = await page.evaluate(
			async ({ input, width, quality }) => {
				const img = new Image();
				img.src = `data:image/jpeg;base64,${input}`;
				await img.decode();
				const scale = Math.min(1, width / img.naturalWidth);
				const canvas = document.createElement("canvas");
				canvas.width = Math.round(img.naturalWidth * scale);
				canvas.height = Math.round(img.naturalHeight * scale);
				const ctx = canvas.getContext("2d");
				ctx.imageSmoothingQuality = "high";
				ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
				const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/webp", quality));
				const bytes = new Uint8Array(await blob.arrayBuffer());
				let s = "";
				for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
				return btoa(s);
			},
			{ input, width: job.width, quality: QUALITY }
		);
		const outPath = path.join(SHOWCASE, job.out);
		fs.writeFileSync(outPath, Buffer.from(b64, "base64"));
		const before = fs.statSync(path.join(SHOWCASE, job.src)).size;
		console.log(`${job.out.padEnd(34)} ${String(Math.round(fs.statSync(outPath).size / 1024)).padStart(4)} KB  (source ${Math.round(before / 1024)} KB)`);
	}
	await browser.close();
})().catch((err) => {
	console.error(err);
	process.exit(1);
});
