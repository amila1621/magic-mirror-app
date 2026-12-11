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
} from '../lib/sizeCharts.js';
import { useLoad } from '../lib/useLoad.js';

const SOURCE_TEXT = { upload: 'CSV', extracted: 'Read by AI', manual: 'Entered by hand' };

function UploadPanel({ onDone }) {
  const [file, setFile] = useState(null);
  const [fields, setFields] = useState({ name: '', category: 'top', audience: 'all', size_system: '' });
  const [replace, setReplace] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null);
  const tooBig = file && file.size > MAX_CHART_UPLOAD_BYTES;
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
      title="Add a size chart"
      aside="A CSV in the template, or a photo, screenshot or PDF of your chart (up to 5 MB). Every chart waits for your approval before size advice uses it."
    >
      <form className="toolbar" onSubmit={submit}>
        <Field label="Name">
          {(id) => <input id={id} value={fields.name} onChange={set('name')} maxLength={100} required />}
        </Field>
        <Field label="Category">
          {(id) => (
            <select id={id} value={fields.category} onChange={set('category')}>
              {CATEGORIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          )}
        </Field>
        <Field label="For">
          {(id) => (
            <select id={id} value={fields.audience} onChange={set('audience')}>
              {AUDIENCES.map((a) => (
                <option key={a}>{a}</option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Size system" hint="EU, UK, US…">
          {(id) => <input id={id} value={fields.size_system} onChange={set('size_system')} maxLength={3} size={4} />}
        </Field>
        <Field label="File" error={tooBig ? 'This file is over 5 MB.' : null}>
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
          Replace a chart with this name
        </label>
        <Button type="submit" busy={busy} disabled={!file || tooBig || !fields.name.trim()}>
          Upload
        </Button>
      </form>
      <p className="hint">
        CSV columns: <span className="mono">size</span> and any of{' '}
        <span className="mono">{MEASUREMENTS.join(', ')}</span>, in cm, as <span className="mono">90</span> or{' '}
        <span className="mono">88-92</span>.{' '}
        <button type="button" className="btn btn-ghost" onClick={template}>
          Download the template
        </button>
        . Reading an image or PDF can take up to a minute.
      </p>
      <Alert error={error} />
      {result && (
        <div className="import-result" role="status">
          <p>
            <strong>{result.changed ? 'Chart saved.' : 'This chart was already saved; nothing changed.'}</strong>{' '}
            Check it below, then approve it.
          </p>
          {result.source === 'extracted' && (
            <p className="hint hint-error">
              Read by AI: compare every value with your chart before approving.
              {result.dropped_cells > 0 && ` ${result.dropped_cells} values could not be read and were left out.`}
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
      aside={`${SOURCE_TEXT[chart.source] || chart.source} · updated ${formatDateTime(chart.updated_at)}`}
    >
      <p>
        <Badge tone={chart.status === 'approved' ? 'ok' : 'warn'}>{chart.status}</Badge>{' '}
        {chart.is_default && <Badge tone="ok">default for {chart.category} · {chart.audience}</Badge>}
      </p>
      {editable && (
        <div className="toolbar">
          <Field label="Name">
            {(id) => <input id={id} value={meta.name} onChange={setMetaField('name')} maxLength={100} />}
          </Field>
          <Field label="Category">
            {(id) => (
              <select id={id} value={meta.category} onChange={setMetaField('category')}>
                {CATEGORIES.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            )}
          </Field>
          <Field label="For">
            {(id) => (
              <select id={id} value={meta.audience} onChange={setMetaField('audience')}>
                {AUDIENCES.map((a) => (
                  <option key={a}>{a}</option>
                ))}
              </select>
            )}
          </Field>
          <Field label="Size system">
            {(id) => <input id={id} value={meta.size_system} onChange={setMetaField('size_system')} maxLength={3} size={4} />}
          </Field>
          <Field label="Measures">
            {(id) => (
              <select id={id} value={meta.kind} onChange={setMetaField('kind')}>
                <option value="body">the body</option>
                <option value="garment">the garment</option>
              </select>
            )}
          </Field>
        </div>
      )}
      <div className="table-wrap">
        <table>
          <caption className="sr-only">Sizes of {chart.name}, in centimetres</caption>
          <thead>
            <tr>
              <th scope="col">Size</th>
              {columns.map((m) => (
                <th scope="col" key={m}>
                  {m} (cm)
                </th>
              ))}
              {editable && <th scope="col" aria-label="Remove" />}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={i}>
                <th scope="row">
                  {editable ? (
                    <input
                      aria-label={`Size ${i + 1}`}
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
                        aria-label={`${row.size_label || `Size ${i + 1}`} ${m}`}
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
                      Remove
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
              Add a size
            </Button>
            {unused.length > 0 && (
              <Field label="Add a measurement">
                {(id) => (
                  <select
                    id={id}
                    value=""
                    onChange={(e) => e.target.value && change(() => setColumns((c) => MEASUREMENTS.filter((m) => c.includes(m) || m === e.target.value)))}
                  >
                    <option value="">Choose…</option>
                    {unused.map((m) => (
                      <option key={m}>{m}</option>
                    ))}
                  </select>
                )}
              </Field>
            )}
          </div>
          <p className="hint">
            Values in cm, as <span className="mono">90</span> or <span className="mono">88-92</span>. Saving a change
            makes the chart wait for approval again.
          </p>
          <div className="toolbar">
            <Button type="button" busy={busy === 'save'} disabled={!dirty} onClick={save}>
              Save changes
            </Button>
            {chart.status !== 'approved' && (
              <Button
                variant="secondary"
                type="button"
                busy={busy === 'approve'}
                disabled={dirty}
                title={dirty ? 'Save your changes first' : undefined}
                onClick={() => run('approve', () => api.approveSizeChart(chart.id))}
              >
                I checked every value: approve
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
                Use as default for {chart.category} · {chart.audience}
              </Button>
            )}
            <ConfirmButton
              confirmLabel="Delete this chart"
              busy={busy === 'delete'}
              onConfirm={() => run('delete', () => api.deleteSizeChart(chart.id))}
            >
              Delete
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
      <PageHeader eyebrow="Catalog" title="Size charts">
        Size advice compares a shopper&apos;s measurements with these charts. A product uses its own chart, or the
        default chart for its category and audience. Only approved charts are used.
      </PageHeader>
      {editable && (
        <UploadPanel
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
        <p className="hint">No size charts yet.</p>
      ) : (
        <Section id="sc-list" title="Your charts">
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th scope="col">Name</th>
                  <th scope="col">Category</th>
                  <th scope="col">For</th>
                  <th scope="col">Sizes</th>
                  <th scope="col">Status</th>
                  <th scope="col" aria-label="Open" />
                </tr>
              </thead>
              <tbody>
                {(data || []).map((c) => (
                  <tr key={c.id}>
                    <th scope="row">
                      {c.name} {c.is_default && <Badge tone="ok">default</Badge>}
                    </th>
                    <td>{c.category}</td>
                    <td>{c.audience}</td>
                    <td className="mono">
                      {c.sizes.length ? `${c.sizes[0].size_label}–${c.sizes[c.sizes.length - 1].size_label}` : '–'}
                    </td>
                    <td>
                      <Badge tone={c.status === 'approved' ? 'ok' : 'warn'}>{c.status}</Badge>
                    </td>
                    <td>
                      <button type="button" className="btn btn-ghost" onClick={() => setOpen(open === c.id ? null : c.id)}>
                        {open === c.id ? 'Close' : editable ? 'Check and edit' : 'View'}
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

