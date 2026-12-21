import type { ReactNode } from 'react';
import { useAuth } from '@/features/auth/AuthContext';
import { isImpersonating } from '@/features/auth/orgRoles';
import { useLanguage } from '@/features/i18n/LanguageContext';
import { useVocabulary } from '@/hooks/useVocabulary';
import { useOrgKind } from '@/hooks/useOrgKind';
import { useRailDismissed } from '@/components/setup/useRailDismissed';
import { StatusPill } from '@/components/ui/status-pill';
import { Metric } from '@/components/ui/metric';
import { PageMiniCollapsed } from './PageMiniCollapsed';
import { MINI_CHROME } from './miniChrome';
import type { Lang } from '@/i18n/config';
import { interpolateVocabulary, VOCABULARY, type Vocabulary } from '@/lib/orgKind';
import { MINIS, resolveMiniRole, type MiniDef, type MiniRole, type RegisteredPageKey } from '@/lib/minis';
import { ART, resolveArt } from './illustrations';


const STEP_NUMBERS = ['01', '02', '03', '04'] as const;

export interface PageMiniViewProps {
  def: MiniDef;
  role: MiniRole;
  lang: Lang;
  art: readonly [ReactNode, ReactNode, ReactNode, ReactNode];
  dismissed: boolean;
  onHide: () => void;
  onResume: () => void;
  vocab: Vocabulary;
  /** The folded bar's button: "guide" where the page has its own Resume. */
  cta?: 'resume' | 'guide';
}

/** Pure presentational frame — no auth/storage, so it renders in tests directly. */
export function PageMiniView({ def, role, lang, art, dismissed, onHide, onResume, vocab, cta = 'resume' }: PageMiniViewProps) {
  const steps = def.variants[role];
  if (!steps) return null;

  if (dismissed) {
    return (
      <PageMiniCollapsed
        label={interpolateVocabulary(def.eyebrow[lang], vocab)}
        hint={MINI_CHROME.resumeHint[lang]}
        ctaLabel={(cta === 'guide' ? MINI_CHROME.guideCta : MINI_CHROME.resumeCta)[lang]}
        onOpen={onResume}
      />
    );
  }

  return (
    <section className="rounded-card border-[0.5px] border-border bg-card p-4" aria-label={interpolateVocabulary(def.eyebrow[lang], vocab)}>
      <div className="flex items-center gap-3 pb-3">
        {/* eslint-disable-next-line no-restricted-syntax -- inline label sharing a flex row with the spacer/subnote/hide-button, not the sole child <Eyebrow> requires */}
        <span className="text-eyebrow font-semibold uppercase tracking-[0.14em] text-muted-foreground">
          {interpolateVocabulary(def.eyebrow[lang], vocab)}
        </span>
        {/* The illustrations below render invented tiers, people and audit lines. Labelled
            here, in the header row inside the `aria-label`led section, so a screen reader
            hears "Example" before it reaches any of the fabricated names. */}
        <StatusPill tone="neutral">{MINI_CHROME.example[lang]}</StatusPill>
        <span className="flex-1" />
        {def.subnote && (
          <span className="hidden text-caption text-muted-foreground/70 sm:inline">{interpolateVocabulary(def.subnote[lang], vocab)}</span>
        )}
        <button
          type="button"
          onClick={onHide}
          className="text-caption text-muted-foreground transition-colors hover:text-foreground"
        >
          {MINI_CHROME.hide[lang]}
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {steps.map((step, i) => (
          <div key={i} className="flex flex-col gap-3 rounded-card border-[0.5px] border-border bg-background p-4">
            <div className="flex items-center gap-2">
              <Metric className="text-caption font-semibold text-accent-600">{STEP_NUMBERS[i]}</Metric>
              {/* eslint-disable-next-line no-restricted-syntax -- step-number label shares a flex row with the numeral span, not the sole child <Eyebrow> requires */}
              <span className="text-eyebrow font-semibold uppercase tracking-[0.14em] text-accent-600">
                {interpolateVocabulary(step.label[lang], vocab)}
              </span>
            </div>
            {art[i]}
            <p className="text-pretty text-caption leading-4 text-muted-foreground">{interpolateVocabulary(step.text[lang], vocab)}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

/** Container: resolves the viewer's role + dismissal and renders the mini for `page`. */
export function PageMini({
  page,
  foldedByDefault = false,
  cta,
}: {
  page: RegisteredPageKey;
  /** Folded until the viewer opens it (once the page has content of its own). */
  foldedByDefault?: boolean;
  cta?: PageMiniViewProps['cta'];
}) {
  const def = MINIS[page];
  const { hasRole, isSuperAdmin, roles, viewAsRole, viewAsUser, currentOrg } = useAuth();
  const { lang } = useLanguage();
  const vocab = useVocabulary();
  const kind = useOrgKind();
  const orgId = currentOrg?.id ?? null;
  const [dismissed, dismiss, undismiss] = useRailDismissed(`mini.${page}`, orgId, { defaultDismissed: foldedByDefault });

  const role = resolveMiniRole(def, {
    hasRole,
    isSuperAdmin,
    impersonating: isImpersonating({ isSuperAdmin, roles, viewAsRole, viewAsUser }),
  });
  if (!role) return null;

  return (
    <PageMiniView
      def={def}
      role={role}
      lang={lang}
      art={resolveArt(ART[page], VOCABULARY[kind].en, { kind, lang })}
      dismissed={dismissed}
      onHide={dismiss}
      onResume={undismiss}
      vocab={vocab}
      cta={cta}
    />
  );
}
