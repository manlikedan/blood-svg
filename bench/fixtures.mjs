import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const svg = (body, { width = 320, height = 220, viewBox = `0 0 ${width} ${height}` } = {}) =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${viewBox}">\n${body}\n</svg>\n`;

const fixtures = {
  "simple-icon.svg": svg(`  <title>Compass mark</title>
  <path fill="#174ea6" d="M160 18 188 111 160 96 132 111Z"/>
  <circle cx="160" cy="110" r="76" fill="none" stroke="#174ea6" stroke-width="7"/>
  <circle cx="160" cy="110" r="7" fill="#e8a838"/>`),

  "vector-logo.svg": svg(`  <title>Northstar studio</title>
  <style>
    .brand { fill: #183a58; }
    .mark { fill: #e0644a; }
    #word { letter-spacing: 1.5px; }
  </style>
  <g class="brand" transform="translate(25 15)">
    <path class="mark" d="M67 6 84 45l42 5-31 28 9 42-37-22-37 22 9-42L8 50l42-5z"/>
    <circle cx="67" cy="63" r="12" fill="#fff"/>
    <path d="M143 45h8v40h-8zm19 0h8v40h-8zm19 0h8v40h-8z"/>
    <text id="word" x="10" y="164" font-family="sans-serif" font-size="25">NORTHSTAR</text>
  </g>`),

  "layered-illustration.svg": svg(`  <title>Hill landscape</title>
  <g stroke-linejoin="round">
    <path fill="#9dc6d8" d="M0 0h320v220H0z"/>
    <circle cx="248" cy="50" r="24" fill="#f5c86c"/>
    <path fill="#577e75" d="M0 151 62 81l40 49 43-62 81 83 37-42 57 49v62H0z"/>
    <path fill="#315c52" d="m0 175 70-42 49 18 57-46 74 57 35-20 35 16v62H0z"/>
    <path fill="#d7bc83" d="M0 190q76-32 146-4t174-8v42H0z"/>
    <g fill="#24483e" stroke="#24483e" stroke-width="2">
      <path d="m44 169 13-34 13 34zm4-14h18m-15 8h12"/>
      <path d="m260 168 12-31 12 31zm4-13h16m-13 8h10"/>
    </g>
  </g>`),

  "css-cascade.svg": svg(`  <title>CSS cascade sample</title>
  <style>
    .tile { fill: #355070; stroke: #182b49; stroke-width: 3px; }
    .warm { fill: #f4a261; }
    .tile.warm { stroke: #a34126; }
    .warm { fill-opacity: .8; }
    #special { fill: #8e44ad; }
    g > .tile { rx: 9px; }
    .unused { fill: #222; }
  </style>
  <rect class="tile" x="18" y="25" width="82" height="70"/>
  <rect class="tile warm" x="119" y="25" width="82" height="70"/>
  <rect class="tile warm" id="special" x="220" y="25" width="82" height="70"/>
  <g transform="translate(0 112)">
    <rect class="tile" x="18" y="0" width="82" height="70"/>
    <rect class="tile warm" x="119" y="0" width="82" height="70"/>
    <rect class="tile" x="220" y="0" width="82" height="70"/>
  </g>`),

  "currentcolor-and-text.svg": svg(`  <title>Accessible text and current color</title>
  <desc>A reusable dark-blue icon beside two text labels.</desc>
  <style>
    svg { color: #17324d; }
    .secondary { color: #697b8c; }
    text { font-family: sans-serif; }
  </style>
  <g fill="currentColor" transform="translate(20 23)">
    <circle cx="48" cy="48" r="43"/>
    <path fill="#fff" d="M48 20 59 42l25 4-18 17 5 25-23-12-23 12 5-25-18-17 25-4z"/>
  </g>
  <text x="125" y="75" font-size="22" fill="currentColor">Readable SVG</text>
  <text class="secondary" x="125" y="108" font-size="13" fill="currentColor">Current colour and fallback text</text>
  <text x="20" y="194" font-size="12" xml:space="preserve" fill="currentColor">  leading space   and a trailing space  </text>`),

  "gradients-and-alpha.svg": svg(`  <title>Gradient and transparency samples</title>
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#2d6cdf"/>
      <stop offset=".52" stop-color="#6bc5b7"/>
      <stop offset="1" stop-color="#f3ce78"/>
    </linearGradient>
    <radialGradient id="glow" cx=".4" cy=".35">
      <stop stop-color="#ffffff" stop-opacity=".95"/>
      <stop offset="1" stop-color="#82b8f4" stop-opacity=".12"/>
    </radialGradient>
  </defs>
  <rect x="14" y="14" width="292" height="192" rx="16" fill="url(#sky)"/>
  <circle cx="112" cy="104" r="66" fill="#19344f" fill-opacity=".55"/>
  <circle cx="151" cy="91" r="58" fill="url(#glow)"/>
  <path fill="#ffffff" fill-opacity=".78" d="M20 164q60-40 123 0t157-14v42H20z"/>
  <path fill="none" stroke="#fff" stroke-opacity=".6" stroke-width="2" d="M30 178h260"/>`),

  "clip-and-mask.svg": svg(`  <title>Clipped and masked shapes</title>
  <defs>
    <clipPath id="round-window"><rect x="14" y="14" width="136" height="184" rx="30"/></clipPath>
    <mask id="soft-cutout" maskUnits="userSpaceOnUse" x="162" y="12" width="144" height="194">
      <rect x="162" y="12" width="144" height="194" fill="#fff"/>
      <circle cx="234" cy="109" r="30" fill="#000"/>
    </mask>
  </defs>
  <g clip-path="url(#round-window)">
    <rect x="14" y="14" width="136" height="184" fill="#4e79a7"/>
    <circle cx="89" cy="83" r="50" fill="#f28e2b"/>
    <path fill="#2f4858" d="M14 150 58 97l36 37 27-30 29 37v71H14z"/>
  </g>
  <g mask="url(#soft-cutout)">
    <rect x="162" y="12" width="144" height="194" fill="#75b798"/>
    <path d="m170 40 128 140m0-140L170 180" fill="none" stroke="#17324d" stroke-width="16"/>
  </g>
  <circle cx="234" cy="109" r="30" fill="none" stroke="#17324d" stroke-width="4"/>`),

  "filter-shadow.svg": svg(`  <title>Soft shadow and blur</title>
  <defs>
    <filter id="shadow" x="-25%" y="-25%" width="150%" height="170%" color-interpolation-filters="sRGB">
      <feGaussianBlur in="SourceAlpha" stdDeviation="4" result="blur"/>
      <feOffset in="blur" dx="1" dy="5" result="offset"/>
      <feFlood flood-color="#14213d" flood-opacity=".42" result="shade"/>
      <feComposite in="shade" in2="offset" operator="in" result="shadow"/>
      <feMerge><feMergeNode in="shadow"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
  </defs>
  <rect x="24" y="24" width="272" height="172" rx="18" fill="#edf2f7"/>
  <g filter="url(#shadow)">
    <path fill="#3b82c4" d="M69 61h84v84H69z"/>
    <circle cx="208" cy="102" r="43" fill="#e07a5f"/>
    <path fill="#fff" d="m111 77 13 26 29 4-21 20 5 29-26-14-26 14 5-29-21-20 29-4z"/>
  </g>`),

  "curves-and-arcs.svg": svg(`  <title>Mixed curve geometry</title>
  <path d="M22 123C31 34 99 28 124 92s77 69 84-2 50-68 90 3" fill="none" stroke="#2978b5" stroke-width="12" stroke-linecap="round"/>
  <path d="M36 170Q104 94 153 169T287 164" fill="none" stroke="#dc6b54" stroke-width="4" stroke-dasharray="10 7 2 7"/>
  <path d="M153 33a47 47 0 0 1 47 47H153z" fill="#f0bf59" stroke="#684c21" stroke-width="2"/>
  <ellipse cx="153" cy="80" rx="46.5" ry="46" fill="none" stroke="#684c21" stroke-width="1.25"/>
  <path d="M25 38h.02M286 184h0" stroke="#000" stroke-width=".5"/>`),

  "small-chart.svg": svg(`  <title>Weekly active readers</title>
  <desc>Six bars and a line trend on a compact chart.</desc>
  <g font-family="sans-serif" font-size="10" fill="#48566a" stroke="#c7d0db">
    <path d="M35 20v164h267M35 143h267M35 102h267M35 61h267" fill="none"/>
    <g fill="#5b8fd1" stroke="none">
      <rect x="52" y="115" width="25" height="69" rx="3"/>
      <rect x="91" y="93" width="25" height="91" rx="3"/>
      <rect x="130" y="103" width="25" height="81" rx="3"/>
      <rect x="169" y="70" width="25" height="114" rx="3"/>
      <rect x="208" y="53" width="25" height="131" rx="3"/>
      <rect x="247" y="36" width="25" height="148" rx="3"/>
    </g>
    <path d="M64 108 103 87 142 91 181 66 220 45 259 30" fill="none" stroke="#e07a5f" stroke-width="3"/>
    <g fill="#fff" stroke="#e07a5f" stroke-width="2">
      <circle cx="64" cy="108" r="4"/><circle cx="103" cy="87" r="4"/><circle cx="142" cy="91" r="4"/>
      <circle cx="181" cy="66" r="4"/><circle cx="220" cy="45" r="4"/><circle cx="259" cy="30" r="4"/>
    </g>
    <g stroke="none" text-anchor="middle">
      <text x="64" y="201">Mon</text><text x="103" y="201">Tue</text><text x="142" y="201">Wed</text>
      <text x="181" y="201">Thu</text><text x="220" y="201">Fri</text><text x="259" y="201">Sat</text>
    </g>
  </g>`),

  "symbol-and-use.svg": svg(`  <title>Reusable symbol instance</title>
  <defs>
    <symbol id="leaf" viewBox="0 0 64 64">
      <path d="M8 51C8 23 25 8 56 7c-1 29-16 47-44 49" fill="#66a77b" stroke="#254d39" stroke-width="2"/>
      <path d="M13 53c11-17 22-27 37-39" fill="none" stroke="#254d39" stroke-width="2"/>
      <path d="m25 39-1-12m12 3 12 1" fill="none" stroke="#254d39" stroke-width="1.5"/>
    </symbol>
  </defs>
  <use href="#leaf" x="18" y="30" width="80" height="80"/>
  <use href="#leaf" x="118" y="50" width="112" height="112" transform="rotate(-14 174 106)"/>
  <use href="#leaf" x="236" y="22" width="60" height="60" transform="rotate(18 266 52)"/>`),

  "whitespace-metadata.svg": `<?xml version="1.0"?>
<!-- exported by the example drawing tool, then edited by hand -->
<svg xmlns="http://www.w3.org/2000/svg" width="240px" height="180px" viewBox="0,0,240,180">
  <title>Whitespace handling</title>
  <metadata><creator>Fixture generator</creator><description>Non-rendering editor metadata.</description></metadata>
  <g id="background" opacity="1.0" style="stroke: none;">
    <rect x="1.00000" y="1.00000" width="238.0000" height="178.0000" rx="0" fill="#ffffff" />
  </g>
  <g id="drawing" transform="translate(0, 0)" stroke-linecap="round" stroke-linejoin="round">
    <path fill="none" stroke="#286090" stroke-width="6.0000" d="M 22.000 115.000 Q 65.000,22.000 118.000,100.000 T 218.000,80.000" />
    <circle cx="22.00000" cy="115.00000" r="9.00000" fill="#e98a64" stroke="none" />
    <circle cx="218" cy="80" r="9" fill="#e98a64" stroke="none" />
  </g>
</svg>
`,

  "degenerate-geometry.svg": svg(`  <title>Zero-size and tiny geometry</title>
  <rect x="20" y="20" width="100" height="68" fill="#7aa2d6"/>
  <rect x="130" y="20" width="0" height="68" fill="#ef5350"/>
  <rect x="142" y="20" width="70" height="0" fill="#ef5350"/>
  <path d="M22 130 L22 130 M50 130h0v0z" fill="#222" stroke="#222"/>
  <path d="M80 126.0000001Q128 73.9999999 176 126.0000001" fill="none" stroke="#ad3674" stroke-width=".0001"/>
  <circle cx="247" cy="142" r="0" fill="#222"/>`),
};

function colorFor(index) {
  const r = (index * 73 + 37) & 255;
  const g = (index * 151 + 91) & 255;
  const b = (index * 199 + 151) & 255;
  return `#${[r, g, b].map((n) => n.toString(16).padStart(2, "0")).join("")}`;
}

function cssScale(count) {
  const columns = count === 100 ? 10 : count === 1000 ? 40 : 100;
  const cell = 5.8;
  const rows = Math.ceil(count / columns);
  const rules = [];
  const marks = [];
  for (let i = 0; i < count; i++) {
    const x = (i % columns) * cell + 0.35;
    const y = Math.floor(i / columns) * cell + 0.35;
    rules.push(`    .f${i}{fill:${colorFor(i)}}`);
    marks.push(`  <rect class="f${i}" x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="5.10" height="5.10"/>`);
  }
  const width = Math.max(1, columns * cell);
  const height = Math.max(1, rows * cell);
  return svg(`  <title>CSS selector scale ${count}</title>
  <style>\n${rules.join("\n")}\n  </style>\n${marks.join("\n")}`, {
    width,
    height,
  });
}

export async function generateFixtures(dir) {
  const target = resolve(dir);
  await mkdir(target, { recursive: true });
  const outputs = new Map(Object.entries(fixtures));
  for (const count of [100, 1000, 8500]) {
    outputs.set(`css-${count}.svg`, cssScale(count));
  }
  await Promise.all(
    [...outputs].map(([name, content]) => writeFile(resolve(target, name), content, "utf8")),
  );
  return [...outputs.keys()];
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dir = process.argv[2];
  if (!dir) {
    console.error("Usage: node bench/fixtures.mjs <output-directory>");
    process.exitCode = 2;
  } else {
    const names = await generateFixtures(dir);
    console.log(`Wrote ${names.length} SVG fixtures to ${resolve(dir)}`);
    console.log(names.join("\n"));
  }
}
