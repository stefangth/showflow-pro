import { useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Metric } from "@/components/ui/metric";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusPill } from "@/components/ui/status-pill";
import type { RunOfShowSegment } from "@/data/runOfShow";
import { useAuth } from "@/features/auth/AuthContext";
import {
  useInsertRunOfShowSegment,
  useRunOfShowSegments,
} from "@/hooks/useRunOfShow";
import { RUN_OF_SHOW_LIMITS } from "@/lib/runOfShow/limits";
import { formatDuration } from "@/lib/runOfShow/timing";
import { cn } from "@/lib/utils";
import { matchesSegment } from "./segments";

/** The row whose menu opened the panel: segments go in below it. */
export type LibraryAnchor = { rowId: string; title: string; n: number };

type Props = {
  /** Open while an anchor is set. */
  anchor: LibraryAnchor | null;
  onClose: () => void;
  sheetId: string;
  /** Rows on the sheet now, for the 300-row check. */
  rowCount: number;
};

/**
 * "From the library": the org's segments in a right side sheet. Pick a tile, then insert it
 * below the row whose menu was used. All or nothing: past the row limit nothing is added.
 */
export function LibraryPanel({ anchor, onClose, sheetId, rowCount }: Props) {
  return (
    <Sheet open={anchor !== null} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="flex w-full flex-col gap-4 sm:max-w-md">
        {/* Keyed so search and pick start fresh for every row the panel opens from. */}
        {anchor && (
          <LibraryBody
            key={anchor.rowId}
            anchor={anchor}
            onClose={onClose}
            sheetId={sheetId}
            rowCount={rowCount}
          />
        )}
      </SheetContent>
    </Sheet>
  );
}

function LibraryBody({
  anchor,
  onClose,
  sheetId,
  rowCount,
}: Props & { anchor: LibraryAnchor }) {
  const { t } = useTranslation("runOfShow");
  const { currentOrg } = useAuth();
  const segments = useRunOfShowSegments(currentOrg?.id);
  const insert = useInsertRunOfShowSegment();
  const [query, setQuery] = useState("");
  const [pickedId, setPickedId] = useState<string | null>(null);

  const all = segments.data ?? [];
  const shown = all.filter((s) => matchesSegment(s, query));
  const picked = shown.find((s) => s.id === pickedId) ?? null;
  const max = RUN_OF_SHOW_LIMITS.rows;
  const wouldPass = picked !== null && rowCount + picked.rowCount > max;
  const blocked = rowCount >= max || wouldPass;

  const doInsert = (segment: RunOfShowSegment) => {
    if (blocked || insert.isPending) return;
    insert.mutate(
      { sheetId, afterRowId: anchor.rowId, segmentId: segment.id },
      {
        onSuccess: (added) => {
          toast.success(
            t("library.inserted", { count: added, name: segment.name }),
          );
          onClose();
        },
      },
    );
  };

  let body: React.ReactNode;
  if (segments.isLoading) {
    body = (
      <div className="space-y-2" data-testid="library-loading">
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-16 w-full" />
      </div>
    );
  } else if (segments.isError) {
    body = (
      <Alert variant="destructive">
        <AlertDescription>{t("library.loadError")}</AlertDescription>
      </Alert>
    );
  } else if (all.length === 0) {
    body = (
      <EmptyState
        size="inline"
        title={t("library.emptyTitle")}
        body={t("library.emptyBody")}
        reason="Segments are made from picked rows in the grid, not from this panel."
      />
    );
  } else if (shown.length === 0) {
    body = (
      <EmptyState
        size="inline"
        title={t("library.noMatch")}
        action={{ label: t("library.clearSearch"), onClick: () => setQuery("") }}
      />
    );
  } else {
    body = (
      <ul className="m-0 list-none space-y-2 p-0">
        {shown.map((s) => {
          const selected = s.id === picked?.id;
          const titles = s.rowTitles.filter((x) => x !== "");
          return (
            <li key={s.id}>
              <button
                type="button"
                aria-pressed={selected}
                onClick={() => setPickedId(selected ? null : s.id)}
                className={cn(
                  "w-full rounded-control border border-border px-3 py-2 text-left text-control hover:bg-hover-tint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  selected && "border-primary bg-accent-tint hover:bg-accent-tint",
                )}
              >
                <span className="flex items-baseline gap-2">
                  <span className="min-w-0 flex-1 truncate font-semibold text-foreground">
                    {s.name}
                  </span>
                  <Metric size="body" className="text-muted-foreground">
                    {formatDuration(s.totalSeconds)}
                  </Metric>
                </span>
                <span className="mt-0.5 block truncate text-muted-foreground">
                  {titles.length > 0 ? (
                    titles.join(" · ")
                  ) : (
                    <Metric size="body">
                      {t("library.rowCount", { count: s.rowCount })}
                    </Metric>
                  )}
                </span>
              </button>
              {selected && (
                <div className="mt-2 space-y-1">
                  <Button
                    type="button"
                    className="w-full"
                    disabled={blocked || insert.isPending}
                    onClick={() => doInsert(s)}
                  >
                    {anchor.title.trim() !== ""
                      ? t("library.insertBelow", { title: anchor.title })
                      : t("library.insertBelowRow", { n: anchor.n })}
                  </Button>
                  {blocked && (
                    <p className="m-0 text-control text-muted-foreground">
                      {t("library.wouldPassLimit", { max })}
                    </p>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <>
      <SheetHeader className="space-y-1 pr-8">
        <div className="flex items-center gap-2">
          <SheetTitle className="text-title-sm">{t("library.title")}</SheetTitle>
          <StatusPill tone="neutral">{t("library.segments")}</StatusPill>
        </div>
        <SheetDescription className="sr-only">
          {anchor.title.trim() !== ""
            ? t("library.insertBelow", { title: anchor.title })
            : t("library.insertBelowRow", { n: anchor.n })}
        </SheetDescription>
      </SheetHeader>
      {all.length > 0 && (
        <div className="space-y-1.5">
          <Label htmlFor="library-search">{t("library.search")}</Label>
          <Input
            id="library-search"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
      )}
      <div className="min-h-0 flex-1 overflow-y-auto">{body}</div>
    </>
  );
}
