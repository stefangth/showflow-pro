/** Keys inside the `runOfShow` i18n namespace. */
export const RUN_OF_SHOW_ERROR_KEYS = [
  'errors.rowLimit',
  'errors.forbidden',
  'errors.rowGone',
  'errors.badColumns',
  'errors.unknownColumn',
  'errors.duration',
  'errors.stale',
  'errors.sampleReadOnly',
  'errors.titleTooLong',
  'errors.cellsTooLarge',
  'errors.columnLimit',
  'errors.copyNotEmpty',
  'errors.copySourceGone',
  'errors.tooManyLinks',
  'errors.invalidExpiry',
  'errors.linkFailed',
  'errors.shareLinksDisabled',
  'errors.lastVisible',
  'errors.dateHasRows',
  'errors.shareInvalidKind',
  'errors.shareInvalidColumns',
  'errors.shareInvalidName',
  'errors.shareLinkInactive',
  'errors.versionIsCurrent',
  'errors.versionLive',
  'errors.clearWhileLive',
  'errors.versionLabel',
  'errors.versionLimit',
  'errors.versionGone',
  'errors.templateNameTaken',
  'errors.segmentNameTaken',
  'errors.templateLimit',
  'errors.segmentLimit',
  'errors.segmentTooLong',
  'errors.segmentEmpty',
  'errors.templateEmpty',
  'errors.templateNotFound',
  'errors.segmentNotFound',
  'errors.nameInvalid',
  'errors.descriptionTooLong',
  'errors.showNotFound',
  'errors.generic',
] as const;

export type RunOfShowErrorKey = (typeof RUN_OF_SHOW_ERROR_KEYS)[number];

const MESSAGE_MAP: [string, RunOfShowErrorKey][] = [
  ['run_of_show_row_limit', 'errors.rowLimit'],
  ['run_of_show_forbidden', 'errors.forbidden'],
  ['run_of_show_bad_columns', 'errors.badColumns'],
  ['run_of_show_unknown_column', 'errors.unknownColumn'],
  ['run_of_show_duration_not_item', 'errors.duration'],
  ['run_of_show_duration_required', 'errors.duration'],
  // The menu offers it on items only, so this means another editor changed the row's kind.
  ['run_of_show_timed_not_item', 'errors.stale'],
  ['run_of_show_timed_required', 'errors.stale'],
  ['run_of_show_reorder_mismatch', 'errors.stale'],
  ['run_of_show_row_not_on_sheet', 'errors.stale'],
  ['sample_read_only', 'errors.sampleReadOnly'],
  ['run_of_show_rows_title_length', 'errors.titleTooLong'],
  ['run_of_show_rows_cells_size', 'errors.cellsTooLarge'],
  ['run_of_show_sheets_columns_limit', 'errors.columnLimit'],
  // A1 (run_of_show_builtin_columns migration): at least one visible column besides Artists.
  ['run_of_show_sheets_one_visible', 'errors.lastVisible'],
  ['run_of_show_sheets_builtin_shape', 'errors.badColumns'],
  ['run_of_show_sheets_column_order_shape', 'errors.badColumns'],
  ['run_of_show_copy_target_not_empty', 'errors.copyNotEmpty'],
  // Deleting a date (or its show) whose run of show has rows: the show_dates delete guard.
  ['run_of_show_not_empty', 'errors.dateHasRows'],
  ['run_of_show_copy_source_not_found', 'errors.copySourceGone'],
  ['run_of_show_copy_same_sheet', 'errors.copySourceGone'],
  ['run_of_show_copy_source_empty', 'errors.copySourceGone'],
  // C1 (run_of_show_history migration).
  ['run_of_show_version_is_current', 'errors.versionIsCurrent'],
  ['run_of_show_live', 'errors.versionLive'],
  // Clear, and replace from a date or a template, while live (run_of_show_live_clear_guard).
  ['run_of_show_clear_while_live', 'errors.clearWhileLive'],
  ['run_of_show_version_label', 'errors.versionLabel'],
  ['run_of_show_version_limit', 'errors.versionLimit'],
  ['run_of_show_version_not_found', 'errors.versionGone'],
  // Templates and segments (run_of_show_templates_segments migration). The two name_taken
  // codes carry errcode 23505: matched here by message, before any code-based fallback.
  ['run_of_show_template_name_taken', 'errors.templateNameTaken'],
  ['run_of_show_segment_name_taken', 'errors.segmentNameTaken'],
  // The same clash when two saves race past the check: the unique index answers.
  ['run_of_show_templates_org_name_key', 'errors.templateNameTaken'],
  ['run_of_show_segments_org_name_key', 'errors.segmentNameTaken'],
  ['run_of_show_template_limit', 'errors.templateLimit'],
  ['run_of_show_segment_limit', 'errors.segmentLimit'],
  ['run_of_show_segment_too_long', 'errors.segmentTooLong'],
  ['run_of_show_segment_empty', 'errors.segmentEmpty'],
  ['run_of_show_template_empty', 'errors.templateEmpty'],
  ['run_of_show_template_not_found', 'errors.templateNotFound'],
  ['run_of_show_segment_not_found', 'errors.segmentNotFound'],
  ['run_of_show_name_invalid', 'errors.nameInvalid'],
  ['run_of_show_description_too_long', 'errors.descriptionTooLong'],
  ['run_of_show_show_not_found', 'errors.showNotFound'],
];

/** run-of-show-ops answers `{ error: code }`; the data layer rethrows Error(code), matched exactly. */
const OPS_CODES: Record<string, RunOfShowErrorKey> = {
  Forbidden: 'errors.forbidden',
  // A lapsed session: run-of-show-ops answers 401 before it can check the role.
  Unauthorized: 'errors.forbidden',
  too_many_links: 'errors.tooManyLinks',
  invalid_expiry: 'errors.invalidExpiry',
  // The org switched share links off in Settings (run-of-show-ops link_create, 403).
  share_links_disabled: 'errors.shareLinksDisabled',
  bad_request: 'errors.linkFailed',
  not_found: 'errors.linkFailed',
  write_failed: 'errors.linkFailed',
  lookup_failed: 'errors.linkFailed',
  feature_disabled: 'errors.linkFailed',
  capability_disabled: 'errors.linkFailed',
  // A2 (run-of-show-ops link_create / link_update): per-link name, columns and kind.
  invalid_kind: 'errors.shareInvalidKind',
  invalid_columns: 'errors.shareInvalidColumns',
  invalid_name: 'errors.shareInvalidName',
  // link_update on a link that was revoked or has expired (409).
  link_inactive: 'errors.shareLinkInactive',
};

function field(error: unknown, name: 'message' | 'code'): string {
  if (error === null || typeof error !== 'object') return '';
  const value = (error as Record<string, unknown>)[name];
  return typeof value === 'string' ? value : '';
}

/** Maps a Supabase/PostgREST error (plain object or Error) to a runOfShow i18n key. */
export function runOfShowErrorKey(error: unknown): RunOfShowErrorKey {
  const message = field(error, 'message');
  for (const [needle, key] of MESSAGE_MAP) {
    if (message.includes(needle)) return key;
  }
  const exact = OPS_CODES[message];
  if (exact) return exact;
  if (field(error, 'code') === '42501') return 'errors.forbidden';
  return 'errors.generic';
}
