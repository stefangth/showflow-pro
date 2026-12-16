import { useMemo } from "react";
import { Reorder, useDragControls } from "framer-motion";
import { useTranslation } from "react-i18next";
import { GripVertical, Lock, Plus, X } from "lucide-react";
import { useDerivedDraft } from "@/hooks/useDerivedDraft";
import { useBuiltinColumnLabels } from "@/hooks/useBuiltinColumnLabels";
import { useFeature } from "@/hooks/useEntitlements";
import { useLanguage } from "@/features/i18n/LanguageContext";
import type { Json } from "@/integrations/supabase/types";
import type { RunOfShowColumn } from "@/types";
import { BUILTIN_COLUMN_KEYS, type BuiltinColumnKey, type RunOfShowBuiltinColumns } from "@/lib/runOfShow/columns";
import { RUN_OF_SHOW_LIMITS } from "@/lib/runOfShow/limits";
import {
  RUN_OF_SHOW_COLUMNS_KEY,
  builtinDraft,
  builtinValue,
  defaultDepartmentColumns,
  newColumnKey,
  startingColumnsDraftError,
  startingColumnsValue,
  type BuiltinDraft,
  type BuiltinDraftMap,
} from "@/lib/runOfShow/settings";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Eyebrow } from "@/components/ui/eyebrow";
import { Input } from "@/components/ui/input";
import { Metric } from "@/components/ui/metric";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useSaveSettingWithToast } from "./useSaveSettingWithToast";

const NEW_COLUMN_WIDTH = 160;

type Visibility = "shown" | "hidden";

interface Draft {
  /** Department columns; null while the org has none set and nobody touched the list. */
  columns: RunOfShowColumn[] | null;
  builtin: BuiltinDraftMap;
}

function VisibilityControl({
  visible,
  label,
  disabled,
  onChange,
}: {
  visible: boolean;
  label: string;
  disabled: boolean;
  onChange: (visible: boolean) => void;
}) {
  const { t } = useTranslation("settingsRunOfShow");
  return (
    <SegmentedControl<Visibility>
      aria-label={label}
      value={visible ? "shown" : "hidden"}
      onChange={(v) => onChange(v === "shown")}
      disabled={disabled}
      className="shrink-0"
      options={[
        { value: "shown", label: t("columns.shown") },
        { value: "hidden", label: t("columns.hidden") },
      ]}
    />
  );
}

function BuiltinRow({
  defaultLabel,
  entry,
  readOnly,
  onChange,
}: {
  defaultLabel: string;
  entry: BuiltinDraft;
  readOnly: boolean;
  onChange: (next: Partial<BuiltinDraft>) => void;
}) {
  const { t } = useTranslation("settingsRunOfShow");
  return (
    <li
      className="flex items-center gap-2 rounded-control border border-border bg-background p-1.5"
      data-testid="starting-builtin-column"
    >
      <span className="grid h-6 w-6 shrink-0 place-items-center text-muted-foreground">
        <Lock className="h-4 w-4" aria-hidden="true" />
      </span>
      <Input
        aria-label={t("columns.builtinNameLabel", { name: defaultLabel })}
        placeholder={defaultLabel}
        value={entry.label}
        maxLength={RUN_OF_SHOW_LIMITS.columnLabelChars}
        disabled={readOnly}
        onChange={(e) => onChange({ label: e.target.value })}
        className="h-8 min-w-0 flex-1"
      />
      <VisibilityControl
        visible={entry.visible}
        label={t("columns.builtinVisibilityLabel", { name: defaultLabel })}
        disabled={readOnly}
        onChange={(visible) => onChange({ visible })}
      />
      {/* Keeps the inputs aligned with the department rows, which end in a remove button. */}
      <span className="h-9 w-9 shrink-0" aria-hidden="true" />
    </li>
  );
}

function ColumnRow({
  column,
  n,
  count,
  readOnly,
  onLabel,
  onVisible,
  onRemove,
  onMove,
}: {
  column: RunOfShowColumn;
  n: number;
  count: number;
  readOnly: boolean;
  onLabel: (label: string) => void;
  onVisible: (visible: boolean) => void;
  onRemove: () => void;
  onMove: (dir: -1 | 1) => void;
}) {
  const { t } = useTranslation("settingsRunOfShow");
  const controls = useDragControls();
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
      <VisibilityControl
        visible={column.visible}
        label={t("columns.visibilityLabel", { n })}
        disabled={readOnly}
        onChange={onVisible}
      />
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
 * The columns a new sheet starts with (`run_of_show_columns`): names and shown or hidden of the
 * built-in columns, then the department columns. Column order and widths are set on the sheet.
 * Until the org saves a department list, the card shows the standard columns in the current
 * language, which is what ensure_run_of_show_sheet creates when none is stored; saving only a
 * built-in change leaves the `columns` key out so that stays true. A stored legacy array loads
 * as is and becomes the object shape on the next save.
 */
export function StartingColumnsCard({
  stored,
  builtin,
  readOnly,
}: {
  stored: RunOfShowColumn[] | null;
  /** The stored built-in settings. */
  builtin: RunOfShowBuiltinColumns;
  readOnly: boolean;
}) {
  const { t } = useTranslation("settingsRunOfShow");
  const { lang } = useLanguage();
  const labels = useBuiltinColumnLabels();
  // The Artists column only exists on sheets when the booking flow is on (as in the grid).
  const showArtists = useFeature("booking_flow");
  const storedBuiltin = builtin;

  const server = useMemo<Draft>(
    () => ({ columns: stored, builtin: builtinDraft(storedBuiltin) }),
    [stored, storedBuiltin],
  );
  const [draft, setDraft] = useDerivedDraft<Draft>(server, server);
  const { save, isPending } = useSaveSettingWithToast();

  const defaults = useMemo(() => defaultDepartmentColumns(lang === "de" ? "de" : "en"), [lang]);
  const columns = draft.columns ?? defaults;
  const error = startingColumnsDraftError(draft.columns, draft.builtin);
  const atLimit = columns.length >= RUN_OF_SHOW_LIMITS.columns;
  const keys = columns.map((c) => c.key);
  const builtinKeys = BUILTIN_COLUMN_KEYS.filter((key) => key !== "artists" || showArtists);

  const setColumns = (fn: (list: RunOfShowColumn[]) => RunOfShowColumn[]) =>
    setDraft((d) => ({ ...d, columns: fn(d.columns ?? defaults) }));
  const patchBuiltin = (key: BuiltinColumnKey, next: Partial<BuiltinDraft>) =>
    setDraft((d) => ({ ...d, builtin: { ...d.builtin, [key]: { ...d.builtin[key], ...next } } }));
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
  const onSave = () =>
    save(
      RUN_OF_SHOW_COLUMNS_KEY,
      startingColumnsValue(draft.columns, builtinValue(draft.builtin)) as unknown as Json,
      t("columns.saved"),
    );

  return (
    <Card>
      <CardHeader>
        <CardTitle className="font-display">{t("columns.title")}</CardTitle>
        <CardDescription>{t("columns.description")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <section className="space-y-1.5">
          <Eyebrow>{t("columns.builtinGroup")}</Eyebrow>
          <ul className="m-0 list-none space-y-1.5 p-0">
            {builtinKeys.map((key) => (
              <BuiltinRow
                key={key}
                defaultLabel={labels[key]}
                entry={draft.builtin[key]}
                readOnly={readOnly}
                onChange={(next) => patchBuiltin(key, next)}
              />
            ))}
          </ul>
        </section>
        <section className="space-y-1.5">
          <Eyebrow>{t("columns.departmentGroup")}</Eyebrow>
          {draft.columns === null && (
            <p className="m-0 text-control text-muted-foreground">{t("columns.notSet")}</p>
          )}
          {columns.length === 0 ? (
            <p className="m-0 text-control text-muted-foreground">{t("columns.empty")}</p>
          ) : (
            <Reorder.Group
              as="ol"
              axis="y"
              values={keys}
              onReorder={reorder}
              className="m-0 list-none space-y-1.5 p-0"
            >
              {columns.map((c, i) => (
                <ColumnRow
                  key={c.key}
                  column={c}
                  n={i + 1}
                  count={columns.length}
                  readOnly={readOnly}
                  onLabel={(label) => patch(c.key, { label })}
                  onVisible={(visible) => patch(c.key, { visible })}
                  onRemove={() => setColumns((list) => list.filter((x) => x.key !== c.key))}
                  onMove={(dir) => move(i, dir)}
                />
              ))}
            </Reorder.Group>
          )}
        </section>
        {error && (
          <p role="alert" className="m-0 text-control text-destructive">
            {t(`columns.errors.${error}`)}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" variant="secondary" onClick={add} disabled={readOnly || atLimit}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            {t("columns.add")}
          </Button>
          <p className="m-0 min-w-0 flex-1 text-control text-muted-foreground">
            <span data-testid="starting-columns-count">
              <Metric size="body">
                {t("columns.countLabel", { count: columns.length, max: RUN_OF_SHOW_LIMITS.columns })}
              </Metric>
            </span>{" "}
            {t("columns.builtinHint")}
          </p>
          <Button type="button" onClick={onSave} disabled={readOnly || isPending || error !== null}>
            {t("columns.save")}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
