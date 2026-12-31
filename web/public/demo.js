/** Original, self-contained artwork generated in code. No external assets. */
export function createDemoSvg() {
  const ticks = Array.from({length: 48}, (_, i) => {
    const angle = i * Math.PI / 24;
    const inside = i % 4 === 0 ? 137 : 144;
    const point = radius => [320 + Math.cos(angle) * radius, 240 + Math.sin(angle) * radius].map(value => value.toFixed(4));
    const [x1, y1] = point(inside), [x2, y2] = point(151);
    return `    <line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke-width="${i % 4 === 0 ? '2.0000' : '1.0000'}" />`;
  }).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<!-- Crimson Orbit: an original Blood SVG example. -->
<svg xmlns="http://www.w3.org/2000/svg" width="640.0000" height="480.0000" viewBox="0 0 640 480">
  <title>Crimson Orbit</title>
  <defs>
    <linearGradient id="planet" x1="115" y1="50" x2="478" y2="430" gradientUnits="userSpaceOnUse">
      <stop offset="0.0000" stop-color="#ffd7be" />
      <stop offset="0.3100" stop-color="#ff8c72" />
      <stop offset="0.6500" stop-color="#e13b60" />
      <stop offset="1.0000" stop-color="#561332" />
    </linearGradient>
    <linearGradient id="ring" x1="94" y1="400" x2="571" y2="75" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="#3a2038"/>
      <stop offset=".5" stop-color="#f4868c"/>
      <stop offset="1" stop-color="#ffcfac"/>
    </linearGradient>
    <clipPath id="disc"><circle cx="320.0000" cy="240.0000" r="119.0000"/></clipPath>
  </defs>
  <!-- orbital lines behind the planet -->
  <g fill="none" stroke-linecap="round">
    <circle cx="320" cy="240" r="174" stroke="#bb8794" stroke-width="1" stroke-dasharray="3 9" opacity=".7"/>
    <ellipse cx="320" cy="240" rx="259" ry="76" transform="rotate(-23 320 240)" stroke="#7e3b58" stroke-width="2"/>
    <ellipse cx="320" cy="240" rx="242" ry="63" transform="rotate(-23 320 240)" stroke="#9b5a74" stroke-width="1.4"/>
    <g stroke="#b46c81" opacity=".82">
${ticks}
    </g>
  </g>
  <!-- planet and banded surface -->
  <circle cx="325" cy="247" r="119" fill="#48172d" opacity=".25"/>
  <circle cx="320" cy="240" r="119" fill="url(#planet)" stroke="#7e2349" stroke-width="1.5"/>
  <g clip-path="url(#disc)">
    <path d="M161 176 C221 120 270 204 337 180 S434 124 469 170 L473 194 C434 155 395 212 340 224 S223 191 163 229Z" fill="#ffd5b1" opacity=".65"/>
    <path d="M159 260 C233 200 277 298 361 263 S449 203 479 236 L488 284 C420 253 388 311 334 320 S225 259 153 305Z" fill="#b72751" opacity=".63"/>
    <path d="M181 323 C240 271 291 359 369 326 S440 296 465 324 L463 350 C415 334 388 375 330 390S225 328 181 366Z" fill="#6f244c" opacity=".7"/>
    <path d="M189 199 C242 167 267 214 310 208 S399 173 451 196" fill="none" stroke="#ffd8be" stroke-width="3.0000" opacity=".6"/>
    <path d="M191 282 C260 235 285 315 358 292 S425 260 460 270" fill="none" stroke="#f6a4a4" stroke-width="2.0000" opacity=".55"/>
    <ellipse cx="375" cy="168" rx="12" ry="6" fill="#fff2d0" opacity=".75" transform="rotate(-23 375 168)"/>
    <ellipse cx="264" cy="311" rx="20" ry="8" fill="#f69491" opacity=".55" transform="rotate(-23 264 311)"/>
  </g>
  <!-- foreground section of the rings -->
  <g transform="rotate(-23 320 240)" fill="none" stroke-linecap="round">
    <path d="M61 240 A259 76 0 0 0 579 240" stroke="url(#ring)" stroke-width="9.0000"/>
    <path d="M78 240 A242 63 0 0 0 562 240" stroke="#f9ab9e" stroke-width="2.0000"/>
    <path d="M88 240 A232 52 0 0 0 552 240" stroke="#ffded1" stroke-width="1.0000" opacity=".8"/>
  </g>
  <!-- satellite markers and four-point stars -->
  <g stroke="#6b2647" stroke-width="1.5" fill="#f9b1a4">
    <circle cx="108" cy="118" r="15"/>
    <circle cx="529" cy="117" r="10"/>
    <circle cx="497" cy="373" r="17"/>
    <circle cx="125" cy="358" r="6"/>
  </g>
  <g fill="#ed6b86">
    <path d="M182 73l4 13 13 4-13 4-4 13-4-13-13-4 13-4z"/>
    <path d="M483 60l3 10 10 3-10 3-3 10-3-10-10-3 10-3z"/>
    <path d="M554 290l4 14 14 4-14 4-4 14-4-14-14-4 14-4z"/>
    <path d="M79 274l3 9 9 3-9 3-3 9-3-9-9-3 9-3z"/>
    <circle cx="223" cy="404" r="3"/><circle cx="428" cy="400" r="3"/><circle cx="385" cy="54" r="3"/>
  </g>
</svg>`;
}
