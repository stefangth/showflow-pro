import { useTranslation } from "react-i18next";
import { Eyebrow } from "@/components/ui/eyebrow";
import { Term } from "@/components/help/Term";
import type { WaitingDate } from "@/lib/autopilot/today";
import { DateRail } from "./DateRail";

interface WaitingDateCardProps {
  item: WaitingDate;
  onOpenDate: (item: WaitingDate) => void;
}

/**
 * The calm "Waiting on answers" card: a date that is covered only because a
 * later step's asks are out (typically right after "Open it up to <cast>").
 * Accent tone and a lower shadow than the at-risk card, no action buttons,
 * one link to the date. It is not one of the things that need a human.
 * Spec: docs/superpowers/specs/2026-12-04-today-at-risk-aligned-design.md
 */
export function WaitingDateCard({ item, onOpenDate }: WaitingDateCardProps) {
  const { t } = useTranslation("today");
  const body = [
    t("waiting.asks", { count: item.asksOut }),
    t("waiting.parts", { count: item.partsOpen }),
    t("waiting.nothingToDo", { count: item.asksOut }),
  ].join(" ");

  return (
    <div
      data-testid="waiting-date-card"
      className="flex items-stretch overflow-hidden rounded-card border border-border bg-card shadow-elev2"
    >
      <DateRail dateKey={item.date} daysOut={item.daysOut} tone="accent" />
      <div className="min-w-0 flex-1 p-5">
        <Eyebrow tone="accent" className="mb-1">
          <Term term="waitingOnAnswers">{t("waiting.badge")}</Term>
        </Eyebrow>
        <p className="m-0 text-title-sm font-semibold tracking-[-0.2px]">
          {item.title} · {item.where}
        </p>
        <p className="m-0 mt-2 text-sm leading-[21px]">{body}</p>
        <button
          type="button"
          onClick={() => onOpenDate(item)}
          className="mt-3 border-0 bg-transparent p-0 text-control font-medium text-accent-text"
        >
          {t("atRisk.openDate")}
        </button>
      </div>
    </div>
  );
}
