import { useMemo } from 'react';
import { useEditorConfig } from './EditorContext';
import { disambiguateLabels } from './columnRegistries';
import type { ColumnTemplate } from './types';

interface ColumnHeader {
  columnId: string;
  headerLabel: string;
}

/**
 * Returns display metadata for each visible column's table header.
 * Falls back to the raw table.column id when two columns share the same label,
 * consistent with the ColumnLayoutEditor chip disambiguation.
 */
export function useColumnHeaders(orderedColumns: ColumnTemplate[]): ColumnHeader[] {
  const { isEditorMode, getColumnLabel } = useEditorConfig();
  return useMemo(() => {
    const visible = orderedColumns.filter(c => c.visible);
    return disambiguateLabels(visible, getColumnLabel).map(({ columnId, label }) => ({
      columnId,
      headerLabel: isEditorMode ? columnId : label,
    }));
  }, [orderedColumns, getColumnLabel, isEditorMode]);
}

/**
 * The person-facing label of each visible column, by id. Unlike `useColumnHeaders` it never
 * switches to raw ids in editor mode, so the Columns menu stays readable for a super-admin.
 */
export function useColumnLabels(orderedColumns: ColumnTemplate[]): Map<string, string> {
  const { getColumnLabel } = useEditorConfig();
  return useMemo(
    () =>
      new Map(
        disambiguateLabels(orderedColumns.filter(c => c.visible), getColumnLabel).map(({ columnId, label }) => [
          columnId,
          label,
        ]),
      ),
    [orderedColumns, getColumnLabel],
  );
}
