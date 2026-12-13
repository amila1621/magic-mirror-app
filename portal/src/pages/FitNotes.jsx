import { useMemo, useState } from 'react';
import { Alert, Badge, Button, ConfirmButton, Field, Loading, PageHeader, Section } from '../components/ui.jsx';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { formatDateTime } from '../lib/format.js';
import { FIT_SHIFTS, MAX_NOTE_LENGTH, NOTE_LANGUAGES, hasFit, shiftLabel, toFitPayload } from '../lib/fitNotes.js';
import { useLoad } from '../lib/useLoad.js';
import { t } from '../lib/i18n.jsx';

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
      aside={t('fit.editAside')}
    >
      <form onSubmit={save}>
        <p className="hint mono">{row.sku}</p>
        <div className="grid-2">
          <Field label={t('fit.fit')}>
            {(id) => (
              <select id={id} value={shift} onChange={(e) => setShift(e.target.value)} disabled={!editable}>
                <option value="">{t('fit.notSet')}</option>
                {FIT_SHIFTS.map((s) => (
                  <option key={s.value} value={s.value}>
                    {t(s.label)}
                  </option>
                ))}
              </select>
            )}
          </Field>
          {NOTE_LANGUAGES.map(({ code }) => (
            <Field
              key={code}
              label={t(code === 'en' ? 'fit.noteEn' : 'fit.note', { language: t(`widgetLang.${code}`) })}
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
                  placeholder={code === 'en' ? t('fit.placeholder') : ''}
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
              {t('ui.save')}
            </Button>
          )}
          {editable && hasFit(row) && (
            <ConfirmButton busy={busy} confirmLabel={t('fit.removeNote')} onConfirm={remove}>
              {t('ui.remove')}
            </ConfirmButton>
          )}
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            {t('ui.close')}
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
      <PageHeader eyebrow={t('nav.catalog')} title={t('fit.title')}>
        {t('fit.lede')}
      </PageHeader>
      <Alert error={error} />
      {openRow && (
        <FitEditor key={openRow.sku} row={openRow} editable={editable} onSaved={saved} onClose={() => setOpen(null)} />
      )}
      {loading && !data ? (
        <Loading />
      ) : data && data.length === 0 ? (
        <p className="hint">{t('fit.noProducts')}</p>
      ) : (
        <Section id="fit-list" title={t('catalog.products')} aside={t('fit.count', { noted, total: (data || []).length })}>
          <div className="toolbar">
            <Field label={t('ui.search')}>
              {(id) => (
                <input
                  id={id}
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={t('ui.nameOrSku')}
                />
              )}
            </Field>
            <label className="check">
              <input type="checkbox" checked={onlyNoted} onChange={(e) => setOnlyNoted(e.target.checked)} />{' '}
              {t('fit.onlyNoted')}
            </label>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th scope="col">{t('analytics.product')}</th>
                  <th scope="col">{t('fit.fit')}</th>
                  <th scope="col">{t('fit.languages')}</th>
                  <th scope="col">{t('fit.updated')}</th>
                  <th scope="col" aria-label={t('ui.open')} />
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.sku}>
                    <th scope="row">
                      {r.name} <span className="hint mono">{r.sku}</span>{' '}
                      {!r.in_stock && <Badge tone="warn">{t('fit.outOfStock')}</Badge>}
                    </th>
                    <td>{shiftLabel(r.fit_shift) || '–'}</td>
                    <td className="mono">{Object.keys(r.notes || {}).join(' ') || '–'}</td>
                    <td>{r.updated_at ? formatDateTime(r.updated_at) : '–'}</td>
                    <td>
                      <button type="button" className="btn btn-ghost" onClick={() => setOpen(r.sku)}>
                        {editable ? t('ui.edit') : t('ui.view')}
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
