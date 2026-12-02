import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { fetchOnboardingMilestones, fetchPlatformOrgStats, type OrgStat } from "@/data/platform";
import { daysText, funnelByKind, orgProgress, sortProgress, stepLabel } from "@/lib/platform/onboardingFunnel";
import { ORG_KIND_LABELS } from "@/lib/orgKind";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { StatusPill } from "@/components/ui/status-pill";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { EditOrgDialog } from "./EditOrgDialog";
import { OnboardingFunnel } from "./onboarding/OnboardingFunnel";
import { OnboardingDots } from "./onboarding/OnboardingDots";

/** Platform → Onboarding: where each org is on the way to its first booking, per workspace type. */
export function OnboardingTab() {
  const milestones = useQuery({
    queryKey: ["platform", "onboarding-milestones"],
    queryFn: () => fetchOnboardingMilestones(supabase),
  });
  // Same key as OrganizationsTab, so the dialog's OrgStat comes from the shared cache.
  const stats = useQuery({ queryKey: ["platform", "org-stats"], queryFn: () => fetchPlatformOrgStats(supabase) });
  const [editing, setEditing] = useState<OrgStat | null>(null);

  const { funnels, progress } = useMemo(() => {
    const rows = milestones.data ?? [];
    const now = new Date();
    return { funnels: funnelByKind(rows), progress: sortProgress(rows.map((r) => orgProgress(r, now))) };
  }, [milestones.data]);

  if (milestones.isLoading) {
    return <div className="space-y-2">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-[var(--row-h)] w-full" />)}</div>;
  }
  if (milestones.isError) {
    return <Alert variant="destructive"><AlertDescription>{(milestones.error as Error).message}</AlertDescription></Alert>;
  }

  const open = (orgId: string) => {
    if (!stats.data) {
      toast.error(stats.isError ? (stats.error as Error).message : "Org details are still loading. Try again in a moment.");
      return;
    }
    setEditing(stats.data.find((s) => s.org_id === orgId) ?? null);
  };

  return (
    <div className="space-y-4">
      <OnboardingFunnel funnels={funnels} />
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Organization</TableHead><TableHead>Type</TableHead><TableHead>Progress</TableHead>
            <TableHead>Stuck at</TableHead><TableHead>For</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {progress.map((p) => (
            // The whole row opens the org on click; the org name is the keyboard path
            // (a real button: one tab stop per row, Enter and Space work natively).
            <TableRow key={p.row.org_id} className="cursor-pointer" onClick={() => open(p.row.org_id)}>
              <TableCell>
                <button
                  type="button"
                  className="rounded-chip text-left font-medium hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  onClick={(e) => { e.stopPropagation(); open(p.row.org_id); }}
                >
                  {p.row.name}
                </button>
              </TableCell>
              <TableCell className="text-muted-foreground">{ORG_KIND_LABELS[p.row.org_kind].en.title}</TableCell>
              <TableCell><OnboardingDots progress={p} /></TableCell>
              <TableCell>
                {p.finished ? <StatusPill tone="confirmed">All steps done</StatusPill> : stepLabel(p.current!, p.row.org_kind)}
              </TableCell>
              <TableCell>
                {p.finished ? null : <StatusPill tone={p.tone}>{daysText(p.daysStuck ?? 0)}</StatusPill>}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <EditOrgDialog org={editing} onClose={() => setEditing(null)} />
    </div>
  );
}
