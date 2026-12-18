import { useTranslation } from "react-i18next";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Metric } from "@/components/ui/metric";
import { cn } from "@/lib/utils";
import {
  CLOCK_STYLES, DATE_ORDERS, DEFAULT_FORMAT, formatClock, intlLocale, numericDate,
  type ClockStyle, type DateOrder, type DisplayFormat,
} from "@/lib/formats";

/** The sample moment every preview shows: Wed 30 Dec 2026, 19:30. */
const SAMPLE = { y: 2026, m: 12, d: 30, time: "19:30" };
const SAMPLE_DATE = new Date(SAMPLE.y, SAMPLE.m - 1, SAMPLE.d);
/** Picker value for "follow the workspace" (stored as null on the profile). */
const WORKSPACE = "workspace";

/** A choice per picker; null follows the workspace (personal scope only). */
export interface FormatChoice {
  dateOrder: DateOrder | null;
  clock: ClockStyle | null;
}

interface Props {
  /** Workspace: both choices are set. Personal: either may be null (follow the workspace). */
  value: FormatChoice;
  onChange: (next: FormatChoice) => void;
  /** Personal scope: offer "Workspace" in each picker, showing this format. */
  workspace?: DisplayFormat;
  disabled?: boolean;
  /** Stack the two pickers (the narrow right column of an Account row). */
  stacked?: boolean;
  idPrefix: string;
}

function Option({ label, sample }: { label: string; sample: string }) {
  return (
    <span className="inline-flex items-baseline gap-2 whitespace-nowrap">
      <span>{label}</span>
      <Metric size="body" className="text-muted-foreground">{sample}</Metric>
    </span>
  );
}

/** Two small pickers, date order and clock, with a live example line under them. */
export function DateTimeFormatFields({ value, onChange, workspace, disabled, stacked, idPrefix }: Props) {
  const { t, i18n } = useTranslation("common");
  const lang = i18n.language ?? "en";
  const base = workspace ?? DEFAULT_FORMAT;
  const effective: DisplayFormat = { dateOrder: value.dateOrder ?? base.dateOrder, clock: value.clock ?? base.clock };

  const dateLabel = (o: DateOrder) =>
    ({ dmy: t("dateFormat.dayFirst"), mdy: t("dateFormat.monthFirst"), ymd: t("dateFormat.yearFirst") })[o];
  const clockLabel = (c: ClockStyle) => ({ h23: t("dateFormat.h23"), h12: t("dateFormat.h12") })[c];
  const dateSample = (o: DateOrder) => numericDate(SAMPLE.y, SAMPLE.m, SAMPLE.d, lang, { ...DEFAULT_FORMAT, dateOrder: o });
  const clockSample = (c: ClockStyle) => formatClock(SAMPLE.time, { ...DEFAULT_FORMAT, clock: c });
  const written = new Intl.DateTimeFormat(intlLocale(lang, effective), {
    weekday: "short", day: "numeric", month: "short", year: "numeric",
  }).format(SAMPLE_DATE);

  return (
    <div className="space-y-2">
      <div className={cn("grid gap-2", stacked ? "grid-cols-1" : "grid-cols-1 sm:grid-cols-2")}>
        <div className="space-y-1">
          <label htmlFor={`${idPrefix}-date-order`} className="text-xs text-muted-foreground">{t("dateFormat.dates")}</label>
          <Select
            value={value.dateOrder ?? WORKSPACE}
            disabled={disabled}
            onValueChange={(v) => onChange({ ...value, dateOrder: v === WORKSPACE ? null : (v as DateOrder) })}
          >
            <SelectTrigger id={`${idPrefix}-date-order`}><SelectValue /></SelectTrigger>
            <SelectContent>
              {workspace && (
                <SelectItem value={WORKSPACE}><Option label={t("dateFormat.workspace")} sample={dateSample(workspace.dateOrder)} /></SelectItem>
              )}
              {DATE_ORDERS.map((o) => (
                <SelectItem key={o} value={o}><Option label={dateLabel(o)} sample={dateSample(o)} /></SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <label htmlFor={`${idPrefix}-clock`} className="text-xs text-muted-foreground">{t("dateFormat.clock")}</label>
          <Select
            value={value.clock ?? WORKSPACE}
            disabled={disabled}
            onValueChange={(v) => onChange({ ...value, clock: v === WORKSPACE ? null : (v as ClockStyle) })}
          >
            <SelectTrigger id={`${idPrefix}-clock`}><SelectValue /></SelectTrigger>
            <SelectContent>
              {workspace && (
                <SelectItem value={WORKSPACE}><Option label={t("dateFormat.workspace")} sample={clockSample(workspace.clock)} /></SelectItem>
              )}
              {CLOCK_STYLES.map((c) => (
                <SelectItem key={c} value={c}><Option label={clockLabel(c)} sample={clockSample(c)} /></SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
      <p className="text-xs text-muted-foreground" data-testid={`${idPrefix}-format-example`}>
        {t("dateFormat.example")}:{" "}
        <Metric size="body" className="text-foreground">{`${written} · ${formatClock(SAMPLE.time, effective)}`}</Metric>
      </p>
    </div>
  );
}
