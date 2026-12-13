// Size chart helpers for the portal editor (size advice plan, S1-03).
// The API sends each size as { size_label, measurements: { chest: [min, max] } }
// and takes edits as { size_label, values: { chest: "88-92" } }.

export const MEASUREMENTS = ['chest', 'waist', 'hip', 'shoulder', 'inseam', 'length', 'sleeve'];
export const CATEGORIES = ['top', 'knitwear', 'bottom', 'dress', 'jumpsuit', 'outerwear'];
export const AUDIENCES = ['all', 'women', 'men', 'unisex', 'kids'];
export const MAX_CHART_UPLOAD_BYTES = 5 * 1024 * 1024; // MAX_CHART_UPLOAD_BYTES in size_chart_service.py

function cm(value) {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

/** [88, 92] -> "88-92"; [90, 90] -> "90". */
export function rangeText(range) {
  if (!range) return '';
  const [low, high] = range;
  return low === high ? cm(low) : `${cm(low)}-${cm(high)}`;
}

/** The measurements any size of the chart uses, in the fixed order. */
export function chartColumns(sizes) {
  const used = new Set(sizes.flatMap((s) => Object.keys(s.measurements || {})));
  return MEASUREMENTS.filter((m) => used.has(m));
}

/** API sizes -> editable rows of text. */
export function toRows(sizes) {
  return sizes.map((s) => ({
    size_label: s.size_label,
    values: Object.fromEntries(
      Object.entries(s.measurements || {}).map(([m, range]) => [m, rangeText(range)]),
    ),
  }));
}

/** Editable rows -> PUT body sizes: trimmed, empty rows and cells left out. */
export function toPayload(rows, columns) {
  return rows
    .map((row) => ({
      size_label: row.size_label.trim(),
      values: Object.fromEntries(
        columns
          .map((m) => [m, (row.values[m] || '').trim()])
          .filter(([, value]) => value !== ''),
      ),
    }))
    .filter((row) => row.size_label || Object.keys(row.values).length);
}

/**
 * What the upload notice should show now, given the chart the upload returned
 * and the current list: null once that chart is gone or has been approved
 * since, else { checkBelow } (false when the upload left an approved chart
 * unchanged, so there is nothing left to approve).
 */
export function uploadNotice(result, charts) {
  if (!result) return null;
  const current = (charts || []).find((c) => c.id === result.id);
  if (!current) return null;
  if (current.status === 'approved') {
    return result.status === 'approved' ? { checkBelow: false } : null;
  }
  return { checkBelow: true };
}
