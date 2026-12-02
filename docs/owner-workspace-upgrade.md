# Owner workflow upgrade

Existing owner session remains required. No change to bulk-write or customer-send gates. The team portal issues short-lived, read-only bearer links and uses a distinct server-validated role; it is not persistent user provisioning or multi-tenant SaaS authorization. No link is created until an authenticated owner explicitly chooses an exact staff assignment name. Never include a real invite token in source.

## Spreadsheet backend activation
The proposed OwnerDirectActions.gs is additive. Install it only in the existing authenticated Event Command Center backend, not Calendar or email organization. Add the two dispatcher cases documented at the top of that file after the existing secret validation, then deploy a new version to the existing web app. Do not alter permissions, triggers, bulk-save guard, or cash projection. Before activation verify current headers, test synthetic task, receipt and lead rows on an isolated sheet, and verify the live capabilities read. Until then the UI explicitly reports that the write bridge is not enabled. No optimistic writes.

Payment logging does not imply bank settlement; cash still requires separate reconciled cleared movement. Contact lifetime value covers qualified linked receipts and collected Gmail records only. Terminology presets are browser-local; multi-tenant schema, durable team identities, early revocation and full channel history are future work.
