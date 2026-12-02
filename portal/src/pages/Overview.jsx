import { Link } from 'react-router-dom';
import { Alert, Figure, Loading, Meter, PageHeader, Section } from '../components/ui.jsx';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { formatNumber, formatPercent, isoDay } from '../lib/format.js';
import { useLoad } from '../lib/useLoad.js';

function last30() {
  const to = new Date();
  const from = new Date(to.getTime() - 29 * 86400000);
  return [isoDay(from), isoDay(to)];
}

const FEATURE_LABELS = { styling: 'Styling sessions', tryon: 'Virtual try-ons' };

export default function Overview() {
  const { me, brand, can } = useAuth();
  const usage = useLoad(() => api.usage(), []);
  const stats = useLoad(() => api.analytics(...last30()), []);
  const firstName = (me.user.name || '').split(' ')[0];

  return (
    <>
      <PageHeader eyebrow={new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })} title={firstName ? `Hello, ${firstName}.` : 'Hello.'}>
        Here is how shoppers met <strong>{brand.name}</strong> through the mirror in the last 30 days.
      </PageHeader>

      <Section id="ov-30" title="Last 30 days" aside={<Link to="/analytics">Full analytics →</Link>}>
        {stats.loading && <Loading />}
        <Alert error={stats.error} />
        {stats.data && (
          <div className="ledger">
            <Figure label="Shopper sessions" value={formatNumber(stats.data.sessions)} />
            <Figure label="Looks styled" value={formatNumber(stats.data.looks)} />
            <Figure label="Product clicks" value={formatNumber(stats.data.product_clicks)} note={`${formatPercent(stats.data.click_through_rate)} of products shown`} />
            <Figure label="Added to cart" value={formatNumber(stats.data.add_to_cart)} note={`${formatPercent(stats.data.add_to_cart_rate)} of clicks`} />
          </div>
        )}
      </Section>

      <Section id="ov-usage" title="This month's allowance" aside={usage.data ? usage.data.period : null}>
        {usage.loading && <Loading />}
        <Alert error={usage.error} />
        {usage.data && (
          <div className="allowances">
            {['styling', 'tryon'].map((key) => {
              const f = usage.data.features[key];
              return (
                <div key={key} className="allowance">
                  <h3>{FEATURE_LABELS[key]}</h3>
                  <Meter count={f.count} limit={f.limit} hard={f.hard} />
                  {f.overage > 0 && <p className="hint hint-error">{formatNumber(f.overage)} over the allowance</p>}
                </div>
              );
            })}
          </div>
        )}
      </Section>

      <Section id="ov-next" title="Shortcuts">
        <ul className="shortcuts">
          <li>
            <Link to="/products">
              <span>Catalog</span>
              <small>Check stock and the try-on photo of each product</small>
            </Link>
          </li>
          <li>
            <Link to="/settings">
              <span>Brand settings</span>
              <small>Colours, voice and the websites the widget may run on</small>
            </Link>
          </li>
          {can('admin') && (
            <li>
              <Link to="/keys">
                <span>API keys</span>
                <small>Widget and server keys for your shop</small>
              </Link>
            </li>
          )}
          {can('owner') && (
            <li>
              <Link to="/staff">
                <span>Staff</span>
                <small>Invite colleagues and set what they can do</small>
              </Link>
            </li>
          )}
        </ul>
      </Section>
    </>
  );
}
