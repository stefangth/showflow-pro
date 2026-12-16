import { useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import type { RunOfShowSegment } from "@/data/runOfShow";
import { useDeleteRunOfShowSegment } from "@/hooks/useRunOfShow";
import { formatTimestampDMY } from "@/lib/dates";
import { formatDuration } from "@/lib/runOfShow/timing";
import { EmptyState } from "@/components/ui/empty-state";
import { Metric } from "@/components/ui/metric";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ConfirmDeleteDialog } from "./ConfirmDeleteDialog";
import { RenameSegmentDialog } from "./RenameSegmentDialog";
import { RowActions } from "./RowActions";

/** Segments tab of the Library card: the table, the rename dialog and the delete confirm. */
export function SegmentsPanel({ segments }: { segments: RunOfShowSegment[] }) {
  const { t } = useTranslation("settingsRunOfShow");
  const remove = useDeleteRunOfShowSegment();
  const [renaming, setRenaming] = useState<RunOfShowSegment | null>(null);
  const [deleting, setDeleting] = useState<RunOfShowSegment | null>(null);

  if (segments.length === 0) {
    return (
      <EmptyState
        size="inline"
        title={t("library.segments.emptyTitle")}
        body={t("library.segments.emptyBody")}
        reason={t("library.segments.emptyReason")}
      />
    );
  }

  return (
    <>
      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("library.columns.name")}</TableHead>
              <TableHead numeric>{t("library.columns.rows")}</TableHead>
              <TableHead numeric>{t("library.columns.length")}</TableHead>
              <TableHead>{t("library.columns.updated")}</TableHead>
              <TableHead>
                <span className="sr-only">{t("library.columns.actions")}</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {segments.map((seg) => (
              <TableRow key={seg.id} data-testid="library-segment-row">
                <TableCell className="font-medium">{seg.name}</TableCell>
                <TableCell numeric>
                  <Metric size="body">{seg.rowCount}</Metric>
                </TableCell>
                <TableCell numeric>
                  <Metric size="body">{formatDuration(seg.totalSeconds)}</Metric>
                </TableCell>
                <TableCell className="whitespace-nowrap">
                  <Metric size="body">{formatTimestampDMY(seg.updatedAt)}</Metric>
                </TableCell>
                <TableCell>
                  <RowActions
                    actionText={t("library.segments.rename")}
                    actionLabel={t("library.segments.renameLabel", { name: seg.name })}
                    deleteText={t("library.delete")}
                    deleteLabel={t("library.segments.deleteLabel", { name: seg.name })}
                    disabled={remove.isPending}
                    onAction={() => setRenaming(seg)}
                    onDelete={() => setDeleting(seg)}
                  />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {renaming && <RenameSegmentDialog segment={renaming} onClose={() => setRenaming(null)} />}

      <ConfirmDeleteDialog
        open={deleting !== null}
        title={t("library.segments.deleteTitle", { name: deleting?.name ?? "" })}
        body={t("library.segments.deleteBody")}
        confirmLabel={t("library.segments.deleteConfirm")}
        onClose={() => setDeleting(null)}
        onConfirm={() => {
          if (!deleting) return;
          remove.mutate({ segmentId: deleting.id }, { onSuccess: () => toast.success(t("library.segments.deleted")) });
        }}
      />
    </>
  );
}
