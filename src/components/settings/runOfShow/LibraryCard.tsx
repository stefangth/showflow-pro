import { useTranslation } from "react-i18next";
import { useRunOfShowSegments, useRunOfShowTemplates } from "@/hooks/useRunOfShow";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { CountChip } from "@/components/ui/count-chip";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { SegmentsPanel } from "./library/SegmentsPanel";
import { TemplatesPanel } from "./library/TemplatesPanel";

function LibrarySkeleton() {
  return (
    <div className="space-y-2" data-testid="library-loading">
      <Skeleton className="h-8 w-full" />
      <Skeleton className="h-8 w-full" />
      <Skeleton className="h-8 w-full" />
    </div>
  );
}

/**
 * Library: the org's run of show templates and segments. Editors only (the tab renders it
 * only when it is not read only; the reads are editor-gated in the database too). Using an
 * entry copies it, so edits and deletes here never touch sheets that already exist.
 */
export function LibraryCard({ orgId }: { orgId: string | null }) {
  const { t } = useTranslation("settingsRunOfShow");
  const templates = useRunOfShowTemplates(orgId);
  const segments = useRunOfShowSegments(orgId);

  const panel = (
    query: { isLoading: boolean; isError: boolean; data: unknown },
    render: () => React.ReactNode,
  ) => {
    if (query.isLoading) return <LibrarySkeleton />;
    if (query.isError || !query.data) {
      return (
        <Alert variant="destructive">
          <AlertDescription>{t("library.loadError")}</AlertDescription>
        </Alert>
      );
    }
    return render();
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="font-display">{t("library.title")}</CardTitle>
        <CardDescription>{t("library.description")}</CardDescription>
      </CardHeader>
      <CardContent>
        <Tabs defaultValue="templates">
          <TabsList>
            <TabsTrigger value="templates" className="gap-1.5">
              {t("library.tabs.templates")}
              {templates.data && <CountChip>{templates.data.length}</CountChip>}
            </TabsTrigger>
            <TabsTrigger value="segments" className="gap-1.5">
              {t("library.tabs.segments")}
              {segments.data && <CountChip>{segments.data.length}</CountChip>}
            </TabsTrigger>
          </TabsList>
          <TabsContent value="templates" className="mt-3">
            {panel(templates, () => <TemplatesPanel templates={templates.data ?? []} />)}
          </TabsContent>
          <TabsContent value="segments" className="mt-3">
            {panel(segments, () => <SegmentsPanel segments={segments.data ?? []} />)}
          </TabsContent>
        </Tabs>
      </CardContent>
    </Card>
  );
}
