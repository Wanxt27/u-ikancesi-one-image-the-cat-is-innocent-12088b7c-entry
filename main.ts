// One Image: The Cat Is Innocent
// A serene, haloed cat sits in perfect innocence. The milk jug is on its
// side, a white pawprint trail leads from the puddle straight to its
// pristine paws, and it is wearing a milk moustache. Case closed.
//
// Pure Node builtins, flat shapes via signed-distance fields, fully
// deterministic: no clock, no random, no network, no external assets.
import { mkdirSync, writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";

const W = 1024;
const H = 1024;
const px = new Float32Array(W * H * 3);

type Col = [number, number, number];
const hex = (s: string): Col => [
  parseInt(s.slice(1, 3), 16),
  parseInt(s.slice(3, 5), 16),
  parseInt(s.slice(5, 7), 16),
];

const WALL = hex("#f2e3c8");
const WALL_SHADE = hex("#e7d3ae");
const FLOOR = hex("#8a5a3b");
const FLOOR_LINE = hex("#77492e");
const RUG = hex("#1e6e68");
const RUG_RING = hex("#17554f");
const INK = hex("#3a2417");
const ORANGE = hex("#e8873a");
const ORANGE_DARK = hex("#c96a24");
const CREAM = hex("#ffdfae");
const PINK = hex("#f49bb4");
const MILK = hex("#ffffff");
const MILK_EDGE = hex("#cfdde6");
const GLASS = hex("#bcd8e2");
const GLASS_DARK = hex("#8fb6c6");
const GOLD = hex("#f7c948");
const GOLD_DARK = hex("#e0a81e");
const SHADOW = hex("#000000");

// ---- canvas -------------------------------------------------------------
function blend(x: number, y: number, c: Col, a: number) {
  if (a <= 0 || x < 0 || y < 0 || x >= W || y >= H) return;
  const i = (y * W + x) * 3;
  const t = a > 1 ? 1 : a;
  px[i] += (c[0] - px[i]) * t;
  px[i + 1] += (c[1] - px[i + 1]) * t;
  px[i + 2] += (c[2] - px[i + 2]) * t;
}

// Paint a shape given by a signed distance field (negative inside).
// Optional outline drawn as a band just outside the fill.
function shape(
  sdf: (x: number, y: number) => number,
  box: [number, number, number, number],
  fill: Col,
  alpha = 1,
  outline?: Col,
  outlineW = 5,
) {
  const [x0, y0, x1, y1] = box;
  const pad = outline ? outlineW + 2 : 2;
  const xa = Math.max(0, Math.floor(x0 - pad));
  const xb = Math.min(W - 1, Math.ceil(x1 + pad));
  const ya = Math.max(0, Math.floor(y0 - pad));
  const yb = Math.min(H - 1, Math.ceil(y1 + pad));
  for (let y = ya; y <= yb; y++) {
    for (let x = xa; x <= xb; x++) {
      const d = sdf(x + 0.5, y + 0.5);
      if (outline) {
        const oa = Math.min(1, Math.max(0, 0.5 - (d - outlineW)));
        if (oa > 0) blend(x, y, outline, oa * alpha);
      }
      const a = Math.min(1, Math.max(0, 0.5 - d));
      if (a > 0) blend(x, y, fill, a * alpha);
    }
  }
}

// ---- distance fields ----------------------------------------------------
const circle = (cx: number, cy: number, r: number) => (x: number, y: number) =>
  Math.hypot(x - cx, y - cy) - r;

// Approximate ellipse SDF (good enough for flat illustration).
const ellipse = (cx: number, cy: number, rx: number, ry: number, rot = 0) => {
  const cs = Math.cos(rot);
  const sn = Math.sin(rot);
  return (x: number, y: number) => {
    const dx = x - cx;
    const dy = y - cy;
    const lx = dx * cs + dy * sn;
    const ly = -dx * sn + dy * cs;
    const k0 = Math.hypot(lx / rx, ly / ry);
    const k1 = Math.hypot(lx / (rx * rx), ly / (ry * ry));
    return k1 === 0 ? -Math.min(rx, ry) : (k0 * (k0 - 1)) / k1;
  };
};

const capsule =
  (ax: number, ay: number, bx: number, by: number, r: number) =>
  (x: number, y: number) => {
    const vx = bx - ax;
    const vy = by - ay;
    const t = Math.max(
      0,
      Math.min(1, ((x - ax) * vx + (y - ay) * vy) / (vx * vx + vy * vy)),
    );
    return Math.hypot(x - (ax + vx * t), y - (ay + vy * t)) - r;
  };

const rect = (x0: number, y0: number, x1: number, y1: number) => (x: number, y: number) => {
  const dx = Math.max(x0 - x, x - x1);
  const dy = Math.max(y0 - y, y - y1);
  return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0);
};

// Polygon SDF: distance to nearest edge, sign from even-odd test.
const polygon = (pts: [number, number][]) => (x: number, y: number) => {
  let d = Infinity;
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i];
    const [xj, yj] = pts[j];
    const vx = xj - xi;
    const vy = yj - yi;
    const t = Math.max(0, Math.min(1, ((x - xi) * vx + (y - yi) * vy) / (vx * vx + vy * vy)));
    d = Math.min(d, Math.hypot(x - (xi + vx * t), y - (yi + vy * t)));
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside ? -d : d;
};

// Ring / arc stroke: distance to an elliptical arc, only within angle span.
const arcStroke = (
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  a0: number,
  a1: number,
  w: number,
) => (x: number, y: number) => {
  const ang = Math.atan2((y - cy) / ry, (x - cx) / rx);
  let a = ang;
  while (a < a0) a += Math.PI * 2;
  const clamped = Math.max(a0, Math.min(a1, a));
  const ex = cx + rx * Math.cos(clamped);
  const ey = cy + ry * Math.sin(clamped);
  return Math.hypot(x - ex, y - ey) - w;
};

const union = (...fs: ((x: number, y: number) => number)[]) => (x: number, y: number) =>
  Math.min(...fs.map((f) => f(x, y)));

// ---- scene --------------------------------------------------------------
// Wall and floor.
shape(rect(0, 0, W, 648), [0, 0, W, 648], WALL);
shape(rect(0, 648, W, H), [0, 648, W, H], FLOOR);
shape(rect(0, 624, W, 652), [0, 624, W, 652], WALL_SHADE); // skirting board
for (let i = 0; i < 5; i++) {
  const y = 712 + i * 72;
  shape(rect(0, y, W, y + 5), [0, y, W, y + 5], FLOOR_LINE, 0.55);
}
// A simple picture frame on the wall, far left, kept quiet.
shape(rect(70, 110, 250, 300), [70, 110, 250, 300], hex("#c9a15f"), 1, INK, 4);
shape(rect(92, 132, 228, 278), [92, 132, 228, 278], hex("#bfe0e8"));
shape(circle(160, 200, 34), [126, 166, 194, 234], hex("#f7c948")); // sun in the picture
shape(polygon([[92, 278], [160, 208], [228, 278]]), [92, 208, 228, 278], hex("#7fb069"));

// Rug under the whole crime scene.
shape(ellipse(520, 868, 500, 138), [20, 730, 1020, 1006], RUG, 1, RUG_RING, 10);
shape(ellipse(520, 868, 440, 112), [80, 756, 960, 980], RUG, 1, RUG_RING, 4);

// Soft shadows.
shape(ellipse(668, 952, 250, 44), [418, 908, 918, 996], SHADOW, 0.22);
shape(ellipse(215, 892, 190, 36), [25, 856, 405, 928], SHADOW, 0.22);

// ---- the evidence: tipped milk jug, puddle, pawprint trail --------------
// Puddle: union of blobs, white with a pale blue edge so it reads as milk.
const puddle = union(
  ellipse(300, 866, 150, 46),
  ellipse(210, 884, 110, 38),
  ellipse(395, 884, 90, 32),
  ellipse(300, 838, 84, 30),
);
shape(puddle, [90, 800, 500, 930], MILK, 1, MILK_EDGE, 5);
// A few stray droplets.
for (const [dx, dy, dr] of [
  [478, 852, 13],
  [140, 820, 11],
  [430, 912, 10],
] as const) {
  shape(circle(dx, dy, dr), [dx - dr, dy - dr, dx + dr, dy + dr], MILK, 1, MILK_EDGE, 3);
}

// Jug lying on its side, mouth toward the puddle.
shape(capsule(118, 742, 262, 800, 66), [52, 676, 328, 866], GLASS, 1, INK, 5);
// Milk still inside the jug (lower half of the glass).
shape(capsule(128, 766, 256, 818, 44), [84, 722, 300, 862], MILK, 0.95);
// Red label band, so the bottle reads as milk at a glance.
shape(capsule(196, 752, 236, 838, 17), [176, 732, 256, 858], hex("#d64550"), 0.92);
// Glass shine.
shape(capsule(140, 716, 220, 748, 13), [127, 703, 233, 761], MILK, 0.75);
// Neck and mouth.
shape(capsule(262, 800, 338, 830, 36), [226, 764, 374, 866], GLASS, 1, INK, 5);
shape(ellipse(344, 833, 20, 34, 0.42), [324, 799, 364, 867], GLASS_DARK, 1, INK, 4);
shape(ellipse(344, 833, 11, 23, 0.42), [333, 810, 355, 856], MILK);
// Last dribble from mouth to puddle.
shape(capsule(352, 848, 372, 876, 8), [344, 840, 380, 884], MILK, 1, MILK_EDGE, 2);
// The cap, rolled away.
shape(ellipse(96, 902, 34, 16), [62, 886, 130, 918], hex("#d64550"), 1, INK, 4);
shape(ellipse(96, 894, 34, 14), [62, 880, 130, 908], hex("#e85d68"), 1, INK, 4);

// Pawprints: white trail arcing from the puddle to the cat's front paws.
function pawprint(cx: number, cy: number, rot: number, s: number) {
  const cs = Math.cos(rot);
  const sn = Math.sin(rot);
  const place = (lx: number, ly: number): [number, number] => [
    cx + (lx * cs - ly * sn) * s,
    cy + (lx * sn + ly * cs) * s,
  ];
  const [pxx, pyy] = place(0, 8);
  shape(ellipse(pxx, pyy, 21 * s, 16 * s, rot), [pxx - 26 * s, pyy - 26 * s, pxx + 26 * s, pyy + 26 * s], MILK, 1, MILK_EDGE, 2.5);
  for (const [tx, ty] of [[-24, -12], [-8, -20], [8, -20], [24, -12]] as const) {
    const [qx, qy] = place(tx, ty);
    shape(ellipse(qx, qy, 8.5 * s, 11 * s, rot), [qx - 13 * s, qy - 15 * s, qx + 13 * s, qy + 15 * s], MILK, 1, MILK_EDGE, 2);
  }
}

// ---- the suspect ---------------------------------------------------------
const CX = 672; // cat centre x

// Haunches and body: a calm upright pear.
shape(ellipse(CX - 168, 856, 104, 116), [CX - 272, 740, CX - 64, 972], ORANGE, 1, INK, 5);
shape(ellipse(CX + 168, 856, 104, 116), [CX + 64, 740, CX + 272, 972], ORANGE, 1, INK, 5);
shape(ellipse(CX, 714, 206, 248), [CX - 206, 466, CX + 206, 962], ORANGE, 1, INK, 5);
// Belly.
shape(ellipse(CX, 762, 118, 176), [CX - 118, 586, CX + 118, 938], CREAM);
// Body stripes at the sides.
for (const side of [-1, 1]) {
  for (let i = 0; i < 3; i++) {
    const y = 640 + i * 62;
    shape(
      capsule(CX + side * 196, y, CX + side * 148, y + 16, 11),
      [CX + side * 196 - 60, y - 13, CX + side * 196 + 60, y + 29],
      ORANGE_DARK,
    );
  }
}
// Front legs straight down, paws placed neatly together — pristine.
for (const side of [-1, 1]) {
  shape(capsule(CX + side * 58, 800, CX + side * 58, 916, 40), [CX + side * 58 - 42, 758, CX + side * 58 + 42, 958], ORANGE, 1, INK, 5);
  shape(ellipse(CX + side * 58, 932, 52, 30), [CX + side * 58 - 52, 902, CX + side * 58 + 52, 962], CREAM, 1, INK, 5);
  for (const toe of [-18, 0, 18]) {
    shape(capsule(CX + side * 58 + toe, 918, CX + side * 58 + toe, 938, 4), [CX + side * 58 + toe - 6, 912, CX + side * 58 + toe + 6, 944], INK);
  }
}

// Halo — innocence, certified — with a few sparkles of pure virtue.
shape(arcStroke(CX, 122, 142, 40, 0, Math.PI * 2, 13), [CX - 162, 66, CX + 162, 178], GOLD_DARK);
shape(arcStroke(CX, 122, 142, 40, 0, Math.PI * 2, 9), [CX - 162, 66, CX + 162, 178], GOLD);
for (const [sx, sy, sr] of [[CX - 196, 96, 20], [CX + 204, 132, 16], [CX - 168, 176, 13]] as const) {
  const star = union(
    polygon([[sx, sy - sr], [sx + sr * 0.28, sy - sr * 0.28], [sx + sr, sy], [sx + sr * 0.28, sy + sr * 0.28], [sx, sy + sr], [sx - sr * 0.28, sy + sr * 0.28], [sx - sr, sy], [sx - sr * 0.28, sy - sr * 0.28]]),
  );
  shape(star, [sx - sr, sy - sr, sx + sr, sy + sr], GOLD, 0.95, GOLD_DARK, 2);
}

// Ears.
for (const side of [-1, 1]) {
  const ear: [number, number][] = [
    [CX + side * 168, 322],
    [CX + side * 196, 128],
    [CX + side * 58, 216],
  ];
  shape(polygon(ear), [CX + side * 196 - 150, 128, CX + side * 196 + 150, 322], ORANGE, 1, INK, 5);
  const inner: [number, number][] = [
    [CX + side * 150, 292],
    [CX + side * 172, 176],
    [CX + side * 88, 228],
  ];
  shape(polygon(inner), [CX + side * 172 - 100, 176, CX + side * 172 + 100, 292], PINK);
}

// Head: big, round, blameless.
shape(circle(CX, 392, 192), [CX - 192, 200, CX + 192, 584], ORANGE, 1, INK, 5);
// Forehead stripes.
for (const dx of [-56, 0, 56]) {
  shape(capsule(CX + dx, 216, CX + dx, 268, 12), [CX + dx - 14, 202, CX + dx + 14, 282], ORANGE_DARK);
}
// Cheek stripes.
for (const side of [-1, 1]) {
  shape(capsule(CX + side * 186, 420, CX + side * 138, 432, 10), [CX + side * 186 - 60, 408, CX + side * 186 + 60, 444], ORANGE_DARK);
  shape(capsule(CX + side * 180, 472, CX + side * 136, 476, 10), [CX + side * 180 - 60, 460, CX + side * 180 + 60, 488], ORANGE_DARK);
}
// Muzzle.
shape(ellipse(CX, 478, 112, 76), [CX - 112, 402, CX + 112, 554], CREAM);

// Eyes closed in serene, too-calm innocence; brows raised high.
for (const side of [-1, 1]) {
  const ex = CX + side * 82;
  shape(arcStroke(ex, 386, 44, 34, Math.PI * 1.08, Math.PI * 1.92, 9), [ex - 56, 340, ex + 56, 400], INK);
  shape(arcStroke(ex, 322, 40, 26, Math.PI * 1.15, Math.PI * 1.85, 7), [ex - 50, 286, ex + 50, 336], ORANGE_DARK);
}
for (const side of [-1, 1]) {
  shape(ellipse(CX + side * 128, 452, 34, 20), [CX + side * 128 - 36, 430, CX + side * 128 + 36, 474], PINK, 0.45);
}
// Nose and a tiny smug smile.
shape(polygon([[CX - 28, 438], [CX + 28, 438], [CX, 472]]), [CX - 28, 438, CX + 28, 472], hex("#e56b8c"), 1, INK, 4);
shape(arcStroke(CX - 26, 478, 28, 20, Math.PI * 0.15, Math.PI * 0.85, 6), [CX - 60, 472, CX + 8, 506], INK);
shape(arcStroke(CX + 26, 478, 28, 20, Math.PI * 0.15, Math.PI * 0.85, 6), [CX - 8, 472, CX + 60, 506], INK);

// THE tell: a glorious milk moustache, plus one droplet on the chin.
const moustache = union(
  ellipse(CX - 56, 502, 62, 25, 0.3),
  ellipse(CX + 56, 502, 62, 25, -0.3),
  ellipse(CX, 490, 42, 20),
);
shape(moustache, [CX - 126, 462, CX + 126, 536], MILK, 1, MILK_EDGE, 4);
shape(ellipse(CX + 30, 540, 13, 19), [CX + 17, 521, CX + 43, 559], MILK, 1, MILK_EDGE, 3);

// Whiskers, fanned with total composure.
for (const side of [-1, 1]) {
  for (const [dy, tilt] of [[-16, -26], [4, 0], [24, 26]] as const) {
    shape(
      capsule(CX + side * 124, 466 + dy, CX + side * 244, 466 + dy + tilt, 4.5),
      [CX - 260, 420, CX + 260, 530],
      INK,
      0.8,
    );
  }
}


// Tail curled out on the right with a cream tip, drawn as one shape.
const tailSegs: ((x: number, y: number) => number)[] = [];
const tailPts: [number, number][] = [];
for (let i = 0; i <= 20; i++) {
  const a = Math.PI * (0.62 - (i / 20) * 0.78);
  tailPts.push([CX + 196 + 118 * Math.cos(a), 884 + 62 * Math.sin(a)]);
}
for (let i = 0; i < tailPts.length - 1; i++) {
  tailSegs.push(capsule(tailPts[i][0], tailPts[i][1], tailPts[i + 1][0], tailPts[i + 1][1], 30));
}
shape(union(...tailSegs), [CX + 140, 790, CX + 350, 980], ORANGE, 1, INK, 5);
for (const i of [4, 8, 12]) {
  const [ax, ay] = tailPts[i];
  const [bx, by] = tailPts[i + 1];
  shape(capsule(ax, ay, bx, by, 29), [Math.min(ax, bx) - 32, Math.min(ay, by) - 32, Math.max(ax, bx) + 32, Math.max(ay, by) + 32], ORANGE_DARK);
}
const [tipX, tipY] = tailPts[tailPts.length - 1];
shape(circle(tipX, tipY, 29), [tipX - 32, tipY - 32, tipX + 32, tipY + 32], CREAM, 1, INK, 4);

// THE trail, in the foreground where nobody can miss it: white pawprints
// march from the puddle, across the rug, and stop at the pristine paws.
pawprint(398, 942, 0.85, 1.05);
pawprint(488, 956, 0.95, 1.05);
pawprint(558, 918, 0.8, 1.1);


// ---- PNG encoder ---------------------------------------------------------
const crcTable = new Int32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  crcTable[n] = c;
}
function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

const raw = Buffer.alloc(H * (1 + W * 3));
for (let y = 0; y < H; y++) {
  raw[y * (1 + W * 3)] = 0; // filter: none
  for (let x = 0; x < W; x++) {
    const si = (y * W + x) * 3;
    const di = y * (1 + W * 3) + 1 + x * 3;
    raw[di] = Math.max(0, Math.min(255, Math.round(px[si])));
    raw[di + 1] = Math.max(0, Math.min(255, Math.round(px[si + 1])));
    raw[di + 2] = Math.max(0, Math.min(255, Math.round(px[si + 2])));
  }
}
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(W, 0);
ihdr.writeUInt32BE(H, 4);
ihdr[8] = 8; // bit depth
ihdr[9] = 2; // colour type: RGB
const png = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  chunk("IHDR", ihdr),
  chunk("IDAT", deflateSync(raw, { level: 9 })),
  chunk("IEND", Buffer.alloc(0)),
]);

const outDir = process.env.OUTPUT_DIR || "/output";
mkdirSync(outDir, { recursive: true });
writeFileSync(`${outDir}/entry.png`, png);
console.log(`wrote ${outDir}/entry.png (${png.length} bytes, ${W}x${H})`);
