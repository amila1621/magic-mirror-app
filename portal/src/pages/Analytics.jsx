import { useState } from 'react';
import { Alert, Badge, Button, Field, Figure, Loading, PageHeader, Section } from '../components/ui.jsx';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { daysBetween, downloadBlob, formatNumber, formatPercent, garmentLabel, isoDay, lastPeriods } from '../lib/format.js';
import { useLoad } from '../lib/useLoad.js';

const MAX_DAYS = 92; // server limit for /analytics/summary

function defaultRange() {
  const to = new Date();
  return { from: isoDay(new Date(to.getTime() - 29 * 86400000)), to: isoDay(to) };
}

const plural = (n, word) => `${formatNumber(n)} ${word}${n === 1 ? '' : 's'}`;

// Closed months only: the API never shows the current month, because watching
// it change would reveal what one shopper wore.
function Wardrobe({ periods }) {
  const [period, setPeriod] = useState(periods[0]);
  const report = useLoad(() => api.wardrobe(period), [period]);
  const w = report.data;
  // Brands without Wardrobe Insights and with no counts never see the section.
  if (w && !w.enabled && w.scans === 0) return null;

  return (
    <Section id="an-wardrobe" title="What shoppers wear" aside="Only shoppers who opted in, counted once per visit. Months are UTC.">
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
      </div>
      {report.loading && <Loading />}
      <Alert error={report.error} />
      {w && w.scans < w.min_scans && (
        <p className="empty">
          {formatNumber(w.scans)} shoppers opted in this month. Results appear once at least {w.min_scans} have, so no one can be picked out.
        </p>
      )}
      {w && w.scans >= w.min_scans && (
        <>
          <div className="ledger ledger-tight">
            <Figure label="Shoppers who opted in" value={formatNumber(w.scans)} />
            {w.categories.slice(0, 3).map((c) => (
              <Figure key={c.name} label={`${c.name.replaceAll('_', ' ')} items seen`} value={formatNumber(c.scans)} note={`${formatPercent(c.share)} of opted-in shoppers`} />
            ))}
          </div>
          {w.items.length === 0 && <p className="empty">No item was worn by {w.min_scans} or more of them yet.</p>}
          {w.items.length > 0 && (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Item</th>
                    <th scope="col" className="num">Shoppers</th>
                    <th scope="col" className="num">Share</th>
                    <th scope="col">In your catalogue</th>
                  </tr>
                </thead>
                <tbody>
                  {w.items.map((i) => (
                    <tr key={`${i.category}|${i.sub_type || ''}|${i.main_colour}`}>
                      <td>
                        <span className="cell-title">{garmentLabel(i)}</span>
                        <span className="cell-sub">{i.category.replaceAll('_', ' ')}</span>
                      </td>
                      <td className="num">{formatNumber(i.scans)}</td>
                      <td className="num">{formatPercent(i.share)}</td>
                      <td>{i.in_catalog ? 'Yes' : <Badge tone="warn">Not in stock</Badge>}</td>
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
                    <th scope="col">Worn together</th>
                    <th scope="col" className="num">Shoppers</th>
                    <th scope="col" className="num">Share</th>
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
            Items and pairs worn by fewer than {w.min_scans} shoppers are not shown ({plural(w.hidden_items, 'item')}, {plural(w.hidden_pairs, 'pair')}). “Not in stock” means
            you have no in-stock product of that category and colour.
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

      <Wardrobe periods={lastPeriods(13).slice(1)} />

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
