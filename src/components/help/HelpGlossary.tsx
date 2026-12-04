import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { Lang } from '@/i18n/config';
import { GLOSSARY } from '@/lib/help/glossary';
import { termLabel } from '@/i18n/terms';
import { interpolateVocabulary } from '@/lib/orgKind';
import { useVocabulary } from '@/hooks/useVocabulary';
import { useOrgKind } from '@/hooks/useOrgKind';

export function HelpGlossary({ lang }: { lang: Lang }) {
  const { t } = useTranslation('help');
  const vocab = useVocabulary();
  const kind = useOrgKind();
  // The inline term explainers (`<Term>`) link to `#glossary-<term>`: bring
  // that card into view and focus it so keyboard and screen-reader users land
  // on it too. An unknown term finds no card and does nothing.
  const { hash } = useLocation();
  useEffect(() => {
    if (!hash.startsWith('#glossary-')) return;
    const card = document.getElementById(hash.slice(1));
    if (!card) return;
    card.scrollIntoView?.({ block: 'center' });
    card.focus();
  }, [hash]);
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-title-sm font-semibold tracking-tight text-foreground">{t('glossaryHeading')}</h2>
      <div className="grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(280px,1fr))]">
        {GLOSSARY.map((g) => (
          <div
            key={g.term}
            id={`glossary-${g.term}`}
            tabIndex={-1}
            className="rounded-card border-[0.5px] border-border bg-card p-3.5 outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <p className="mb-1 text-control font-semibold text-foreground">{termLabel(g.term, lang, kind)}</p>
            <p className="text-control leading-relaxed text-muted-foreground">{interpolateVocabulary(g.def[lang], vocab)}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
