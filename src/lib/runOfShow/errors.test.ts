import { describe, expect, it } from 'vitest';
import { runOfShowErrorKey } from './errors';

describe('runOfShowErrorKey', () => {
  it.each([
    ['run_of_show_row_limit', 'errors.rowLimit'],
    ['run_of_show_forbidden', 'errors.forbidden'],
    ['run_of_show_bad_columns', 'errors.badColumns'],
    ['run_of_show_unknown_column', 'errors.unknownColumn'],
    ['run_of_show_duration_not_item', 'errors.duration'],
    ['run_of_show_duration_required', 'errors.duration'],
    ['run_of_show_reorder_mismatch', 'errors.stale'],
    ['run_of_show_timed_not_item', 'errors.stale'],
    ['run_of_show_row_not_on_sheet', 'errors.stale'],
    ['sample_read_only', 'errors.sampleReadOnly'],
    ['run_of_show_copy_target_not_empty', 'errors.copyNotEmpty'],
    ['run_of_show_not_empty', 'errors.dateHasRows'],
    ['run_of_show_copy_source_not_found', 'errors.copySourceGone'],
    ['run_of_show_copy_same_sheet', 'errors.copySourceGone'],
    ['run_of_show_copy_source_empty', 'errors.copySourceGone'],
    [
      'new row for relation "run_of_show_rows" violates check constraint "run_of_show_rows_title_length"',
      'errors.titleTooLong',
    ],
    [
      'new row for relation "run_of_show_rows" violates check constraint "run_of_show_rows_cells_size"',
      'errors.cellsTooLarge',
    ],
    [
      'new row for relation "run_of_show_sheets" violates check constraint "run_of_show_sheets_columns_limit"',
      'errors.columnLimit',
    ],
    [
      'new row for relation "run_of_show_sheets" violates check constraint "run_of_show_sheets_one_visible"',
      'errors.lastVisible',
    ],
    [
      'new row for relation "run_of_show_sheets" violates check constraint "run_of_show_sheets_builtin_shape"',
      'errors.badColumns',
    ],
    [
      'new row for relation "run_of_show_sheets" violates check constraint "run_of_show_sheets_column_order_shape"',
      'errors.badColumns',
    ],
  ])('maps message %j to %s', (message, key) => {
    expect(runOfShowErrorKey({ message, code: 'P0001' })).toBe(key);
    expect(runOfShowErrorKey(new Error(message))).toBe(key);
  });

  it.each([
    ['too_many_links', 'errors.tooManyLinks'],
    ['invalid_expiry', 'errors.invalidExpiry'],
    ['share_links_disabled', 'errors.shareLinksDisabled'],
    ['Forbidden', 'errors.forbidden'],
    ['Unauthorized', 'errors.forbidden'],
    ['bad_request', 'errors.linkFailed'],
    ['not_found', 'errors.linkFailed'],
    ['write_failed', 'errors.linkFailed'],
    ['lookup_failed', 'errors.linkFailed'],
    ['feature_disabled', 'errors.linkFailed'],
    ['capability_disabled', 'errors.linkFailed'],
    ['invalid_kind', 'errors.shareInvalidKind'],
    ['invalid_columns', 'errors.shareInvalidColumns'],
    ['invalid_name', 'errors.shareInvalidName'],
    ['link_inactive', 'errors.shareLinkInactive'],
  ])('maps ops code %s to %s', (code, key) => {
    expect(runOfShowErrorKey(new Error(code))).toBe(key);
  });

  it.each([
    ['run_of_show_version_is_current', 'errors.versionIsCurrent'],
    ['run_of_show_live', 'errors.versionLive'],
    ['run_of_show_clear_while_live', 'errors.clearWhileLive'],
    ['run_of_show_version_label', 'errors.versionLabel'],
    ['run_of_show_version_limit', 'errors.versionLimit'],
    ['run_of_show_version_not_found', 'errors.versionGone'],
  ])('maps history code %s to %s', (code, key) => {
    expect(runOfShowErrorKey({ message: code, code: 'P0001' })).toBe(key);
  });

  it.each([
    ['run_of_show_template_name_taken', 'errors.templateNameTaken'],
    ['duplicate key value violates unique constraint "run_of_show_templates_org_name_key"', 'errors.templateNameTaken'],
    ['duplicate key value violates unique constraint "run_of_show_segments_org_name_key"', 'errors.segmentNameTaken'],
    ['run_of_show_segment_name_taken', 'errors.segmentNameTaken'],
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
  ])('maps library code %s to %s', (code, key) => {
    expect(runOfShowErrorKey({ message: code, code: 'P0001' })).toBe(key);
  });

  it('matches the name_taken message before its 23505 errcode', () => {
    expect(runOfShowErrorKey({ message: 'run_of_show_template_name_taken', code: '23505' })).toBe(
      'errors.templateNameTaken',
    );
    expect(runOfShowErrorKey({ message: 'run_of_show_segment_name_taken', code: '23505' })).toBe(
      'errors.segmentNameTaken',
    );
  });

  it('one-visible constraint maps to errors.lastVisible', () => {
    expect(
      runOfShowErrorKey({
        message: 'new row for relation "run_of_show_sheets" violates check constraint "run_of_show_sheets_one_visible"',
        code: '23514',
      }),
    ).toBe('errors.lastVisible');
  });

  it('maps errcode 42501 to forbidden even with an unrelated message', () => {
    expect(runOfShowErrorKey({ message: 'permission denied', code: '42501' })).toBe('errors.forbidden');
  });

  it.each([null, undefined, 'boom', 42, {}, new Error('network down'), { message: 'x', code: '23505' }])(
    'falls back to generic for %j',
    (error) => {
      expect(runOfShowErrorKey(error)).toBe('errors.generic');
    },
  );
});
