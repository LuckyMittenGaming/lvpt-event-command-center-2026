/**
 * Owner-only Cash Ledger compatibility projection.
 * No bank values are in source. The existing authenticated spreadsheet bridge
 * reads a formula in event automation metadata, derived from the Cash Ledger.
 * A missing, malformed, or unreconciled projection must never render as zero.
 */
const ANCHOR_EVENT = 'evt-ows-20261130';
const unavailable = (reason) => ({ status: 'unavailable', reason });
const exactTimestamp = (s) => typeof s === 'string' &&
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(s) &&
  Number.isFinite(Date.parse(s));
const cents = (s) => {
  if (typeof s !== 'string' || !/^-?\d+(?:\.\d{1,2})?$/.test(s)) throw Error('invalid_amount');
  const result = Math.round(Number(s) * 100);
  if (!Number.isSafeInteger(result)) throw Error('invalid_amount');
  return result;
};
export function readCashBalanceProjection(events) {
  try {
    if (!Array.isArray(events)) return unavailable('events_unavailable');
    const candidates = events.filter(e => e?.id === ANCHOR_EVENT);
    if (candidates.length !== 1) return unavailable('projection_anchor_missing_or_duplicate');
    const p = candidates[0]?.automationMeta?.lvptCashLedgerProjection;
    if (!p || p.version !== 1 || !Number.isSafeInteger(p.openingCents) ||
        !Number.isSafeInteger(p.trackedCents) || typeof p.entries !== 'string' ||
        p.entries.length > 49000 || typeof p.asOf !== 'string') return unavailable('projection_invalid');
    const asOf = decodeURIComponent(p.asOf);
    if (!exactTimestamp(asOf)) return unavailable('opening_timestamp_invalid');
    const ids = new Set(), sources = new Set();
    let total = p.openingCents, clearedMovements = 0, pendingMovements = 0;
    for (const line of (p.entries ? p.entries.split(';') : [])) {
      const fields = line.split('|').map(decodeURIComponent);
      if (fields.length !== 6) return unavailable('invalid_entry');
      const [id, at, amount, status, included, source] = fields;
      if (!id.trim() || ids.has(id) || !['Cleared','Pending','Cancelled'].includes(status) ||
          !['Yes','No'].includes(included)) return unavailable('duplicate_or_invalid_entry');
      ids.add(id);
      if (status === 'Pending') { pendingMovements++; continue; }
      if (status !== 'Cleared') continue;
      const value = cents(amount);
      if (included === 'Yes') continue;
      if (!source.trim() || sources.has(source) || !exactTimestamp(at) ||
          Date.parse(at) <= Date.parse(asOf)) return unavailable('movement_not_uniquely_reconciled');
      sources.add(source);
      total += value;
      clearedMovements++;
      if (!Number.isSafeInteger(total)) return unavailable('balance_overflow');
    }
    if (total !== p.trackedCents) return unavailable('sheet_formula_mismatch');
    return { status:'available', cents:total, openingCents:p.openingCents, asOf,
      readAt:new Date().toISOString(), clearedMovements, pendingMovements, bankVerified:false,
      basis:'Owner-confirmed opening balance plus uniquely reconciled cleared movements; not a live bank feed or drawable cash.' };
  } catch { return unavailable('cash_ledger_validation_failed'); }
}
