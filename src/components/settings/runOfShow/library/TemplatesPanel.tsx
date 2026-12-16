import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import type { RunOfShowTemplate } from "@/data/runOfShow";
import { useDeleteRunOfShowTemplate } from "@/hooks/useRunOfShow";
import { useShows } from "@/hooks/useShows";
import { formatTimestampDMY } from "@/lib/dates";
import { formatDuration } from "@/lib/runOfShow/timing";
import { showIdentityLabel } from "@/types";
import { EmptyState } from "@/components/ui/empty-state";
import { Metric } from "@/components/ui/metric";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ConfirmDeleteDialog } from "./ConfirmDeleteDialog";
import { EditTemplateDialog, type ShowOption } from "./EditTemplateDialog";
import { RowActions } from "./RowActions";
import { UsedOnPopover } from "./UsedOnPopover";

/** Templates tab of the Library card: the table, the edit dialog and the delete confirm. */
export function TemplatesPanel({ templates }: { templates: RunOfShowTemplate[] }) {
  const { t } = useTranslation("settingsRunOfShow");
  const shows = useShows();
  const remove = useDeleteRunOfShowTemplate();
  const [editing, setEditing] = useState<RunOfShowTemplate | null>(null);
  const [deleting, setDeleting] = useState<RunOfShowTemplate | null>(null);

  const showsById = useMemo(() => new Map((shows.data ?? []).map((s) => [s.id, s])), [shows.data]);

  // Archived shows stay out of the picker, except the one a template is already first for.
  const showOptions = (template: RunOfShowTemplate): ShowOption[] =>
    (shows.data ?? []).filter((s) => s.status !== "archived" || s.id === template.defaultShowId);

  if (templates.length === 0) {
    return (
      <EmptyState
        size="inline"
        title={t("library.templates.emptyTitle")}
        body={t("library.templates.emptyBody")}
        reason={t("library.templates.emptyReason")}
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
              <TableHead>{t("library.columns.usedOn")}</TableHead>
              <TableHead>{t("library.columns.updated")}</TableHead>
              <TableHead>
                <span className="sr-only">{t("library.columns.actions")}</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {templates.map((tpl) => {
              const firstFor = tpl.defaultShowId ? showsById.get(tpl.defaultShowId) : undefined;
              return (
                <TableRow key={tpl.id} data-testid="library-template-row">
                  <TableCell className="py-1.5">
                    <div className="font-medium">{tpl.name}</div>
                    {firstFor && (
                      <div className="text-caption text-muted-foreground">
                        {t("library.templates.firstFor", { showTitle: showIdentityLabel(firstFor) })}
                      </div>
                    )}
                  </TableCell>
                  <TableCell numeric>
                    <Metric size="body">{tpl.rowCount}</Metric>
                  </TableCell>
                  <TableCell numeric>
                    <Metric size="body">{formatDuration(tpl.totalSeconds)}</Metric>
                  </TableCell>
                  <TableCell>
                    <UsedOnPopover templateId={tpl.id} count={tpl.usedOn} />
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    <Metric size="body">{formatTimestampDMY(tpl.updatedAt)}</Metric>
                  </TableCell>
                  <TableCell>
                    <RowActions
                      actionText={t("library.templates.edit")}
                      actionLabel={t("library.templates.editLabel", { name: tpl.name })}
                      deleteText={t("library.delete")}
                      deleteLabel={t("library.templates.deleteLabel", { name: tpl.name })}
                      disabled={remove.isPending}
                      onAction={() => setEditing(tpl)}
                      onDelete={() => setDeleting(tpl)}
                    />
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>

      {editing && (
        <EditTemplateDialog template={editing} shows={showOptions(editing)} onClose={() => setEditing(null)} />
      )}

      <ConfirmDeleteDialog
        open={deleting !== null}
        title={t("library.templates.deleteTitle", { name: deleting?.name ?? "" })}
        body={t("library.templates.deleteBody")}
        confirmLabel={t("library.templates.deleteConfirm")}
        onClose={() => setDeleting(null)}
        onConfirm={() => {
          if (!deleting) return;
          remove.mutate(
            { templateId: deleting.id },
            { onSuccess: () => toast.success(t("library.templates.deleted")) },
          );
        }}
      />
    </>
  );
}
