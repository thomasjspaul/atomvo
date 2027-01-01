// Render assets/icon.svg into the PWA icon set in public/pwa/ (npm run icons).
// The background is full-bleed: iOS and Android round the corners themselves.
import sharp from "sharp";
import { mkdirSync, readFileSync } from "node:fs";

const OUT = "public/pwa";
mkdirSync(OUT, { recursive: true });
const svg = readFileSync("assets/icon.svg", "utf8");

/** The icon with the drawing scaled; the background always fills the square. */
function scaled(k) {
  const out = svg.replace("scale(1)", `scale(${k})`);
  if (k !== 1 && out === svg) throw new Error("assets/icon.svg: no scale(1) on #art");
  return Buffer.from(out);
}

async function out(name, size, k = 1) {
  await sharp(scaled(k)).resize(size, size).flatten({ background: "#0a0e13" }).png().toFile(`${OUT}/${name}`);
  console.log("wrote", `${OUT}/${name}`);
}

await out("icon-1024.png", 1024);
await out("icon-512.png", 512);
await out("icon-192.png", 192);
await out("apple-touch-icon.png", 180);
await out("favicon-48.png", 48, 1.1);
// Android may crop to a circle 80% wide: keep the whole drawing inside it.
await out("icon-maskable-512.png", 512, 0.78);
