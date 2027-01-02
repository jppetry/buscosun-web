/**
 * Drawings of the weather explainers (audit/seo-redesign.md): one cross-section per phenomenon with the numbers of the
 * text below it. `steps` is the strip under the drawing, `caption` says what the numbers are.
 */
const SKY = '#DCE8EA', ROCK = '#8E8A62', GREEN = '#6F7E52', SNOW = '#F7F3EA', INK = '#2C2A26';
const arrow = (d, head, w = 4) => `<path d="${d}" fill="none" stroke="${INK}" stroke-width="${w}" stroke-linecap="round"/><path d="${head}" fill="none" stroke="${INK}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const cloud = (list, fill = '#FFFFFF') => `<g fill="${fill}">${list.map(([x, y, a, b]) => `<ellipse cx="${x}" cy="${y}" rx="${a}" ry="${b}"/>`).join('')}</g>`;
const label = (x, y, t, anchor = 'start') => `<text x="${x}" y="${y}" text-anchor="${anchor}">${t}</text>`;
const sun = (x, y, r = 46) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#F0B65C"/>`;
/** Valley between two slopes, 1280 x 520. */
const VALLEY = `<path d="M0 90C120 130 220 250 330 356C400 420 470 446 640 448C810 446 880 420 950 356C1060 250 1160 130 1280 90V520H0Z" fill="${ROCK}"/><path d="M0 300C130 350 250 420 380 446C520 466 760 466 900 446C1030 420 1150 350 1280 300V520H0Z" fill="${GREEN}"/>`;
const houses = (x, y) => `<g fill="${SNOW}"><path d="M${x} ${y}h26v-16l-13-11l-13 11z"/><path d="M${x + 36} ${y}h30v-20l-15-12l-15 12z"/><path d="M${x + 78} ${y}h22v-14l-11-10l-11 10z"/></g>`;
/** `cls` on phones: '' = middle part, 'l' = left part, 'w' = whole width. */
const svg = (alt, body, cls = '') => `<svg${cls ? ` class="${cls}"` : ''} viewBox="0 0 1280 520" role="img" aria-label="${alt}"><rect width="1280" height="520" fill="${SKY}"/>${body}</svg>`;

const RANGE = `<path d="M0 520V430C120 424 210 404 300 352C370 312 420 262 486 214C530 182 560 120 612 84C640 66 660 84 690 118C740 176 770 226 830 286C900 356 980 408 1090 424C1160 432 1220 434 1280 434V520Z" fill="${ROCK}"/>`;
const SCENES = {
  foehn: {
    svg: svg('Schnitt durch ein Gebirge: links steigt feuchte Luft auf, kühlt ab und regnet sich aus, rechts sinkt sie trocken ab und kommt wärmer unten an',
      `${sun(1085, 112)}${RANGE}<path d="M486 214C530 182 560 120 612 84C640 66 660 84 690 118C740 176 770 226 830 286L770 268L724 232L690 246L640 190L596 222L556 204L520 236Z" fill="${SNOW}"/><path d="M0 520V462C180 458 330 430 470 440C660 456 860 470 1280 462V520Z" fill="${GREEN}"/>`
      + cloud([[330, 190, 112, 40], [430, 140, 128, 50], [540, 84, 100, 40], [262, 216, 70, 26]])
      + `<g stroke="#3A6FA8" stroke-width="3" stroke-linecap="round">${Array.from({ length: 15 }, (_, i) => `<path d="M${236 + i * 15} ${244 + (i % 3) * 14 - i * 4}l-7 20"/>`).join('')}</g>`
      + arrow('M40 372C180 356 300 300 420 214C500 156 560 52 640 46C740 42 800 170 880 264C960 346 1080 380 1236 384', 'M1216 370l22 14l-22 14')
      + `<g fill="${INK}">${[[60, 370], [250, 312], [640, 46], [1196, 383]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="9"/>`).join('')}</g>`, 'w'),
    steps: [['10 °C', '600 m, feuchte Luft strömt an'], ['4 °C', '1.200 m hoch, Wolken entstehen'], ['−6,8 °C', '3.000 m, am Kamm ausgeregnet'], ['17,2 °C', '600 m, trocken im Tal dahinter']],
    caption: 'Rechenbeispiel: 1 °C je 100 m in trockener Luft, 0,6 °C je 100 m in den Wolken. Gleiche Höhe, 7,2 °C wärmer.',
  },
  temperaturinversion: {
    svg: svg('Schnitt durch ein Tal: unten liegt kalte, graue Luft unter einer wärmeren Schicht, die Hänge darüber liegen in der Sonne',
      `${sun(640, 92)}<path d="M0 236H1280V470H0Z" fill="#AEBAC0"/><path d="M0 236H1280" stroke="#D9945A" stroke-width="12"/>${VALLEY}${houses(590, 446)}${label(640, 214, 'warme Schicht wirkt wie ein Deckel', 'middle')}${label(640, 340, 'kalte, feuchte Luft', 'middle')}`),
    steps: [['5 °C', '1.400 m, sonnig und mild'], ['6 °C', '1.000 m, in der warmen Schicht'], ['−2 °C', '500 m, kalt und grau im Tal']],
    caption: 'Beispielwerte für einen windstillen Wintertag mit Hochdruck. Ohne Inversion wäre es oben rund 0,65 °C je 100 m kälter als im Tal.',
  },
  'nebel-hochnebel-nebelobergrenze': {
    svg: svg('Schnitt durch ein Tal: ein Nebelmeer füllt das Tal, darüber scheint auf den Hängen die Sonne',
      `${sun(640, 86)}<path d="M0 200H1280V470H0Z" fill="#C9D0D0"/>${VALLEY}${cloud([[250, 206, 96, 20], [420, 200, 120, 24], [610, 206, 130, 22], [800, 199, 120, 25], [985, 206, 120, 20]], '#EEF1EE')}${houses(590, 446)}${label(640, 166, 'Nebelobergrenze', 'middle')}${label(640, 330, 'im Hochnebel', 'middle')}`),
    steps: [['Sonne', 'über dem Nebelmeer, oft milder als unten'], ['600 bis 1.200 m', 'hier liegt die Obergrenze im Winter häufig'], ['Grau', 'im Tal, bei Nebel unter 1 km Sicht']],
    caption: 'Die Obergrenze schwankt von Tal zu Tal. Kameras in verschiedenen Höhen zeigen sie am genauesten.',
  },
  schneefallgrenze: {
    svg: svg('Berghang mit Nullgradgrenze und Schneefallgrenze: oben fällt Schnee, dazwischen Schneeregen, unten Regen',
      `<path d="M0 520V470C200 462 340 420 480 330C600 250 700 120 800 70C850 50 880 74 930 130C1020 236 1130 380 1280 430V520Z" fill="${ROCK}"/><path d="M634 190C700 120 750 90 800 70C850 50 880 74 930 130L974 184L930 200L890 176L840 214L780 180L720 212L670 188Z" fill="${SNOW}"/><path d="M0 520V488C260 470 420 430 560 420C760 420 1000 470 1280 462V520Z" fill="${GREEN}"/>${cloud([[170, 62, 130, 38], [330, 44, 150, 42], [500, 62, 120, 34]], '#F4F5F2')}`
      + `<path d="M0 170H646M962 170H1280" stroke="#3A6FA8" stroke-width="3"/><path d="M0 290H536M1052 290H1280" stroke="${INK}" stroke-width="3" stroke-dasharray="10 9"/>${label(150, 158, 'Nullgradgrenze')}${label(150, 278, 'Schneefallgrenze')}`
      + `<g fill="#FFFFFF" stroke="#7FA3BF" stroke-width="2">${Array.from({ length: 22 }, (_, i) => `<circle cx="${250 + (i * 61) % 300}" cy="${104 + (i * 37) % 156}" r="5"/>`).join('')}</g><g stroke="#3A6FA8" stroke-width="3" stroke-linecap="round">${Array.from({ length: 16 }, (_, i) => `<path d="M${60 + (i * 53) % 380} ${312 + (i * 29) % 84}l-6 18"/>`).join('')}</g>`, 'l'),
    steps: [['Schnee', 'oberhalb der Nullgradgrenze'], ['Schneeregen', 'im Band darunter schmelzen die Flocken'], ['Regen', 'unter der Schneefallgrenze']],
    caption: 'Die Schneefallgrenze liegt meist einige hundert Meter unter der Nullgradgrenze, weil schmelzende Flocken die Luft abkühlen.',
  },
  thermik: {
    svg: svg('Aufwinde über warmem Boden: über einem Feld steigt Luft bis zu einer Quellwolke auf, über dem See bleibt es ruhig',
      `${sun(1130, 96)}${cloud([[420, 126, 110, 38], [500, 96, 92, 46], [352, 118, 70, 30], [590, 128, 70, 28]])}<path d="M0 440C300 424 700 430 1280 436V520H0Z" fill="${GREEN}"/><path d="M270 430C380 424 560 424 690 430L720 468H230Z" fill="#D9B06A"/><path d="M850 436C930 428 1090 428 1170 437L1190 464H830Z" fill="#4F82B2"/>`
      + arrow('M400 410C360 340 450 290 410 220C396 196 404 182 412 170', 'M394 188l18 -20l16 22') + arrow('M540 410C500 340 590 290 550 220C536 196 544 182 552 170', 'M534 188l18 -20l16 22')
      + arrow('M790 190C820 250 800 330 812 400', 'M796 382l16 20l16 -20', 3) + `${label(475, 458, 'warmes Feld', 'middle')}${label(1010, 456, 'kühler See', 'middle')}${label(706, 112, 'Quellwolke')}`, 'w'),
    steps: [['1 °C je 100 m', 'so schnell kühlt die aufsteigende Luft ab'], ['Taupunkt', 'hier wird der Aufwind als Wolke sichtbar'], ['Seen und Wald', 'heizen sich langsamer auf, dort ist es ruhiger']],
    caption: 'Die Luft steigt, solange sie wärmer ist als ihre Umgebung.',
  },
  talwind: {
    svg: svg('Zwei Bilder desselben Tals: am Tag weht der Wind talaufwärts und die Hänge hinauf, in der Nacht talabwärts',
      `<rect x="640" width="640" height="520" fill="#33415A"/>${sun(330, 70, 40)}<circle cx="1010" cy="70" r="30" fill="#EFE7CF"/><circle cx="1024" cy="62" r="28" fill="#33415A"/>`
      + [0, 640].map((x) => `<g transform="translate(${x})"><path d="M0 130C90 200 170 330 250 404H390C470 330 550 200 640 130V520H0Z" fill="${x ? '#5C5F4C' : ROCK}"/><path d="M0 410C140 396 210 400 320 402C430 400 500 396 640 410V520H0Z" fill="${x ? '#48563D' : GREEN}"/></g>`).join('')
      + `${arrow('M210 372C170 330 130 260 84 200', 'M88 224l-6 -28l26 12')}${arrow('M430 372C470 330 510 260 556 200', 'M552 224l6 -28l-26 12')}${arrow('M180 470H452', 'M430 454l24 16l-24 16', 6)}`
      + `<g style="filter:invert(1)">${arrow('M724 200C770 260 810 330 850 372', 'M824 366l28 8l-4 -28')}${arrow('M1196 200C1150 260 1110 330 1070 372', 'M1096 366l-28 8l4 -28')}${arrow('M1092 470H820', 'M842 454l-24 16l24 16', 6)}</g>`
      + `${label(24, 56, 'Tag')}<text x="664" y="56" style="fill:#fff">Nacht</text>`, 'w'),
    steps: [['9 bis 11 Uhr', 'der Talwind setzt oft ein'], ['3 bis 6 m/s', 'am Nachmittag, in großen Alpentälern mehr'], ['Abend', 'die Strömung im ganzen Tal dreht um'], ['Nacht', 'Bergwind talabwärts, schwächer und gleichmäßiger']],
    caption: 'Der Tagesgang zeigt sich bei ruhigem, sonnigem Wetter. Föhn und Fronten überlagern ihn.',
  },
};
export function sceneOf(slug) {
  const s = SCENES[slug];
  if (!s) return '';
  return `<figure>${s.svg}<ol class="steps${s.steps.length === 3 ? ' n3' : ''}">${s.steps.map(([b, t]) => `<li><b>${b}</b><span>${t}</span></li>`).join('')}</ol><figcaption class="in">${s.caption}</figcaption></figure>`;
}
