import { useState } from 'react';
import { Alert, Badge, Button, ConfirmButton, Field, Loading, PageHeader, Section } from '../components/ui.jsx';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { downloadBlob, formatDateTime } from '../lib/format.js';
import {
  AUDIENCES,
  CATEGORIES,
  MAX_CHART_UPLOAD_BYTES,
  MEASUREMENTS,
  chartColumns,
  toPayload,
  toRows,
  uploadNotice,
} from '../lib/sizeCharts.js';
import { useLoad } from '../lib/useLoad.js';
import { valueLabel, t } from '../lib/i18n.jsx';

const sourceText = (source) => (['upload', 'extracted', 'manual'].includes(source) ? t(`charts.source.${source}`) : source);

function UploadPanel({ charts, onDone }) {
  const [file, setFile] = useState(null);
  const [fields, setFields] = useState({ name: '', category: 'top', audience: 'all', size_system: '' });
  const [replace, setReplace] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null);
  const tooBig = file && file.size > MAX_CHART_UPLOAD_BYTES;
  // Hidden once the uploaded chart is approved or deleted below.
  const notice = uploadNotice(result, charts);
  const set = (key) => (e) => setFields((f) => ({ ...f, [key]: e.target.value }));

  async function submit(event) {
    event.preventDefault();
    if (!file || tooBig) return;
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const chart = await api.uploadSizeChart(file, { ...fields, replace });
      setResult(chart);
      onDone(chart.id);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  async function template() {
    try {
      downloadBlob(await api.sizeChartTemplate(), 'size-chart-template.csv');
    } catch (err) {
      setError(err);
    }
  }

  return (
    <Section
      id="sc-upload"
      title={t('charts.addTitle')}
      aside={t('charts.addAside')}
    >
      <form className="toolbar" onSubmit={submit}>
        <Field label={t('ui.name')}>
          {(id) => <input id={id} value={fields.name} onChange={set('name')} maxLength={100} required />}
        </Field>
        <Field label={t('charts.category')}>
          {(id) => (
            <select id={id} value={fields.category} onChange={set('category')}>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {valueLabel('category', c)}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label={t('charts.for')}>
          {(id) => (
            <select id={id} value={fields.audience} onChange={set('audience')}>
              {AUDIENCES.map((a) => (
                <option key={a} value={a}>
                  {valueLabel('audience', a)}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label={t('charts.sizeSystem')} hint={t('charts.sizeSystemHint')}>
          {(id) => <input id={id} value={fields.size_system} onChange={set('size_system')} maxLength={3} size={4} />}
        </Field>
        <Field label={t('ui.file')} error={tooBig ? t('ui.fileTooBig') : null}>
          {(id) => (
            <input
              id={id}
              type="file"
              accept=".csv,.pdf,image/jpeg,image/png,image/webp,text/csv,application/pdf"
              onChange={(e) => {
                setFile(e.target.files[0] || null);
                setResult(null);
              }}
              required
            />
          )}
        </Field>
        <label className="check">
          <input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} />
          {t('charts.replace')}
        </label>
        <Button type="submit" busy={busy} disabled={!file || tooBig || !fields.name.trim()}>
          {t('ui.upload')}
        </Button>
      </form>
      <p className="hint">
        {t('charts.csvHelp', {
          size: <span className="mono">size</span>,
          measures: <span className="mono">{MEASUREMENTS.join(', ')}</span>,
          single: <span className="mono">90</span>,
          range: <span className="mono">88-92</span>,
        })}{' '}
        <button type="button" className="btn btn-ghost" onClick={template}>
          {t('charts.template')}
        </button>
        {t('charts.slow')}
      </p>
      <Alert error={error} />
      {notice && (
        <div className="import-result" role="status">
          <p>
            <strong>{result.changed ? t('charts.saved') : t('charts.unchanged')}</strong>
            {notice.checkBelow && <> {t('charts.checkBelow')}</>}
          </p>
          {notice.checkBelow && result.source === 'extracted' && (
            <p className="hint hint-error">
              {t('charts.aiWarning')}
              {result.dropped_cells > 0 && t('charts.dropped', { count: result.dropped_cells })}
            </p>
          )}
        </div>
      )}
    </Section>
  );
}

function ChartEditor({ chart, editable, onSaved, onDeleted }) {
  const [columns, setColumns] = useState(() => chartColumns(chart.sizes));
  const [rows, setRows] = useState(() => toRows(chart.sizes));
  const [meta, setMeta] = useState({
    name: chart.name,
    category: chart.category,
    audience: chart.audience,
    size_system: chart.size_system || '',
    kind: chart.kind,
  });
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);
  const unused = MEASUREMENTS.filter((m) => !columns.includes(m));

  function change(update) {
    update();
    setDirty(true);
  }
  const setMetaField = (key) => (e) => change(() => setMeta((m) => ({ ...m, [key]: e.target.value })));
  const setCell = (i, key, value) =>
    change(() =>
      setRows((rs) =>
        rs.map((r, j) => (j !== i ? r : key === 'size_label' ? { ...r, size_label: value } : { ...r, values: { ...r.values, [key]: value } })),
      ),
    );

  async function run(what, call) {
    setBusy(what);
    setError(null);
    try {
      const out = await call();
      if (what === 'delete') onDeleted();
      else {
        onSaved(out);
        setDirty(false);
      }
    } catch (err) {
      setError(err);
    } finally {
      setBusy(null);
    }
  }

  const save = () =>
    run('save', () =>
      api.updateSizeChart(chart.id, {
        ...meta,
        size_system: meta.size_system || null,
        sizes: toPayload(rows, columns),
      }),
    );

  return (
    <Section
      id={`sc-${chart.id}`}
      title={chart.name}
      aside={t('charts.updated', { source: sourceText(chart.source), when: formatDateTime(chart.updated_at) })}
    >
      <p>
        <Badge tone={chart.status === 'approved' ? 'ok' : 'warn'}>{valueLabel('chartStatus', chart.status)}</Badge>{' '}
        {chart.is_default && (
          <Badge tone="ok">
            {t('charts.defaultFor', { category: valueLabel('category', chart.category), audience: valueLabel('audience', chart.audience) })}
          </Badge>
        )}
      </p>
      {editable && (
        <div className="toolbar">
          <Field label={t('ui.name')}>
            {(id) => <input id={id} value={meta.name} onChange={setMetaField('name')} maxLength={100} />}
          </Field>
          <Field label={t('charts.category')}>
            {(id) => (
              <select id={id} value={meta.category} onChange={setMetaField('category')}>
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {valueLabel('category', c)}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label={t('charts.for')}>
            {(id) => (
              <select id={id} value={meta.audience} onChange={setMetaField('audience')}>
                {AUDIENCES.map((a) => (
                  <option key={a} value={a}>
                    {valueLabel('audience', a)}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label={t('charts.sizeSystem')}>
            {(id) => <input id={id} value={meta.size_system} onChange={setMetaField('size_system')} maxLength={3} size={4} />}
          </Field>
          <Field label={t('charts.measures')}>
            {(id) => (
              <select id={id} value={meta.kind} onChange={setMetaField('kind')}>
                <option value="body">{t('charts.body')}</option>
                <option value="garment">{t('charts.garment')}</option>
              </select>
            )}
          </Field>
        </div>
      )}
      <div className="table-wrap">
        <table>
          <caption className="sr-only">{t('charts.caption', { name: chart.name })}</caption>
          <thead>
            <tr>
              <th scope="col">{t('charts.size')}</th>
              {columns.map((m) => (
                <th scope="col" key={m}>
                  {t('charts.cm', { measure: valueLabel('measure', m) })}
                </th>
              ))}
              {editable && <th scope="col" aria-label={t('ui.remove')} />}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={i}>
                <th scope="row">
                  {editable ? (
                    <input
                      aria-label={t('charts.sizeN', { n: i + 1 })}
                      value={row.size_label}
                      onChange={(e) => setCell(i, 'size_label', e.target.value)}
                      maxLength={32}
                      size={5}
                    />
                  ) : (
                    row.size_label
                  )}
                </th>
                {columns.map((m) => (
                  <td key={m} className="mono">
                    {editable ? (
                      <input
                        aria-label={`${row.size_label || t('charts.sizeN', { n: i + 1 })} ${valueLabel('measure', m)}`}
                        value={row.values[m] || ''}
                        onChange={(e) => setCell(i, m, e.target.value)}
                        size={7}
                        inputMode="decimal"
                      />
                    ) : (
                      row.values[m] || '–'
                    )}
                  </td>
                ))}
                {editable && (
                  <td>
                    <button
                      type="button"
                      className="btn btn-ghost"
                      onClick={() => change(() => setRows((rs) => rs.filter((_, j) => j !== i)))}
                    >
                      {t('ui.remove')}
                    </button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {editable && (
        <>
          <div className="toolbar">
            <Button
              variant="secondary"
              type="button"
              onClick={() => change(() => setRows((rs) => [...rs, { size_label: '', values: {} }]))}
            >
              {t('charts.addSize')}
            </Button>
            {unused.length > 0 && (
              <Field label={t('charts.addMeasure')}>
                {(id) => (
                  <select
                    id={id}
                    value=""
                    onChange={(e) => e.target.value && change(() => setColumns((c) => MEASUREMENTS.filter((m) => c.includes(m) || m === e.target.value)))}
                  >
                    <option value="">{t('charts.choose')}</option>
                    {unused.map((m) => (
                      <option key={m} value={m}>
                        {valueLabel('measure', m)}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
            )}
          </div>
          <p className="hint">
            {t('charts.valuesHint', { single: <span className="mono">90</span>, range: <span className="mono">88-92</span> })}
          </p>
          <div className="toolbar">
            <Button type="button" busy={busy === 'save'} disabled={!dirty} onClick={save}>
              {t('ui.saveChanges')}
            </Button>
            {chart.status !== 'approved' && (
              <Button
                variant="secondary"
                type="button"
                busy={busy === 'approve'}
                disabled={dirty}
                title={dirty ? t('charts.saveFirst') : undefined}
                onClick={() => run('approve', () => api.approveSizeChart(chart.id))}
              >
                {t('charts.approve')}
              </Button>
            )}
            {!chart.is_default && (
              <Button
                variant="secondary"
                type="button"
                busy={busy === 'default'}
                disabled={dirty}
                onClick={() => run('default', () => api.defaultSizeChart(chart.id))}
              >
                {t('charts.useDefault', { category: valueLabel('category', chart.category), audience: valueLabel('audience', chart.audience) })}
              </Button>
            )}
            <ConfirmButton
              confirmLabel={t('charts.deleteThis')}
              busy={busy === 'delete'}
              onConfirm={() => run('delete', () => api.deleteSizeChart(chart.id))}
            >
              {t('ui.delete')}
            </ConfirmButton>
          </div>
        </>
      )}
      <Alert error={error} />
    </Section>
  );
}

export default function SizeCharts() {
  const { can } = useAuth();
  const editable = can('admin');
  const { data, error, loading, reload, setData } = useLoad(() => api.sizeCharts());
  const [open, setOpen] = useState(null);

  const replaceChart = (chart) => setData((list) => list.map((c) => (c.id === chart.id ? chart : c)));

  return (
    <>
      <PageHeader eyebrow={t('nav.catalog')} title={t('charts.title')}>
        {t('charts.lede')}
      </PageHeader>
      {editable && (
        <UploadPanel
          charts={data}
          onDone={async (id) => {
            await reload();
            setOpen(id);
          }}
        />
      )}
      <Alert error={error} />
      {loading && !data ? (
        <Loading />
      ) : data && data.length === 0 ? (
        <p className="hint">{t('charts.none')}</p>
      ) : (
        <Section id="sc-list" title={t('charts.yours')}>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th scope="col">{t('ui.name')}</th>
                  <th scope="col">{t('charts.category')}</th>
                  <th scope="col">{t('charts.for')}</th>
                  <th scope="col">{t('charts.sizes')}</th>
                  <th scope="col">{t('charts.status')}</th>
                  <th scope="col" aria-label={t('ui.open')} />
                </tr>
              </thead>
              <tbody>
                {(data || []).map((c) => (
                  <tr key={c.id}>
                    <th scope="row">
                      {c.name} {c.is_default && <Badge tone="ok">{t('charts.default')}</Badge>}
                    </th>
                    <td>{valueLabel('category', c.category)}</td>
                    <td>{valueLabel('audience', c.audience)}</td>
                    <td className="mono">
                      {c.sizes.length ? `${c.sizes[0].size_label}–${c.sizes[c.sizes.length - 1].size_label}` : '–'}
                    </td>
                    <td>
                      <Badge tone={c.status === 'approved' ? 'ok' : 'warn'}>{valueLabel('chartStatus', c.status)}</Badge>
                    </td>
                    <td>
                      <button type="button" className="btn btn-ghost" onClick={() => setOpen(open === c.id ? null : c.id)}>
                        {open === c.id ? t('ui.close') : editable ? t('charts.checkEdit') : t('ui.view')}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>
      )}
      {open && data && data.find((c) => c.id === open) && (
        <ChartEditor
          key={`${open}-${data.find((c) => c.id === open).updated_at}`}
          chart={data.find((c) => c.id === open)}
          editable={editable}
          onSaved={replaceChart}
          onDeleted={() => {
            setOpen(null);
            reload();
          }}
        />
      )}
    </>
  );
}

