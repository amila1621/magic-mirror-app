import { Link } from 'react-router-dom';
import { Alert, Figure, Loading, Meter, PageHeader, Section } from '../components/ui.jsx';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { formatNumber, formatPercent, isoDay } from '../lib/format.js';
import { useLoad } from '../lib/useLoad.js';
import { locale, t } from '../lib/i18n.jsx';

function last30() {
  const to = new Date();
  const from = new Date(to.getTime() - 29 * 86400000);
  return [isoDay(from), isoDay(to)];
}

export default function Overview() {
  const { me, brand, can } = useAuth();
  const usage = useLoad(() => api.usage(), []);
  const stats = useLoad(() => api.analytics(...last30()), []);
  const firstName = (me.user.name || '').split(' ')[0];

  return (
    <>
      <PageHeader
        eyebrow={new Date().toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' })}
        title={firstName ? t('overview.hello', { name: firstName }) : t('overview.helloPlain')}
      >
        {t('overview.lede', { brand: <strong>{brand.name}</strong> })}
      </PageHeader>

      <Section id="ov-30" title={t('overview.last30')} aside={<Link to="/analytics">{t('overview.fullAnalytics')}</Link>}>
        {stats.loading && <Loading />}
        <Alert error={stats.error} />
        {stats.data && (
          <div className="ledger">
            <Figure label={t('overview.sessions')} value={formatNumber(stats.data.sessions)} />
            <Figure label={t('overview.looks')} value={formatNumber(stats.data.looks)} />
            <Figure label={t('overview.clicks')} value={formatNumber(stats.data.product_clicks)} note={t('overview.clicksNote', { rate: formatPercent(stats.data.click_through_rate) })} />
            <Figure label={t('overview.carts')} value={formatNumber(stats.data.add_to_cart)} note={t('overview.cartsNote', { rate: formatPercent(stats.data.add_to_cart_rate) })} />
          </div>
        )}
      </Section>

      <Section id="ov-usage" title={t('overview.allowance')} aside={usage.data ? usage.data.period : null}>
        {usage.loading && <Loading />}
        <Alert error={usage.error} />
        {usage.data && (
          <div className="allowances">
            {['styling', 'tryon'].map((key) => {
              const f = usage.data.features[key];
              return (
                <div key={key} className="allowance">
                  <h3>{t(`overview.feature.${key}`)}</h3>
                  <Meter count={f.count} limit={f.limit} hard={f.hard} />
                  {f.overage > 0 && <p className="hint hint-error">{t('overview.over', { count: formatNumber(f.overage) })}</p>}
                </div>
              );
            })}
          </div>
        )}
      </Section>

      <Section id="ov-next" title={t('overview.shortcuts')}>
        <ul className="shortcuts">
          <li>
            <Link to="/products">
              <span>{t('nav.catalog')}</span>
              <small>{t('overview.sc.catalog')}</small>
            </Link>
          </li>
          <li>
            <Link to="/settings">
              <span>{t('nav.settings')}</span>
              <small>{t('overview.sc.settings')}</small>
            </Link>
          </li>
          {can('admin') && (
            <li>
              <Link to="/keys">
                <span>{t('nav.keys')}</span>
                <small>{t('overview.sc.keys')}</small>
              </Link>
            </li>
          )}
          {can('owner') && (
            <li>
              <Link to="/staff">
                <span>{t('nav.staff')}</span>
                <small>{t('overview.sc.staff')}</small>
              </Link>
            </li>
          )}
        </ul>
      </Section>
    </>
  );
}
