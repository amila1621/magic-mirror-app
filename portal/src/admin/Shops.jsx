import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Alert, Badge, Button, Field, Figure, Loading, PageHeader, Section } from '../components/ui.jsx';
import { formatNumber } from '../lib/format.js';
import { platformApi } from '../lib/platform.js';
import { useLoad } from '../lib/useLoad.js';

const SLUG = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/;

function lines(text) {
  return text
    .split(/[\n,]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function slugify(name) {
  return name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

function UsageCell({ f }) {
  const pct = f.limit ? Math.min(100, Math.round((f.count / f.limit) * 100)) : 0;
  return (
    <span className={`usage-cell${pct >= 100 ? ' is-full' : pct >= 80 ? ' is-high' : ''}`}>
      <span className="usage-bar" aria-hidden="true">
        <span style={{ width: `${pct}%` }} />
      </span>
      {formatNumber(f.count)} / {formatNumber(f.limit)}
    </span>
  );
}

function CreateShop({ onCancel }) {
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugEdited, setSlugEdited] = useState(false);
  const [plan, setPlan] = useState('pilot');
  const [origins, setOrigins] = useState('');
  const [hosts, setHosts] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  async function submit(event) {
    event.preventDefault();
    if (!SLUG.test(slug)) {
      setError({ message: 'The shop ID may use lowercase letters, numbers and hyphens.' });
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await platformApi.createBrand({
        slug,
        name: name.trim(),
        plan,
        allowed_origins: lines(origins),
        image_hosts: lines(hosts).map((h) => h.toLowerCase()),
      });
      navigate(`/admin/shops/${slug}?new=1`);
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  }

  return (
    <Section id="sh-new" title="New shop" aside="You can change everything except the shop ID later.">
      <form onSubmit={submit} className="stack create-shop">
        <div className="grid-2">
          <Field label="Shop name">
            {(id) => (
              <input
                id={id}
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (!slugEdited) setSlug(slugify(e.target.value));
                }}
                maxLength={200}
                required
                autoFocus
              />
            )}
          </Field>
          <Field label="Shop ID" hint="Permanent. Used in URLs and keys.">
            {(id) => (
              <input
                id={id}
                className="mono"
                value={slug}
                onChange={(e) => {
                  setSlugEdited(true);
                  setSlug(e.target.value.toLowerCase());
                }}
                maxLength={64}
                required
              />
            )}
          </Field>
          <Field label="Plan">
            {(id) => (
              <select id={id} value={plan} onChange={(e) => setPlan(e.target.value)}>
                <option value="pilot">Pilot</option>
                <option value="small">Small</option>
                <option value="license">License</option>
              </select>
            )}
          </Field>
        </div>
        <Field label="Shop website(s)" wide hint="One per line, e.g. https://www.shop.com. The widget only opens there.">
          {(id) => <textarea id={id} rows={2} className="mono" value={origins} onChange={(e) => setOrigins(e.target.value)} />}
        </Field>
        <Field label="Product image hosts" wide hint="Optional, e.g. cdn.shop.com. Needed for virtual try-on.">
          {(id) => <textarea id={id} rows={2} className="mono" value={hosts} onChange={(e) => setHosts(e.target.value)} />}
        </Field>
        <Alert error={error} />
        <div className="confirm">
          <Button type="submit" busy={busy}>
            Create shop
          </Button>
          <Button type="button" variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
        </div>
      </form>
    </Section>
  );
}

export default function Shops() {
  const overview = useLoad(() => platformApi.brands(), []);
  const [creating, setCreating] = useState(false);
  const brands = overview.data?.brands || [];
  const active = brands.filter((b) => b.status === 'active').length;
  const tryons = brands.reduce((n, b) => n + b.usage.features.tryon.count, 0);
  const styling = brands.reduce((n, b) => n + b.usage.features.styling.count, 0);

  return (
    <>
      <PageHeader eyebrow="Platform" title="Every shop on the mirror">
        Create shops, set their plan and features, and invite their owners.
      </PageHeader>

      {overview.data && (
        <div className="ledger ledger-tight admin-ledger">
          <Figure label="Shops" value={formatNumber(brands.length)} note={`${active} active`} />
          <Figure label="Styling sessions" value={formatNumber(styling)} note={overview.data.period} />
          <Figure label="Virtual try-ons" value={formatNumber(tryons)} note={overview.data.period} />
        </div>
      )}

      {creating ? (
        <CreateShop onCancel={() => setCreating(false)} />
      ) : (
        <p>
          <Button type="button" onClick={() => setCreating(true)}>
            New shop
          </Button>
        </p>
      )}

      <Section id="sh-list" title="Shops" aside={overview.data ? `Usage for ${overview.data.period}` : null}>
        {overview.loading && !overview.data && <Loading />}
        <Alert error={overview.error} />
        {overview.data && brands.length === 0 && <p className="empty">No shops yet.</p>}
        {brands.length > 0 && (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th scope="col">Shop</th>
                  <th scope="col">Status</th>
                  <th scope="col">Plan</th>
                  <th scope="col">Styling</th>
                  <th scope="col">Try-on</th>
                  <th scope="col" className="num">Products</th>
                  <th scope="col" className="num">Users</th>
                </tr>
              </thead>
              <tbody>
                {brands.map((b) => (
                  <tr key={b.slug}>
                    <td>
                      <Link to={`/admin/shops/${b.slug}`} className="cell-title">
                        {b.name}
                      </Link>
                      <span className="cell-sub mono">{b.slug}</span>
                    </td>
                    <td>
                      <Badge tone={b.status === 'active' ? 'ok' : 'warn'}>{b.status}</Badge>
                    </td>
                    <td>{b.plan}</td>
                    <td>
                      <UsageCell f={b.usage.features.styling} />
                    </td>
                    <td>
                      {b.enabled_features.tryon ? <UsageCell f={b.usage.features.tryon} /> : <span className="cell-sub">off</span>}
                    </td>
                    <td className="num">{formatNumber(b.products)}</td>
                    <td className="num">{formatNumber(b.users)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>
    </>
  );
}
