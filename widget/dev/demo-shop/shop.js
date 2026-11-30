/*
 * Saaristo demo shop (dev only). An invented Finnish design-house store that
 * embeds the MagicMirror loader the way a real shop would, so the widget can
 * be seen in context. Served by the widget's Vite dev server at
 * http://127.0.0.1:5173/dev/demo-shop/ while the loader and frame come from
 * http://localhost:5173 (two origins, as in production).
 *
 * Query params (kept on every internal link):
 *   ?key=mm_pub_...   live mode: a real widget key for the demo brand
 *   ?mock=1           mock mode: the frame answers from its fixtures
 *                     (the dev server must run with VITE_MOCK_API=1,
 *                     i.e. `npm run dev:shop`)
 *   ?widget=<origin>  loader/frame origin (default http://localhost:<port>)
 *   ?lang=fi          initial language (also remembered in localStorage)
 */
import {
  BY_SKU, CATEGORIES, PRINTS, PRODUCTS, TRYON_SKUS, artwork, heroPrint, priceOf, printSwatch, sizesFor,
} from './catalog.js';

const q = new URLSearchParams(location.search);
const PAGE = document.body.dataset.page;
const SERVER_MOCK = import.meta.env.VITE_MOCK_API === '1';
const KEY = q.get('key');
const MOCK = !KEY && (q.get('mock') === '1' || SERVER_MOCK);
const MOCK_KEY = 'mm_pub_dev_local';
const WIDGET_ORIGIN = q.get('widget') || `http://localhost:${location.port || 80}`;
const KEPT_PARAMS = ['key', 'mock', 'widget'];

// --- Copy ----------------------------------------------------------------------

const COPY = {
  en: {
    skip: 'Skip to content',
    nav: { women: 'Women', men: 'Men', home: 'Home', prints: 'Prints', sale: 'Sale' },
    navLabel: 'Shop categories',
    bag: 'Bag',
    bagLabel: (n) => `Shopping bag, ${n} ${n === 1 ? 'item' : 'items'}`,
    lang: 'Language',
    heroKicker: 'Autumn / Winter 2025',
    heroTitle: 'Bold prints for bright northern days',
    heroBody: 'Big shapes, clear colour and clothes made to be worn for years. Designed in Helsinki, printed by the sea.',
    heroCta: 'Shop women',
    heroCta2: 'Explore prints',
    featured: 'New this season',
    seeAll: 'See all',
    printsTitle: 'Our prints',
    printsBody: 'Every Saaristo print starts as a hand-cut paper shape.',
    styleTitle: 'Not sure what goes with it?',
    styleBody: 'Tap "Complete my look" at the bottom of any page. Take a photo of something you own and get a full outfit from our collection.',
    footer: 'Saaristo is a fictional brand for demonstrating the MagicMirror widget. No real products are sold here.',
    sale: 'Sale',
    from: 'Was',
    sizes: 'Size',
    pickSize: 'Pick a size to continue.',
    addToBag: 'Add to bag',
    added: (name) => `${name} added to your bag.`,
    addedByWidget: (name) => `${name} added to your bag from your look.`,
    details: 'Details',
    delivery: 'Free delivery over 80 EUR. Free returns within 30 days.',
    tryOnLabel: 'Try it on',
    tryOnHint: 'Add a photo of yourself and see this on you, made by AI.',
    styleOwnLabel: 'Style it with my clothes',
    styleOwnHint: 'Take a photo of clothes you already own and see how to wear this with them.',
    notFound: 'We could not find that product.',
    backToShop: 'Back to the shop',
    count: (n) => `${n} ${n === 1 ? 'product' : 'products'}`,
    homeEmptyTitle: 'Home lands in spring',
    homeEmptyBody: 'Cushions, linen and tableware in our prints are on their way. Until then, wear them.',
    homeEmptyCta: 'Explore prints',
    widgetLabel: 'Complete my look',
    breadcrumbs: 'Breadcrumb',
    shop: 'Shop',
    imgAlt: (p) => (p.photo ? `${p.name}, worn by a model` : `${p.name}, shown on a ${printName(p)} print background`),
  },
  fi: {
    skip: 'Siirry sisältöön',
    nav: { women: 'Naiset', men: 'Miehet', home: 'Koti', prints: 'Kuosit', sale: 'Ale' },
    navLabel: 'Tuoteryhmät',
    bag: 'Ostoskassi',
    bagLabel: (n) => `Ostoskassi, ${n} ${n === 1 ? 'tuote' : 'tuotetta'}`,
    lang: 'Kieli',
    heroKicker: 'Syksy / Talvi 2025',
    heroTitle: 'Rohkeita kuoseja valoisiin pohjoisiin päiviin',
    heroBody: 'Suuria muotoja, kirkkaita värejä ja vaatteita, joita käytetään vuosia. Suunniteltu Helsingissä, painettu meren äärellä.',
    heroCta: 'Naisten mallisto',
    heroCta2: 'Tutustu kuoseihin',
    featured: 'Uutta tällä kaudella',
    seeAll: 'Näytä kaikki',
    printsTitle: 'Kuosimme',
    printsBody: 'Jokainen Saariston kuosi syntyy käsin leikatusta paperimuodosta.',
    styleTitle: 'Mietitkö, mikä sopii yhteen?',
    styleBody: 'Napauta "Viimeistele asuni" minkä tahansa sivun alareunassa. Kuvaa oma vaatteesi ja saat kokonaisen asun mallistostamme.',
    footer: 'Saaristo on kuvitteellinen brändi MagicMirror-widgetin esittelyyn. Täällä ei myydä oikeita tuotteita.',
    sale: 'Ale',
    from: 'Ennen',
    sizes: 'Koko',
    pickSize: 'Valitse koko jatkaaksesi.',
    addToBag: 'Lisää ostoskassiin',
    added: (name) => `${name} lisätty ostoskassiin.`,
    addedByWidget: (name) => `${name} lisätty ostoskassiin asustasi.`,
    details: 'Tiedot',
    delivery: 'Ilmainen toimitus yli 80 EUR:n tilauksiin. Ilmainen palautus 30 päivän ajan.',
    tryOnLabel: 'Sovita päälle',
    tryOnHint: 'Lisää kuva itsestäsi ja näe tuote päälläsi tekoälyn tekemänä.',
    styleOwnLabel: 'Yhdistä omiin vaatteisiini',
    styleOwnHint: 'Kuvaa vaatteita, jotka sinulla jo on, ja katso, miten tätä käytetään niiden kanssa.',
    notFound: 'Tuotetta ei löytynyt.',
    backToShop: 'Takaisin kauppaan',
    count: (n) => `${n} tuote${n === 1 ? '' : 'tta'}`,
    homeEmptyTitle: 'Koti-mallisto saapuu keväällä',
    homeEmptyBody: 'Tyynyt, pellavat ja astiat kuoseillamme ovat tulossa. Siihen asti voit pukea ne päällesi.',
    homeEmptyCta: 'Tutustu kuoseihin',
    widgetLabel: 'Viimeistele asuni',
    breadcrumbs: 'Murupolku',
    shop: 'Kauppa',
    imgAlt: (p) => (p.photo ? `${p.name}, mallin päällä` : `${p.name}, ${printName(p)}-kuosin taustalla`),
  },
};

const PRINT_NAMES = { rocks: 'Kallio', waves: 'Laine', dots: 'Pisara', stripes: 'Raita', blocks: 'Luoto' };
function printName(p) {
  return PRINT_NAMES[p.print] || 'Saaristo';
}

/** Card/PDP kicker: the collection line for photographed items, else the print. */
function lineName(p) {
  return p.photo ? p.line : printName(p);
}

let lang = (q.get('lang') || localStorage.getItem('saaristo-lang') || 'en') === 'fi' ? 'fi' : 'en';
const t = () => COPY[lang];

// --- Helpers -------------------------------------------------------------------

const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const eur = (n) =>
  new Intl.NumberFormat(lang === 'fi' ? 'fi-FI' : 'en-IE', { style: 'currency', currency: 'EUR' }).format(n);

/** Internal link that keeps the mode params (key, mock, widget). */
function href(path, extra = {}) {
  const p = new URLSearchParams();
  for (const k of KEPT_PARAMS) if (q.get(k)) p.set(k, q.get(k));
  for (const [k, v] of Object.entries(extra)) p.set(k, v);
  const s = p.toString();
  return s ? `${path}?${s}` : path;
}

// --- Bag -----------------------------------------------------------------------

function bagCount() {
  return Number(sessionStorage.getItem('saaristo-bag') || 0);
}

function addToBag(n = 1) {
  sessionStorage.setItem('saaristo-bag', String(bagCount() + n));
  renderBag(true);
}

function renderBag(bump = false) {
  const n = bagCount();
  const el = document.getElementById('bag-count');
  const btn = document.getElementById('bag');
  if (!el || !btn) return;
  el.textContent = String(n);
  btn.setAttribute('aria-label', t().bagLabel(n));
  if (bump) {
    btn.classList.remove('bump');
    void btn.offsetWidth;
    btn.classList.add('bump');
  }
}

let toastTimer;
function toast(message) {
  const el = document.getElementById('toast');
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 4000);
}

// --- Shell ---------------------------------------------------------------------

function wordmark() {
  return `<svg class="mark" viewBox="0 0 40 16" aria-hidden="true" focusable="false">
      <circle cx="7" cy="8" r="7" fill="#FF6B4A"/><circle cx="23" cy="9" r="5" fill="#1D4ED8"/><circle cx="34" cy="10" r="3.5" fill="#FFD23F"/>
    </svg><span>SAARISTO</span>`;
}

function devBanner() {
  if (sessionStorage.getItem('saaristo-banner') === 'hidden') return '';
  let text;
  if (KEY) {
    text = `Live mode: key <code>${esc(KEY.slice(0, 12))}…</code>, widget from <code>${esc(WIDGET_ORIGIN)}</code>.`;
    if (SERVER_MOCK) text += ' The dev server runs with VITE_MOCK_API=1, so the frame still answers from mock fixtures.';
  } else if (MOCK) {
    text = `Mock mode: the widget answers from fixtures, no backend needed. Widget from <code>${esc(WIDGET_ORIGIN)}</code>.`;
    if (!SERVER_MOCK) {
      text += ' <strong>This dev server is not in mock mode</strong>: restart it with <code>npm run dev:shop</code>.';
    }
  } else {
    text =
      'Widget not loaded. Add <code>?key=mm_pub_...</code> (live, needs the API) or <code>?mock=1</code> (fixtures, needs <code>npm run dev:shop</code>) to the URL.';
  }
  return `<div class="dev-banner" role="note"><p>Demo shop. ${text}</p>
    <button type="button" class="dev-banner-close" aria-label="Hide this notice">×</button></div>`;
}

function renderShell() {
  const c = t();
  const navItems = Object.entries(c.nav)
    .map(([id, label]) => {
      const current = PAGE === 'category' && q.get('cat') === id;
      return `<li><a href="${href('category.html', { cat: id })}" ${current ? 'aria-current="page"' : ''} class="${id === 'sale' ? 'nav-sale' : ''}">${esc(label)}</a></li>`;
    })
    .join('');
  document.getElementById('shell-top').innerHTML = `
    <a class="skip" href="#main">${esc(c.skip)}</a>
    ${devBanner()}
    <header class="site-header">
      <div class="bar">
        <a class="wordmark" href="${href('index.html')}" aria-label="Saaristo, home">${wordmark()}</a>
        <nav class="main-nav" aria-label="${esc(c.navLabel)}"><ul>${navItems}</ul></nav>
        <div class="tools">
          <div class="lang" role="group" aria-label="${esc(c.lang)}">
            <button type="button" data-lang="en" aria-pressed="${lang === 'en'}" lang="en">EN</button>
            <button type="button" data-lang="fi" aria-pressed="${lang === 'fi'}" lang="fi">FI</button>
          </div>
          <button type="button" class="bag" id="bag" data-testid="bag">
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M5 8h14l-1 13H6L5 8Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M9 8V6a3 3 0 0 1 6 0v2" fill="none" stroke="currentColor" stroke-width="2"/></svg>
            <span class="bag-text">${esc(c.bag)}</span>
            <span class="bag-count" id="bag-count" data-testid="bag-count">0</span>
          </button>
        </div>
      </div>
    </header>`;
  document.getElementById('shell-bottom').innerHTML = `
    <footer class="site-footer">
      <div class="footer-inner">
        <a class="wordmark" href="${href('index.html')}" aria-label="Saaristo, home">${wordmark()}</a>
        <p>${esc(c.footer)}</p>
      </div>
    </footer>
    <div class="toast" id="toast" role="status" aria-live="polite"></div>`;

  document.querySelectorAll('.lang button').forEach((b) => b.addEventListener('click', () => setLang(b.dataset.lang)));
  const close = document.querySelector('.dev-banner-close');
  if (close) {
    close.addEventListener('click', () => {
      sessionStorage.setItem('saaristo-banner', 'hidden');
      close.parentElement.remove();
    });
  }
  renderBag();
}

function setLang(next) {
  if (next === lang) return;
  lang = next;
  localStorage.setItem('saaristo-lang', lang);
  document.documentElement.lang = lang;
  render();
  if (window.MagicMirror) window.MagicMirror.setLanguage(lang);
  const btn = document.querySelector('.mm-open-button');
  if (btn) btn.textContent = t().widgetLabel;
}

// --- Cards ---------------------------------------------------------------------

function priceHtml(p) {
  if (!p.sale) return `<span class="price">${eur(p.price)}</span>`;
  return `<span class="price price-sale">${eur(priceOf(p))}</span>
    <span class="price-was"><span class="sr-only">${esc(t().from)} </span><s>${eur(p.price)}</s></span>`;
}

function card(p) {
  return `<li class="card">
    <a href="${href('product.html', { sku: p.sku })}">
      <div class="card-media" role="img" aria-label="${esc(t().imgAlt(p))}">${artwork(p, '-c')}
        ${p.sale ? `<span class="tag">${esc(t().sale)} −${Math.round(p.sale * 100)}%</span>` : ''}</div>
      <div class="card-body">
        <h3 class="card-title">${esc(p.name)}</h3>
        <p class="card-meta">${esc(lineName(p))}</p>
        <p class="card-price">${priceHtml(p)}</p>
      </div>
    </a>
  </li>`;
}

// --- Pages ---------------------------------------------------------------------

function renderHome() {
  const c = t();
  const featured = ['demo-017', 'demo-020', 'demo-003', 'demo-007', 'demo-006', 'demo-021', 'demo-004', 'demo-011'].map(
    (s) => BY_SKU[s]
  );
  document.getElementById('main').innerHTML = `
    <section class="hero" aria-labelledby="hero-title">
      <div class="hero-copy">
        <p class="kicker">${esc(c.heroKicker)}</p>
        <h1 id="hero-title">${esc(c.heroTitle)}</h1>
        <p class="lead">${esc(c.heroBody)}</p>
        <div class="cta-row">
          <a class="btn btn-primary" href="${href('category.html', { cat: 'women' })}">${esc(c.heroCta)}</a>
          <a class="btn btn-ghost" href="${href('category.html', { cat: 'prints' })}">${esc(c.heroCta2)}</a>
        </div>
      </div>
      <div class="hero-art">${heroPrint()}<span class="print-label">Kallio</span></div>
    </section>

    <section class="section" aria-labelledby="featured-title">
      <div class="section-head">
        <h2 id="featured-title">${esc(c.featured)}</h2>
        <a class="link" href="${href('category.html', { cat: 'women' })}">${esc(c.seeAll)}</a>
      </div>
      <ul class="grid">${featured.map(card).join('')}</ul>
    </section>

    <section class="style-band" aria-labelledby="style-title">
      <div>
        <h2 id="style-title">${esc(c.styleTitle)}</h2>
        <p>${esc(c.styleBody)}</p>
      </div>
    </section>

    <section class="section" aria-labelledby="prints-title">
      <div class="section-head">
        <h2 id="prints-title">${esc(c.printsTitle)}</h2>
        <p class="muted">${esc(c.printsBody)}</p>
      </div>
      <ul class="prints">${PRINTS.map(
        (pr) => `<li><a href="${href('category.html', { cat: 'prints' })}"><span class="swatch">${printSwatch(pr)}</span><span class="swatch-name">${esc(pr.name)}</span></a></li>`
      ).join('')}</ul>
    </section>`;
}

function renderCategory() {
  const c = t();
  const cat = CATEGORIES[q.get('cat')] ? q.get('cat') : 'women';
  // Photographed clothing first, then the SVG-art items (stable sort).
  const list = PRODUCTS.filter(CATEGORIES[cat]).sort((a, b) => Number(Boolean(b.photo)) - Number(Boolean(a.photo)));
  document.title = `${c.nav[cat]} | Saaristo`;
  const body = list.length
    ? `<ul class="grid">${list.map(card).join('')}</ul>`
    : `<div class="empty">
        <div class="empty-art">${printSwatch(PRINTS[1])}</div>
        <h2>${esc(c.homeEmptyTitle)}</h2>
        <p>${esc(c.homeEmptyBody)}</p>
        <a class="btn btn-primary" href="${href('category.html', { cat: 'prints' })}">${esc(c.homeEmptyCta)}</a>
      </div>`;
  document.getElementById('main').innerHTML = `
    <section class="cat-head cat-${cat}">
      <h1>${esc(c.nav[cat])}</h1>
      ${list.length ? `<p>${esc(c.count(list.length))}</p>` : ''}
    </section>
    <section class="section">${body}</section>`;
}

let selectedSize = null;

function renderProduct() {
  const c = t();
  const p = BY_SKU[(q.get('sku') || '').toLowerCase()];
  if (!p) {
    document.getElementById('main').innerHTML = `<div class="empty"><h1>${esc(c.notFound)}</h1>
      <a class="btn btn-primary" href="${href('index.html')}">${esc(c.backToShop)}</a></div>`;
    return;
  }
  document.title = `${p.name} | Saaristo`;
  const sizes = sizesFor(p);
  if (sizes.length === 1) selectedSize = sizes[0];
  // "Try on" opens the widget straight into try-on for this product
  // (MagicMirror.open with mode "tryon"); only products with a try-on category.
  const tryable = Boolean(widgetKey()) && TRYON_SKUS.has(p.sku);
  // "Style it with my clothes" opens the widget's product-first flow for any
  // product (MagicMirror.open with mode "style_owned").
  const stylable = Boolean(widgetKey());
  document.getElementById('main').innerHTML = `
    <nav class="crumbs" aria-label="${esc(c.breadcrumbs)}">
      <a href="${href('index.html')}">${esc(c.shop)}</a> <span aria-hidden="true">/</span>
      <a href="${href('category.html', { cat: p.audience === 'men' ? 'men' : 'women' })}">${esc(c.nav[p.audience === 'men' ? 'men' : 'women'])}</a>
      <span aria-hidden="true">/</span> <span aria-current="page">${esc(p.name)}</span>
    </nav>
    <article class="pdp">
      <div class="pdp-media" role="img" aria-label="${esc(c.imgAlt(p))}">${artwork(p, '-p')}</div>
      <div class="pdp-info">
        <p class="kicker">${esc(lineName(p))}</p>
        <h1>${esc(p.name)}</h1>
        <p class="pdp-price">${priceHtml(p)}</p>
        <fieldset class="sizes">
          <legend>${esc(c.sizes)}</legend>
          <div class="chips">${sizes
            .map((s) => `<button type="button" class="chip" aria-pressed="${s === selectedSize}" data-size="${esc(s)}">${esc(s)}</button>`)
            .join('')}</div>
          <p class="field-error" id="size-error" hidden><span aria-hidden="true">!</span> ${esc(c.pickSize)}</p>
        </fieldset>
        <button type="button" class="btn btn-primary btn-block" id="add">${esc(c.addToBag)}</button>
        ${tryable ? `<button type="button" class="btn btn-tryon btn-block" id="mm-tryon">${esc(c.tryOnLabel)}</button>
        <p class="hint">${esc(c.tryOnHint)}</p>` : ''}
        ${stylable ? `<button type="button" class="btn btn-style btn-block" id="mm-style">${esc(c.styleOwnLabel)}</button>
        <p class="hint">${esc(c.styleOwnHint)}</p>` : ''}
        <h2 class="h-small">${esc(c.details)}</h2>
        <p>${esc(p.description)}</p>
        <p class="muted">${esc(c.delivery)}</p>
        <p class="muted mono">SKU ${esc(p.sku)}</p>
      </div>
    </article>`;
  const styleBtn = document.getElementById('mm-style');
  if (styleBtn) {
    styleBtn.addEventListener('click', () => {
      if (window.MagicMirror) window.MagicMirror.open({ sku: p.sku, mode: 'style_owned' });
    });
  }
  const tryBtn = document.getElementById('mm-tryon');
  if (tryBtn) {
    tryBtn.addEventListener('click', () => {
      if (window.MagicMirror) window.MagicMirror.open({ sku: p.sku, mode: 'tryon' });
    });
  }

  const err = document.getElementById('size-error');
  document.querySelectorAll('.chip').forEach((b) =>
    b.addEventListener('click', () => {
      selectedSize = b.dataset.size;
      document.querySelectorAll('.chip').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      err.hidden = true;
    })
  );
  document.getElementById('add').addEventListener('click', () => {
    if (!selectedSize) {
      err.hidden = false;
      document.querySelector('.chip').focus();
      return;
    }
    addToBag();
    toast(t().added(p.name));
  });
}

function render() {
  document.documentElement.lang = lang;
  renderShell();
  if (PAGE === 'home') renderHome();
  else if (PAGE === 'category') renderCategory();
  else if (PAGE === 'product') renderProduct();
}

// --- MagicMirror embed -------------------------------------------------------------

function widgetKey() {
  return KEY || (MOCK ? MOCK_KEY : null);
}

function loadWidget() {
  const key = widgetKey();
  if (!key) return;
  const product = PAGE === 'product' ? BY_SKU[(q.get('sku') || '').toLowerCase()] : null;
  if (PAGE === 'product' && !product) return;

  const s = document.createElement('script');
  // Dev serves the loader source; production is https://widget.magicmirror.live/v1/loader.js.
  s.src = `${WIDGET_ORIGIN}/src/loader/loader.js`;
  s.async = true;
  s.dataset.key = key;
  s.dataset.lang = lang;
  s.dataset.label = t().widgetLabel;
  // Product pages pass their SKU for context; "Try on" is the shop's own
  // button (see renderProduct).
  if (product) s.dataset.sku = product.sku;
  // Every page: the loader's default button, after the script tag, floated
  // by shop.css.
  document.body.classList.add('mm-floating');
  s.onload = () => {
    const mm = window.MagicMirror;
    if (!mm) return;
    mm.on('add_to_cart', (d) => {
      const p = BY_SKU[String(d.sku || '').toLowerCase()];
      if (!p) return false;
      return new Promise((resolve) =>
        setTimeout(() => {
          addToBag();
          toast(t().addedByWidget(p.name));
          resolve(true);
        }, 300)
      );
    });
    mm.on('product_click', (d) => {
      const p = BY_SKU[String(d.sku || '').toLowerCase()];
      if (p) location.href = href('product.html', { sku: p.sku });
    });
  };
  document.body.appendChild(s);
}

render();
loadWidget();
