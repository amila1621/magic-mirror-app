import { useState } from 'react';
import { Alert, Badge, Button, Field, Figure, Loading, PageHeader, Section } from '../components/ui.jsx';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { daysBetween, downloadBlob, formatNumber, formatPercent, garmentLabel, isoDay, lastPeriods } from '../lib/format.js';
import { useLoad } from '../lib/useLoad.js';
import { valueLabel, t } from '../lib/i18n.jsx';

const MAX_DAYS = 92; // server limit for /analytics/summary

function defaultRange() {
  const to = new Date();
  return { from: isoDay(new Date(to.getTime() - 29 * 86400000)), to: isoDay(to) };
}

// Closed months only: the API never shows the current month, because watching
// it change would reveal what one shopper wore.
function Wardrobe({ periods }) {
  const [period, setPeriod] = useState(periods[0]);
  const report = useLoad(() => api.wardrobe(period), [period]);
  const w = report.data;
  // Brands without Wardrobe Insights and with no counts never see the section.
  if (w && !w.enabled && w.scans === 0) return null;

  return (
    <Section id="an-wardrobe" title={t('wardrobe.title')} aside={t('wardrobe.aside')}>
      <div className="toolbar">
        <Field label={t('ui.month')}>
          {(id) => (
            <select id={id} value={period} onChange={(e) => setPeriod(e.target.value)}>
              {periods.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          )}
        </Field>
      </div>
      {report.loading && <Loading />}
      <Alert error={report.error} />
      {w && w.scans < w.min_scans && (
        <p className="empty">
          {t('wardrobe.tooFew', { count: formatNumber(w.scans), min: w.min_scans })}
        </p>
      )}
      {w && w.scans >= w.min_scans && (
        <>
          <div className="ledger ledger-tight">
            <Figure label={t('wardrobe.optedIn')} value={formatNumber(w.scans)} />
            {w.categories.slice(0, 3).map((c) => (
              <Figure
                key={c.name}
                label={t('wardrobe.categorySeen', { category: valueLabel('category', c.name) })}
                value={formatNumber(c.scans)}
                note={t('wardrobe.shareOfOptedIn', { rate: formatPercent(c.share) })}
              />
            ))}
          </div>
          {w.items.length === 0 && <p className="empty">{t('wardrobe.noItems', { min: w.min_scans })}</p>}
          {w.items.length > 0 && (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th scope="col">{t('wardrobe.item')}</th>
                    <th scope="col" className="num">{t('wardrobe.shoppers')}</th>
                    <th scope="col" className="num">{t('wardrobe.share')}</th>
                    <th scope="col">{t('wardrobe.inCatalog')}</th>
                  </tr>
                </thead>
                <tbody>
                  {w.items.map((i) => (
                    <tr key={`${i.category}|${i.sub_type || ''}|${i.main_colour}`}>
                      <td>
                        <span className="cell-title">{garmentLabel(i)}</span>
                        <span className="cell-sub">{valueLabel('category', i.category)}</span>
                      </td>
                      <td className="num">{formatNumber(i.scans)}</td>
                      <td className="num">{formatPercent(i.share)}</td>
                      <td>{i.in_catalog ? t('ui.yes') : <Badge tone="warn">{t('wardrobe.notInStock')}</Badge>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {w.pairs.length > 0 && (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th scope="col">{t('wardrobe.together')}</th>
                    <th scope="col" className="num">{t('wardrobe.shoppers')}</th>
                    <th scope="col" className="num">{t('wardrobe.share')}</th>
                  </tr>
                </thead>
                <tbody>
                  {w.pairs.map((p) => (
                    <tr key={`${garmentLabel(p.first)}+${garmentLabel(p.second)}`}>
                      <td>
                        {garmentLabel(p.first)} + {garmentLabel(p.second)}
                      </td>
                      <td className="num">{formatNumber(p.scans)}</td>
                      <td className="num">{formatPercent(p.share)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="hint">
            {t('wardrobe.hint', {
              min: w.min_scans,
              items: t('wardrobe.items', { count: w.hidden_items }),
              pairs: t('wardrobe.pairs', { count: w.hidden_pairs }),
            })}
          </p>
        </>
      )}
    </Section>
  );
}

export default function Analytics() {
  const { brand } = useAuth();
  const [draft, setDraft] = useState(defaultRange);
  const [range, setRange] = useState(draft);
  const [rangeError, setRangeError] = useState(null);
  const summary = useLoad(() => api.analytics(range.from, range.to), [range.from, range.to]);

  const periods = lastPeriods(12);
  const [period, setPeriod] = useState(periods[0]);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState(null);

  function apply(event) {
    event.preventDefault();
    const days = daysBetween(draft.from, draft.to);
    if (!(days >= 1)) return setRangeError(t('analytics.rangeOrder'));
    if (days > MAX_DAYS) return setRangeError(t('analytics.rangeMax', { days: MAX_DAYS }));
    setRangeError(null);
    setRange(draft);
    return undefined;
  }

  async function exportCsv() {
    setExporting(true);
    setExportError(null);
    try {
      const { blob } = await api.exportCsv(period);
      downloadBlob(blob, `${brand.slug}-${period}-events.csv`);
    } catch (err) {
      setExportError(err);
    } finally {
      setExporting(false);
    }
  }

  const d = summary.data;
  return (
    <>
      <PageHeader eyebrow={t('nav.analytics')} title={t('analytics.title')}>
        {t('analytics.lede')}
      </PageHeader>

      <form className="toolbar" onSubmit={apply}>
        <Field label={t('analytics.from')}>
          {(id) => (
            <input id={id} type="date" value={draft.from} max={draft.to} onChange={(e) => setDraft({ ...draft, from: e.target.value })} required />
          )}
        </Field>
        <Field label={t('analytics.to')}>
          {(id) => (
            <input id={id} type="date" value={draft.to} min={draft.from} onChange={(e) => setDraft({ ...draft, to: e.target.value })} required />
          )}
        </Field>
        <Button type="submit" variant="secondary">
          {t('analytics.show')}
        </Button>
        {rangeError && <p className="hint hint-error">{rangeError}</p>}
      </form>

      <Section id="an-funnel" title={t('analytics.funnel')} aside={`${range.from} → ${range.to}`}>
        {summary.loading && <Loading />}
        <Alert error={summary.error} />
        {d && (
          <>
            <ol className="funnel">
              {[
                [t('analytics.opened'), d.widget_opens],
                [t('analytics.looks'), d.looks],
                [t('analytics.shown'), d.products_shown],
                [t('analytics.clicks'), d.product_clicks],
                [t('analytics.carts'), d.add_to_cart],
              ].map(([label, value], i, all) => {
                const top = Math.max(1, ...all.map(([, v]) => v));
                return (
                  <li key={label} style={{ '--w': `${Math.max(2, (value / top) * 100)}%` }}>
                    <span className="funnel-label">{label}</span>
                    <span className="funnel-bar" aria-hidden="true" />
                    <span className="funnel-value">{formatNumber(value)}</span>
                  </li>
                );
              })}
            </ol>
            <div className="ledger ledger-tight">
              <Figure label={t('analytics.sessions')} value={formatNumber(d.sessions)} />
              <Figure label={t('analytics.tryons')} value={formatNumber(d.tryons)} />
              <Figure label={t('analytics.ctr')} value={formatPercent(d.click_through_rate)} note={t('analytics.ctrNote')} />
              <Figure label={t('analytics.cartRate')} value={formatPercent(d.add_to_cart_rate)} note={t('analytics.cartRateNote')} />
            </div>
          </>
        )}
      </Section>

      <Section id="an-top" title={t('analytics.top')}>
        {d && d.top_skus.length === 0 && <p className="empty">{t('analytics.topEmpty')}</p>}
        {d && d.top_skus.length > 0 && (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th scope="col">{t('analytics.product')}</th>
                  <th scope="col" className="num">{t('analytics.colShown')}</th>
                  <th scope="col" className="num">{t('analytics.colClicked')}</th>
                  <th scope="col" className="num">{t('analytics.colAdded')}</th>
                </tr>
              </thead>
              <tbody>
                {d.top_skus.map((row) => (
                  <tr key={row.sku}>
                    <td>
                      <span className="cell-title">{row.name}</span>
                      <span className="cell-sub mono">{row.sku}</span>
                    </td>
                    <td className="num">{formatNumber(row.shown)}</td>
                    <td className="num">{formatNumber(row.clicked)}</td>
                    <td className="num">{formatNumber(row.added)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      <Wardrobe periods={lastPeriods(13).slice(1)} />

      <Section id="an-export" title={t('analytics.export')} aside={t('analytics.exportAside')}>
        <div className="toolbar">
          <Field label={t('ui.month')}>
            {(id) => (
              <select id={id} value={period} onChange={(e) => setPeriod(e.target.value)}>
                {periods.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Button type="button" variant="secondary" busy={exporting} onClick={exportCsv}>
            {t('analytics.download')}
          </Button>
        </div>
        <Alert error={exportError} />
      </Section>
    </>
  );
}
