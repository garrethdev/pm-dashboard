import type { ReportDraft } from "@/components/shell/report-dialog";

/**
 * Open the report dialog from anywhere, already pointed at something
 * (2026-12-15). The floating button owns the one dialog and listens for this,
 * so a page can offer "Add a note" on an account without a second dialog.
 */
export const OPEN_REPORT_EVENT = "pm:open-report";

export function openReport(draft: ReportDraft): void {
  window.dispatchEvent(new CustomEvent<ReportDraft>(OPEN_REPORT_EVENT, { detail: draft }));
}
