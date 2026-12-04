import { useEffect, useMemo, useState } from 'react';
import { Alert, Badge, Button, Field, Loading, PageHeader, Section } from '../components/ui.jsx';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { formatNumber } from '../lib/format.js';
import { useLoad } from '../lib/useLoad.js';

// app/b2b/vocabulary.py: Language
const LANGUAGES = [
  ['en', 'English'],
  ['fi', 'Finnish'],
  ['fr', 'French'],
  ['es', 'Spanish'],
  ['zh', 'Chinese'],
  ['ja', 'Japanese'],
  ['ko', 'Korean'],
  ['si', 'Sinhala'],
];
const FEED_FORMATS = [
  ['', 'Not set'],
  ['csv', 'CSV'],
  ['json', 'JSON'],
  ['google_xml', 'Google Shopping XML'],
];
// [key, label, what the widget uses when unset]
const COLOURS = [
  ['primary', 'Primary', '#1B1A17'],
  ['accent', 'Accent', '#1B1A17'],
  ['background', 'Background', '#FFFFFF'],
  ['text', 'Text', '#1B1A17'],
];
const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;

function lines(text) {
  return text
    .split(/[\n,]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function toForm(brand) {
  const b = brand.branding || {};
  return {
    name: brand.name,
    tone_prompt: brand.tone_prompt || '',
    primary: b.primary || '',
    accent: b.accent || '',
    background: b.background || '',
    text: b.text || '',
    font_family: b.font_family || '',
    logo_url: b.logo_url || '',
    radius: b.radius ?? '',
    allowed_origins: brand.allowed_origins.join('\n'),
    image_hosts: brand.image_hosts.join('\n'),
    privacy_url: brand.privacy_url || '',
    languages: brand.languages,
    default_language: brand.default_language,
    feed_url: '',
    feed_format: brand.feed_format || '',
  };
}

function brandingOf(form) {
  const out = {};
  ['primary', 'accent', 'background', 'text', 'font_family', 'logo_url'].forEach((k) => {
    if (form[k].trim()) out[k] = form[k].trim();
  });
  if (form.radius !== '' && form.radius !== null) out.radius = Number(form.radius);
  return out;
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** Only the fields that changed: the API applies exactly what is sent. */
function changesBetween(original, form) {
  const before = toForm(original);
  const out = {};
  if (form.name.trim() !== before.name) out.name = form.name.trim();
  if (form.tone_prompt.trim() !== before.tone_prompt) out.tone_prompt = form.tone_prompt.trim() || null;
  if (!same(brandingOf(form), brandingOf(before))) out.branding = brandingOf(form);
  if (!same(lines(form.allowed_origins), original.allowed_origins)) out.allowed_origins = lines(form.allowed_origins);
  if (!same(lines(form.image_hosts), original.image_hosts)) out.image_hosts = lines(form.image_hosts);
  if (form.privacy_url.trim() !== before.privacy_url) out.privacy_url = form.privacy_url.trim() || null;
  if (!same([...form.languages].sort(), [...original.languages].sort())) out.languages = form.languages;
  if (form.default_language !== before.default_language) out.default_language = form.default_language;
  if (form.feed_url.trim()) out.feed_url = form.feed_url.trim();
  if (form.feed_format !== before.feed_format && form.feed_format) out.feed_format = form.feed_format;
  return out;
}

function localProblems(form) {
  const p = {};
  if (!form.name.trim()) p.name = 'A brand name is required.';
  COLOURS.forEach(([k]) => {
    if (form[k].trim() && !HEX.test(form[k].trim())) p[k] = 'Use a hex colour such as #0E5E66.';
  });
  if (form.radius !== '' && !(Number(form.radius) >= 0 && Number(form.radius) <= 32)) p.radius = '0 to 32.';
  if (form.logo_url.trim() && !form.logo_url.trim().startsWith('https://')) p.logo_url = 'Must start with https://';
  if (form.privacy_url.trim() && !form.privacy_url.trim().startsWith('https://')) p.privacy_url = 'Must start with https://';
  if (!form.languages.length) p.languages = 'Pick at least one language.';
  if (!form.languages.includes(form.default_language)) p.default_language = 'The default must be one of the languages.';
  return p;
}

/** The anchor of this page: the shopper's widget button, redrawn as you type. */
function MirrorPreview({ form, brandName }) {
  const primary = HEX.test(form.primary) ? form.primary : '#1B1A17';
  const accent = HEX.test(form.accent) ? form.accent : primary;
  const background = HEX.test(form.background) ? form.background : '#FFFFFF';
  const text = HEX.test(form.text) ? form.text : '#1B1A17';
  const radius = form.radius === '' ? 12 : Math.min(32, Math.max(0, Number(form.radius) || 0));
  const font = form.font_family.trim() || 'inherit';
  return (
    <figure className="mirror">
      <div className="mirror-glass" style={{ background, color: text, fontFamily: font }}>
        <div className="mirror-product" aria-hidden="true">
          <span className="mirror-swatch" />
          <span className="mirror-lines">
            <span />
            <span />
          </span>
        </div>
        <button
          type="button"
          tabIndex={-1}
          className="mirror-cta"
          style={{ background: primary, color: background, borderRadius: radius, fontFamily: font }}
        >
          Style it with Magic Mirror
        </button>
        <p className="mirror-chip" style={{ borderColor: accent, color: accent, borderRadius: radius }}>
          {brandName || 'Your brand'} · complete the look
        </p>
      </div>
      <figcaption>How the widget meets your shoppers. Updates as you edit.</figcaption>
    </figure>
  );
}

function ReadOnlyFacts({ brand }) {
  const f = brand.enabled_features;
  return (
    <dl className="facts">
      <div>
        <dt>Status</dt>
        <dd>
          <Badge tone={brand.status === 'active' ? 'ok' : 'warn'}>{brand.status}</Badge>
        </dd>
      </div>
      <div>
        <dt>Plan</dt>
        <dd>{brand.plan}</dd>
      </div>
      <div>
        <dt>Features</dt>
        <dd>
          {[
            ['complete_look', 'Complete the look'],
            ['style_owned', 'Style with what they own'],
            ['tryon', 'Virtual try-on'],
            ['wardrobe_insights', 'Wardrobe insights'],
          ]
            .filter(([k]) => f[k])
            .map(([, label]) => label)
            .join(' · ') || 'None'}
        </dd>
      </div>
      <div>
        <dt>Monthly allowance</dt>
        <dd>
          {formatNumber(brand.allowances.styling.limit)} styling · {formatNumber(brand.allowances.tryon.limit)} try-ons
        </dd>
      </div>
      <div>
        <dt>Consent version</dt>
        <dd className="mono">{brand.consent_version}</dd>
      </div>
      <div>
        <dt>Minimum shopper age</dt>
        <dd>{brand.min_age}</dd>
      </div>
      <div>
        <dt>Brand id</dt>
        <dd className="mono">{brand.slug}</dd>
      </div>
    </dl>
  );
}

export default function Settings() {
  const { can, refreshMe } = useAuth();
  const editable = can('admin');
  const { data: brand, error, loading, setData } = useLoad(() => api.brand(), []);
  const [form, setForm] = useState(null);
  const [problems, setProblems] = useState({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (brand) setForm(toForm(brand));
  }, [brand]);

  const changes = useMemo(() => (brand && form ? changesBetween(brand, form) : {}), [brand, form]);
  const dirty = Object.keys(changes).length > 0;

  if (loading && !brand) return <Loading />;
  if (error && !brand) return <Alert error={error} />;
  if (!form) return null;

  const set = (key) => (event) => {
    setSaved(false);
    setForm({ ...form, [key]: event.target.value });
  };

  async function save(event) {
    event.preventDefault();
    const issues = localProblems(form);
    setProblems(issues);
    if (Object.keys(issues).length) return;
    setSaving(true);
    setSaveError(null);
    try {
      const updated = await api.updateBrand(changes);
      setData(updated);
      setSaved(true);
      if (changes.name) refreshMe().catch(() => {});
    } catch (err) {
      setSaveError(err);
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <PageHeader eyebrow="Brand settings" title="How the mirror speaks for you">
        {editable
          ? 'Changes reach the widget on your site within a few minutes.'
          : 'You can view these settings. An admin or owner of your brand can change them.'}
      </PageHeader>

      <form onSubmit={save} className="settings">
        <fieldset disabled={!editable || saving} className="settings-main">
          <Section id="st-voice" title="Name and voice">
            <Field label="Brand name" error={problems.name}>
              {(id) => <input id={id} value={form.name} onChange={set('name')} maxLength={200} required />}
            </Field>
            <Field
              label="Tone of voice"
              wide
              hint="A few sentences on how the stylist should sound: warm or crisp, formal or playful, words to avoid."
            >
              {(id) => <textarea id={id} rows={5} value={form.tone_prompt} onChange={set('tone_prompt')} maxLength={4000} />}
            </Field>
          </Section>

          <Section id="st-look" title="Look" aside="Colours as hex, for example #0E5E66.">
            <div className="grid-2">
              {COLOURS.map(([key, label, fallback]) => (
                <Field key={key} label={label} error={problems[key]}>
                  {(id) => (
                    <span className="colour-input">
                      <input
                        type="color"
                        aria-label={`${label} colour picker`}
                        value={HEX.test(form[key]) && form[key].length === 7 ? form[key] : fallback.toLowerCase()}
                        onChange={set(key)}
                      />
                      <input id={id} value={form[key]} onChange={set(key)} placeholder={`Default ${fallback}`} maxLength={7} className="mono" />
                    </span>
                  )}
                </Field>
              ))}
              <Field label="Font family" hint="A font your site already loads, e.g. Georgia, serif.">
                {(id) => <input id={id} value={form.font_family} onChange={set('font_family')} maxLength={100} />}
              </Field>
              <Field label="Corner radius" error={problems.radius} hint="0 (square) to 32 (pill).">
                {(id) => <input id={id} type="number" min={0} max={32} value={form.radius} onChange={set('radius')} />}
              </Field>
            </div>
            <Field label="Logo URL" wide error={problems.logo_url}>
              {(id) => <input id={id} type="url" value={form.logo_url} onChange={set('logo_url')} placeholder="https://" />}
            </Field>
          </Section>

          <Section id="st-site" title="Your website" aside="Where the widget may run, and where product photos come from.">
            <Field
              label="Allowed websites"
              wide
              hint="One origin per line, e.g. https://shop.example.com. The widget refuses to open anywhere else."
            >
              {(id) => <textarea id={id} rows={3} value={form.allowed_origins} onChange={set('allowed_origins')} className="mono" />}
            </Field>
            <Field label="Image hosts" wide hint="Hostnames that serve your product photos, e.g. cdn.example.com.">
              {(id) => <textarea id={id} rows={2} value={form.image_hosts} onChange={set('image_hosts')} className="mono" />}
            </Field>
            <Field label="Privacy policy URL" wide error={problems.privacy_url}>
              {(id) => <input id={id} type="url" value={form.privacy_url} onChange={set('privacy_url')} placeholder="https://" />}
            </Field>
            <Field label="Languages" wide error={problems.languages}>
              {() => (
                <div className="checks">
                  {LANGUAGES.map(([code, label]) => (
                    <label key={code} className="check">
                      <input
                        type="checkbox"
                        checked={form.languages.includes(code)}
                        onChange={(e) => {
                          setSaved(false);
                          setForm({
                            ...form,
                            languages: e.target.checked
                              ? [...form.languages, code]
                              : form.languages.filter((c) => c !== code),
                          });
                        }}
                      />
                      {label}
                    </label>
                  ))}
                </div>
              )}
            </Field>
            <Field label="Default language" error={problems.default_language}>
              {(id) => (
                <select id={id} value={form.default_language} onChange={set('default_language')}>
                  {LANGUAGES.filter(([c]) => form.languages.includes(c)).map(([code, label]) => (
                    <option key={code} value={code}>
                      {label}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          </Section>

          <Section id="st-feed" title="Product feed" aside="CSV, JSON or Google Shopping XML. Synced every night at 02:30 UTC, or with Sync now in Catalog.">
            <p className="hint">
              {brand.feed_configured ? (
                <>
                  A feed is set up on <span className="mono">{brand.feed_host}</span>. Its full address stays hidden.
                </>
              ) : (
                'No feed set up yet.'
              )}
            </p>
            <div className="grid-2">
              <Field label={brand.feed_configured ? 'Replace feed URL' : 'Feed URL'} hint="Leave empty to keep the current one.">
                {(id) => <input id={id} type="url" value={form.feed_url} onChange={set('feed_url')} placeholder="https://" autoComplete="off" />}
              </Field>
              <Field label="Feed format">
                {(id) => (
                  <select id={id} value={form.feed_format} onChange={set('feed_format')}>
                    {FEED_FORMATS.map(([v, label]) => (
                      <option key={v} value={v} disabled={v === '' && !!brand.feed_format}>
                        {label}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
            </div>
          </Section>
        </fieldset>

        <aside className="settings-side">
          <MirrorPreview form={form} brandName={form.name} />
          <Section id="st-plan" title="Your agreement" aside="Set by Magic Mirror. Contact us to change.">
            <ReadOnlyFacts brand={brand} />
          </Section>
        </aside>

        {editable && (
          <div className={`savebar${dirty || saveError || saved ? ' is-visible' : ''}`} role="region" aria-label="Save changes">
            <Alert error={saveError} />
            {saved && !dirty && <Alert tone="info">Saved.</Alert>}
            {dirty && <span className="savebar-count">{Object.keys(changes).length} unsaved change(s)</span>}
            <Button type="button" variant="ghost" disabled={!dirty || saving} onClick={() => { setForm(toForm(brand)); setProblems({}); setSaveError(null); }}>
              Discard
            </Button>
            <Button type="submit" busy={saving} disabled={!dirty}>
              Save changes
            </Button>
          </div>
        )}
      </form>
    </>
  );
}
