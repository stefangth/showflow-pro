/** Limits enforced in the database, mirrored in the UI so people see why an edit is refused. */
export const RUN_OF_SHOW_LIMITS = {
  rows: 300,
  columns: 12,
  titleChars: 200,
  cellChars: 2000,
  columnLabelChars: 100,
  maxDurationSeconds: 86400,
  /** Length given to a new item row and to a row switched to an item. */
  defaultItemSeconds: 300,
} as const;
