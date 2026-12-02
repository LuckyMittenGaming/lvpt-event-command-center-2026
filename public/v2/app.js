(() => {
  const currentScript = document.currentScript;
  const baseUrl = currentScript ? new URL('./', currentScript.src) : new URL('./v2/', window.location.href);
  const modules = [
    'js/core.js?v=2026-08-17-task-completion-v4',
    'js/wizard.js',
    'js/dashboard-base.js?v=2026-08-17-task-completion-v4',
    'js/dashboard-tabs.js?v=2026-08-17-task-completion-v4',
    'js/documents.js?v=2026-11-27-stage2',
    'js/gmail.js?v=2026-11-22-sheet-ledger',
    'js/reports.js?v=2026-11-25-doc-assoc',
    'js/report-scroll-guard.js',
    'js/dashboard-upgrades.js?v=2026-11-25-doc-assoc',
    'js/report-scroll-ready.js',
    'js/central-sync.js?v=2026-11-25-doc-assoc',
    'js/event-status.js?v=2026-11-24-status',
    'js/event-datetime.js?v=2026-11-27-stage2',
    'js/follow-up-cadence.js?v=2026-11-27-stage2',
    'js/master-controls.js?v=2026-11-28-change-history',
    'js/lifecycle-command-center.js?v=2026-12-02-owner-ux',
    'js/event-finance.js?v=2026-11-27-stage2',
    'js/unified-hub.js?v=2026-12-02-owner-ux',
    'js/responsive-polish-loader.js',
    'js/event-workspace-upgrade.js?v=2026-08-17-task-completion-v4',
    'js/authoritative-finance.js?v=2026-12-02-cash-ledger',
    'js/sheet-snapshot.js?v=2026-11-28-owner-session',
    'js/owner-ux.js?v=2026-12-02-owner-ux',
  ];

  modules.forEach((modulePath) => {
    const source = new URL(modulePath, baseUrl).href;
    document.write(`<script src="${source}"><\/script>`);
  });
})();
