import { useEffect, useMemo, useState } from 'react';
import { Alert, Badge, Button, Field, Loading, PageHeader, Section } from '../components/ui.jsx';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { formatNumber } from '../lib/format.js';
import { useLoad } from '../lib/useLoad.js';
import { valueLabel, t } from '../lib/i18n.jsx';

// app/b2b/vocabulary.py: Language
const LANGUAGES = ['en', 'fi', 'fr', 'es', 'zh', 'ja', 'ko', 'si'];
// [value, label]; an empty value's label is an i18n key.
const FEED_FORMATS = [
  ['', 'settings.feedFormat.none'],
  ['csv', 'CSV'],
  ['json', 'JSON'],
  ['google_xml', 'Google Shopping XML'],
];
// [key, what the widget uses when unset]; the label is settings.colour.<key>.
const COLOURS = [
  ['primary', '#1B1A17'],
  ['accent', '#1B1A17'],
  ['background', '#FFFFFF'],
  ['text', '#1B1A17'],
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
  if (!form.name.trim()) p.name = t('settings.p.name');
  COLOURS.forEach(([k]) => {
    if (form[k].trim() && !HEX.test(form[k].trim())) p[k] = t('settings.p.hex');
  });
  if (form.radius !== '' && !(Number(form.radius) >= 0 && Number(form.radius) <= 32)) p.radius = t('settings.p.radius');
  if (form.logo_url.trim() && !form.logo_url.trim().startsWith('https://')) p.logo_url = t('settings.p.https');
  if (form.privacy_url.trim() && !form.privacy_url.trim().startsWith('https://')) p.privacy_url = t('settings.p.https');
  if (!form.languages.length) p.languages = t('settings.p.languages');
  if (!form.languages.includes(form.default_language)) p.default_language = t('settings.p.default');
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
          {t('settings.preview.cta')}
        </button>
        <p className="mirror-chip" style={{ borderColor: accent, color: accent, borderRadius: radius }}>
          {t('settings.preview.chip', { brand: brandName || t('settings.preview.brand') })}
        </p>
      </div>
      <figcaption>{t('settings.preview.caption')}</figcaption>
    </figure>
  );
}

function ReadOnlyFacts({ brand }) {
  const f = brand.enabled_features;
  return (
    <dl className="facts">
      <div>
        <dt>{t('settings.status')}</dt>
        <dd>
          <Badge tone={brand.status === 'active' ? 'ok' : 'warn'}>{valueLabel('brandStatus', brand.status)}</Badge>
        </dd>
      </div>
      <div>
        <dt>{t('settings.plan')}</dt>
        <dd>{valueLabel('plan', brand.plan)}</dd>
      </div>
      <div>
        <dt>{t('settings.features')}</dt>
        <dd>
          {['complete_look', 'style_owned', 'tryon', 'wardrobe_insights']
            .filter((k) => f[k])
            .map((k) => t(`settings.f.${k}`))
            .join(' · ') || t('settings.none')}
        </dd>
      </div>
      <div>
        <dt>{t('settings.allowance')}</dt>
        <dd>
          {t('settings.allowanceValue', {
            styling: formatNumber(brand.allowances.styling.limit),
            tryon: formatNumber(brand.allowances.tryon.limit),
          })}
        </dd>
      </div>
      <div>
        <dt>{t('settings.consent')}</dt>
        <dd className="mono">{brand.consent_version}</dd>
      </div>
      <div>
        <dt>{t('settings.minAge')}</dt>
        <dd>{brand.min_age}</dd>
      </div>
      <div>
        <dt>{t('settings.brandId')}</dt>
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
      <PageHeader eyebrow={t('nav.settings')} title={t('settings.title')}>
        {editable ? t('settings.ledeEdit') : t('settings.ledeView')}
      </PageHeader>

      <form onSubmit={save} className="settings">
        <fieldset disabled={!editable || saving} className="settings-main">
          <Section id="st-voice" title={t('settings.voice')}>
            <Field label={t('settings.brandName')} error={problems.name}>
              {(id) => <input id={id} value={form.name} onChange={set('name')} maxLength={200} required />}
            </Field>
            <Field
              label={t('settings.tone')}
              wide
              hint={t('settings.toneHint')}
            >
              {(id) => <textarea id={id} rows={5} value={form.tone_prompt} onChange={set('tone_prompt')} maxLength={4000} />}
            </Field>
          </Section>

          <Section id="st-look" title={t('settings.look')} aside={t('settings.lookAside')}>
            <div className="grid-2">
              {COLOURS.map(([key, fallback]) => (
                <Field key={key} label={t(`settings.colour.${key}`)} error={problems[key]}>
                  {(id) => (
                    <span className="colour-input">
                      <input
                        type="color"
                        aria-label={t('settings.picker', { colour: t(`settings.colour.${key}`) })}
                        value={HEX.test(form[key]) && form[key].length === 7 ? form[key] : fallback.toLowerCase()}
                        onChange={set(key)}
                      />
                      <input id={id} value={form[key]} onChange={set(key)} placeholder={t('settings.defaultColour', { colour: fallback })} maxLength={7} className="mono" />
                    </span>
                  )}
                </Field>
              ))}
              <Field label={t('settings.font')} hint={t('settings.fontHint')}>
                {(id) => <input id={id} value={form.font_family} onChange={set('font_family')} maxLength={100} />}
              </Field>
              <Field label={t('settings.radius')} error={problems.radius} hint={t('settings.radiusHint')}>
                {(id) => <input id={id} type="number" min={0} max={32} value={form.radius} onChange={set('radius')} />}
              </Field>
            </div>
            <Field label={t('settings.logo')} wide error={problems.logo_url}>
              {(id) => <input id={id} type="url" value={form.logo_url} onChange={set('logo_url')} placeholder="https://" />}
            </Field>
          </Section>

          <Section id="st-site" title={t('settings.site')} aside={t('settings.siteAside')}>
            <Field
              label={t('settings.origins')}
              wide
              hint={t('settings.originsHint')}
            >
              {(id) => <textarea id={id} rows={3} value={form.allowed_origins} onChange={set('allowed_origins')} className="mono" />}
            </Field>
            <Field label={t('settings.hosts')} wide hint={t('settings.hostsHint')}>
              {(id) => <textarea id={id} rows={2} value={form.image_hosts} onChange={set('image_hosts')} className="mono" />}
            </Field>
            <Field label={t('settings.privacy')} wide error={problems.privacy_url}>
              {(id) => <input id={id} type="url" value={form.privacy_url} onChange={set('privacy_url')} placeholder="https://" />}
            </Field>
            <Field label={t('settings.languages')} wide error={problems.languages}>
              {() => (
                <div className="checks">
                  {LANGUAGES.map((code) => (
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
                      {t(`widgetLang.${code}`)}
                    </label>
                  ))}
                </div>
              )}
            </Field>
            <Field label={t('settings.defaultLanguage')} error={problems.default_language}>
              {(id) => (
                <select id={id} value={form.default_language} onChange={set('default_language')}>
                  {LANGUAGES.filter((c) => form.languages.includes(c)).map((code) => (
                    <option key={code} value={code}>
                      {t(`widgetLang.${code}`)}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          </Section>

          <Section id="st-feed" title={t('settings.feed')} aside={t('settings.feedAside')}>
            <p className="hint">
              {brand.feed_configured ? (
                t('settings.feedSet', { host: <span className="mono">{brand.feed_host}</span> })
              ) : (
                t('settings.noFeed')
              )}
            </p>
            <div className="grid-2">
              <Field label={brand.feed_configured ? t('settings.replaceFeed') : t('settings.feedUrl')} hint={t('settings.feedUrlHint')}>
                {(id) => <input id={id} type="url" value={form.feed_url} onChange={set('feed_url')} placeholder="https://" autoComplete="off" />}
              </Field>
              <Field label={t('settings.feedFormat')}>
                {(id) => (
                  <select id={id} value={form.feed_format} onChange={set('feed_format')}>
                    {FEED_FORMATS.map(([v, name]) => (
                      <option key={v} value={v} disabled={v === '' && !!brand.feed_format}>
                        {v === '' ? t(name) : name}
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
          <Section id="st-plan" title={t('settings.agreement')} aside={t('settings.agreementAside')}>
            <ReadOnlyFacts brand={brand} />
          </Section>
        </aside>

        {editable && (
          <div className={`savebar${dirty || saveError || saved ? ' is-visible' : ''}`} role="region" aria-label={t('settings.saveRegion')}>
            <Alert error={saveError} />
            {saved && !dirty && <Alert tone="info">{t('settings.saved')}</Alert>}
            {dirty && <span className="savebar-count">{t('settings.unsaved', { count: Object.keys(changes).length })}</span>}
            <Button type="button" variant="ghost" disabled={!dirty || saving} onClick={() => { setForm(toForm(brand)); setProblems({}); setSaveError(null); }}>
              {t('settings.discard')}
            </Button>
            <Button type="submit" busy={saving} disabled={!dirty}>
              {t('ui.saveChanges')}
            </Button>
          </div>
        )}
      </form>
    </>
  );
}
