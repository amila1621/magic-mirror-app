import { useMemo, useState } from 'react';
import { Alert, Badge, Button, ConfirmButton, Field, Loading, PageHeader, Section } from '../components/ui.jsx';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { formatDateTime } from '../lib/format.js';
import { FIT_SHIFTS, MAX_NOTE_LENGTH, NOTE_LANGUAGES, hasFit, shiftLabel, toFitPayload } from '../lib/fitNotes.js';
import { useLoad } from '../lib/useLoad.js';

function FitEditor({ row, editable, onSaved, onClose }) {
  const [shift, setShift] = useState(row.fit_shift || '');
  const [notes, setNotes] = useState({ ...row.notes });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  async function run(action) {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  const save = (event) => {
    event.preventDefault();
    run(async () => onSaved(await api.setFitNote(row.sku, toFitPayload(shift, notes))));
  };

  const remove = () =>
    run(async () => {
      await api.deleteFitNote(row.sku);
      onSaved({ ...row, fit_shift: null, notes: {}, source: null, updated_at: null });
    });

  return (
    <Section
      id="fit-edit"
      title={row.name}
      aside="Shoppers see the fit label in their own language, then your note. A shopper whose language has no note sees the English one."
    >
      <form onSubmit={save}>
        <p className="hint mono">{row.sku}</p>
        <div className="grid-2">
          <Field label="Fit">
            {(id) => (
              <select id={id} value={shift} onChange={(e) => setShift(e.target.value)} disabled={!editable}>
                <option value="">Not set</option>
                {FIT_SHIFTS.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
            )}
          </Field>
          {NOTE_LANGUAGES.map(({ code, label }) => (
            <Field
              key={code}
              label={code === 'en' ? `Note: ${label} (shown when no other language fits)` : `Note: ${label}`}
              hint={`${(notes[code] || '').length}/${MAX_NOTE_LENGTH}`}
            >
              {(id) => (
                <input
                  id={id}
                  type="text"
                  lang={code}
                  maxLength={MAX_NOTE_LENGTH}
                  value={notes[code] || ''}
                  onChange={(e) => setNotes((n) => ({ ...n, [code]: e.target.value }))}
                  placeholder={code === 'en' ? 'e.g. Size up if you are between sizes' : ''}
                  disabled={!editable}
                />
              )}
            </Field>
          ))}
        </div>
        <Alert error={error} />
        <div className="toolbar">
          {editable && (
            <Button type="submit" busy={busy}>
              Save
            </Button>
          )}
          {editable && hasFit(row) && (
            <ConfirmButton busy={busy} confirmLabel="Remove the fit note" onConfirm={remove}>
              Remove
            </ConfirmButton>
          )}
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Close
          </button>
        </div>
      </form>
    </Section>
  );
}

export default function FitNotes() {
  const { can } = useAuth();
  const editable = can('admin');
  const { data, error, loading, setData } = useLoad(() => api.fitNotes());
  const [query, setQuery] = useState('');
  const [onlyNoted, setOnlyNoted] = useState(false);
  const [open, setOpen] = useState(null);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (data || []).filter(
      (r) =>
        (!onlyNoted || hasFit(r)) && (!q || r.name.toLowerCase().includes(q) || r.sku.toLowerCase().includes(q)),
    );
  }, [data, query, onlyNoted]);
  const openRow = (data || []).find((r) => r.sku === open);
  const noted = (data || []).filter(hasFit).length;

  const saved = (row) => setData((list) => list.map((r) => (r.sku === row.sku ? { ...r, ...row } : r)));

  return (
    <>
      <PageHeader eyebrow="Catalog" title="Fit notes">
        Tell shoppers how a product fits: runs small, true to size or runs large, with a short note. Notes show on the
        product cards in the widget.
      </PageHeader>
      <Alert error={error} />
      {openRow && (
        <FitEditor key={openRow.sku} row={openRow} editable={editable} onSaved={saved} onClose={() => setOpen(null)} />
      )}
      {loading && !data ? (
        <Loading />
      ) : data && data.length === 0 ? (
        <p className="hint">No products yet. Import your catalog first.</p>
      ) : (
        <Section id="fit-list" title="Products" aside={`${noted} of ${(data || []).length} have a fit note.`}>
          <div className="toolbar">
            <Field label="Search">
              {(id) => (
                <input
                  id={id}
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Name or SKU"
                />
              )}
            </Field>
            <label className="check">
              <input type="checkbox" checked={onlyNoted} onChange={(e) => setOnlyNoted(e.target.checked)} /> Only
              products with a note
            </label>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th scope="col">Product</th>
                  <th scope="col">Fit</th>
                  <th scope="col">Note languages</th>
                  <th scope="col">Updated</th>
                  <th scope="col" aria-label="Open" />
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.sku}>
                    <th scope="row">
                      {r.name} <span className="hint mono">{r.sku}</span>{' '}
                      {!r.in_stock && <Badge tone="warn">out of stock</Badge>}
                    </th>
                    <td>{shiftLabel(r.fit_shift) || '–'}</td>
                    <td className="mono">{Object.keys(r.notes || {}).join(' ') || '–'}</td>
                    <td>{r.updated_at ? formatDateTime(r.updated_at) : '–'}</td>
                    <td>
                      <button type="button" className="btn btn-ghost" onClick={() => setOpen(r.sku)}>
                        {editable ? 'Edit' : 'View'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>
      )}
    </>
  );
}
