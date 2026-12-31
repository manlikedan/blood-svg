/** Original Crimson Orbit artwork. Its geometry is already canonical;
 * the readable SVG source demonstrates syntax minification without path rewrites. */
export function createDemoSvg() {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!-- Crimson Orbit: original Blood SVG artwork, formatted for editing. -->
<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480" viewBox="0 0 640 480">
  <title>Crimson Orbit</title>
  <defs>
    <linearGradient id="a" x1="115" y1="50" x2="478" y2="430" gradientUnits="userSpaceOnUse">
      <stop offset="0.0000" stop-color="#ffd7be"/>
      <stop offset="0.3100" stop-color="#ff8c72"/>
      <stop offset="0.6500" stop-color="#e13b60"/>
      <stop offset="1.0000" stop-color="#561332"/>
    </linearGradient>
    <linearGradient id="ring" x1="94" y1="400" x2="571" y2="75" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="#3a2038"/>
      <stop offset=".5" stop-color="#f4868c"/>
      <stop offset="1" stop-color="#ffcfac"/>
    </linearGradient>
    <clipPath id="disc">
      <circle cx="320" cy="240" r="119"/>
    </clipPath>
  </defs>
  <g fill="none" stroke-linecap="round">
    <circle cx="320" cy="240" r="174" stroke="#bb8794" stroke-dasharray="3 9" opacity=".7"/>
    <ellipse cx="320" cy="240" rx="259" ry="76" transform="rotate(-23 320 240)" stroke="#7e3b58" stroke-width="2"/>
    <ellipse cx="320" cy="240" rx="242" ry="63" transform="rotate(-23 320 240)" stroke="#9b5a74" stroke-width="1.4"/>
    <g stroke="#b46c81" opacity=".82">
      <line x1="457" y1="240" x2="471" y2="240" stroke-width="2"/>
      <line x1="462.7681" y1="258.7958" x2="469.7082" y2="259.7095"/>
      <line x1="459.0933" y1="277.2699" x2="465.8548" y2="279.0817"/>
      <line x1="453.0387" y1="295.1064" x2="459.5058" y2="297.7852"/>
      <line x1="438.6455" y1="308.5" x2="450.7698" y2="315.5" stroke-width="2"/>
      <line x1="434.2429" y1="327.6616" x2="439.7964" y2="331.923"/>
      <line x1="421.8234" y1="341.8234" x2="426.7731" y2="346.7731"/>
      <line x1="407.6616" y1="354.2429" x2="411.923" y2="359.7964"/>
      <line x1="388.5" y1="358.6455" x2="395.5" y2="370.7698" stroke-width="2"/>
      <line x1="375.1064" y1="373.0387" x2="377.7852" y2="379.5058"/>
      <line x1="357.2699" y1="379.0933" x2="359.0817" y2="385.8548"/>
      <line x1="338.7958" y1="382.7681" x2="339.7095" y2="389.7082"/>
      <line x1="320" y1="377" x2="320" y2="391" stroke-width="2"/>
      <line x1="301.2042" y1="382.7681" x2="300.2905" y2="389.7082"/>
      <line x1="282.7301" y1="379.0933" x2="280.9183" y2="385.8548"/>
      <line x1="264.8936" y1="373.0387" x2="262.2148" y2="379.5058"/>
      <line x1="251.5" y1="358.6455" x2="244.5" y2="370.7698" stroke-width="2"/>
      <line x1="232.3384" y1="354.2429" x2="228.077" y2="359.7964"/>
      <line x1="218.1766" y1="341.8234" x2="213.2269" y2="346.7731"/>
      <line x1="205.7571" y1="327.6616" x2="200.2036" y2="331.923"/>
      <line x1="201.3545" y1="308.5" x2="189.2302" y2="315.5" stroke-width="2"/>
      <line x1="186.9613" y1="295.1064" x2="180.4942" y2="297.7852"/>
      <line x1="180.9067" y1="277.2699" x2="174.1452" y2="279.0817"/>
      <line x1="177.2319" y1="258.7958" x2="170.2918" y2="259.7095"/>
      <line x1="183" y1="240" x2="169" y2="240" stroke-width="2"/>
      <line x1="177.2319" y1="221.2042" x2="170.2918" y2="220.2905"/>
      <line x1="180.9067" y1="202.7301" x2="174.1452" y2="200.9183"/>
      <line x1="186.9613" y1="184.8936" x2="180.4942" y2="182.2148"/>
      <line x1="201.3545" y1="171.5" x2="189.2302" y2="164.5" stroke-width="2"/>
      <line x1="205.7571" y1="152.3384" x2="200.2036" y2="148.077"/>
      <line x1="218.1766" y1="138.1766" x2="213.2269" y2="133.2269"/>
      <line x1="232.3384" y1="125.7571" x2="228.077" y2="120.2036"/>
      <line x1="251.5" y1="121.3545" x2="244.5" y2="109.2302" stroke-width="2"/>
      <line x1="264.8936" y1="106.9613" x2="262.2148" y2="100.4942"/>
      <line x1="282.7301" y1="100.9067" x2="280.9183" y2="94.1452"/>
      <line x1="301.2042" y1="97.2319" x2="300.2905" y2="90.2918"/>
      <line x1="320" y1="103" x2="320" y2="89" stroke-width="2"/>
      <line x1="338.7958" y1="97.2319" x2="339.7095" y2="90.2918"/>
      <line x1="357.2699" y1="100.9067" x2="359.0817" y2="94.1452"/>
      <line x1="375.1064" y1="106.9613" x2="377.7852" y2="100.4942"/>
      <line x1="388.5" y1="121.3545" x2="395.5" y2="109.2302" stroke-width="2"/>
      <line x1="407.6616" y1="125.7571" x2="411.923" y2="120.2036"/>
      <line x1="421.8234" y1="138.1766" x2="426.7731" y2="133.2269"/>
      <line x1="434.2429" y1="152.3384" x2="439.7964" y2="148.077"/>
      <line x1="438.6455" y1="171.5" x2="450.7698" y2="164.5" stroke-width="2"/>
      <line x1="453.0387" y1="184.8936" x2="459.5058" y2="182.2148"/>
      <line x1="459.0933" y1="202.7301" x2="465.8548" y2="200.9183"/>
      <line x1="462.7681" y1="221.2042" x2="469.7082" y2="220.2905"/>
    </g>
  </g>
  <circle cx="325" cy="247" r="119" fill="#48172d" opacity=".25"/>
  <circle cx="320" cy="240" r="119" fill="url(#a)" stroke="#7e2349" stroke-width="1.5"/>
  <g clip-path="url(#disc)">
    <path d="M161 176c60-56 109 28 176 4s97-56 132-10l4 24c-39-39-78 18-133 30s-117-33-177 5Z" fill="#ffd5b1" opacity=".65"/>
    <path d="M159 260c74-60 118 38 202 3s88-60 118-27l9 48c-68-31-100 27-154 36s-109-61-181-15Z" fill="#b72751" opacity=".63"/>
    <path d="M181 323c59-52 110 36 188 3s71-30 96-2l-2 26c-48-16-75 25-133 40s-105-62-149-24Z" fill="#6f244c" opacity=".7"/>
    <path d="M189 199c53-32 78 15 121 9s89-35 141-12" fill="none" stroke="#ffd8be" stroke-width="3" opacity=".6"/>
    <path d="M191 282c69-47 94 33 167 10s67-32 102-22" fill="none" stroke="#f6a4a4" stroke-width="2" opacity=".55"/>
    <ellipse cx="375" cy="168" rx="12" ry="6" fill="#fff2d0" opacity=".75" transform="rotate(-23 375 168)"/>
    <ellipse cx="264" cy="311" rx="20" ry="8" fill="#f69491" opacity=".55" transform="rotate(-23 264 311)"/>
  </g>
  <g transform="rotate(-23 320 240)" fill="none" stroke-linecap="round">
    <path d="M61 240A259 76 0 00579 240" stroke="url(#ring)" stroke-width="9"/>
    <path d="M78 240A242 63 0 00562 240" stroke="#f9ab9e" stroke-width="2"/>
    <path d="M88 240A232 52 0 00552 240" stroke="#ffded1" opacity=".8"/>
  </g>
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
    <circle cx="223" cy="404" r="3"/>
    <circle cx="428" cy="400" r="3"/>
    <circle cx="385" cy="54" r="3"/>
  </g>
</svg>
`;
}
