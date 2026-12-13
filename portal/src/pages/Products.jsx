import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Alert, Badge, Button, Field, Loading, PageHeader, Section } from '../components/ui.jsx';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { formatDateTime, formatMoney, formatNumber } from '../lib/format.js';
import { useLoad } from '../lib/useLoad.js';
import { valueLabel, t } from '../lib/i18n.jsx';

const MAX_IMPORT_BYTES = 5 * 1024 * 1024; // MAX_IMPORT_FILE_BYTES in app/schemas/b2b.py
const TAG_TONE = { tagged: 'ok', manual: 'ok', pending: 'neutral', failed: 'warn' };
const COUNT_KEYS = ['added', 'updated', 'unchanged', 'out_of_stock', 'tag_pending'];
const SYNC_POLL_MS = 3000;
// The server stops a sync after 5 minutes (nightly) and fails one still
// running after an hour; the page stops polling well before that.
const SYNC_POLL_LIMIT_MS = 10 * 60 * 1000;

function countsText(counts) {
  return (
    COUNT_KEYS.filter((k) => counts[k])
      .map((k) => t(`catalog.count.${k}`, { count: formatNumber(counts[k]) }))
      .join(' · ') || t('catalog.nothingChanged')
  );
}

function SyncPanel({ onDone }) {
  const brand = useLoad(() => api.brand(), []);
  const [sync, setSync] = useState(null);
  const [error, setError] = useState(null);
  const [starting, setStarting] = useState(false);
  const timer = useRef(null);
  const running = sync?.status === 'running';

  useEffect(() => () => clearTimeout(timer.current), []);

  function poll(id, deadline) {
    timer.current = setTimeout(async () => {
      try {
        const next = await api.sync(id);
        setSync(next);
        if (next.status !== 'running') {
          onDone();
          return;
        }
      } catch (err) {
        setError(err);
        return;
      }
      if (Date.now() < deadline) poll(id, deadline);
    }, SYNC_POLL_MS);
  }

  async function start() {
    clearTimeout(timer.current);
    setStarting(true);
    setError(null);
    setSync(null);
    try {
      const { sync_id: id } = await api.startSync();
      setSync({ sync_id: id, status: 'running', counts: {} });
      poll(id, Date.now() + SYNC_POLL_LIMIT_MS);
    } catch (err) {
      setError(err);
    } finally {
      setStarting(false);
    }
  }

  if (!brand.data) return null;
  const { feed_configured: configured, feed_host: host } = brand.data;

  return (
    <Section
      id="p-sync"
      title={t('catalog.syncTitle')}
      aside={t('catalog.syncAside')}
    >
      {configured ? (
        <div className="toolbar">
          <p className="hint">
            {t('catalog.feedOn', { host: <span className="mono">{host}</span> })}
          </p>
          <Button type="button" busy={starting || running} disabled={starting || running} onClick={start}>
            {running ? t('catalog.syncing') : t('catalog.syncNow')}
          </Button>
        </div>
      ) : (
        <p className="hint">
          {t('catalog.noFeed', { link: <Link to="/settings">{t('catalog.settingsLink')}</Link> })}
        </p>
      )}
      <Alert error={error} />
      {sync && (
        <div className={`import-result${sync.status === 'failed' ? ' is-failed' : ''}`} role="status">
          {running ? (
            <p>{t('catalog.syncRunning')}</p>
          ) : (
            <>
              <p>
                <strong>{sync.status === 'failed' ? t('catalog.syncFailed') : t('catalog.syncDone')}</strong>{' '}
                {sync.status !== 'failed' && countsText(sync.counts || {})}
              </p>
              {sync.error && <p className="hint hint-error">{sync.error}</p>}
              {sync.status !== 'failed' && sync.counts?.tag_pending > 0 && (
                <p className="hint">{t('catalog.syncTagging')}</p>
              )}
            </>
          )}
        </div>
      )}
    </Section>
  );
}

function ImportPanel({ onDone }) {
  const [file, setFile] = useState(null);
  const [withTags, setWithTags] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null);
  const tooBig = file && file.size > MAX_IMPORT_BYTES;

  async function submit(event) {
    event.preventDefault();
    if (!file || tooBig) return;
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      setResult(await api.importCatalog(file, withTags));
      onDone();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Section
      id="p-import"
      title={t('catalog.importTitle')}
      aside={t('catalog.importAside')}
    >
      <form className="toolbar" onSubmit={submit}>
        <Field label={t('ui.file')} error={tooBig ? t('ui.fileTooBig') : null}>
          {(id) => (
            <input
              id={id}
              type="file"
              accept=".csv,.json,text/csv,application/json"
              onChange={(e) => {
                setFile(e.target.files[0] || null);
                setResult(null);
              }}
              required
            />
          )}
        </Field>
        <label className="check">
          <input type="checkbox" checked={withTags} onChange={(e) => setWithTags(e.target.checked)} />
          {t('catalog.withTags')}
        </label>
        <Button type="submit" busy={busy} disabled={!file || tooBig}>
          {t('ui.upload')}
        </Button>
      </form>
      <p className="hint">
        {t('catalog.columns', {
          required: <span className="mono">sku, name, url, image_url</span>,
          optional: <span className="mono">price, currency, in_stock, description</span>,
          pipe: <span className="mono">|</span>,
        })}
      </p>
      <Alert error={error} />
      {result && (
        <div className={`import-result${result.status === 'failed' ? ' is-failed' : ''}`} role="status">
          <p>
            <strong>{result.status === 'failed' ? t('catalog.importFailed') : t('catalog.importDone')}</strong>{' '}
            {countsText(result.counts)}
          </p>
          {result.error && <p className="hint hint-error">{result.error}</p>}
        </div>
      )}
    </Section>
  );
}

function ProductDetail({ product, editable, onSaved, onClose }) {
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);

  async function patch(changes, what) {
    setBusy(what);
    setError(null);
    try {
      onSaved(await api.updateProduct(product.sku, changes));
    } catch (err) {
      setError(err);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="detail" role="dialog" aria-label={product.name}>
      <div className="detail-head">
        <div>
          <p className="eyebrow mono">{product.sku}</p>
          <h3>{product.name}</h3>
          <p className="cell-sub">
            {formatMoney(product.price, product.currency)} ·{' '}
            <a href={product.url} target="_blank" rel="noreferrer noopener">
              {t('catalog.productPage')}
            </a>
          </p>
        </div>
        <button type="button" className="btn btn-ghost" onClick={onClose}>
          {t('ui.close')}
        </button>
      </div>

      <div className="detail-row">
        <span>{product.in_stock ? t('catalog.inStockNote') : t('catalog.outOfStockNote')}</span>
        {editable && (
          <Button
            type="button"
            variant="secondary"
            busy={busy === 'stock'}
            onClick={() => patch({ in_stock: !product.in_stock }, 'stock')}
          >
            {product.in_stock ? t('catalog.markOut') : t('catalog.markIn')}
          </Button>
        )}
      </div>

      <h4>{t('catalog.tryonPhoto')}</h4>
      <p className="hint">
        {t('catalog.tryonHint')}
        {product.tryon_image_locked && t('catalog.tryonLocked')}
      </p>
      <div className="gallery">
        {(product.image_urls.length ? product.image_urls : [product.image_url]).map((url) => {
          const chosen = url === product.image_url;
          return (
            <button
              key={url}
              type="button"
              className={`gallery-item${chosen ? ' is-chosen' : ''}`}
              disabled={!editable || chosen || busy === url}
              aria-pressed={chosen}
              onClick={() => patch({ image_url: url }, url)}
              title={chosen ? t('catalog.currentTryon') : t('catalog.useForTryon')}
            >
              <img src={url} alt="" loading="lazy" referrerPolicy="no-referrer" />
              {chosen && <span className="gallery-tag">{t('catalog.tryonTag')}</span>}
            </button>
          );
        })}
      </div>

      <dl className="facts facts-compact">
        <div>
          <dt>{t('catalog.category')}</dt>
          <dd>
            {[valueLabel('category', product.category), valueLabel('subType', product.sub_type)].filter(Boolean).join(' · ') || '—'}
          </dd>
        </div>
        <div>
          <dt>{t('catalog.colours')}</dt>
          <dd>{product.colour_families.map((c) => valueLabel('colour', c)).join(', ') || '—'}</dd>
        </div>
        <div>
          <dt>{t('catalog.seasons')}</dt>
          <dd>{product.seasons.map((c) => valueLabel('season', c)).join(', ') || '—'}</dd>
        </div>
        <div>
          <dt>{t('catalog.occasions')}</dt>
          <dd>{product.occasions.map((c) => valueLabel('occasion', c)).join(', ') || '—'}</dd>
        </div>
        <div>
          <dt>{t('catalog.tags')}</dt>
          <dd>
            <Badge tone={TAG_TONE[product.tag_status]}>{valueLabel('tagStatus', product.tag_status)}</Badge>
          </dd>
        </div>
        <div>
          <dt>{t('catalog.lastSynced')}</dt>
          <dd>{formatDateTime(product.synced_at)}</dd>
        </div>
      </dl>
      <Alert error={error} />
    </div>
  );
}

export default function Products() {
  const { can } = useAuth();
  const editable = can('admin');
  const [tagStatus, setTagStatus] = useState('');
  const products = useLoad(() => api.products(tagStatus), [tagStatus]);
  const [query, setQuery] = useState('');
  const [stock, setStock] = useState('all');
  const [openSku, setOpenSku] = useState(null);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (products.data || []).filter(
      (p) =>
        (!q || p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q)) &&
        (stock === 'all' || (stock === 'in') === p.in_stock),
    );
  }, [products.data, query, stock]);

  const open = rows.find((p) => p.sku === openSku) || (products.data || []).find((p) => p.sku === openSku);
  const total = products.data?.length ?? 0;
  const inStock = (products.data || []).filter((p) => p.in_stock).length;

  return (
    <>
      <PageHeader eyebrow={t('nav.catalog')} title={t('catalog.title')}>
        {products.data
          ? t('catalog.lede', { total: formatNumber(total), inStock: formatNumber(inStock) })
          : t('catalog.ledeEmpty')}
      </PageHeader>

      {editable && <SyncPanel onDone={products.reload} />}
      {editable && <ImportPanel onDone={products.reload} />}

      <Section id="p-list" title={t('catalog.products')}>
        <div className="toolbar">
          <Field label={t('ui.search')}>
            {(id) => (
              <input id={id} type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('ui.nameOrSku')} />
            )}
          </Field>
          <Field label={t('catalog.stock')}>
            {(id) => (
              <select id={id} value={stock} onChange={(e) => setStock(e.target.value)}>
                <option value="all">{t('catalog.all')}</option>
                <option value="in">{t('catalog.inStock')}</option>
                <option value="out">{t('catalog.outOfStock')}</option>
              </select>
            )}
          </Field>
          <Field label={t('catalog.tags')}>
            {(id) => (
              <select id={id} value={tagStatus} onChange={(e) => setTagStatus(e.target.value)}>
                <option value="">{t('catalog.any')}</option>
                <option value="tagged">{t('catalog.tagged')}</option>
                <option value="manual">{t('catalog.manual')}</option>
                <option value="pending">{t('catalog.waiting')}</option>
                <option value="failed">{t('catalog.failed')}</option>
              </select>
            )}
          </Field>
        </div>

        {products.loading && !products.data && <Loading />}
        <Alert error={products.error} />
        {products.data && rows.length === 0 && (
          <p className="empty">{total ? t('catalog.noMatch') : t('catalog.empty')}</p>
        )}

        <div className={`catalog${open ? ' has-detail' : ''}`}>
          {rows.length > 0 && (
            <ul className="product-grid">
              {rows.map((p) => (
                <li key={p.sku}>
                  <button
                    type="button"
                    className={`product${p.sku === openSku ? ' is-open' : ''}${p.in_stock ? '' : ' is-out'}`}
                    onClick={() => setOpenSku(p.sku === openSku ? null : p.sku)}
                  >
                    <span className="product-img">
                      <img src={p.image_url} alt="" loading="lazy" referrerPolicy="no-referrer" />
                    </span>
                    <span className="product-name">{p.name}</span>
                    <span className="product-meta">
                      <span className="mono">{p.sku}</span>
                      {!p.in_stock && <Badge tone="warn">{t('catalog.outBadge')}</Badge>}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {open && (
            <ProductDetail
              key={open.sku}
              product={open}
              editable={editable}
              onClose={() => setOpenSku(null)}
              onSaved={(updated) =>
                products.setData((list) => list.map((p) => (p.sku === updated.sku ? updated : p)))
              }
            />
          )}
        </div>
      </Section>
    </>
  );
}
