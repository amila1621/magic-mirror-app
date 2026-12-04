import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Alert, Badge, Button, Field, Loading, PageHeader, Section } from '../components/ui.jsx';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { formatDateTime, formatMoney, formatNumber } from '../lib/format.js';
import { useLoad } from '../lib/useLoad.js';

const MAX_IMPORT_BYTES = 5 * 1024 * 1024; // MAX_IMPORT_FILE_BYTES in app/schemas/b2b.py
const TAG_TONE = { tagged: 'ok', manual: 'ok', pending: 'neutral', failed: 'warn' };
const COUNT_LABELS = [
  ['added', 'added'],
  ['updated', 'updated'],
  ['unchanged', 'unchanged'],
  ['out_of_stock', 'marked out of stock'],
  ['tag_pending', 'waiting for tags'],
];
const SYNC_POLL_MS = 3000;
// The server stops a sync after 5 minutes (nightly) and fails one still
// running after an hour; the page stops polling well before that.
const SYNC_POLL_LIMIT_MS = 10 * 60 * 1000;

function countsText(counts) {
  return (
    COUNT_LABELS.filter(([k]) => counts[k])
      .map(([k, label]) => `${formatNumber(counts[k])} ${label}`)
      .join(' · ') || 'Nothing changed.'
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
      title="Sync from your feed"
      aside="Runs every night at 02:30 UTC. Products missing from the feed are marked out of stock; new and changed ones are tagged automatically."
    >
      {configured ? (
        <div className="toolbar">
          <p className="hint">
            Feed on <span className="mono">{host}</span>.
          </p>
          <Button type="button" busy={starting || running} disabled={starting || running} onClick={start}>
            {running ? 'Syncing…' : 'Sync now'}
          </Button>
        </div>
      ) : (
        <p className="hint">
          No feed set up yet. Add your feed URL in <Link to="/settings">Settings</Link>.
        </p>
      )}
      <Alert error={error} />
      {sync && (
        <div className={`import-result${sync.status === 'failed' ? ' is-failed' : ''}`} role="status">
          {running ? (
            <p>Downloading and reading your feed. This can take a few minutes; you can leave this page.</p>
          ) : (
            <>
              <p>
                <strong>{sync.status === 'failed' ? 'Sync failed. Nothing was changed.' : 'Sync finished.'}</strong>{' '}
                {sync.status !== 'failed' && countsText(sync.counts || {})}
              </p>
              {sync.error && <p className="hint hint-error">{sync.error}</p>}
              {sync.status !== 'failed' && sync.counts?.tag_pending > 0 && (
                <p className="hint">New and changed products are being tagged; they appear in looks once tagged.</p>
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
      title="Upload products"
      aside="CSV or JSON, up to 5 MB. Products are matched by SKU; products not in the file stay as they are."
    >
      <form className="toolbar" onSubmit={submit}>
        <Field label="File" error={tooBig ? 'This file is over 5 MB.' : null}>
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
          The file includes style tags (category, colours, …)
        </label>
        <Button type="submit" busy={busy} disabled={!file || tooBig}>
          Upload
        </Button>
      </form>
      <p className="hint">
        Required columns: <span className="mono">sku, name, url, image_url</span>. Optional:{' '}
        <span className="mono">price, currency, in_stock, description</span>. Separate several images with{' '}
        <span className="mono">|</span>.
      </p>
      <Alert error={error} />
      {result && (
        <div className={`import-result${result.status === 'failed' ? ' is-failed' : ''}`} role="status">
          <p>
            <strong>{result.status === 'failed' ? 'Import failed.' : 'Import finished.'}</strong>{' '}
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
              Product page ↗
            </a>
          </p>
        </div>
        <button type="button" className="btn btn-ghost" onClick={onClose}>
          Close
        </button>
      </div>

      <div className="detail-row">
        <span>{product.in_stock ? 'In stock: shown to shoppers.' : 'Out of stock: never recommended.'}</span>
        {editable && (
          <Button
            type="button"
            variant="secondary"
            busy={busy === 'stock'}
            onClick={() => patch({ in_stock: !product.in_stock }, 'stock')}
          >
            Mark {product.in_stock ? 'out of stock' : 'in stock'}
          </Button>
        )}
      </div>

      <h4>Try-on photo</h4>
      <p className="hint">
        The photo sent to virtual try-on. A flat front view of the garment works best.
        {product.tryon_image_locked && ' Chosen by hand: re-imports keep it.'}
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
              title={chosen ? 'Current try-on photo' : 'Use for try-on'}
            >
              <img src={url} alt="" loading="lazy" referrerPolicy="no-referrer" />
              {chosen && <span className="gallery-tag">Try-on</span>}
            </button>
          );
        })}
      </div>

      <dl className="facts facts-compact">
        <div>
          <dt>Category</dt>
          <dd>{[product.category, product.sub_type].filter(Boolean).join(' · ') || '—'}</dd>
        </div>
        <div>
          <dt>Colours</dt>
          <dd>{product.colour_families.join(', ') || '—'}</dd>
        </div>
        <div>
          <dt>Seasons</dt>
          <dd>{product.seasons.join(', ') || '—'}</dd>
        </div>
        <div>
          <dt>Occasions</dt>
          <dd>{product.occasions.join(', ') || '—'}</dd>
        </div>
        <div>
          <dt>Tags</dt>
          <dd>
            <Badge tone={TAG_TONE[product.tag_status]}>{product.tag_status}</Badge>
          </dd>
        </div>
        <div>
          <dt>Last synced</dt>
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
      <PageHeader eyebrow="Catalog" title="What the mirror can recommend">
        {products.data
          ? `${formatNumber(total)} products · ${formatNumber(inStock)} in stock. Only in-stock products are ever shown to shoppers.`
          : 'Your products as the mirror sees them.'}
      </PageHeader>

      {editable && <SyncPanel onDone={products.reload} />}
      {editable && <ImportPanel onDone={products.reload} />}

      <Section id="p-list" title="Products">
        <div className="toolbar">
          <Field label="Search">
            {(id) => (
              <input id={id} type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Name or SKU" />
            )}
          </Field>
          <Field label="Stock">
            {(id) => (
              <select id={id} value={stock} onChange={(e) => setStock(e.target.value)}>
                <option value="all">All</option>
                <option value="in">In stock</option>
                <option value="out">Out of stock</option>
              </select>
            )}
          </Field>
          <Field label="Tags">
            {(id) => (
              <select id={id} value={tagStatus} onChange={(e) => setTagStatus(e.target.value)}>
                <option value="">Any</option>
                <option value="tagged">Tagged</option>
                <option value="manual">Edited by hand</option>
                <option value="pending">Waiting</option>
                <option value="failed">Failed</option>
              </select>
            )}
          </Field>
        </div>

        {products.loading && !products.data && <Loading />}
        <Alert error={products.error} />
        {products.data && rows.length === 0 && (
          <p className="empty">{total ? 'No products match.' : 'No products yet. Upload a file to get started.'}</p>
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
                      {!p.in_stock && <Badge tone="warn">out</Badge>}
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
