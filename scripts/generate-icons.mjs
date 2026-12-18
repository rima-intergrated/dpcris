#!/usr/bin/env node
/**
 * Generate every DPCRIS app icon from one vector composition:
 * a white parcel (rounded box with a tape seam) and a check mark on
 * MACRA red. Pure Node (zlib PNG encoder + signed-distance rendering with
 * 1px anti-aliasing) so icons are reproducible with no extra dependencies.
 *
 * Outputs
 *  - web-dashboard/public/icons/icon-192.png, icon-512.png,
 *    icon-maskable-512.png, apple-touch-icon-180.png, icon.svg
 *  - mobile-field-agent/assets/icon.png + adaptive-icon.png
 *  - mobile-consumer/assets/icon.png + adaptive-icon.png
 *
 * Run: node scripts/generate-icons.mjs
 */
import fs from "fs";
import path from "path";
import zlib from "zlib";

const RED = [254, 0, 2];
const WHITE = [255, 255, 255];

// ---------- PNG encoding ----------
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
function encodePng(size, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0; // filter: none
    rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

// ---------- Signed-distance shapes (unit space, y down) ----------
function sdRoundedRect(px, py, cx, cy, hw, hh, r) {
  const qx = Math.abs(px - cx) - (hw - r);
  const qy = Math.abs(py - cy) - (hh - r);
  const ax = Math.max(qx, 0);
  const ay = Math.max(qy, 0);
  return Math.hypot(ax, ay) + Math.min(Math.max(qx, qy), 0) - r;
}
function sdSegment(px, py, ax, ay, bx, by, thickness) {
  const pax = px - ax;
  const pay = py - ay;
  const bax = bx - ax;
  const bay = by - ay;
  const h = Math.max(0, Math.min(1, (pax * bax + pay * bay) / (bax * bax + bay * bay)));
  return Math.hypot(pax - bax * h, pay - bay * h) - thickness;
}
const sdPolyline = (px, py, points, thickness) =>
  points.slice(1).reduce((d, point, i) => Math.min(d, sdSegment(px, py, points[i][0], points[i][1], point[0], point[1], thickness)), Infinity);

// ---------- Icon composition ----------
/**
 * @param size   output pixels (square)
 * @param opts.background  "rounded" | "square" | "transparent"
 * @param opts.scale       content scale (maskable/adaptive need ~0.7 for the safe zone)
 * @param opts.knockout    true = cut the tape + check out (transparent) for Android adaptive foreground
 */
function renderIcon(size, { background = "rounded", scale = 1, knockout = false } = {}) {
  const pixels = Buffer.alloc(size * size * 4);
  const aa = 1 / size; // 1px anti-alias band in unit space
  const cover = (sdf) => Math.max(0, Math.min(1, 0.5 - sdf / aa));

  const cx = 0.5;
  const cy = 0.5;
  const half = 0.26 * scale; // parcel half-size
  const radius = 0.075 * scale;
  const tapeHalfW = 0.05 * scale;
  const tapeBottom = cy - half + 0.14 * scale; // tape seam ~27% down the parcel
  const checkThickness = 0.034 * scale;
  const check = [
    [cx - 0.155 * scale, cy + 0.02 * scale],
    [cx - 0.045 * scale, cy + 0.13 * scale],
    [cx + 0.175 * scale, cy - 0.12 * scale],
  ];
  const bgRadius = 0.22;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const px = (x + 0.5) / size;
      const py = (y + 0.5) / size;
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;

      if (background !== "transparent") {
        const bgSdf = background === "rounded" ? sdRoundedRect(px, py, 0.5, 0.5, 0.5, 0.5, bgRadius) : -1;
        const bgCover = background === "rounded" ? cover(bgSdf) : 1;
        r = RED[0];
        g = RED[1];
        b = RED[2];
        a = bgCover;
      }

      const boxCover = cover(sdRoundedRect(px, py, cx, cy, half, half, radius));
      const tapeCover = cover(sdRoundedRect(px, py, cx, (cy - half + tapeBottom) / 2 + 0, tapeHalfW, Math.max(0.001, (tapeBottom - (cy - half)) / 2), 0.005 * scale));
      const checkCover = cover(sdPolyline(px, py, check, checkThickness));

      if (knockout) {
        const solid = Math.max(0, boxCover - Math.max(tapeCover, checkCover));
        a = solid;
        r = WHITE[0];
        g = WHITE[1];
        b = WHITE[2];
      } else {
        // White parcel on top, then punch the tape + check back to red.
        const whiteCover = boxCover;
        const punch = Math.max(tapeCover, checkCover) * whiteCover;
        const white = whiteCover - punch;
        r = r * (1 - white) + WHITE[0] * white;
        g = g * (1 - white) + WHITE[1] * white;
        b = b * (1 - white) + WHITE[2] * white;
        a = Math.max(a, whiteCover);
      }

      const i = (y * size + x) * 4;
      pixels[i] = Math.round(r);
      pixels[i + 1] = Math.round(g);
      pixels[i + 2] = Math.round(b);
      pixels[i + 3] = Math.round(a * 255);
    }
  }
  return encodePng(size, pixels);
}

// Favicon source (hand-written SVG mirror of the same mark)
const ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" role="img" aria-label="DPCRIS">
  <rect width="100" height="100" rx="22" fill="#FE0002"/>
  <rect x="24" y="24" width="52" height="52" rx="9" fill="#FFFFFF"/>
  <rect x="45" y="24" width="10" height="14" fill="#FE0002"/>
  <polyline points="34.5,52 45.5,63 67.5,38" fill="none" stroke="#FE0002" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
</svg>
`;

// ---------- Write outputs ----------
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "..");
const webIcons = path.join(root, "web-dashboard", "public", "icons");
fs.mkdirSync(webIcons, { recursive: true });

const outputs = [
  [path.join(webIcons, "icon-192.png"), () => renderIcon(192, { background: "rounded" })],
  [path.join(webIcons, "icon-512.png"), () => renderIcon(512, { background: "rounded" })],
  // Maskable: full-bleed red, content inside the ~80% safe zone.
  [path.join(webIcons, "icon-maskable-512.png"), () => renderIcon(512, { background: "square", scale: 0.72 })],
  // iOS applies its own mask and rejects transparency: opaque square.
  [path.join(webIcons, "apple-touch-icon-180.png"), () => renderIcon(180, { background: "square", scale: 0.86 })],
  [path.join(webIcons, "icon.svg"), () => Buffer.from(ICON_SVG)],
];

for (const [appDir, label] of [
  ["mobile-field-agent", "field agent"],
  ["mobile-consumer", "consumer"],
]) {
  const assets = path.join(root, appDir, "assets");
  fs.mkdirSync(assets, { recursive: true });
  outputs.push(
    [path.join(assets, "icon.png"), () => renderIcon(1024, { background: "square" })],
    [path.join(assets, "adaptive-icon.png"), () => renderIcon(1024, { background: "transparent", scale: 0.62, knockout: true })]
  );
  console.log(`queued ${label} icons`);
}

for (const [file, render] of outputs) {
  fs.writeFileSync(file, render());
  console.log("wrote", path.relative(root, file));
}
