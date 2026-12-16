import { useMemo } from "react";
import { Reorder, useDragControls } from "framer-motion";
import { useTranslation } from "react-i18next";
import { GripVertical, Plus, X } from "lucide-react";
import { useDerivedDraft } from "@/hooks/useDerivedDraft";
import { useLanguage } from "@/features/i18n/LanguageContext";
import type { Json } from "@/integrations/supabase/types";
import type { RunOfShowColumn } from "@/types";
import { RUN_OF_SHOW_LIMITS } from "@/lib/runOfShow/limits";
import {
  RUN_OF_SHOW_COLUMNS_KEY,
  builtInColumns,
  columnsDraftError,
  newColumnKey,
} from "@/lib/runOfShow/settings";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Metric } from "@/components/ui/metric";
import { useSaveSettingWithToast } from "./useSaveSettingWithToast";

const NEW_COLUMN_WIDTH = 160;

function ColumnRow({
  column,
  n,
  count,
  readOnly,
  onLabel,
  onToggle,
  onRemove,
  onMove,
}: {
  column: RunOfShowColumn;
  n: number;
  count: number;
  readOnly: boolean;
  onLabel: (label: string) => void;
  onToggle: () => void;
  onRemove: () => void;
  onMove: (dir: -1 | 1) => void;
}) {
  const { t } = useTranslation("settingsRunOfShow");
  const controls = useDragControls();
  const state = column.visible ? t("columns.shown") : t("columns.hidden");
  return (
    <Reorder.Item
      as="li"
      value={column.key}
      dragListener={false}
      dragControls={controls}
      className="flex items-center gap-2 rounded-control border border-border bg-background p-1.5"
      data-testid="starting-column"
    >
      <button
        type="button"
        aria-label={t("columns.dragLabel", { n })}
        disabled={readOnly}
        onPointerDown={(e) => !readOnly && controls.start(e)}
        onKeyDown={(e) => {
          if (readOnly) return;
          if (e.key === "ArrowUp" && n > 1) {
            e.preventDefault();
            onMove(-1);
          } else if (e.key === "ArrowDown" && n < count) {
            e.preventDefault();
            onMove(1);
          }
        }}
        className="cursor-grab touch-none rounded-field p-1 text-muted-foreground hover:bg-hover-tint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed"
      >
        <GripVertical className="h-4 w-4" aria-hidden="true" />
      </button>
      <Input
        aria-label={t("columns.nameLabel", { n })}
        value={column.label}
        maxLength={RUN_OF_SHOW_LIMITS.columnLabelChars}
        disabled={readOnly}
        onChange={(e) => onLabel(e.target.value)}
        className="h-8 min-w-0 flex-1"
      />
      <Button
        type="button"
        variant="secondary"
        size="sm"
        aria-pressed={column.visible}
        aria-label={t("columns.visibilityLabel", { n, state })}
        disabled={readOnly}
        onClick={onToggle}
        className="w-28 shrink-0"
      >
        {state}
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label={t("columns.remove", { n })}
        disabled={readOnly}
        onClick={onRemove}
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </Button>
    </Reorder.Item>
  );
}

/**
 * The department columns a new sheet starts with (`run_of_show_columns`). Until the org saves
 * a list, the card shows the standard columns in the current language, which is exactly what
 * ensure_run_of_show_sheet creates when no setting is stored.
 */
export function StartingColumnsCard({
  stored,
  readOnly,
}: {
  stored: RunOfShowColumn[] | null;
  readOnly: boolean;
}) {
  const { t } = useTranslation("settingsRunOfShow");
  const { lang } = useLanguage();
  const server = useMemo(() => stored ?? builtInColumns(lang === "de" ? "de" : "en"), [stored, lang]);
  const [columns, setColumns, edited] = useDerivedDraft<RunOfShowColumn[]>(server, server);
  const { save, isPending } = useSaveSettingWithToast();

  const error = columnsDraftError(columns);
  const atLimit = columns.length >= RUN_OF_SHOW_LIMITS.columns;
  const keys = columns.map((c) => c.key);

  const patch = (key: string, next: Partial<RunOfShowColumn>) =>
    setColumns((list) => list.map((c) => (c.key === key ? { ...c, ...next } : c)));
  const move = (index: number, dir: -1 | 1) =>
    setColumns((list) => {
      const target = index + dir;
      if (target < 0 || target >= list.length) return list;
      const next = [...list];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  const reorder = (order: string[]) =>
    setColumns((list) => {
      const byKey = new Map(list.map((c) => [c.key, c]));
      return order.map((k) => byKey.get(k)).filter((c): c is RunOfShowColumn => !!c);
    });
  const add = () =>
    setColumns((list) =>
      list.length >= RUN_OF_SHOW_LIMITS.columns
        ? list
        : [
            ...list,
            {
              key: newColumnKey(list.map((c) => c.key)),
              label: t("columns.newColumn"),
              width: NEW_COLUMN_WIDTH,
              visible: true,
            },
          ],
    );

  return (
    <Card>
      <CardHeader>
        <div className="flex items-start justify-between gap-3">
          <CardTitle className="font-display">{t("columns.title")}</CardTitle>
          <span className="shrink-0 text-control text-muted-foreground" data-testid="starting-columns-count">
            <Metric size="body">
              {t("columns.countLabel", { count: columns.length, max: RUN_OF_SHOW_LIMITS.columns })}
            </Metric>
          </span>
        </div>
        <CardDescription>{t("columns.description")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {stored === null && !edited && (
          <p className="m-0 text-control text-muted-foreground">{t("columns.notSet")}</p>
        )}
        {columns.length === 0 ? (
          <p className="m-0 text-control text-muted-foreground">{t("columns.empty")}</p>
        ) : (
          <Reorder.Group as="ol" axis="y" values={keys} onReorder={reorder} className="m-0 list-none space-y-1.5 p-0">
            {columns.map((c, i) => (
              <ColumnRow
                key={c.key}
                column={c}
                n={i + 1}
                count={columns.length}
                readOnly={readOnly}
                onLabel={(label) => patch(c.key, { label })}
                onToggle={() => patch(c.key, { visible: !c.visible })}
                onRemove={() => setColumns((list) => list.filter((x) => x.key !== c.key))}
                onMove={(dir) => move(i, dir)}
              />
            ))}
          </Reorder.Group>
        )}
        {error && (
          <p role="alert" className="m-0 text-control text-destructive">
            {t(`columns.errors.${error}`)}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="secondary" onClick={add} disabled={readOnly || atLimit}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            {t("columns.add")}
          </Button>
          <Button
            type="button"
            onClick={() => save(RUN_OF_SHOW_COLUMNS_KEY, columns as unknown as Json, t("columns.saved"))}
            disabled={readOnly || isPending || error !== null}
          >
            {t("columns.save")}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
