// Widget E2E in mock mode (plan section 8 "Phase 2": the flow, a postMessage
// add_to_cart reaches the host with the correct origin, and a message from a
// foreign origin is ignored; plan 6.3 for the protocol).
//
// Origins: the shop page (dev/host.html) is loaded from http://127.0.0.1:PORT
// and the loader/frame from http://localhost:PORT, so host <-> frame messaging
// is genuinely cross-origin. A third origin, https://evil.example, is served by
// request interception and embedded in the shop page to send real
// cross-origin messages to both the loader and the frame.
//
// Run: npm run e2e   (headless; bundled Chromium or the system Chrome)
import { deflateSync } from 'node:zlib';
import { expect, test } from '@playwright/test';

const PORT = Number(process.env.E2E_PORT || 5179);
const HOST_ORIGIN = `http://127.0.0.1:${PORT}`;
const FRAME_ORIGIN = `http://localhost:${PORT}`;
const EVIL_ORIGIN = 'https://evil.example';
const HOST_URL = `${HOST_ORIGIN}/dev/host.html?widget=${FRAME_ORIGIN}`;
const SCORE_TEXT = /score|rating|confidence|\d+\s?%|\d+\s?\/\s?10/i;

// --- Helpers ---------------------------------------------------------------------

/** A small gradient PNG, encoded by hand so the test needs no image library. */
function png(w, h) {
  const table = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (buf) => {
    let c = 0xffffffff;
    for (const x of buf) c = table[(c ^ x) & 255] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type), data]);
    const sum = Buffer.alloc(4);
    sum.writeUInt32BE(crc(body));
    return Buffer.concat([len, body, sum]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * (w * 3 + 1) + 1 + x * 3;
      raw[i] = (x * 255) / w;
      raw[i + 1] = 90;
      raw[i + 2] = (y * 255) / h;
    }
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const PHOTO = { name: 'outfit.png', mimeType: 'image/png', buffer: png(600, 900) };

/** Records every mm message each window receives, with its origin. Installed in
 * every frame before any page script, so it sees what the loader and the
 * frame's bridge see. */
function recordMessages() {
  const list = (window.__mmSeen = []);
  window.addEventListener('message', (e) => {
    const d = e.data;
    if (d && typeof d === 'object' && (d.ns === 'mm' || d.evil)) {
      list.push({ origin: e.origin, type: d.type || null, data: d, fromParent: e.source === window.parent });
    }
  });
}

const frameOf = (page) => page.frames().find((f) => f.url().startsWith(`${FRAME_ORIGIN}/frame/`));

async function track(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text());
  });
  return errors;
}

async function openWidget(page) {
  await page.goto(HOST_URL);
  await page.getByRole('button', { name: 'Complete my look' }).click();
  const frame = page.frameLocator('iframe[title="Style assistant"]');
  await expect(frame.getByRole('heading', { name: 'Complete your look' })).toBeVisible();
  await page.waitForFunction(() => (window.__hostLog || []).includes('ready'));
  return frame;
}

/** The panel is centred in the overlay and its height follows mm:resize, so
 * every screen change moves it. Wait until the iframe box stops moving before
 * clicking inside it, or a click computed a moment earlier misses. */
async function steady(page) {
  const el = page.locator('iframe[title="Style assistant"]');
  if (!(await el.count())) return;
  let prev = null;
  for (let i = 0; i < 40; i++) {
    const box = await el.boundingBox();
    if (prev && box && box.y === prev.y && box.height === prev.height) return;
    prev = box;
    await page.waitForTimeout(60);
  }
}

async function tap(page, locator) {
  await locator.waitFor();
  await steady(page);
  await locator.click();
}

async function toResults(page, frame, { occasion = 'Work', text = 'something smart for a meeting' } = {}) {
  await tap(page, frame.getByRole('button', { name: 'Start' }));
  await expect(frame.getByRole('heading', { name: 'Add a photo' })).toBeVisible();
  await frame.locator('input[type=file]').nth(1).setInputFiles(PHOTO);
  await expect(frame.getByRole('heading', { name: 'Which item should we style?' })).toBeVisible();
  await tap(page, frame.locator('.mm-chips').getByRole('button', { name: 'Style the Striped shirt' }));
  await expect(frame.getByRole('heading', { name: 'What is it for?' })).toBeVisible();
  if (occasion) await tap(page, frame.getByRole('button', { name: occasion }));
  if (text) await frame.getByLabel('Anything else?').fill(text);
  await tap(page, frame.getByRole('button', { name: 'Find my look' }));
  await expect(frame.getByRole('heading', { name: 'Your look' })).toBeVisible();
  await steady(page);
}

test.beforeEach(async ({ context }) => {
  await context.addInitScript(recordMessages);
  // Product pages opened from "View" never leave the machine.
  await context.route('https://shop.example.com/**', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<title>product</title>' })
  );
});

// --- The flow through a shop page ---------------------------------------------------

test('complete my look: intro, photo, tap-select, request, results, cart, feedback', async ({ page }) => {
  const errors = await track(page);
  const frame = await openWidget(page);

  await expect(frame.getByText('Demo Brand').first()).toBeVisible();
  await expect(frame.getByText('You must be 16 or older')).toBeVisible();
  await toResults(page, frame);

  const mock = await frameOf(page).evaluate(() => window.__mmMock);
  const recognize = mock.requests.find((r) => r.path === '/recognize');
  expect(recognize.body).toEqual({ image: '[blob]', language: 'en' });
  const match = mock.requests.find((r) => r.path === '/match');
  expect(Object.keys(match.body).sort()).toEqual(['item_id', 'language', 'recognition_token', 'request_text']);
  expect(match.body.item_id).toBe('i1');
  expect(match.body.request_text).toBe('Work. something smart for a meeting');
  const session = mock.requests.find((r) => r.path === '/session');
  expect(session.body.host_origin).toBe(HOST_ORIGIN);

  await expect(frame.locator('.mm-card')).toHaveCount(4);
  await expect(frame.getByText('Dark boots ground the outfit')).toBeVisible();
  await expect(frame.getByText('A neutral that lets your piece take the lead.')).toBeVisible();
  await expect(frame.getByText('€79.00')).toBeVisible();
  // Brand fit notes (size advice S1-04): translated shift, then the brand's note.
  await expect(frame.locator('.mm-fit')).toHaveCount(2);
  await expect(frame.locator('.mm-fit').first()).toHaveText('Runs small · Size up if you are between sizes.');
  await expect(frame.locator('.mm-fit').nth(1)).toHaveText('True to size');
  expect(await frame.locator('main').innerText()).not.toMatch(SCORE_TEXT);

  await tap(page, frame.getByRole('button', { name: 'Add Wide-leg trousers to cart' }));
  await expect(frame.getByRole('button', { name: 'Added to cart' })).toBeVisible();
  await expect(page.getByTestId('cart-count')).toHaveText('1');

  await tap(page, frame.getByRole('button', { name: 'I like this look' }));
  await expect(frame.getByText('Thanks for the feedback.')).toBeVisible();
  await expect
    .poll(async () => (await frameOf(page).evaluate(() => window.__mmMock.events)).map((e) => e.type))
    .toEqual(expect.arrayContaining(['widget_opened', 'add_to_cart', 'feedback']));
  const events = await frameOf(page).evaluate(() => window.__mmMock.events);
  const cartEvent = events.find((e) => e.type === 'add_to_cart');
  expect(cartEvent.sku).toBe('DEMO-001');
  expect(cartEvent.look_id).toMatch(/^[0-9a-f]{32}$/);

  expect(errors).toEqual([]);
});

test('a fresh client starts exactly one session when config and events race for it', async ({ page }) => {
  await page.goto(frameUrl('default'));
  await expect(page.getByRole('heading', { name: 'Complete your look' })).toBeVisible();
  // A new client with no token, asked for config and two events at once
  // (the dev server serves the same module the frame uses).
  const paths = await page.evaluate(async () => {
    const { createClient } = await import('/src/lib/api.js');
    const client = createClient({ key: 'mm_pub_dev_local', hostOrigin: location.origin, language: 'en' });
    window.__mmMock.requests.length = 0;
    await Promise.all([client.getConfig(), client.event('widget_opened'), client.event('widget_opened')]);
    return window.__mmMock.requests.map((r) => r.method + ' ' + r.path);
  });
  expect(paths.filter((p) => p === 'POST /session')).toHaveLength(1);
  expect(paths[0]).toBe('POST /session');
  expect(paths.filter((p) => p !== 'POST /session').sort()).toEqual(['GET /config', 'POST /events', 'POST /events']);
});

test('add_to_cart reaches the host from the frame origin, and cart_result comes back from the host origin', async ({
  page,
}) => {
  const frame = await openWidget(page);
  await toResults(page, frame);

  await tap(page, frame.getByRole('button', { name: 'Add Wide-leg trousers to cart' }));
  await expect(frame.getByRole('button', { name: 'Added to cart' })).toBeVisible();

  const hostSeen = await page.evaluate(() => window.__mmSeen);
  const toHost = hostSeen.filter((m) => m.type === 'mm:add_to_cart');
  expect(toHost).toHaveLength(1);
  expect(toHost[0].origin).toBe(FRAME_ORIGIN);
  expect(toHost[0].data).toMatchObject({ ns: 'mm', v: 1, sku: 'DEMO-001' });
  expect(toHost[0].data.look_id).toMatch(/^[0-9a-f]{32}$/);
  // Every message the host got from the widget came from the widget origin.
  expect(new Set(hostSeen.map((m) => m.origin))).toEqual(new Set([FRAME_ORIGIN]));

  const hostLog = await page.evaluate(() => window.__hostLog);
  expect(hostLog.some((l) => /^add_to_cart DEMO-001 look=[0-9a-f]{32}$/.test(l))).toBe(true);

  const frameSeen = await frameOf(page).evaluate(() => window.__mmSeen);
  const result = frameSeen.find((m) => m.type === 'mm:cart_result');
  expect(result).toMatchObject({ origin: HOST_ORIGIN, fromParent: true, data: { sku: 'DEMO-001', ok: true } });
  // The frame verified its parent and posts only to it.
  expect(await frameOf(page).evaluate(() => location.ancestorOrigins[0])).toBe(HOST_ORIGIN);
});

test('product click is reported to the host and recorded as match_clicked', async ({ page, context }) => {
  const frame = await openWidget(page);
  await toResults(page, frame);

  const popup = context.waitForEvent('page');
  await tap(page, frame.getByRole('link', { name: 'View Wide-leg trousers (opens in a new tab)' }));
  await (await popup).close();

  await expect.poll(() => page.evaluate(() => window.__hostLog)).toContainEqual(
    'product_click DEMO-001 https://shop.example.com/products/demo-001'
  );
  await expect
    .poll(async () => (await frameOf(page).evaluate(() => window.__mmMock.events)).find((e) => e.type === 'match_clicked'))
    .toMatchObject({ sku: 'DEMO-001' });
});

test('a shop that refuses add-to-cart gets the product-page notice', async ({ page }) => {
  await page.goto(`${HOST_URL}&cart=fail`);
  await page.getByRole('button', { name: 'Complete my look' }).click();
  const frame = page.frameLocator('iframe[title="Style assistant"]');
  await toResults(page, frame);

  await tap(page, frame.getByRole('button', { name: 'Add Wide-leg trousers to cart' }));

  await expect(frame.getByText('Could not add this here. Open the product page to buy it.')).toBeVisible();
  await expect(page.getByTestId('cart-count')).toHaveText('0');
  const events = await frameOf(page).evaluate(() => window.__mmMock.events);
  expect(events.some((e) => e.type === 'add_to_cart')).toBe(false);
});

test('the host can switch the frame language (control for the origin checks)', async ({ page }) => {
  const frame = await openWidget(page);

  await page.evaluate(() => window.MagicMirror.setLanguage('fi'));

  await expect(frame.getByRole('heading', { name: 'Viimeistele asusi' })).toBeVisible();
  expect(await frameOf(page).evaluate(() => document.documentElement.lang)).toBe('fi');
});

// --- Origin checks ----------------------------------------------------------------------

test('messages from a foreign origin are ignored by the frame and by the loader', async ({ page, context }) => {
  await context.route(`${EVIL_ORIGIN}/**`, (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: `<script>
        var top_ = window.parent;
        // Pretend to be the host towards the widget frame ...
        for (var i = 0; i < top_.frames.length; i++) {
          top_.frames[i].postMessage({ ns: 'mm', v: 1, type: 'mm:set_language', lang: 'fi' }, '*');
          top_.frames[i].postMessage({ ns: 'mm', v: 1, type: 'mm:cart_result', sku: 'DEMO-001', ok: true }, '*');
        }
        // ... and to be the widget towards the shop's loader.
        top_.postMessage({ ns: 'mm', v: 1, type: 'mm:add_to_cart', sku: 'EVIL-SKU', look_id: 'a'.repeat(32) }, '*');
        top_.postMessage({ ns: 'mm', v: 1, type: 'mm:product_click', sku: 'EVIL-SKU', url: 'https://evil.example/x' }, '*');
        top_.postMessage({ ns: 'mm', v: 1, type: 'mm:close' }, '*');
        top_.postMessage({ evil: 'done' }, '*');
      </script>`,
    })
  );
  const frame = await openWidget(page);
  await toResults(page, frame);
  await tap(page, frame.getByRole('button', { name: 'Add Wide-leg trousers to cart' }));
  await expect(frame.getByRole('button', { name: 'Added to cart' })).toBeVisible();
  const cartBefore = await page.getByTestId('cart-count').textContent();

  await page.evaluate((src) => {
    const evil = document.createElement('iframe');
    evil.src = src;
    evil.title = 'third party';
    document.body.appendChild(evil);
  }, `${EVIL_ORIGIN}/ad.html`);
  await page.waitForFunction(() => window.__mmSeen.some((m) => m.data.evil === 'done'));
  await expect
    .poll(() => frameOf(page).evaluate(() => window.__mmSeen.filter((m) => m.origin === 'https://evil.example').length))
    .toBe(2);

  // The messages did arrive, from the foreign origin ...
  const hostSeen = await page.evaluate(() => window.__mmSeen.filter((m) => m.origin === 'https://evil.example'));
  expect(hostSeen.map((m) => m.type)).toEqual(['mm:add_to_cart', 'mm:product_click', 'mm:close', null]);
  // ... and were ignored: the modal is open, no cart call, no click event.
  await expect(page.locator('iframe[title="Style assistant"]')).toBeVisible();
  const hostLog = await page.evaluate(() => window.__hostLog);
  expect(hostLog.join('\n')).not.toContain('EVIL-SKU');
  expect(hostLog).not.toContain('close');
  await expect(page.getByTestId('cart-count')).toHaveText(cartBefore);
  // The frame stayed in English and did not record a second add_to_cart.
  expect(await frameOf(page).evaluate(() => document.documentElement.lang)).toBe('en');
  await expect(frame.getByRole('heading', { name: 'Your look' })).toBeVisible();
  // The add_to_cart event is a fire-and-forget POST sent when the host's
  // cart_result arrives; on a slow runner it can still be in flight here.
  await expect
    .poll(() => frameOf(page).evaluate(() => window.__mmMock.events.filter((e) => e.type === 'add_to_cart').length))
    .toBe(1);
});

test('a same-window message with a forged origin is ignored by the frame', async ({ page }) => {
  await openWidget(page);
  const f = frameOf(page);

  await f.evaluate(() =>
    window.dispatchEvent(
      new MessageEvent('message', {
        origin: 'https://evil.example',
        source: window.parent,
        data: { ns: 'mm', v: 1, type: 'mm:set_language', lang: 'fi' },
      })
    )
  );
  // Right origin but not from the parent window: also ignored.
  await f.evaluate((origin) =>
    window.dispatchEvent(
      new MessageEvent('message', { origin, source: window, data: { ns: 'mm', v: 1, type: 'mm:set_language', lang: 'fi' } })
    ),
    HOST_ORIGIN
  );
  await page.waitForTimeout(300);

  expect(await f.evaluate(() => document.documentElement.lang)).toBe('en');
});

test('a frame whose claimed parent origin is wrong never talks to the host', async ({ page }) => {
  // The loader passes origin=<location.origin>; a page that frames the widget
  // and lies about its origin must not get messages.
  await page.goto(`${HOST_ORIGIN}/dev/host.html`);
  await page.evaluate((src) => {
    const f = document.createElement('iframe');
    f.src = src;
    f.title = 'lying frame';
    document.body.appendChild(f);
  }, `${FRAME_ORIGIN}/frame/?key=mm_pub_dev_local&origin=${encodeURIComponent('https://shop.example.com')}`);
  const lying = page.frameLocator('iframe[title="lying frame"]');
  await expect(lying.getByRole('heading', { name: 'Complete your look' })).toBeVisible();
  await page.waitForTimeout(500);

  const seen = await page.evaluate(() => window.__mmSeen.filter((m) => m.origin === location.origin.replace('127.0.0.1', 'localhost')));
  expect(seen).toEqual([]);
  // Without a verified parent the frame offers no close button and no cart.
  await expect(lying.getByRole('button', { name: 'Close the style assistant' })).toHaveCount(0);
});

test('closing from the frame hides the modal and tells the host', async ({ page }) => {
  const frame = await openWidget(page);

  await tap(page, frame.getByRole('button', { name: 'Close the style assistant' }));

  await expect(page.locator('iframe[title="Style assistant"]')).toBeHidden();
  await expect.poll(() => page.evaluate(() => window.__hostLog)).toContain('close');
  const close = (await page.evaluate(() => window.__mmSeen)).find((m) => m.type === 'mm:close');
  expect(close.origin).toBe(FRAME_ORIGIN);
});

test('an error inside the frame is reported to the host as mm:error', async ({ page, context }) => {
  await context.addInitScript(() => {
    window.__mmMockScenario = 'no_garment';
  });
  const frame = await openWidget(page);
  await tap(page, frame.getByRole('button', { name: 'Start' }));
  await frame.locator('input[type=file]').nth(1).setInputFiles(PHOTO);

  await expect(frame.getByRole('heading', { name: 'No clothing found' })).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.__hostLog)).toContain('error no_garment');
});

test('on a phone the frame fills the screen and still reaches results', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await context.addInitScript(recordMessages);
  const page = await context.newPage();
  const frame = await openWidget(page);

  const box = await page.locator('iframe[title="Style assistant"]').boundingBox();
  expect(Math.round(box.width)).toBe(390);
  expect(Math.round(box.height)).toBe(844);
  await toResults(page, frame, { occasion: null, text: null });
  await expect(frame.locator('.mm-card')).toHaveCount(4);
  await context.close();
});

// --- Error scenarios (frame opened directly, mock scenarios) ----------------------------

function frameUrl(scenario) {
  const origin = encodeURIComponent(FRAME_ORIGIN);
  return `${FRAME_ORIGIN}/frame/?key=mm_pub_dev_local&mock=${scenario}&origin=${origin}`;
}

async function startScenario(page, scenario) {
  await page.goto(frameUrl(scenario));
  await page.getByRole('button', { name: 'Start' }).click();
  await page.locator('input[type=file]').nth(1).setInputFiles(PHOTO);
}

async function pickJeansAndMatch(page) {
  await page.locator('.mm-chips').getByRole('button', { name: 'Style the Blue jeans' }).click();
  await page.getByRole('button', { name: 'Find my look' }).click();
}

test.describe('error scenarios', () => {
  test('no_garment offers another photo', async ({ page }) => {
    await startScenario(page, 'no_garment');
    await expect(page.getByRole('heading', { name: 'No clothing found' })).toBeVisible();
    await page.getByRole('button', { name: 'Try another photo' }).click();
    await expect(page.getByRole('heading', { name: 'Add a photo' })).toBeVisible();
  });

  test('quota_exceeded offers no retry', async ({ page }) => {
    await startScenario(page, 'quota');
    await expect(page.getByRole('heading', { name: 'Styling is busy right now' })).toBeVisible();
    await expect(page.locator('.mm-actions button')).toHaveCount(0);
  });

  test('rate_limited counts down before a retry', async ({ page }) => {
    await startScenario(page, 'rate_limited');
    await expect(page.getByRole('heading', { name: 'Too many requests' })).toBeVisible();
    await expect(page.getByText(/Try again in \d+ seconds\./)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Try again' })).toBeDisabled();
  });

  test('one recognised item skips tap-select', async ({ page }) => {
    await startScenario(page, 'single');
    await expect(page.getByRole('heading', { name: 'What is it for?' })).toBeVisible();
    await expect(page.getByText('Styling: Floral midi dress')).toBeVisible();
  });

  test('no candidates shows the empty state', async ({ page }) => {
    await startScenario(page, 'empty');
    await pickJeansAndMatch(page);
    await expect(page.getByRole('heading', { name: 'No matches right now' })).toBeVisible();
    await expect(page.locator('.mm-card')).toHaveCount(0);
  });

  test('an expired scan is scanned again and continues', async ({ page }) => {
    await startScenario(page, 'expired');
    await pickJeansAndMatch(page);
    await expect(page.getByRole('heading', { name: 'Your scan has expired' })).toBeVisible();
    await page.getByRole('button', { name: 'Scan again' }).click();
    await expect(page.getByRole('heading', { name: 'Which item should we style?' })).toBeVisible();
    await pickJeansAndMatch(page);
    await expect(page.getByRole('heading', { name: 'Your look' })).toBeVisible();
  });

  test('ai_unavailable on match offers a retry', async ({ page }) => {
    await startScenario(page, 'ai_unavailable');
    await pickJeansAndMatch(page);
    await expect(page.getByRole('heading', { name: 'Styling is unavailable' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Try again' })).toBeEnabled();
  });

  test('an expired session is re-created without the shopper noticing', async ({ page }) => {
    await startScenario(page, 'session_expired');
    await expect(page.getByRole('heading', { name: 'Which item should we style?' })).toBeVisible();
    const paths = await page.evaluate(() => window.__mmMock.requests.map((r) => r.method + ' ' + r.path));
    // The 401 is followed by a new session; the photo upload then succeeds.
    // Concurrent callers share one refresh: boot's session plus exactly one more.
    // The mock fails the first authed call, which may be /events or
    // /recognize depending on timing, so compare with the last /recognize
    // (the one that succeeded).
    const sessions = paths.flatMap((p, i) => (p === 'POST /session' ? [i] : []));
    expect(sessions).toHaveLength(2);
    expect(sessions[1]).toBeLessThan(paths.lastIndexOf('POST /recognize'));
  });

  test('an invalid widget key shows "not available here"', async ({ page }) => {
    await page.goto(frameUrl('invalid_key'));
    await expect(page.getByRole('heading', { name: 'Not available here' })).toBeVisible();
  });
});

// --- Find other items (same photo again with exclude_token) -----------------------------

const chipNames = (page) => page.locator('.mm-chips .mm-chip').allInnerTexts();

test.describe('find other items', () => {
  test('a retry shows new items, carries the previous token, and stops after two', async ({ page }) => {
    await startScenario(page, 'default');
    await expect(page.getByRole('heading', { name: 'Which item should we style?' })).toBeVisible();
    expect(await chipNames(page)).toEqual(['Striped shirt', 'Blue jeans', 'White trainers']);

    await page.getByRole('button', { name: 'Find other items' }).click();
    await expect(page.getByText('Looking for other items…')).toBeVisible();
    await expect(page.locator('.mm-chips').getByRole('button', { name: 'Style the Denim jacket' })).toBeVisible();
    expect(await chipNames(page)).toEqual(['Denim jacket', 'Brown belt']);

    let mock = await page.evaluate(() => window.__mmMock);
    let scans = mock.requests.filter((r) => r.path === '/recognize');
    expect(scans).toHaveLength(2);
    expect(scans[0].body.exclude_token).toBeUndefined();
    expect(scans[1].body).toEqual({ image: '[blob]', language: 'en', exclude_token: mock.tokens[0] });

    // Second and last retry: excludes the first retry's token, then the button is gone.
    await page.getByRole('button', { name: 'Find other items' }).click();
    await expect(page.getByText('Looking for other items…')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Which item should we style?' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Find other items' })).toHaveCount(0);
    mock = await page.evaluate(() => window.__mmMock);
    scans = mock.requests.filter((r) => r.path === '/recognize');
    expect(scans).toHaveLength(3);
    expect(scans[2].body.exclude_token).toBe(mock.tokens[1]);

    // The newest scan is the one matched against.
    await page.locator('.mm-chips').getByRole('button', { name: 'Style the Denim jacket' }).click();
    await page.getByRole('button', { name: 'Find my look' }).click();
    await expect(page.getByRole('heading', { name: 'Your look' })).toBeVisible();
    mock = await page.evaluate(() => window.__mmMock);
    const match = mock.requests.find((r) => r.path === '/match');
    expect(match.body.recognition_token).toBe(mock.tokens[2]);
    expect(match.body.item_id).toBe('i1');
  });

  test('no other items keeps the previous items and hides the button', async ({ page }) => {
    await startScenario(page, 'no_other');
    await expect(page.getByRole('heading', { name: 'Which item should we style?' })).toBeVisible();

    await page.getByRole('button', { name: 'Find other items' }).click();
    await expect(page.getByText('No other items found')).toBeVisible();
    await expect(page.getByText('Pick from what we found, or try a new photo.')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Which item should we style?' })).toBeVisible();
    expect(await chipNames(page)).toEqual(['Striped shirt', 'Blue jeans', 'White trainers']);
    await expect(page.getByRole('button', { name: 'Find other items' })).toHaveCount(0);

    // The original scan is still usable.
    await pickJeansAndMatch(page);
    await expect(page.getByRole('heading', { name: 'Your look' })).toBeVisible();
    const mock = await page.evaluate(() => window.__mmMock);
    expect(mock.requests.find((r) => r.path === '/match').body.recognition_token).toBe(mock.tokens[0]);
  });

  test('a single recognised item offers "Not this item?" on the request screen', async ({ page }) => {
    await startScenario(page, 'single');
    await expect(page.getByRole('heading', { name: 'What is it for?' })).toBeVisible();

    await page.getByRole('button', { name: 'Not this item? Find other items' }).click();
    await expect(page.getByRole('heading', { name: 'Which item should we style?' })).toBeVisible();
    expect(await chipNames(page)).toEqual(['Denim jacket', 'Brown belt']);
    const mock = await page.evaluate(() => window.__mmMock);
    const scans = mock.requests.filter((r) => r.path === '/recognize');
    expect(scans[1].body.exclude_token).toBe(mock.tokens[0]);
    // One retry used; one left.
    await expect(page.getByRole('button', { name: 'Find other items' })).toBeVisible();
  });
});

// --- Try-on (Phase 3; plan 6.2 step 7, contract 4.2) ------------------------------------

/** Everything the page keeps in web storage, as one string; the try-on photo and
 * result must never be there. Also lists IndexedDB databases and Cache API caches. */
async function storageOf(frame) {
  return frame.evaluate(async () => {
    const dbs = indexedDB.databases ? (await indexedDB.databases()).map((d) => d.name) : [];
    const caches_ = typeof caches !== 'undefined' ? await caches.keys() : [];
    return JSON.stringify({
      local: Object.entries(localStorage),
      session: Object.entries(sessionStorage),
      dbs,
      caches: caches_,
    });
  });
}
const EMPTY_STORAGE = JSON.stringify({ local: [], session: [], dbs: [], caches: [] });

/** Direct frame in a mock scenario, through to the Results screen. */
async function toResultsDirect(page, scenario, { tryonDelay = 300 } = {}) {
  await page.addInitScript((ms) => {
    window.__mmMockTryonDelay = ms;
  }, tryonDelay);
  await startScenario(page, scenario);
  await expect(page.getByRole('heading', { name: 'Which item should we style?' })).toBeVisible();
  await pickJeansAndMatch(page);
  await expect(page.getByRole('heading', { name: 'Your look' })).toBeVisible();
}

/** Results -> consent -> agree -> photo -> upload. */
async function consentAndUpload(page) {
  await page.getByRole('button', { name: 'Try on Wide-leg trousers' }).click();
  await expect(page.getByRole('heading', { name: 'Before you try it on' })).toBeVisible();
  await page.getByRole('button', { name: 'I agree' }).click();
  await expect(page.getByRole('heading', { name: 'Add a photo of you' })).toBeVisible();
  await expect(page.getByText('take off coats, jackets and bulky layers')).toBeVisible();
  await page.locator('input[type=file]').nth(1).setInputFiles(PERSON);
}

const PERSON = { name: 'me.png', mimeType: 'image/png', buffer: png(500, 900) };
const tryonRequests = (f) =>
  f.evaluate(() => window.__mmMock.requests.filter((r) => r.path.startsWith('/tryon')).map((r) => ({ path: r.path, body: r.body })));

test.describe('try-on', () => {
  test('consent once per session, photo, waiting, result in memory, add to cart reaches the host', async ({ page }) => {
    const errors = await track(page);
    await page.addInitScript(() => {
      window.__mmMockTryonDelay = 1500;
    });
    const frame = await openWidget(page);
    await toResults(page, frame);

    // Only products with tryon_available get the button.
    await expect(frame.locator('.mm-tryon-btn')).toHaveCount(2);
    for (const name of ['Leather ankle boots', 'Canvas tote bag']) {
      await expect(frame.getByRole('button', { name: `Try on ${name}` })).toHaveCount(0);
    }

    await tap(page, frame.getByRole('button', { name: 'Try on Wide-leg trousers' }));
    const consentHeading = frame.getByRole('heading', { name: 'Before you try it on' });
    await expect(consentHeading).toBeVisible();
    await expect(consentHeading).toBeFocused();
    await expect(frame.getByText('Your photo is sent to our AI partner only to create this image.')).toBeVisible();
    await expect(frame.getByText('Your photo and the image are not stored.')).toBeVisible();
    await expect(frame.getByText('You must be 16 or older.')).toBeVisible();
    await expect(frame.getByRole('link', { name: 'Privacy policy' })).toHaveAttribute('href', 'https://example.com/privacy');

    await tap(page, frame.getByRole('button', { name: 'I agree' }));
    await expect(frame.getByRole('heading', { name: 'Add a photo of you' })).toBeVisible();
    await expect(frame.getByText('A full-body or upper-body photo works best.')).toBeVisible();
    await frame.locator('input[type=file]').nth(1).setInputFiles(PERSON);

    await expect(frame.getByRole('heading', { name: 'Creating your preview' })).toBeVisible();
    await expect(frame.getByText('Sending your photo…')).toBeVisible();
    await expect(frame.getByRole('button', { name: 'Cancel' })).toBeVisible();

    await expect(frame.getByRole('heading', { name: 'Your try-on' })).toBeVisible();
    const result = frame.getByRole('img', { name: 'Preview of you wearing Wide-leg trousers' });
    await expect(result).toBeVisible();
    const src = await result.getAttribute('src');
    expect(src).toMatch(/^blob:/);
    await expect(frame.getByText('AI-generated image', { exact: true })).toBeVisible();

    const f = frameOf(page);
    expect(await tryonRequests(f)).toEqual([
      { path: '/tryon-consent', body: { consent_version: '2026-10' } },
      { path: '/tryon', body: { person_image: '[blob]', sku: 'DEMO-001' } },
    ]);
    // Nothing about the photo or the result is persisted, in the frame or the shop.
    expect(await storageOf(f)).toBe(EMPTY_STORAGE);
    expect(await storageOf(page.mainFrame())).not.toMatch(/data:image|blob:/);

    await tap(page, frame.getByRole('button', { name: 'Add Wide-leg trousers to cart' }));
    await expect(frame.getByRole('button', { name: 'Added to cart' })).toBeVisible();
    await expect(page.getByTestId('cart-count')).toHaveText('1');
    const toHost = (await page.evaluate(() => window.__mmSeen)).filter((m) => m.type === 'mm:add_to_cart');
    expect(toHost).toHaveLength(1);
    expect(toHost[0]).toMatchObject({ origin: FRAME_ORIGIN, data: { sku: 'DEMO-001' } });

    // "Try another item": back to the look, focus on the button that opened try-on.
    await tap(page, frame.getByRole('button', { name: 'Try another item' }));
    await expect(frame.getByRole('heading', { name: 'Your look' })).toBeVisible();
    await expect(frame.getByRole('button', { name: 'Try on Wide-leg trousers' })).toBeFocused();
    // The result image was released.
    expect(await f.evaluate((u) => fetch(u).then(() => 'alive', () => 'revoked'), src)).toBe('revoked');
    // Results kept its state: the cart button still says added.
    await expect(frame.getByRole('button', { name: 'Added to cart' })).toBeVisible();

    // Second try-on in the same session: no consent sheet, the same photo can be reused.
    await tap(page, frame.getByRole('button', { name: 'Try on Merino crew-neck jumper' }));
    await expect(frame.getByRole('heading', { name: 'Add a photo of you' })).toBeVisible();
    await tap(page, frame.getByRole('button', { name: 'Use the same photo' }));
    await expect(frame.getByRole('img', { name: 'Preview of you wearing Merino crew-neck jumper' })).toBeVisible();
    const reqs = await tryonRequests(f);
    expect(reqs.filter((r) => r.path === '/tryon-consent')).toHaveLength(1);
    expect(reqs.filter((r) => r.path === '/tryon').map((r) => r.body.sku)).toEqual(['DEMO-001', 'DEMO-002']);

    await tap(page, frame.getByRole('button', { name: 'Back to your look' }));
    await expect(frame.getByRole('heading', { name: 'Your look' })).toBeVisible();
    expect(await storageOf(f)).toBe(EMPTY_STORAGE);
    expect(errors).toEqual([]);
  });

  test('a consent version mismatch reloads the config and asks again', async ({ page }) => {
    await toResultsDirect(page, 'tryon_mismatch');
    await page.getByRole('button', { name: 'Try on Wide-leg trousers' }).click();
    await page.getByRole('button', { name: 'I agree' }).click();

    await expect(page.getByText('Our try-on terms have changed. Read them and agree again to continue.')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Before you try it on' })).toBeVisible();
    const paths = await page.evaluate(() => window.__mmMock.requests.map((r) => r.method + ' ' + r.path));
    expect(paths.slice(paths.indexOf('POST /tryon-consent'))).toEqual(['POST /tryon-consent', 'GET /config']);

    await page.getByRole('button', { name: 'I agree' }).click();
    await expect(page.getByRole('heading', { name: 'Add a photo of you' })).toBeVisible();
    const versions = (await tryonRequests(page.mainFrame())).map((r) => r.body.consent_version);
    expect(versions).toEqual(['2026-10', '2026-11']);
  });

  test('consent_required during a try-on shows consent again, then continues with the same photo', async ({ page }) => {
    await toResultsDirect(page, 'tryon_consent_required');
    await consentAndUpload(page);

    await expect(page.getByText('Please agree again to continue.')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Before you try it on' })).toBeVisible();
    await page.getByRole('button', { name: 'I agree' }).click();
    await expect(page.getByRole('img', { name: 'Preview of you wearing Wide-leg trousers' })).toBeVisible();
    const paths = (await tryonRequests(page.mainFrame())).map((r) => r.path);
    expect(paths).toEqual(['/tryon-consent', '/tryon', '/tryon-consent', '/tryon']);
  });

  test('cancel while waiting returns to the photo step; Escape closes try-on, not the widget', async ({ page }) => {
    await toResultsDirect(page, 'default', { tryonDelay: 60_000 });
    await consentAndUpload(page);
    await expect(page.getByRole('heading', { name: 'Creating your preview' })).toBeVisible();

    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByRole('heading', { name: 'Add a photo of you' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Use the same photo' })).toBeVisible();
    expect(await page.evaluate(() => window.__mmMock.tryons)).toBe(0);

    await page.keyboard.press('Escape');
    await expect(page.getByRole('heading', { name: 'Your look' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Try on Wide-leg trousers' })).toBeFocused();
  });

  const ERROR_CASES = [
    ['tryon_not_tryable', 'This item can’t be tried on', ['Try another item']],
    ['tryon_sku_not_found', 'This item can’t be tried on', ['Try another item']],
    ['tryon_capacity', 'Try-on is busy right now', ['Back to your look']],
    ['tryon_quota', 'Try-on is busy right now', ['Back to your look']],
    ['tryon_daily', 'That’s all for today', ['Back to your look']],
    ['tryon_fetch_failed', 'Try-on is unavailable', ['Try again', 'Back to your look']],
    ['tryon_unavailable', 'Try-on is unavailable', ['Try again', 'Back to your look']],
    ['tryon_feature_disabled', 'Try-on is not available here', ['Back to your look']],
  ];
  for (const [scenario, title, buttons] of ERROR_CASES) {
    test(`${scenario} shows "${title}"`, async ({ page }) => {
      await toResultsDirect(page, scenario);
      await consentAndUpload(page);
      const heading = page.getByRole('heading', { name: title });
      await expect(heading).toBeVisible();
      await expect(heading).toBeFocused();
      const view = page.locator('section[aria-labelledby="mm-tryon-title"]');
      expect(await view.locator('.mm-actions button').allInnerTexts()).toEqual(buttons);
      expect(await view.innerText()).not.toMatch(/quota|capacity|fetch|5\d\d|4\d\d/i);

      await page.getByRole('button', { name: buttons[buttons.length - 1] }).click();
      await expect(page.getByRole('heading', { name: 'Your look' })).toBeVisible();
      // A brand that switched try-on off loses the buttons for the rest of the session.
      await expect(page.locator('.mm-tryon-btn')).toHaveCount(scenario === 'tryon_feature_disabled' ? 0 : 2);
    });
  }

  test('"Try again" after tryon_unavailable re-sends the same photo', async ({ page }) => {
    await toResultsDirect(page, 'tryon_unavailable');
    await consentAndUpload(page);
    await expect(page.getByRole('heading', { name: 'Try-on is unavailable' })).toBeVisible();
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByRole('heading', { name: 'Try-on is unavailable' })).toBeVisible();
    const tryons = (await tryonRequests(page.mainFrame())).filter((r) => r.path === '/tryon');
    expect(tryons).toHaveLength(2);
  });

  test('a photo FASHN cannot use (400 invalid_image) asks for another photo, not a retry of the same one', async ({
    page,
  }) => {
    await toResultsDirect(page, 'tryon_invalid_image');
    await consentAndUpload(page);
    const heading = page.getByRole('heading', { name: 'Try a different photo' });
    await expect(heading).toBeVisible();
    await expect(heading).toBeFocused();
    const view = page.locator('section[aria-labelledby="mm-tryon-title"]');
    // Sending the same photo again cannot help, so "Try again" is not offered.
    expect(await view.locator('.mm-actions button').allInnerTexts()).toEqual(['Try another photo', 'Back to your look']);

    await page.getByRole('button', { name: 'Try another photo' }).click();
    await expect(page.getByRole('heading', { name: 'Add a photo of you' })).toBeVisible();
    await page.locator('input[type=file]').nth(1).setInputFiles(PERSON);
    await expect(heading).toBeVisible();
    const tryons = (await tryonRequests(page.mainFrame())).filter((r) => r.path === '/tryon');
    expect(tryons).toHaveLength(2);
  });

  test('no try-on button when the brand has try-on off', async ({ page }) => {
    await toResultsDirect(page, 'tryon_off');
    await expect(page.locator('.mm-card')).toHaveCount(4);
    await expect(page.locator('.mm-tryon-btn')).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^Try on / })).toHaveCount(0);
  });
});

// --- Direct try-on from a product page (loader open({sku, mode: 'tryon'})) -------------

test.describe('direct try-on', () => {
  const directUrl = (scenario, sku) => `${frameUrl(scenario)}&mode=tryon&sku=${sku}`;
  const actions = (page) =>
    page.locator('section[aria-labelledby="mm-tryon-title"] .mm-actions button').allInnerTexts();

  test('opens straight into try-on for the SKU: consent, photo, result, another photo, close', async ({ page }) => {
    await page.addInitScript(() => {
      window.__mmMockTryonDelay = 300;
    });
    await page.goto(directUrl('default', 'demo-001'));
    await expect(page.getByRole('heading', { name: 'Before you try it on' })).toBeVisible();
    await page.getByRole('button', { name: 'I agree' }).click();
    await expect(page.getByRole('heading', { name: 'Add a photo of you' })).toBeVisible();
    await expect(page.getByText('Demo item 1')).toBeVisible();
    await page.locator('input[type=file]').last().setInputFiles(PERSON);
    await expect(page.getByRole('heading', { name: 'Your try-on' })).toBeVisible();
    // No look to go back to: "another photo" of this item, and Close.
    expect(await actions(page)).toEqual(['Try another photo', 'Close']);
    expect(await tryonRequests(page.mainFrame())).toEqual([
      { path: '/tryon-consent', body: { consent_version: '2026-10' } },
      { path: '/tryon', body: { person_image: '[blob]', sku: 'demo-001' } },
    ]);
    const products = await page.evaluate(() => window.__mmMock.requests.filter((r) => r.path.startsWith('/product')).map((r) => r.path));
    expect(products).toEqual(['/product?sku=demo-001']);

    await page.getByRole('button', { name: 'Try another photo' }).click();
    await expect(page.getByRole('heading', { name: 'Add a photo of you' })).toBeVisible();
  });

  test('a SKU that cannot be tried on says so and only offers Close', async ({ page }) => {
    await page.goto(directUrl('default', 'demo-009'));
    await expect(page.getByRole('heading', { name: 'This item can’t be tried on' })).toBeVisible();
    expect(await actions(page)).toEqual(['Close']);
    await expect(page.getByRole('heading', { name: 'Before you try it on' })).toHaveCount(0);
  });

  test('try-on off for the brand shows "not available" before any photo', async ({ page }) => {
    await page.goto(directUrl('tryon_off', 'demo-001'));
    await expect(page.getByRole('heading', { name: 'Try-on is not available here' })).toBeVisible();
    expect(await actions(page)).toEqual(['Close']);
  });

  test('through the loader: Try on opens try-on, Close closes the widget, Complete my look opens the look flow', async ({
    page,
  }) => {
    await page.goto(HOST_URL);
    await page.waitForFunction(() => Boolean(window.MagicMirror));
    await page.evaluate(() => window.MagicMirror.open({ sku: 'demo-002', mode: 'tryon' }));
    const frame = page.frameLocator('iframe[title="Style assistant"]');
    await expect(frame.getByRole('heading', { name: 'Before you try it on' })).toBeVisible();
    await expect(frame.getByText('Demo item 2', { exact: false })).toBeVisible();

    await frame.getByRole('button', { name: 'Cancel' }).click();
    await expect(page.locator('iframe[title="Style assistant"]')).toBeHidden();
    await page.waitForFunction(() => (window.__hostLog || []).includes('close'));

    // The same frame, opened by the "Complete my look" button: the look flow.
    await page.getByRole('button', { name: 'Complete my look' }).click();
    await expect(frame.getByRole('heading', { name: 'Complete your look' })).toBeVisible();
    await expect(frame.getByRole('heading', { name: 'Before you try it on' })).toHaveCount(0);

    // And Try on again from the same page reopens try-on (consent not given yet).
    await page.evaluate(() => window.MagicMirror.close());
    await page.evaluate(() => window.MagicMirror.open({ sku: 'demo-003', mode: 'tryon' }));
    await expect(frame.getByRole('heading', { name: 'Before you try it on' })).toBeVisible();
  });
});

// --- Phase 4: Style it with what you own (product page, mode "style_owned") ----------

test.describe('style with what you own', () => {
  const styleUrl = (scenario, sku) => `${frameUrl(scenario)}&mode=style_owned&sku=${sku}`;
  const styles = (page) => page.evaluate(() => (window.__mmMock.styles || []).map(({ recognition_token, ...rest }) => rest));

  test('product, own photo, pick some items, request, advice with pairings and an extra', async ({ page }) => {
    const errors = await track(page);
    await page.goto(styleUrl('default', 'demo-001'));
    await expect(page.getByRole('heading', { name: 'Style it with what you own' })).toBeVisible();
    await expect(page.locator('.mm-anchor').getByText('Demo item 1')).toBeVisible();
    await page.getByRole('button', { name: 'Add my clothes' }).click();
    await expect(page.getByRole('heading', { name: 'Add a photo' })).toBeVisible();
    await page.locator('input[type=file]').nth(1).setInputFiles(PHOTO);

    await expect(page.getByRole('heading', { name: 'Which pieces should we use?' })).toBeVisible();
    const chips = page.locator('.mm-chips button');
    await expect(chips).toHaveCount(3);
    for (const chip of await chips.all()) await expect(chip).toHaveAttribute('aria-pressed', 'true');
    // Leave the third item out; then nothing picked disables Continue.
    await chips.nth(2).click();
    await expect(chips.nth(2)).toHaveAttribute('aria-pressed', 'false');
    await page.getByRole('button', { name: 'Continue' }).click();

    await expect(page.getByRole('heading', { name: 'What is it for?' })).toBeVisible();
    await page.getByRole('button', { name: 'Weekend' }).or(page.getByRole('button', { name: 'Everyday' })).first().click();
    await page.getByRole('button', { name: 'Find my look' }).click();

    await expect(page.getByRole('heading', { name: 'How to wear it' })).toBeVisible();
    await expect(page.getByText('Let the print lead', { exact: false })).toBeVisible();
    await expect(page.locator('.mm-pairing')).toHaveCount(2);
    await expect(page.getByText('Canvas tote bag')).toBeVisible();
    await expect(page.locator('main')).not.toContainText(SCORE_TEXT);

    const sent = await styles(page);
    expect(sent).toHaveLength(1);
    expect(sent[0].anchor_sku).toBe('demo-001');
    expect(sent[0].item_ids).toEqual(['i1', 'i2']);
    expect(typeof sent[0].request_text).toBe('string');

    // Another request goes back to the request screen; Back from there to the pick.
    await page.getByRole('button', { name: 'Try another request' }).click();
    await expect(page.getByRole('heading', { name: 'What is it for?' })).toBeVisible();
    await page.getByRole('button', { name: 'Back' }).click();
    await expect(page.getByRole('heading', { name: 'Which pieces should we use?' })).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('every item kept sends no item_ids (all of them)', async ({ page }) => {
    await page.goto(styleUrl('default', 'demo-002'));
    await page.getByRole('button', { name: 'Add my clothes' }).click();
    await page.locator('input[type=file]').nth(1).setInputFiles(PHOTO);
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByRole('button', { name: 'Find my look' }).click();
    await expect(page.getByRole('heading', { name: 'How to wear it' })).toBeVisible();
    expect((await styles(page))[0]).not.toHaveProperty('item_ids');
  });

  test('style_owned off for the brand: "can\'t be styled" before any photo', async ({ page }) => {
    await page.goto(styleUrl('style_off', 'demo-001'));
    await expect(page.getByRole('heading', { name: "This product can't be styled" })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Add my clothes' })).toHaveCount(0);
  });

  test('an unknown product SKU says it cannot be styled', async ({ page }) => {
    await page.goto(styleUrl('default', 'demo-099'));
    await expect(page.getByRole('heading', { name: "This product can't be styled" })).toBeVisible();
  });

  test('ai_unavailable on /style offers a retry that sends the same request', async ({ page }) => {
    await page.goto(styleUrl('ai_unavailable', 'demo-001'));
    await page.getByRole('button', { name: 'Add my clothes' }).click();
    await page.locator('input[type=file]').nth(1).setInputFiles(PHOTO);
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByRole('button', { name: 'Find my look' }).click();
    const retry = page.getByRole('button', { name: 'Try again' });
    await expect(retry).toBeVisible();
    await retry.click();
    await expect(retry).toBeVisible();
    const requests = await page.evaluate(() => window.__mmMock.requests.filter((r) => r.path === '/style').length);
    expect(requests).toBe(2);
  });

  test('through the loader: open({sku, mode: "style_owned"}), then Complete my look opens the look flow', async ({
    page,
  }) => {
    await page.goto(HOST_URL);
    await page.waitForFunction(() => Boolean(window.MagicMirror));
    await page.evaluate(() => window.MagicMirror.open({ sku: 'demo-003', mode: 'style_owned' }));
    const frame = page.frameLocator('iframe[title="Style assistant"]');
    await expect(frame.getByRole('heading', { name: 'Style it with what you own' })).toBeVisible();
    await expect(frame.locator('.mm-anchor').getByText('Demo item 3')).toBeVisible();

    // Back on the first step closes the widget.
    await tap(page, frame.getByRole('button', { name: 'Back' }));
    await expect(page.locator('iframe[title="Style assistant"]')).toBeHidden();

    await page.getByRole('button', { name: 'Complete my look' }).click();
    await expect(frame.getByRole('heading', { name: 'Complete your look' })).toBeVisible();
    await expect(frame.getByRole('heading', { name: 'Style it with what you own' })).toHaveCount(0);
  });
});

test.describe('wardrobe insights opt-in', () => {
  const OPT_IN = /learn what shoppers wear/;
  const calls = (page) =>
    page.evaluate(() =>
      window.__mmMock.requests
        .filter((r) => r.path === '/insights-consent' || r.path === '/recognize')
        .map((r) => ({ call: `${r.method} ${r.path}`, body: r.body }))
    );

  test('unticked by default: a scan sends no consent', async ({ page }) => {
    const errors = await track(page);
    await page.goto(frameUrl('default'));
    await page.getByRole('button', { name: 'Start' }).click();
    const box = page.getByRole('checkbox', { name: OPT_IN });
    await expect(box).toBeVisible();
    await expect(box).not.toBeChecked();
    await expect(page.getByText('Your photo is not stored, and nothing is linked to you.', { exact: false })).toBeVisible();

    await page.locator('input[type=file]').nth(1).setInputFiles(PHOTO);
    await expect(page.getByRole('heading', { name: 'Which item should we style?' })).toBeVisible();

    expect((await calls(page)).map((c) => c.call)).toEqual(['POST /recognize']);
    expect(errors).toEqual([]);
  });

  test('ticked: the consent is stored before the photo is sent, once per session', async ({ page }) => {
    await page.goto(frameUrl('default'));
    await page.getByRole('button', { name: 'Start' }).click();
    await page.getByRole('checkbox', { name: OPT_IN }).check();
    await page.locator('input[type=file]').nth(1).setInputFiles(PHOTO);
    await expect(page.getByRole('heading', { name: 'Which item should we style?' })).toBeVisible();

    const seen = await calls(page);
    expect(seen.map((c) => c.call)).toEqual(['POST /insights-consent', 'POST /recognize']);
    expect(seen[0].body).toEqual({ consent_version: '2026-12-13' });
    expect(await page.evaluate(() => window.__mmMock.insights)).toBe('2026-12-13');

    // "Find other items" does not ask again.
    await page.getByRole('button', { name: 'Find other items' }).click();
    await expect(page.getByRole('heading', { name: 'Which item should we style?' })).toBeVisible();
    expect((await calls(page)).filter((c) => c.call === 'POST /insights-consent')).toHaveLength(1);
  });

  test('unticking after consenting withdraws it at once', async ({ page }) => {
    await page.goto(frameUrl('no_garment'));
    await page.getByRole('button', { name: 'Start' }).click();
    await page.getByRole('checkbox', { name: OPT_IN }).check();
    await page.locator('input[type=file]').nth(1).setInputFiles(PHOTO);
    await page.getByRole('button', { name: 'Try another photo' }).click();

    const box = page.getByRole('checkbox', { name: OPT_IN });
    await expect(box).toBeChecked(); // the choice is kept for the session
    await box.uncheck();
    await expect.poll(() => page.evaluate(() => window.__mmMock.insights)).toBeNull();
    expect((await calls(page)).map((c) => c.call)).toEqual([
      'POST /insights-consent',
      'POST /recognize',
      'DELETE /insights-consent',
    ]);
  });

  test('a withdrawal that fails stops the next scan instead of letting it be counted', async ({ page }) => {
    await page.goto(frameUrl('insights_withdraw_fails'));
    await page.getByRole('button', { name: 'Start' }).click();
    await page.getByRole('checkbox', { name: OPT_IN }).check();
    await page.locator('input[type=file]').nth(1).setInputFiles(PHOTO);
    await expect(page.getByRole('heading', { name: 'Which item should we style?' })).toBeVisible();

    await page.getByRole('button', { name: 'Back' }).click();
    await page.getByRole('checkbox', { name: OPT_IN }).uncheck();
    await page.locator('input[type=file]').nth(1).setInputFiles(PHOTO);
    const deletes = async () => (await calls(page)).filter((c) => c.call === 'DELETE /insights-consent').length;
    await expect.poll(deletes).toBeGreaterThanOrEqual(2); // retried before the scan
    await expect(page.getByRole('button', { name: /try again/i }).first()).toBeVisible();

    const seen = (await calls(page)).map((c) => c.call);
    expect(seen.filter((c) => c === 'POST /recognize')).toHaveLength(1); // only the first scan
    expect(await page.evaluate(() => window.__mmMock.insights)).toBe('2026-12-13');
  });

  test('not shown when the brand has insights off', async ({ page }) => {
    await page.goto(frameUrl('insights_off'));
    await page.getByRole('button', { name: 'Start' }).click();
    await expect(page.getByRole('heading', { name: 'Add a photo' })).toBeVisible();
    await expect(page.getByRole('checkbox', { name: OPT_IN })).toHaveCount(0);
  });

  test('style with what you own: the same opt-in before its scan', async ({ page }) => {
    await page.goto(`${frameUrl('default')}&mode=style_owned&sku=demo-001`);
    await page.getByRole('button', { name: 'Add my clothes' }).click();
    await page.getByRole('checkbox', { name: OPT_IN }).check();
    await page.locator('input[type=file]').nth(1).setInputFiles(PHOTO);
    await expect(page.getByRole('heading', { name: 'Which pieces should we use?' })).toBeVisible();

    expect((await calls(page)).map((c) => c.call)).toEqual(['POST /insights-consent', 'POST /recognize']);
  });
});
