import { Clock, Hourglass, Lock, MapPin, Pencil, Plus, Ticket } from "lucide-react";
import { useTranslation } from "react-i18next";
import type * as React from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { Metric } from "@/components/ui/metric";
import { MARK, WithMetric } from "@/components/runOfShow/live/WithMetric";
import type { ActivityItem, UpNextItem } from "@/lib/bookingCockpit";
import { formatDuration } from "@/lib/runOfShow/timing";
import type { ShowDateFormFocus } from "@/components/shows/ShowDateFormDialog";
import { formatClockIn } from "@/lib/dates";
import { formatDayMonthIn } from "@/lib/dateLabels";

export interface CockpitRailProps {
  times: string | null; // "14:00 / 19:30"
  /** "London time", only when the viewer's zone differs from the venue zone. */
  venueZoneLabel?: string;
  /** The times in the viewer's zone; `text` carries MARK where `times` goes. */
  yourTime?: { times: string; text: string };
  /** Zone for the activity stamps (the viewer's). Defaults to Europe/Berlin. */
  stampZone?: string;
  venue: string | null;
  city: string | null;
  source: "airtable" | "manual";
  /** The date's planned length in minutes (show_dates.duration_minutes), or null. */
  plannedMinutes?: number | null;
  /** Set for people who may edit the schedule: each Date line opens Edit schedule, and an
   *  empty start or length becomes an Add action focused on that field. A synced date's
   *  times and venue stay locked (Airtable owns them); its length is still editable. */
  onEditSchedule?: (focus?: ShowDateFormFocus) => void;
  /** Free-text date notes, shown read-only to every role (artists have no other
   *  way to see them — there is no Setup tab / edit dialog for them). */
  notes?: string | null;
  castChips: Array<{ label: string; kind: "inherited" | "override" }>;
  skillChips: string[];
  /** How many artists can actually be asked for this date, or `null` when the viewer
   *  cannot resolve that (an artist cannot read the org roster, and the derivation fails
   *  closed while it loads or errors). Only ever used to qualify the no-restrictions line:
   *  "no restrictions" is about skills and casts, and on its own it reads as "you have
   *  people to ask" on a date where nobody is eligible. `null` keeps the line silent about
   *  a count rather than claiming a false zero. */
  eligibleCount?: number | null;
  /** Read-only org custom fields (Airtable-synced or manually configured)
   *  for this show_date, already formatted for display. Omitted/empty hides
   *  the section entirely. */
  customFields?: Array<{ key: string; label: string; value: string }>;
  /** Lower-priority engine signals (digest-send, auto-escalate). The time-
   *  critical offers-expiry lives in the header status line, not here. */
  upNext?: UpNextItem[];
  activity: ActivityItem[]; // pre-derived (buildActivity); rail formats iso
  chatUnread: number;
  chatPreview: string | null;
  /** Jump to the Chat tab. When there is no live preview yet, the teaser is a
   *  neutral affordance rather than a (possibly false) "No messages yet". */
  onOpenChat?: () => void;
  /** Set for people who may change who can be asked: the eligibility chips (or the
   *  no-restrictions line) become the trigger of a pop-out holding `content`. The sheet
   *  owns the open state so other entry points ("Set up next cast", the overflow menu)
   *  can open the same pop-out. Omitted: the section is read-only. */
  eligibilityPopover?: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    content: React.ReactNode;
  };
}

// Activity is a personal moment: stamps are bucketed and formatted in the viewer's zone
// (passed in as `stampZone`), so "11:04" is the time on the reader's own clock.
const dayKey = (d: Date, zone: string): string =>
  new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
const clock = (d: Date, zone: string): string => formatClockIn(zone, d);
const dayMonth = (d: Date, zone: string): string => formatDayMonthIn(zone, d, true);

/** ISO timestamp -> compact stamp for the activity column: a clock time ("11:04") when
 *  the entry falls on the same day as the newest one, else a date ("09 Mar"), both in
 *  `zone`. Failures fall back to the raw string. */
function shortStamp(iso: string, zone: string, newestIso?: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  if (newestIso) {
    const newest = new Date(newestIso);
    if (!Number.isNaN(newest.getTime()) && dayKey(d, zone) === dayKey(newest, zone)) {
      return clock(d, zone);
    }
  }
  return dayMonth(d, zone);
}

/** Swap straight quotes for typographic ones so chat previews read like the
 *  designed reference ("..." -> "..."). Purely presentational. */
function smartQuotes(text: string): string {
  return text
    .replace(/(^|[\s([{<])"/g, "$1“")
    .replace(/"/g, "”")
    .replace(/(^|[\s([{<])'/g, "$1‘")
    .replace(/'/g, "’");
}

const Divider = () => <div className="h-px bg-[var(--line)]" />;

const SectionLabel = ({ children }: { children: React.ReactNode }) => (
  // eslint-disable-next-line no-restricted-syntax -- reusable section-label wrapper, primitive adoption deferred
  <p className="text-eyebrow font-semibold uppercase leading-[14px] tracking-[1.6px] text-muted-foreground">{children}</p>
);

/** The cockpit's left rail: date facts, eligibility chips, a derived activity
 *  feed, and a chat teaser, separated by hairline dividers. Purely presentational. */
const UP_NEXT_DOT: Record<UpNextItem["tone"], string> = {
  violet: "bg-accent-500",
  amber: "bg-[var(--amber-600)]",
  neutral: "bg-[var(--text-faint)]",
};

/** A Date line that opens Edit schedule; the pencil shows on hover and focus. The value
 *  stays the button's text, and `label` follows it for screen readers. */
function EditLine({ onClick, label, children }: { onClick: () => void; label: string; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group -mx-1 flex w-[calc(100%+0.5rem)] items-center gap-2 rounded-chip px-1 text-left text-muted-foreground transition-colors hover:bg-hover-tint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {children}
      <span className="sr-only">{label}</span>
      <Pencil aria-hidden className="ml-auto h-3 w-3 shrink-0 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100" />
    </button>
  );
}

/** An empty Date line for an editor: says what to add and opens the dialog on that field. */
function AddLine({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="-mx-1 flex items-center gap-2 rounded-chip px-1 text-left font-medium text-accent-600 transition-colors hover:bg-hover-tint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <Plus aria-hidden className="h-3.5 w-3.5 shrink-0" />
      {children}
    </button>
  );
}

export function CockpitRail({
  times, venueZoneLabel, yourTime, stampZone = "Europe/Berlin", venue, city, source, plannedMinutes = null, onEditSchedule,
  notes, castChips, skillChips, eligibleCount = null,
  customFields = [], upNext = [], activity,
  chatUnread, chatPreview, onOpenChat, eligibilityPopover,
}: CockpitRailProps) {
  const { t } = useTranslation("showsDetail");
  const synced = source === "airtable";
  // Narrowed for the closures below: the lines are buttons only when this is set.
  const editable = onEditSchedule !== undefined;
  return (
    <aside className="w-full shrink-0 space-y-4 border-b border-[var(--line)] bg-[var(--surface-2)] p-[18px] lg:w-72 lg:border-b-0 lg:border-r">
      {/* Date facts */}
      <div className="space-y-2">
        <SectionLabel>{t("cockpitRail.date")}</SectionLabel>
        <div className="space-y-[7px] text-control text-muted-foreground">
          {times && (() => {
            const line = (
              <>
                {synced ? <Lock aria-hidden className="h-3.5 w-3.5 shrink-0" /> : <Clock aria-hidden className="h-3.5 w-3.5 shrink-0" />}
                <Metric className="text-xs">{times}</Metric>
                {venueZoneLabel && <span>{venueZoneLabel}</span>}
              </>
            );
            return editable && !synced ? (
              <EditLine onClick={() => onEditSchedule("session1")} label={t("cockpitRail.editSchedule")}>{line}</EditLine>
            ) : (
              <p className="flex items-center gap-2">{line}</p>
            );
          })()}
          {!times && editable && !synced && (
            <AddLine onClick={() => onEditSchedule("session1")}>{t("cockpitRail.addStart")}</AddLine>
          )}
          {times && yourTime && (
            <p className="pl-[22px] text-xs text-foreground">
              <WithMetric text={yourTime.text} value={yourTime.times} className="text-xs" />
            </p>
          )}
          {plannedMinutes !== null && (() => {
            const line = (
              <>
                <Hourglass aria-hidden className="h-3.5 w-3.5 shrink-0" />
                <span>
                  <WithMetric text={t("cockpitRail.plannedLength", { duration: MARK })} value={formatDuration(plannedMinutes * 60)} className="text-xs" />
                </span>
              </>
            );
            return editable ? (
              <EditLine onClick={() => onEditSchedule("plannedLength")} label={t("cockpitRail.editSchedule")}>{line}</EditLine>
            ) : (
              <p className="flex items-center gap-2">{line}</p>
            );
          })()}
          {plannedMinutes === null && editable && (
            <AddLine onClick={() => onEditSchedule("plannedLength")}>{t("cockpitRail.addLength")}</AddLine>
          )}
          {(venue || city) && (() => {
            const line = (
              <>
                {synced ? <Lock aria-hidden className="h-3.5 w-3.5 shrink-0" /> : <MapPin aria-hidden className="h-3.5 w-3.5 shrink-0" />}
                <span className="min-w-0 truncate">{[venue, city].filter(Boolean).join(", ")}</span>
              </>
            );
            return editable && !synced ? (
              <EditLine onClick={() => onEditSchedule()} label={t("cockpitRail.editSchedule")}>{line}</EditLine>
            ) : (
              <p className="flex items-center gap-2">{line}</p>
            );
          })()}
          <p className="flex items-center gap-2">
            <Ticket aria-hidden className="h-3.5 w-3.5 shrink-0" />
            {synced ? t("cockpitRail.airtableLocked") : t("cockpitRail.manualEntry")}
          </p>
          {notes && <p className="pt-0.5 text-xs italic text-muted-foreground">{notes}</p>}
        </div>
      </div>

      <Divider />

      {customFields.length > 0 && (
        <>
          <div className="space-y-2">
            <SectionLabel>{t("cockpitRail.details")}</SectionLabel>
            <dl className="space-y-1.5 text-xs">
              {customFields.map((f) => (
                <div key={f.key} className="flex items-baseline justify-between gap-2">
                  <dt className="text-muted-foreground">{f.label}</dt>
                  <dd className="text-right font-medium text-foreground">{f.value}</dd>
                </div>
              ))}
            </dl>
          </div>
          <Divider />
        </>
      )}

      {/* Eligibility */}
      <div className="space-y-2">
        <SectionLabel>{t("cockpitRail.eligibility")}</SectionLabel>
        {(() => {
          const body = castChips.length === 0 && skillChips.length === 0 ? (
          // Spans, not p/div: this can sit inside the pop-out button below.
          <span className="block text-xs text-muted-foreground">
            {eligibleCount === null
              ? t("cockpitRail.noRestrictions")
              : eligibleCount === 0
                ? t("cockpitRail.noRestrictionsEmpty")
                : t("cockpitRail.noRestrictionsCount", { count: eligibleCount })}
          </span>
          ) : (
          <span className="flex flex-wrap gap-[5px]">
            {castChips.map((c) =>
              c.kind === "inherited" ? (
                <span
                  key={`inherited-${c.label}`}
                  className="rounded-chip border-[0.5px] border-[var(--line-strong)] px-[7px] py-[3px] text-xs text-muted-foreground"
                >
                  {c.label} <span className="opacity-60">{t("cockpitRail.inherited")}</span>
                </span>
              ) : (
                <span
                  key={`override-${c.label}`}
                  className="rounded-chip bg-[var(--surface-3)] px-[7px] py-[3px] text-xs font-medium text-foreground"
                >
                  {c.label}
                </span>
              ),
            )}
            {skillChips.map((s) => (
              <span
                key={s}
                className="rounded-chip bg-accent-tint px-[7px] py-[3px] text-xs font-medium text-accent-text"
              >
                {s}
              </span>
            ))}
          </span>
          );
          if (!eligibilityPopover) return body;
          return (
            <Popover open={eligibilityPopover.open} onOpenChange={eligibilityPopover.onOpenChange}>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  data-eligibility-trigger=""
                  className="group flex w-full items-start gap-2 rounded-control px-1.5 py-1 text-left hover:bg-hover-tint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {/* No aria-label: screen readers read the chips, then the action. */}
                  <span className="min-w-0 flex-1">{body}</span>
                  <span className="sr-only">{t("cockpitRail.changeEligibility")}</span>
                  <Pencil aria-hidden className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100" />
                </button>
              </PopoverTrigger>
              <PopoverContent
                align="start"
                side="right"
                className="w-80"
                // The overflow menu hands focus back to its own button as it closes, which
                // would dismiss a pop-out it just opened. Outside clicks, Escape and Done
                // still close it.
                onFocusOutside={(e) => e.preventDefault()}
              >
                {eligibilityPopover.content}
              </PopoverContent>
            </Popover>
          );
        })()}
      </div>

      {upNext.length > 0 && (
        <>
          <Divider />
          <div className="space-y-2">
            <SectionLabel>{t("cockpitRail.upNext")}</SectionLabel>
            <div className="flex flex-col items-start gap-1.5">
              {upNext.map((it, i) => (
                <span
                  key={`${it.tone}-${i}`}
                  className="inline-flex items-center gap-2 rounded-pill border-[0.5px] border-[var(--line-strong)] bg-[var(--surface)] px-2.5 py-1 text-xs text-muted-foreground"
                >
                  <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", UP_NEXT_DOT[it.tone])} />
                  {it.text}
                </span>
              ))}
            </div>
          </div>
        </>
      )}

      {activity.length > 0 && (
        <>
          <Divider />
          <div className="space-y-2.5">
            <SectionLabel>{t("cockpitRail.activity")}</SectionLabel>
            <ul data-testid="cockpit-activity" className="space-y-[11px]">
              {activity.map((a, i) => (
                <li key={`${a.iso}-${i}`} className="grid grid-cols-[46px_1fr] gap-2">
                  <Metric className="text-eyebrow font-medium leading-4 text-[var(--text-faint)]">{shortStamp(a.iso, stampZone, activity[0]?.iso)}</Metric>
                  <span className="text-xs leading-4 text-muted-foreground">{a.text}</span>
                </li>
              ))}
            </ul>
          </div>
        </>
      )}

      <Divider />

      {/* Chat teaser */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <SectionLabel>{t("cockpitRail.chat")}</SectionLabel>
          {chatUnread > 0 && (
            <span
              data-testid="chat-unread"
              className="rounded-chip bg-accent-500 px-1.5 py-px text-eyebrow tabular-nums font-semibold leading-[15px] text-white"
            >
              {chatUnread}
            </span>
          )}
        </div>
        {chatPreview ? (
          <p className="text-xs leading-[17px] text-muted-foreground">{smartQuotes(chatPreview)}</p>
        ) : onOpenChat ? (
          <button
            type="button"
            onClick={onOpenChat}
            className="text-left text-control font-medium text-accent-text hover:underline"
          >
            {t("cockpitRail.openChat")}
          </button>
        ) : (
          <p className="text-xs leading-[17px] text-muted-foreground">{t("cockpitRail.messageCast")}</p>
        )}
      </div>
    </aside>
  );
}
