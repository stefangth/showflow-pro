import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useTranslation } from "react-i18next";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/features/auth/AuthContext";
import { useFeature } from "@/hooks/useEntitlements";
import { renameOrg, setOrgKind, setOrgTimeZone } from "@/data/orgs";
import { fetchOrgLanguage, setOrgLanguage } from "@/data/settings";
import { coerceLocale, type ServerLocale } from "@/lib/i18n/orgLanguage";
import { SUPPORTED_LANGUAGES, LANGUAGE_LABELS } from "@/i18n/config";
import type { OrgKind } from "@/lib/orgKind";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { OrgKindSelect } from "./OrgKindSelect";
import { TimeZonePicker } from "@/components/timeZones/TimeZonePicker";
import { DateTimeFormatFields } from "@/components/formats/DateTimeFormatFields";
import { useOrgDateFormat, useSetOrgDateFormat } from "@/hooks/useDateFormat";
import { safeZone, zoneCity, zoneOffsetLabel } from "@/lib/timeZones";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";

const schema = z.object({ name: z.string().min(1, "Required") });
type Values = z.infer<typeof schema>;

interface Props {
  /** Capability floor: the org name still renders, but a producer without
   *  `rename_org` can't submit a change. Admins always pass `false` here. */
  readOnly?: boolean;
}

/** Rename the current org (name only; slug is shown read-only). Producers see this tab
 *  read-only unless granted the `rename_org` capability; admins always may edit. */
export function OrganizationTab({ readOnly = false }: Props) {
  const { t } = useTranslation("settings");
  const { t: tc } = useTranslation("common");
  const orgFormat = useOrgDateFormat();
  const formatMutation = useSetOrgDateFormat();
  const { currentOrg, refreshOrgs, hasRole } = useAuth();
  const languagePacksEnabled = useFeature("language_packages");
  const qc = useQueryClient();
  const form = useForm<Values>({ resolver: zodResolver(schema), values: { name: currentOrg?.name ?? "" } });

  const mutation = useMutation({
    mutationFn: (v: Values) => {
      if (!currentOrg) return Promise.resolve();
      return renameOrg(supabase, currentOrg.id, v.name);
    },
    onSuccess: async () => { await refreshOrgs(); toast.success(t("organization.renamed")); },
    onError: (e: Error) => toast.error(e.message),
  });

  // Workspace language for server-generated content (emails, hire-order PDFs).
  // Gated by the language_packages entitlement; the server double-gates on it too.
  const langQuery = useQuery({
    queryKey: ["org-language", currentOrg?.id],
    queryFn: () => fetchOrgLanguage(supabase, currentOrg!.id),
    enabled: !!currentOrg && languagePacksEnabled,
  });
  const langMutation = useMutation({
    mutationFn: (loc: ServerLocale) => setOrgLanguage(supabase, currentOrg!.id, loc),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["org-language", currentOrg?.id] });
      toast.success(t("organization.language.saved"));
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const kindMutation = useMutation({
    mutationFn: (kind: OrgKind) => setOrgKind(supabase, currentOrg!.id, kind),
    onSuccess: async () => {
      await refreshOrgs(); // currentOrg.org_kind feeds VocabularyBridge; refresh so words swap at once
      toast.success(t("organization.kind.saved"));
    },
    onError: (e: Error) => toast.error(e.message),
  });

  // Workspace time zone. Admin only (set_org_time_zone checks again). Changing it asks
  // first, because it moves which day counts as today for everyone.
  const orgZone = safeZone(currentOrg?.time_zone);
  const [pendingZone, setPendingZone] = useState<string | null>(null);
  const zoneMutation = useMutation({
    mutationFn: (zone: string) => setOrgTimeZone(supabase, currentOrg!.id, zone),
    onSuccess: async () => {
      await refreshOrgs();
      toast.success(t("organization.timeZone.saved"));
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (!currentOrg) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="font-display">{t("organization.title")}</CardTitle>
        <CardDescription>{t("organization.description")}</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={form.handleSubmit((v) => mutation.mutate(v))} className="space-y-4 max-w-md">
          <div className="space-y-1.5">
            <Label htmlFor="org-name">{t("organization.nameLabel")}</Label>
            <Input id="org-name" disabled={readOnly} {...form.register("name")} />
            {form.formState.errors.name && <p className="text-xs text-destructive">{t("organization.required")}</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="org-slug">{t("organization.slugLabel")}</Label>
            <Input id="org-slug" value={currentOrg.slug} disabled readOnly />
          </div>
          <Button type="submit" disabled={readOnly || mutation.isPending}>{mutation.isPending ? t("organization.saving") : t("organization.save")}</Button>
        </form>

        <div className="space-y-1.5 max-w-md mt-8">
          <Label htmlFor="org-kind">{t("organization.kind.label")}</Label>
          <OrgKindSelect
            id="org-kind"
            value={currentOrg.org_kind}
            onChange={(k) => kindMutation.mutate(k)}
            disabled={!hasRole("admin") || kindMutation.isPending}
          />
          <p className="text-xs text-muted-foreground">{t("organization.kind.help")}</p>
        </div>

        <div className="space-y-1.5 max-w-md mt-8">
          <Label htmlFor="org-time-zone">{t("organization.timeZone.label")}</Label>
          <TimeZonePicker
            id="org-time-zone"
            value={orgZone}
            onChange={(z) => { if (z !== orgZone) setPendingZone(z); }}
            suggested={["Europe/Berlin", "Europe/Vienna", "Europe/Zurich"]}
            disabled={!hasRole("admin") || zoneMutation.isPending}
          />
          <p className="text-xs text-muted-foreground">{t("organization.timeZone.help")}</p>
        </div>

        <div className="space-y-1.5 max-w-md mt-8">
          <p className="text-sm font-medium">{tc("dateFormat.label")}</p>
          <DateTimeFormatFields
            idPrefix="org"
            value={orgFormat}
            onChange={(next) =>
              formatMutation.mutate(
                { dateOrder: next.dateOrder ?? orgFormat.dateOrder, clock: next.clock ?? orgFormat.clock },
                { onSuccess: () => toast.success(tc("dateFormat.saved")), onError: (e) => toast.error((e as Error).message) },
              )
            }
            disabled={!hasRole("admin") || formatMutation.isPending}
          />
          <p className="text-xs text-muted-foreground">{tc("dateFormat.workspaceHelp")}</p>
        </div>

        <AlertDialog open={!!pendingZone} onOpenChange={(o) => { if (!o) setPendingZone(null); }}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{t("organization.timeZone.confirmTitle", { city: pendingZone ? zoneCity(pendingZone) : "" })}</AlertDialogTitle>
              <AlertDialogDescription asChild>
                <div className="space-y-2">
                  <p>{t("organization.timeZone.confirmKeep", { city: pendingZone ? zoneCity(pendingZone) : "", offset: pendingZone ? zoneOffsetLabel(pendingZone) : "" })}</p>
                  <p>{t("organization.timeZone.confirmMoves")}</p>
                </div>
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>{t("organization.timeZone.keep", { city: zoneCity(orgZone) })}</AlertDialogCancel>
              <AlertDialogAction
                onClick={() => {
                  if (pendingZone) zoneMutation.mutate(pendingZone);
                  setPendingZone(null);
                }}
              >
                {t("organization.timeZone.change")}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {languagePacksEnabled && (
          <div className="space-y-1.5 max-w-md mt-8">
            <Label htmlFor="org-language">{t("organization.language.label")}</Label>
            <Select
              value={langQuery.data ?? "en"}
              onValueChange={(v) => langMutation.mutate(coerceLocale(v))}
              disabled={readOnly || langMutation.isPending}
            >
              <SelectTrigger id="org-language"><SelectValue /></SelectTrigger>
              <SelectContent>
                {SUPPORTED_LANGUAGES.map((code) => (
                  <SelectItem key={code} value={code}>{LANGUAGE_LABELS[code]}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">{t("organization.language.help")}</p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
