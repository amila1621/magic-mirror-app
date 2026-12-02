import { useState } from 'react';
import { Alert, Button, Field, Figure, Loading, PageHeader, Section } from '../components/ui.jsx';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { daysBetween, downloadBlob, formatNumber, formatPercent, isoDay, lastPeriods } from '../lib/format.js';
import { useLoad } from '../lib/useLoad.js';

const MAX_DAYS = 92; // server limit for /analytics/summary

function defaultRange() {
  const to = new Date();
  return { from: isoDay(new Date(to.getTime() - 29 * 86400000)), to: isoDay(to) };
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
    if (!(days >= 1)) return setRangeError('The start date must be on or before the end date.');
    if (days > MAX_DAYS) return setRangeError(`Choose at most ${MAX_DAYS} days.`);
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
      <PageHeader eyebrow="Analytics" title="What shoppers did">
        Counts come from the widget on your site. Dates are in UTC.
      </PageHeader>

      <form className="toolbar" onSubmit={apply}>
        <Field label="From">
          {(id) => (
            <input id={id} type="date" value={draft.from} max={draft.to} onChange={(e) => setDraft({ ...draft, from: e.target.value })} required />
          )}
        </Field>
        <Field label="To">
          {(id) => (
            <input id={id} type="date" value={draft.to} min={draft.from} onChange={(e) => setDraft({ ...draft, to: e.target.value })} required />
          )}
        </Field>
        <Button type="submit" variant="secondary">
          Show
        </Button>
        {rangeError && <p className="hint hint-error">{rangeError}</p>}
      </form>

      <Section id="an-funnel" title="From first look to cart" aside={`${range.from} → ${range.to}`}>
        {summary.loading && <Loading />}
        <Alert error={summary.error} />
        {d && (
          <>
            <ol className="funnel">
              {[
                ['Widget opened', d.widget_opens],
                ['Looks styled', d.looks],
                ['Products shown', d.products_shown],
                ['Product clicks', d.product_clicks],
                ['Added to cart', d.add_to_cart],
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
              <Figure label="Shopper sessions" value={formatNumber(d.sessions)} />
              <Figure label="Virtual try-ons" value={formatNumber(d.tryons)} />
              <Figure label="Click-through rate" value={formatPercent(d.click_through_rate)} note="clicks ÷ products shown" />
              <Figure label="Add-to-cart rate" value={formatPercent(d.add_to_cart_rate)} note="carts ÷ clicks" />
            </div>
          </>
        )}
      </Section>

      <Section id="an-top" title="Most recommended products">
        {d && d.top_skus.length === 0 && <p className="empty">No recommendations in this period yet.</p>}
        {d && d.top_skus.length > 0 && (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th scope="col">Product</th>
                  <th scope="col" className="num">Shown</th>
                  <th scope="col" className="num">Clicked</th>
                  <th scope="col" className="num">Added to cart</th>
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

      <Section id="an-export" title="Export" aside="Daily event counts by type and product, one month per file.">
        <div className="toolbar">
          <Field label="Month">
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
            Download CSV
          </Button>
        </div>
        <Alert error={exportError} />
      </Section>
    </>
  );
}
