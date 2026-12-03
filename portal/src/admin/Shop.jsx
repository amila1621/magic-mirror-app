import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  Alert,
  Badge,
  Button,
  ConfirmButton,
  CopyBox,
  Field,
  Loading,
  Meter,
  PageHeader,
  Section,
} from '../components/ui.jsx';
import { formatDate } from '../lib/format.js';
import { platformApi } from '../lib/platform.js';
import { useLoad } from '../lib/useLoad.js';
import { CodeField } from './AdminAuthPages.jsx';

const FEATURES = [
  ['complete_look', 'Complete the look', 'Shopper photo → matching products from the catalog.'],
  ['style_owned', 'Style with what they own', 'Product page → how to wear it with the shopper’s own clothes.'],
  ['tryon', 'Virtual try-on', 'Uses paid try-on credits; set a hard monthly limit.'],
  [
    'wardrobe_insights',
    'Wardrobe insights',
    'Opt-in checkbox for shoppers; anonymous monthly counts of what they wear. Only turn on once legal has approved the consent text.',
  ],
];
const ROLES = [
  ['owner', 'Owner'],
  ['admin', 'Admin'],
  ['viewer', 'Viewer'],
];

function lines(text) {
  return text
    .split(/[\n,]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function toForm(b) {
  return {
    name: b.name,
    status: b.status,
    plan: b.plan,
    features: { ...b.enabled_features },
    styling_limit: String(b.allowances.styling.limit),
    styling_hard: b.allowances.styling.hard,
    tryon_limit: String(b.allowances.tryon.limit),
    tryon_hard: b.allowances.tryon.hard,
    allowed_origins: b.allowed_origins.join('\n'),
    image_hosts: b.image_hosts.join('\n'),
    min_age: String(b.min_age),
    consent_version: b.consent_version,
  };
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function changesBetween(brand, form) {
  const out = {};
  if (form.name.trim() !== brand.name) out.name = form.name.trim();
  if (form.status !== brand.status) out.status = form.status;
  if (form.plan !== brand.plan) out.plan = form.plan;
  if (!same(form.features, brand.enabled_features)) out.enabled_features = form.features;
  const allowances = {
    styling: { limit: Number(form.styling_limit), hard: form.styling_hard },
    tryon: { limit: Number(form.tryon_limit), hard: form.tryon_hard },
  };
  if (!same(allowances, { styling: brand.allowances.styling, tryon: brand.allowances.tryon })) out.allowances = allowances;
  if (!same(lines(form.allowed_origins), brand.allowed_origins)) out.allowed_origins = lines(form.allowed_origins);
  if (!same(lines(form.image_hosts).map((h) => h.toLowerCase()), brand.image_hosts))
    out.image_hosts = lines(form.image_hosts).map((h) => h.toLowerCase());
  if (Number(form.min_age) !== brand.min_age) out.min_age = Number(form.min_age);
  if (form.consent_version.trim() !== brand.consent_version) out.consent_version = form.consent_version.trim();
  return out;
}

function Settings({ brand, onSaved }) {
  const [form, setForm] = useState(() => toForm(brand));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [saved, setSaved] = useState(false);
  useEffect(() => setForm(toForm(brand)), [brand]);
  const changes = useMemo(() => changesBetween(brand, form), [brand, form]);
  const dirty = Object.keys(changes).length > 0;
  const set = (key) => (e) => {
    setSaved(false);
    setForm({ ...form, [key]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  };

  async function save(event) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      onSaved(await platformApi.updateBrand(brand.slug, changes));
      setSaved(true);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save}>
      <Section id="s-plan" title="Plan and status">
        <div className="grid-2">
          <Field label="Shop name">
            {(id) => <input id={id} value={form.name} onChange={set('name')} maxLength={200} required />}
          </Field>
          <Field label="Plan">
            {(id) => (
              <select id={id} value={form.plan} onChange={set('plan')}>
                <option value="pilot">Pilot</option>
                <option value="small">Small</option>
                <option value="license">License</option>
              </select>
            )}
          </Field>
          <Field label="Status" hint="Paused or offboarded shops stop working at once: widget, keys and portal.">
            {(id) => (
              <select id={id} value={form.status} onChange={set('status')}>
                <option value="active">Active</option>
                <option value="paused">Paused</option>
                <option value="offboarded">Offboarded</option>
              </select>
            )}
          </Field>
        </div>
      </Section>

      <Section id="s-features" title="Features">
        <div className="feature-list">
          {FEATURES.map(([key, label, note]) => (
            <label key={key} className="feature">
              <input
                type="checkbox"
                checked={!!form.features[key]}
                onChange={(e) => {
                  setSaved(false);
                  setForm({ ...form, features: { ...form.features, [key]: e.target.checked } });
                }}
              />
              <span>
                <strong>{label}</strong>
                <small>{note}</small>
              </span>
            </label>
          ))}
        </div>
      </Section>

      <Section id="s-allow" title="Monthly allowances" aside="A hard limit refuses requests once reached; a soft limit counts overage for billing.">
        <div className="grid-2">
          <Field label="Styling sessions per month">
            {(id) => <input id={id} type="number" min={0} value={form.styling_limit} onChange={set('styling_limit')} required />}
          </Field>
          <label className="check check-field">
            <input type="checkbox" checked={form.styling_hard} onChange={set('styling_hard')} /> Hard limit
          </label>
          <Field label="Virtual try-ons per month">
            {(id) => <input id={id} type="number" min={0} value={form.tryon_limit} onChange={set('tryon_limit')} required />}
          </Field>
          <label className="check check-field">
            <input type="checkbox" checked={form.tryon_hard} onChange={set('tryon_hard')} /> Hard limit
          </label>
        </div>
      </Section>

      <Section id="s-site" title="Website and compliance">
        <Field label="Allowed websites" wide hint="One origin per line, e.g. https://www.shop.com.">
          {(id) => <textarea id={id} rows={3} className="mono" value={form.allowed_origins} onChange={set('allowed_origins')} />}
        </Field>
        <Field label="Image hosts" wide>
          {(id) => <textarea id={id} rows={2} className="mono" value={form.image_hosts} onChange={set('image_hosts')} />}
        </Field>
        <div className="grid-2">
          <Field label="Minimum shopper age">
            {(id) => <input id={id} type="number" min={13} max={21} value={form.min_age} onChange={set('min_age')} />}
          </Field>
          <Field label="Consent version" hint="Change it to ask every shopper for try-on consent again.">
            {(id) => <input id={id} className="mono" value={form.consent_version} onChange={set('consent_version')} maxLength={16} />}
          </Field>
        </div>
      </Section>

      <div className={`savebar${dirty || error || saved ? ' is-visible' : ''}`} role="region" aria-label="Save changes">
        <Alert error={error} />
        {saved && !dirty && <Alert tone="info">Saved.</Alert>}
        {dirty && <span className="savebar-count">{Object.keys(changes).length} unsaved change(s)</span>}
        <Button type="button" variant="ghost" disabled={!dirty || busy} onClick={() => { setForm(toForm(brand)); setError(null); }}>
          Discard
        </Button>
        <Button type="submit" busy={busy} disabled={!dirty}>
          Save changes
        </Button>
      </div>
    </form>
  );
}

function Users({ slug, highlightInvite }) {
  const users = useLoad(() => platformApi.users(slug), [slug]);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState('owner');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null);
  const [rowBusy, setRowBusy] = useState(null);
  const [rowError, setRowError] = useState(null);

  async function invite(event) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      setResult(await platformApi.inviteUser(slug, email.trim(), role));
      setEmail('');
      users.reload();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  async function row(id, action) {
    setRowBusy(id);
    setRowError(null);
    try {
      const out = await action();
      if (out && out.invite_url !== undefined) setResult(out);
      users.reload();
    } catch (err) {
      setRowError({ id, err });
    } finally {
      setRowBusy(null);
    }
  }

  const hasOwner = (users.data || []).some((u) => u.role === 'owner');

  return (
    <Section id="s-users" title="Portal users" aside="People at this shop who sign in to the brand portal.">
      {result && (
        <div className="reveal" role="status">
          {result.email_sent ? (
            <p>
              Invite emailed to <strong>{result.user.email}</strong>. It works once and expires in 7 days.
            </p>
          ) : (
            <>
              <p>
                The email could not be sent. Pass this link to <strong>{result.user.email}</strong> yourself:
              </p>
              <CopyBox value={result.invite_url} label="Invite link" />
            </>
          )}
          <Button type="button" variant="ghost" onClick={() => setResult(null)}>
            Done
          </Button>
        </div>
      )}
      {(highlightInvite || !hasOwner) && users.data && !hasOwner && (
        <Alert tone="info">This shop has no owner yet. Invite one so they can set up their catalog, keys and colours.</Alert>
      )}
      <form className="toolbar" onSubmit={invite}>
        <Field label="Email">
          {(id) => <input id={id} type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />}
        </Field>
        <Field label="Role">
          {(id) => (
            <select id={id} value={role} onChange={(e) => setRole(e.target.value)}>
              {ROLES.map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Button type="submit" busy={busy}>
          Send invite
        </Button>
      </form>
      <Alert error={error} />
      {users.loading && !users.data && <Loading />}
      <Alert error={users.error} />
      {users.data && users.data.length > 0 && (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th scope="col">Person</th>
                <th scope="col">Role</th>
                <th scope="col">Status</th>
                <th scope="col">Last sign-in</th>
                <th scope="col">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {users.data.map((u) => (
                <tr key={u.id}>
                  <td>
                    <span className="cell-title">{u.name || u.email}</span>
                    {u.name && <span className="cell-sub">{u.email}</span>}
                    {rowError?.id === u.id && <Alert error={rowError.err} />}
                  </td>
                  <td>
                    <select
                      aria-label={`Role of ${u.email}`}
                      value={u.role}
                      disabled={rowBusy === u.id}
                      onChange={(e) => row(u.id, () => platformApi.updateUser(slug, u.id, { role: e.target.value }))}
                    >
                      {ROLES.map(([k, l]) => (
                        <option key={k} value={k}>
                          {l}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <Badge tone={u.status === 'active' ? 'ok' : u.status === 'invited' ? 'neutral' : 'warn'}>{u.status}</Badge>
                  </td>
                  <td>{u.last_login_at ? formatDate(u.last_login_at) : '—'}</td>
                  <td className="actions">
                    {u.status === 'invited' && (
                      <button type="button" className="btn btn-ghost" disabled={rowBusy === u.id} onClick={() => row(u.id, () => platformApi.resendInvite(slug, u.id))}>
                        Resend invite
                      </button>
                    )}
                    {u.status !== 'invited' && (
                      <button
                        type="button"
                        className="btn btn-ghost"
                        disabled={rowBusy === u.id}
                        onClick={() =>
                          row(u.id, () => platformApi.updateUser(slug, u.id, { status: u.status === 'active' ? 'disabled' : 'active' }))
                        }
                      >
                        {u.status === 'active' ? 'Disable' : 'Enable'}
                      </button>
                    )}
                    <ConfirmButton confirmLabel="Remove" busy={rowBusy === u.id} onConfirm={() => row(u.id, () => platformApi.removeUser(slug, u.id))}>
                      Remove
                    </ConfirmButton>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Section>
  );
}

function DangerZone({ brand }) {
  const navigate = useNavigate();
  const [typed, setTyped] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  async function remove(event) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await platformApi.deleteBrand(brand.slug, code);
      navigate('/admin', { replace: true });
    } catch (err) {
      setError(err);
      setCode('');
      setBusy(false);
    }
  }

  return (
    <Section id="s-danger" title="Delete this shop" aside="Removes the shop and all its data: products, keys, users, events, usage. Cannot be undone.">
      <form className="danger stack narrow" onSubmit={remove}>
        <Field label={`Type ${brand.slug} to confirm`}>
          {(id) => <input id={id} className="mono" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />}
        </Field>
        <CodeField value={code} onChange={setCode} />
        <Alert error={error} />
        <Button type="submit" variant="danger" busy={busy} disabled={typed !== brand.slug || code.length !== 6}>
          Delete shop permanently
        </Button>
      </form>
    </Section>
  );
}

export default function Shop() {
  const { slug } = useParams();
  const [params] = useSearchParams();
  const detail = useLoad(() => platformApi.brand(slug), [slug]);

  if (detail.loading && !detail.data) return <Loading />;
  if (detail.error && !detail.data) return <Alert error={detail.error} />;
  const { brand, usage } = detail.data;

  return (
    <>
      <p className="crumb">
        <Link to="/admin">← All shops</Link>
      </p>
      <PageHeader eyebrow={brand.slug} title={brand.name}>
        <Badge tone={brand.status === 'active' ? 'ok' : 'warn'}>{brand.status}</Badge> · {brand.plan} plan · created{' '}
        {formatDate(brand.created_at)}
      </PageHeader>

      {params.get('new') && <Alert tone="info">Shop created. Next: invite its owner below.</Alert>}

      <Section id="s-usage" title="This month" aside={usage.period}>
        <div className="allowances">
          <div className="allowance">
            <h3>Styling sessions</h3>
            <Meter {...usage.features.styling} />
          </div>
          <div className="allowance">
            <h3>Virtual try-ons</h3>
            <Meter {...usage.features.tryon} />
          </div>
        </div>
      </Section>

      <Users slug={brand.slug} highlightInvite={!!params.get('new')} />
      <Settings brand={brand} onSaved={(b) => detail.setData((d) => ({ ...d, brand: b }))} />
      <DangerZone brand={brand} />
    </>
  );
}
