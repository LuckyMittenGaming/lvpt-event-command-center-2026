import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const master = require('../public/v2/js/master-controls.js');
const lifecycle = require('../public/v2/js/lifecycle-command-center.js');

assert.equal(typeof master.changeHistory, 'function');
assert.equal(typeof master.applyLocalOverride, 'function');
assert.equal(typeof master.changeHistoryAccordion, 'function');
assert.equal(typeof master.overrideWriteFailed, 'function');
assert.equal(typeof lifecycle.splitNotesToBullets, 'function');
assert.equal(typeof lifecycle.formatNotesBulletListHtml, 'function');

// --- Change History: persisted snake_case / camelCase fields ---
const persistedEvent = {
  id: 'evt-history-1',
  changeLog: [
    {
      timestamp: '2026-11-20T10:00:00.000Z',
      actor: 'Matt',
      field: 'status',
      old_value: 'New Lead',
      new_value: 'Quote Needed',
      note: 'Ready for quote',
      source: 'Command Center'
    },
    {
      timestamp: '2026-11-21T12:00:00.000Z',
      actor: 'Mark',
      field: 'owner',
      oldValue: 'Unassigned',
      newValue: 'Mark',
      note: '',
      source: 'Command Center'
    }
  ]
};

const persistedRows = master.changeHistory(persistedEvent);
assert.equal(persistedRows.length, 2);
assert.equal(persistedRows[0].field, 'owner');
assert.equal(persistedRows[0].old_value, 'Unassigned');
assert.equal(persistedRows[0].new_value, 'Mark');
assert.equal(persistedRows[0].oldValue, 'Unassigned');
assert.equal(persistedRows[0].newValue, 'Mark');
assert.equal(persistedRows[1].field, 'status');
assert.equal(persistedRows[1].old_value, 'New Lead');
assert.equal(persistedRows[1].new_value, 'Quote Needed');
assert.match(persistedRows[1].note, /Ready for quote/);

const persistedHtml = master.changeHistoryAccordion(persistedEvent);
assert.match(persistedHtml, /Change History/);
assert.match(persistedHtml, /Status: New Lead → Quote Needed/);
assert.match(persistedHtml, /Owner: Unassigned → Mark/);
assert.match(persistedHtml, /Ready for quote/);
assert.match(persistedHtml, /Matt|Mark/);

// Prefer changeHistory when both arrays exist.
const dualSource = {
  id: 'evt-dual',
  changeHistory: [{
    timestamp: '2026-11-22T09:00:00.000Z',
    actor: 'Owner',
    field: 'paymentStatus',
    old_value: 'Invoice Sent',
    new_value: 'Paid In Full',
    note: 'Owner confirmed receipt'
  }],
  changeLog: [{
    timestamp: '2026-01-01T00:00:00.000Z',
    field: 'status',
    old_value: 'x',
    new_value: 'y',
    note: 'stale'
  }]
};
const dualRows = master.changeHistory(dualSource);
assert.equal(dualRows.length, 1);
assert.equal(dualRows[0].field, 'paymentStatus');
assert.equal(dualRows[0].new_value, 'Paid In Full');

// --- Optimistic prepend after successful override ---
const liveEvent = {
  id: 'evt-live',
  status: 'New Lead',
  changeHistory: [{
    timestamp: '2026-11-10T08:00:00.000Z',
    actor: 'Matt',
    field: 'owner',
    old_value: 'Unassigned',
    new_value: 'Matt',
    note: 'Assigned'
  }]
};

const saveResult = {
  ok: true,
  writesPerformed: true,
  oldValue: 'New Lead',
  newValue: 'Proposal Sent',
  note: 'Client asked for deck',
  actor: 'Matt',
  source: 'Command Center',
  diff: 'Status: New Lead → Proposal Sent',
  changeLog: {
    timestamp: '2026-11-28T15:00:00.000Z',
    actor: 'Matt',
    field: 'status',
    old_value: 'New Lead',
    new_value: 'Proposal Sent',
    note: 'Client asked for deck',
    source: 'Command Center'
  }
};

assert.equal(master.overrideWriteFailed(saveResult), false);
master.applyLocalOverride(liveEvent, 'status', 'Proposal Sent', 'Client asked for deck', saveResult);
assert.equal(liveEvent.status, 'Proposal Sent');
assert.equal(liveEvent.changeHistory[0].field, 'status');
assert.equal(liveEvent.changeHistory[0].old_value, 'New Lead');
assert.equal(liveEvent.changeHistory[0].new_value, 'Proposal Sent');
assert.equal(liveEvent.changeHistory[0].note, 'Client asked for deck');
assert.equal(liveEvent.changeHistory[0].actor, 'Matt');
assert.equal(liveEvent.changeHistory.length, 2);

const optimisticHtml = master.changeHistoryAccordion(liveEvent);
assert.match(optimisticHtml, /Status: New Lead → Proposal Sent/);
assert.match(optimisticHtml, /Client asked for deck/);
assert.match(optimisticHtml, /workspace-count">2</);

assert.equal(master.overrideWriteFailed({ ok: false, writesPerformed: false }), true);
assert.equal(master.overrideWriteFailed({ ok: true, writesPerformed: false }), true);
assert.match(master.overrideFailureMessage({ ok: true, writesPerformed: false }), /writesPerformed: false/);

// Lifecycle source wiring for optimistic re-render + error banner.
const lifecycleSrc = readFileSync(join(root, 'public/v2/js/lifecycle-command-center.js'), 'utf8');
assert.match(lifecycleSrc, /rerenderChangeHistory/);
assert.match(lifecycleSrc, /showOverrideErrorBanner/);
assert.match(lifecycleSrc, /overrideWriteFailed/);
assert.match(lifecycleSrc, /preserveChangeHistory/);
assert.match(lifecycleSrc, /bullets:\s*true/);
assert.match(lifecycleSrc, /Known risks/);
assert.match(lifecycleSrc, /Production notes/);

// --- Known Risks / Production Notes bullet formatter ---
const newlineBullets = lifecycle.splitNotesToBullets('Venue compliance packet\nInstructor availability\nScope creep');
assert.deepEqual(newlineBullets, [
  'Venue compliance packet',
  'Instructor availability',
  'Scope creep'
]);

const markerBullets = lifecycle.splitNotesToBullets('- Budget risk\n* Timing slip\n• Changing headcount');
assert.deepEqual(markerBullets, [
  'Budget risk',
  'Timing slip',
  'Changing headcount'
]);

const longParagraph = 'Venue loading dock access is uncertain until the final floor plan arrives. Power drops must be confirmed with the AV vendor before load-in. Client still owes branded chip artwork for the final table.';
assert.ok(longParagraph.length > 160);
const sentenceBullets = lifecycle.splitNotesToBullets(longParagraph);
assert.equal(sentenceBullets.length, 3);
assert.match(sentenceBullets[0], /loading dock access/);
assert.match(sentenceBullets[1], /Power drops/);
assert.match(sentenceBullets[2], /branded chip artwork/);

const fragile = [
  'Confirm Mr. Smith deposit of $11,134.34 before load-in and keep the amount exact.',
  'See https://example.com/plan.pdf for layout details and loading notes.',
  'Use e.g. spare felt if LLC. vendor delays affect the final table setup.'
].join(' ');
assert.ok(fragile.length > 160);
const fragileBullets = lifecycle.splitNotesToBullets(fragile);
assert.ok(fragileBullets.length >= 2, 'long fragile paragraph should split into sentence bullets');
assert.ok(fragileBullets.some((item) => item.includes('$11,134.34')));
assert.ok(fragileBullets.some((item) => item.includes('https://example.com/plan.pdf')));
assert.ok(fragileBullets.every((item) => !/\$11,134$/.test(item)), 'currency decimal must stay intact');
assert.ok(fragileBullets.every((item) => !/https:\/\/example\.com\/plan$/.test(item)), 'URL must stay intact');
assert.ok(fragileBullets.some((item) => /Mr\. Smith/.test(item)));
assert.ok(fragileBullets.some((item) => /e\.g\./.test(item)));
assert.ok(fragileBullets.some((item) => /LLC\./.test(item)));

const gmailHtml = lifecycle.formatNotesBulletListHtml(
  'Follow up thread https://mail.google.com/mail/#all/threadabc123 and https://pokertraininglasvegas.com/ops'
);
assert.match(gmailHtml, /note-bullet-list/);
assert.match(gmailHtml, /mail-pill/);
assert.match(gmailHtml, /Open email/);
assert.match(gmailHtml, /Open link/);
assert.match(gmailHtml, /rel="noopener"/);
assert.equal(gmailHtml.includes('<script'), false);

const css = readFileSync(join(root, 'public/v2/lifecycle-command-center.css'), 'utf8');
assert.match(css, /\.note-bullet-list/);
assert.match(css, /\.note-bullet-list li::marker/);
assert.match(css, /\.override-error-banner/);

console.log('event-detail-ux.test.mjs: ok');
