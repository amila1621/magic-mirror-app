/*
 * Saaristo demo shop catalog: the 29 products of the "demo-brand" B2B test
 * catalog (backend-python/seed_data/b2b/demo_brand_products.json), with the
 * "Demo " prefix dropped. Dev-only; never part of the widget bundle.
 *
 * Women's clothing (`photo: true`) uses AI-generated model photos (women's and
 * some men's items), cropped to 3:4 in widget/public/demo-products/
 * <sku>.jpg. Everything else is original inline SVG: a garment silhouette on
 * a bold print panel (big dots, wide stripes, waves, rock shapes, colour
 * blocks).
 */

// SKUs with a try-on category in the demo-brand catalog (tops, bottoms,
// one-pieces). Product pages show "Try on" only for these.
export const TRYON_SKUS = new Set([
  'demo-001', 'demo-002', 'demo-003', 'demo-004', 'demo-005',
  'demo-006', 'demo-007', 'demo-008', 'demo-017', 'demo-018',
  'demo-019', 'demo-020', 'demo-021', 'demo-022', 'demo-023', 'demo-024',
  'demo-025', 'demo-026', 'demo-027', 'demo-028', 'demo-029',
]);

export const PRODUCTS = [
  { sku: 'demo-001', name: 'Fitted Crew-Neck T-Shirt', price: 29, sub: 'tshirt', colour: 'white', pattern: 'solid', audience: 'women', photo: true, line: 'Essentials', description: 'Plain white cotton t-shirt with a fitted cut and a crew neck.' },
  { sku: 'demo-002', name: 'Navy Shirt Dress', price: 95, sub: 'dress', colour: 'navy', pattern: 'solid', audience: 'women', photo: true, line: 'Office', description: 'Knee-length navy shirt dress with a button front and a tie belt.' },
  { sku: 'demo-003', name: 'Floral Chiffon Maxi Dress', price: 139, sub: 'dress', colour: 'cream', pattern: 'floral', audience: 'women', photo: true, line: 'Garden', description: 'Flowing chiffon maxi dress with a small lilac floral print on cream.' },
  { sku: 'demo-004', name: 'Grey Wool Pinafore Dress', price: 119, sub: 'dress', colour: 'grey', pattern: 'solid', audience: 'women', photo: true, line: 'Autumn', description: 'Charcoal wool pinafore dress, made to layer over a turtleneck.' },
  { sku: 'demo-005', name: 'Dark Indigo Straight Jeans', price: 79, sub: 'jeans', colour: 'navy', pattern: 'solid', audience: 'men', photo: true, line: 'Denim', sale: 0.3, description: 'Dark indigo straight-leg jeans in rigid denim.' },
  { sku: 'demo-006', name: 'Lilac Pleated Slip Dress', price: 109, sub: 'dress', colour: 'lilac', pattern: 'solid', audience: 'women', photo: true, line: 'Party', description: 'Satin slip dress with a cowl neck and a fully pleated midi skirt.' },
  { sku: 'demo-007', name: 'Red Knit Sweater Dress', price: 99, sub: 'dress', colour: 'burgundy', pattern: 'solid', audience: 'women', photo: true, line: 'Winter', description: 'Burgundy rib-knit sweater dress with a roll neck and long sleeves.' },
  { sku: 'demo-008', name: 'Wool Coat', price: 249, sub: 'coat', colour: 'camel', pattern: 'solid', audience: 'unisex', print: 'blocks', panel: 'sky', description: 'Single-breasted camel coat in a wool blend.' },
  { sku: 'demo-009', name: 'Leather Ankle Boots', price: 149, sub: 'boots', colour: 'black', pattern: 'solid', audience: 'women', print: 'stripes', panel: 'pink', description: 'Black leather ankle boots with a block heel.' },
  { sku: 'demo-010', name: 'White Trainers', price: 85, sub: 'trainers', colour: 'white', pattern: 'solid', audience: 'unisex', print: 'rocks', panel: 'green', description: 'Low-top white trainers with a rubber sole.' },
  { sku: 'demo-011', name: 'Gold Evening Clutch', price: 75, sub: 'clutch', colour: 'gold', pattern: 'solid', audience: 'women', print: 'dots', panel: 'ink', description: 'Small metallic gold clutch with a detachable chain.' },
  { sku: 'demo-012', name: 'Canvas Tote', price: 39, sub: 'tote', colour: 'olive', pattern: 'solid', audience: 'unisex', print: 'waves', panel: 'sun', sale: 0.3, description: 'Roomy olive canvas tote with long handles.' },
  { sku: 'demo-013', name: 'Silver Hoop Earrings', price: 29, sub: 'earrings', colour: 'silver', pattern: 'solid', audience: 'women', print: 'blocks', panel: 'coral', description: 'Medium polished silver hoops.' },
  { sku: 'demo-014', name: 'Striped Bikini Top', price: 35, sub: 'bikini_top', colour: 'navy', pattern: 'stripes', audience: 'women', print: 'dots', panel: 'sky', sale: 0.3, description: 'Navy and white striped triangle bikini top.' },
  { sku: 'demo-015', name: 'Striped Bikini Bottom', price: 30, sub: 'bikini_bottom', colour: 'navy', pattern: 'stripes', audience: 'women', print: 'dots', panel: 'sun', sale: 0.3, description: 'Navy and white striped bikini bottom with side ties.' },
  { sku: 'demo-016', name: 'Geometric Silk Scarf', price: 49, sub: 'scarf', colour: 'red', pattern: 'triangles', audience: 'women', print: 'stripes', panel: 'green', description: 'Square silk scarf with a red and cream geometric print.' },
  { sku: 'demo-017', name: 'Emerald Satin Wrap Dress', price: 149, sub: 'dress', colour: 'green', pattern: 'solid', audience: 'women', photo: true, line: 'Evening', description: 'Emerald satin wrap dress with flutter sleeves and a tie waist.' },
  { sku: 'demo-018', name: 'Sky-Blue Oxford Shirt', price: 55, sub: 'shirt', colour: 'light_blue', pattern: 'solid', audience: 'men', photo: true, line: 'Essentials', sale: 0.3, description: 'Sky-blue cotton Oxford shirt with a button-down collar.' },
  { sku: 'demo-019', name: 'Little Black Dress', price: 89, sub: 'dress', colour: 'black', pattern: 'solid', audience: 'women', photo: true, line: 'Cocktail', description: 'Black sheath dress with cap sleeves, cut just below the knee.' },
  { sku: 'demo-020', name: 'Champagne Sequin Gown', price: 229, sub: 'dress', colour: 'gold', pattern: 'solid', audience: 'women', photo: true, line: 'Formal', description: 'Floor-length champagne sequin gown with a cowl neck and thin straps.' },
  { sku: 'demo-021', name: 'Dusty Blue Boho Midi Dress', price: 119, sub: 'dress', colour: 'light_blue', pattern: 'solid', audience: 'women', photo: true, line: 'Weekend', description: 'Tiered dusty blue midi dress with an embroidered yoke and a tie waist.' },
  { sku: 'demo-022', name: 'White Linen Summer Dress', price: 89, sub: 'dress', colour: 'white', pattern: 'solid', audience: 'women', photo: true, line: 'Summer', description: 'Square-neck white linen midi dress with patch pockets.' },
  { sku: 'demo-023', name: 'Breton Stripe Boat-Neck Top', price: 49, sub: 'top', colour: 'navy', pattern: 'stripes', audience: 'women', photo: true, line: 'Coast', description: 'Navy and white striped cotton top with a boat neck and three-quarter sleeves.' },
  { sku: 'demo-024', name: 'Laine Wave Wrap Blouse', price: 79, sub: 'blouse', colour: 'navy', pattern: 'waves', audience: 'women', photo: true, line: 'Laine', description: 'Satin wrap blouse with a bold navy, cream and sand wave print and a side tie.' },
  { sku: 'demo-025', name: 'Poppy Coral Midi Dress', price: 115, sub: 'dress', colour: 'cream', pattern: 'floral', audience: 'women', photo: true, line: 'Garden', description: 'Short-sleeve cream midi dress with a large red poppy print and a gathered waist.' },
  { sku: 'demo-026', name: 'Sky-Blue Linen Shirtdress', price: 99, sub: 'dress', colour: 'light_blue', pattern: 'solid', audience: 'women', photo: true, line: 'Summer', description: 'Sky-blue linen shirt dress with roll-up sleeves and a tie belt.' },
  { sku: 'demo-027', name: 'Sun-Yellow Pleated Midi Skirt', price: 79, sub: 'skirt', colour: 'gold', pattern: 'solid', audience: 'women', photo: true, line: 'Party', description: 'Satin midi skirt in sun yellow with fine sunray pleats.' },
  { sku: 'demo-028', name: 'Oatmeal Fisherman Sweater', price: 119, sub: 'jumper', colour: 'cream', pattern: 'solid', audience: 'men', photo: true, line: 'Winter', description: 'Oatmeal cable-knit wool sweater with a crew neck.' },
  { sku: 'demo-029', name: 'Breton Stripe Crew Tee', price: 35, sub: 'tshirt', colour: 'navy', pattern: 'stripes', audience: 'men', photo: true, line: 'Coast', description: 'Navy and white striped cotton t-shirt with a crew neck.' },
];

export const BY_SKU = Object.fromEntries(PRODUCTS.map((p) => [p.sku, p]));

/** Colour names from the catalog, as saturated swatches. */
const COLOURS = {
  white: '#FBFAF6', blue: '#1D4ED8', navy: '#1B2559', denim: '#3D6FA8', beige: '#E3C9A0',
  cream: '#F4E9D2', camel: '#C0803F', black: '#141414', gold: '#E5A823', olive: '#5F6F27',
  silver: '#C7CDD4', red: '#E03A2F', light_blue: '#92C6EE',
};

/** Panel colour pairs: [background, print motif]. */
const PANELS = {
  sun: ['#FFD23F', '#FFB703'],
  coral: ['#FF6B4A', '#FF8C6B'],
  sky: ['#8FD3F4', '#5CB8E8'],
  green: ['#2FAF6E', '#55C78A'],
  pink: ['#F7A8C8', '#F27FAE'],
  ink: ['#14213D', '#23345E'],
};

export function priceOf(p) {
  return p.sale ? Math.round(p.price * (1 - p.sale)) : p.price;
}

export function sizesFor(p) {
  if (['jeans', 'trousers'].includes(p.sub)) return ['34', '36', '38', '40', '42', '44'];
  if (p.sub === 'boots') return ['36', '37', '38', '39', '40', '41'];
  if (p.sub === 'trainers') return ['37', '38', '39', '40', '41', '42', '43', '44'];
  if (['clutch', 'tote', 'earrings', 'scarf'].includes(p.sub)) return ['One size'];
  if (p.audience === 'men') return ['S', 'M', 'L', 'XL', 'XXL'];
  return ['XS', 'S', 'M', 'L', 'XL'];
}

// --- Artwork ------------------------------------------------------------------

/** Background print for the panel (viewBox 300 x 400). */
function panelPrint(kind, [bg, fg]) {
  switch (kind) {
    case 'dots':
      return `<rect width="300" height="400" fill="${bg}"/>
        <circle cx="40" cy="60" r="58" fill="${fg}"/><circle cx="250" cy="110" r="44" fill="${fg}"/>
        <circle cx="70" cy="330" r="50" fill="${fg}"/><circle cx="270" cy="370" r="64" fill="${fg}"/>`;
    case 'stripes':
      return `<rect width="300" height="400" fill="${bg}"/>
        ${[0, 1, 2, 3, 4].map((i) => `<rect x="${i * 72 - 10}" y="0" width="34" height="400" fill="${fg}"/>`).join('')}`;
    case 'waves':
      return `<rect width="300" height="400" fill="${bg}"/>
        ${[40, 150, 260, 370].map((y) => `<path d="M-10 ${y} Q 40 ${y - 40} 90 ${y} T 190 ${y} T 290 ${y} T 390 ${y} V ${y + 36} Q 340 ${y - 4} 290 ${y + 36} T 190 ${y + 36} T 90 ${y + 36} T -10 ${y + 36} Z" fill="${fg}"/>`).join('')}`;
    case 'rocks':
      return `<rect width="300" height="400" fill="${bg}"/>
        <path d="M-20 300 C 20 230 110 250 140 300 C 170 350 120 420 40 420 C -30 420 -50 360 -20 300 Z" fill="${fg}"/>
        <path d="M190 20 C 250 -10 330 30 320 100 C 310 170 230 170 200 130 C 170 90 150 40 190 20 Z" fill="${fg}"/>
        <path d="M230 300 C 260 280 310 300 305 340 C 300 380 250 380 235 355 C 222 335 210 312 230 300 Z" fill="${fg}"/>`;
    case 'blocks':
    default:
      return `<rect width="300" height="400" fill="${bg}"/>
        <rect x="0" y="250" width="300" height="150" fill="${fg}"/>
        <rect x="200" y="0" width="100" height="250" fill="${fg}" opacity="0.6"/>`;
  }
}

/** Fill pattern for the garment itself. */
function garmentPattern(id, p) {
  const base = COLOURS[p.colour] || '#888';
  switch (p.pattern) {
    case 'smalldots':
      return `<pattern id="${id}" width="18" height="18" patternUnits="userSpaceOnUse"><rect width="18" height="18" fill="${base}"/><circle cx="9" cy="9" r="4" fill="#FBFAF6"/></pattern>`;
    case 'leaves':
      return `<pattern id="${id}" width="70" height="70" patternUnits="userSpaceOnUse"><rect width="70" height="70" fill="${base}"/><ellipse cx="22" cy="22" rx="20" ry="9" transform="rotate(-35 22 22)" fill="#FFD23F"/><ellipse cx="54" cy="52" rx="16" ry="7" transform="rotate(30 54 52)" fill="#FBFAF6"/></pattern>`;
    case 'stripes':
      return `<pattern id="${id}" width="20" height="20" patternUnits="userSpaceOnUse"><rect width="20" height="20" fill="#FBFAF6"/><rect width="20" height="10" fill="${base}"/></pattern>`;
    case 'triangles':
      return `<pattern id="${id}" width="40" height="40" patternUnits="userSpaceOnUse"><rect width="40" height="40" fill="#F4E9D2"/><path d="M0 40 L20 0 L40 40 Z" fill="${base}"/></pattern>`;
    default:
      return `<pattern id="${id}" width="10" height="10" patternUnits="userSpaceOnUse"><rect width="10" height="10" fill="${base}"/></pattern>`;
  }
}

const SHIRT = 'M95 92 L130 76 Q150 96 170 76 L205 92 L248 140 L222 166 L205 148 L205 312 L95 312 L95 148 L78 166 L52 140 Z';
const SHAPES = {
  shirt: SHIRT,
  blouse: SHIRT,
  midi_dress: 'M120 70 Q150 88 180 70 L190 122 L178 162 L238 338 L62 338 L122 162 L110 122 Z',
  jumpsuit: 'M116 70 Q150 92 184 70 L192 130 L182 180 L204 344 L162 344 L150 222 L138 344 L96 344 L118 180 L108 130 Z',
  trousers: 'M102 64 L198 64 L214 344 L166 344 L150 146 L134 344 L86 344 Z',
  jeans: 'M106 64 L194 64 L202 344 L162 344 L150 150 L138 344 L98 344 Z',
  skirt: 'M112 86 L188 86 L230 318 L70 318 Z',
  cardigan: 'M100 76 L130 64 L150 120 L170 64 L200 76 L242 122 L252 292 L226 294 L212 164 L212 330 L88 330 L88 164 L74 294 L48 292 L58 122 Z',
  coat: 'M100 70 L130 58 L150 118 L170 58 L200 70 L244 118 L254 300 L228 302 L214 164 L218 352 L82 352 L86 164 L72 302 L46 300 L56 118 Z',
  boots: 'M108 96 L168 96 L168 246 Q176 268 222 280 Q246 290 240 318 L108 318 Z',
  trainers: 'M54 262 Q62 208 118 204 L162 226 Q216 236 248 262 L248 292 L54 292 Z',
  clutch: 'M64 168 H236 Q244 168 244 176 V282 Q244 290 236 290 H64 Q56 290 56 282 V176 Q56 168 64 168 Z',
  tote: 'M78 160 H222 L234 336 H66 Z',
  bikini_top: 'M78 230 L118 140 L150 230 Z M150 230 L182 140 L222 230 Z',
  bikini_bottom: 'M80 150 H220 Q200 250 150 262 Q100 250 80 150 Z',
  scarf: 'M150 70 L270 190 L150 310 L30 190 Z',
};

function extras(p) {
  const ink = '#141414';
  switch (p.sub) {
    case 'cardigan':
    case 'coat':
      return `<line x1="150" y1="120" x2="150" y2="${p.sub === 'coat' ? 350 : 328}" stroke="${ink}" stroke-opacity="0.35" stroke-width="3"/>`;
    case 'boots':
      return `<rect x="200" y="318" width="40" height="22" fill="${ink}" opacity="0.8"/>`;
    case 'trainers':
      return `<rect x="54" y="292" width="194" height="14" rx="4" fill="#E5E5E5" stroke="${ink}" stroke-opacity="0.3"/>`;
    case 'clutch':
      return `<path d="M56 176 L150 236 L244 176" fill="none" stroke="${ink}" stroke-opacity="0.35" stroke-width="3"/><path d="M80 168 Q150 70 220 168" fill="none" stroke="#C59A1E" stroke-width="4" stroke-dasharray="6 5"/>`;
    case 'tote':
      return `<path d="M104 160 Q104 90 150 90 Q196 90 196 160" fill="none" stroke="${COLOURS.olive}" stroke-width="10"/>`;
    case 'earrings':
      return `<circle cx="104" cy="210" r="52" fill="none" stroke="${COLOURS.silver}" stroke-width="12"/><circle cx="196" cy="210" r="52" fill="none" stroke="${COLOURS.silver}" stroke-width="12"/><circle cx="104" cy="210" r="52" fill="none" stroke="#fff" stroke-opacity="0.6" stroke-width="3"/><circle cx="196" cy="210" r="52" fill="none" stroke="#fff" stroke-opacity="0.6" stroke-width="3"/>`;
    case 'bikini_top':
      return `<path d="M60 236 H240 M118 140 L100 100 M182 140 L200 100" stroke="${ink}" stroke-width="3"/>`;
    case 'bikini_bottom':
      return `<path d="M80 150 L50 180 M220 150 L250 180" stroke="${ink}" stroke-width="3"/>`;
    default:
      return '';
  }
}

/**
 * Product image path for photographed products, served from widget/public
 * (the same file the seed catalog's image_url points to).
 */
export function photoUrl(p) {
  return `/demo-products/${p.sku}.jpg`;
}

/** Inline SVG artwork for a product. `uid` keeps pattern ids unique per page. */
export function artwork(p, uid = '') {
  if (p.photo) {
    return `<img class="art art-photo" src="${photoUrl(p)}" alt="" width="600" height="800" loading="lazy" decoding="async">`;
  }
  const id = `g-${p.sku}${uid}`;
  const shape = SHAPES[p.sub];
  const body = shape
    ? `<path d="${shape}" fill="url(#${id})" stroke="#141414" stroke-opacity="0.25" stroke-width="2" stroke-linejoin="round"/>`
    : '';
  return `<svg class="art" viewBox="0 0 300 400" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
    <defs>${garmentPattern(id, p)}</defs>
    ${panelPrint(p.print, PANELS[p.panel] || PANELS.sun)}
    ${body}
    ${extras(p)}
  </svg>`;
}

/** The big hero print ("Kallio", rock shapes on colour blocks). */
export function heroPrint() {
  return `<svg class="hero-print" viewBox="0 0 800 600" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
    <rect width="800" height="600" fill="#FFD23F"/>
    <rect x="0" y="380" width="800" height="220" fill="#1D4ED8"/>
    <path d="M-40 420 C 40 260 260 280 300 400 C 340 520 220 640 80 640 C -60 640 -100 520 -40 420 Z" fill="#FF6B4A"/>
    <path d="M360 120 C 460 20 660 40 700 170 C 740 300 600 380 480 350 C 360 320 280 210 360 120 Z" fill="#14213D"/>
    <path d="M560 400 C 620 360 760 380 780 470 C 800 560 700 620 620 590 C 540 560 500 450 560 400 Z" fill="#F7A8C8"/>
    <circle cx="170" cy="140" r="86" fill="#FBFAF6"/>
    <circle cx="600" cy="230" r="46" fill="#FFD23F"/>
    <path d="M300 520 Q 360 470 420 520 T 540 520" fill="none" stroke="#FBFAF6" stroke-width="22" stroke-linecap="round"/>
  </svg>`;
}

/** Small print swatches for the "Prints" band. */
export const PRINTS = [
  { id: 'kallio', name: 'Kallio', kind: 'rocks', panel: 'coral' },
  { id: 'laine', name: 'Laine', kind: 'waves', panel: 'sky' },
  { id: 'pisara', name: 'Pisara', kind: 'dots', panel: 'sun' },
  { id: 'raita', name: 'Raita', kind: 'stripes', panel: 'green' },
  { id: 'luoto', name: 'Luoto', kind: 'blocks', panel: 'pink' },
];

export function printSwatch(pr) {
  return `<svg class="art" viewBox="0 0 300 400" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">${panelPrint(pr.kind, PANELS[pr.panel])}</svg>`;
}

/** Category filters for the listing page. */
export const CATEGORIES = {
  women: (p) => p.audience === 'women' || p.audience === 'unisex',
  men: (p) => p.audience === 'men' || p.audience === 'unisex',
  home: () => false,
  prints: (p) => p.pattern !== 'solid',
  sale: (p) => Boolean(p.sale),
};
