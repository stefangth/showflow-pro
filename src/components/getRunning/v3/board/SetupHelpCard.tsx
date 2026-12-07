import { useTranslation } from "react-i18next";
import { CalendarClock, FileUp, LifeBuoy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { APP_META } from "@/config/app.config";
import { useAuth } from "@/features/auth/AuthContext";
import { isDemoOrg } from "@/features/demo/demoAccess";
import { useLanguage } from "@/features/i18n/LanguageContext";
import { buildSetupHelpMailto, openStepKeys } from "@/lib/getRunning/setupHelpMailto";
import type { GetRunningModelV3 } from "@/lib/getRunning/steps";
import { DEFAULT_ORG_KIND, ORG_KIND_LABELS } from "@/lib/orgKind";
import { isSampleOrg } from "@/lib/sample";

/**
 * "Stuck? We'll set it up with you": a human fallback at the foot of the Get running board.
 * Two plain mailto links (book a setup call, or send a sheet to import) to
 * APP_META.SETUP_HELP_EMAIL. The prefilled email names only the workspace, its type and the
 * steps still open; the user sees it in their own mail app before anything is sent.
 *
 * Admin-only, and hidden in demo orgs, read-only sample orgs, and on a finished board.
 */
export function SetupHelpCard({ model }: { model: GetRunningModelV3 }) {
  const { t } = useTranslation("getRunningV3");
  const { currentOrg, hasRole } = useAuth();
  const { lang } = useLanguage();

  if (!hasRole("admin") || isDemoOrg(currentOrg) || isSampleOrg(currentOrg) || model.complete) return null;

  const org = currentOrg?.name ?? "";
  const kind = ORG_KIND_LABELS[currentOrg?.org_kind ?? DEFAULT_ORG_KIND][lang].title;
  const open = openStepKeys(model).map((key) => t(`steps.${key}.title`));
  // Plain text for a mail body, not HTML: an org named "A & B" must stay "A & B".
  const noEscape = { interpolation: { escapeValue: false } };
  const facts = t("setupHelp.mail.facts", {
    org,
    kind,
    steps: open.length ? open.join(", ") : t("setupHelp.mail.noSteps"),
    ...noEscape,
  });
  const to = APP_META.SETUP_HELP_EMAIL;
  const callHref = buildSetupHelpMailto(
    to,
    t("setupHelp.mail.callSubject", { org, ...noEscape }),
    `${t("setupHelp.mail.callIntro")}\n${facts}`,
  );
  const importHref = buildSetupHelpMailto(
    to,
    t("setupHelp.mail.importSubject", { org, ...noEscape }),
    `${t("setupHelp.mail.importIntro")}\n${facts}`,
  );

  return (
    <div
      data-testid="setup-help-card"
      className="flex flex-wrap items-center gap-3 rounded-card border border-border bg-card px-4 py-3"
    >
      <LifeBuoy className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      <div className="min-w-[220px] flex-1">
        <p className="text-control font-semibold text-foreground">{t("setupHelp.title")}</p>
        <p className="mt-0.5 text-xs leading-[17px] text-muted-foreground">{t("setupHelp.body")}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button asChild variant="outline" size="sm">
          <a href={callHref}>
            <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
            {t("setupHelp.call")}
          </a>
        </Button>
        <Button asChild variant="outline" size="sm">
          <a href={importHref}>
            <FileUp className="h-3.5 w-3.5" aria-hidden="true" />
            {t("setupHelp.import")}
          </a>
        </Button>
      </div>
    </div>
  );
}
