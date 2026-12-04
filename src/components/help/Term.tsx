import { useId, type ReactNode } from 'react';
import { Link, useInRouterContext } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { ROUTES } from '@/config/app.config';
import { DEFAULT_LANGUAGE, isLang } from '@/i18n/config';
import { termLabelWithVocabulary, type TermKey } from '@/i18n/terms';
import { GLOSSARY } from '@/lib/help/glossary';
import { interpolateVocabulary, type Vocabulary } from '@/lib/orgKind';

interface TermProps {
  term: TermKey;
  /** The word as it reads in the sentence. */
  children: ReactNode;
}

const linkClass = 'text-control font-medium text-accent-text';

/**
 * Explains a product word where it stands. The word keeps the look of the text
 * around it (eyebrow case included) and gets a dotted underline; it is a real
 * button, so click, tap, Enter and Space open it and Escape closes it. The
 * popover shows the Help glossary's label and short text, and links to the
 * full entry on the Help page (`#glossary-<term>`). Use it for a word a new
 * user might not know, the first time it appears on a page.
 * Spec: docs/superpowers/specs/2026-12-04-inline-term-explainers-design.md
 */
export function Term({ term, children }: TermProps) {
  const { t, i18n } = useTranslation('common');
  const inRouter = useInRouterContext();
  const lang = isLang(i18n.language) ? i18n.language : DEFAULT_LANGUAGE;
  // The active org's nouns, as VocabularyBridge hands them to i18next.
  const vocab = (i18n.options.interpolation?.defaultVariables ?? {}) as Partial<Vocabulary>;
  const label = termLabelWithVocabulary(term, lang, vocab);
  const entry = GLOSSARY.find((g) => g.term === term);
  const text = entry ? interpolateVocabulary((entry.short ?? entry.def)[lang], vocab as Vocabulary) : null;
  const href = `${ROUTES.HELP}#glossary-${term}`;
  const titleId = useId();

  return (
    <Popover>
      <PopoverTrigger
        type="button"
        onClick={(e) => e.stopPropagation()}
        className="cursor-help rounded-chip border-0 bg-transparent p-0 text-inherit underline decoration-dotted underline-offset-2 [font:inherit] [letter-spacing:inherit] [text-transform:inherit] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {children}
        {/* The name starts with the visible word (WCAG 2.5.3), then the hint. */}
        <span className="sr-only"> ({t('term.explain')})</span>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-72"
        aria-labelledby={titleId}
        onClick={(e) => e.stopPropagation()}
      >
        <p id={titleId} className="m-0 text-control font-semibold text-foreground">{label}</p>
        {text && <p className="m-0 mt-1 text-control leading-relaxed text-muted-foreground">{text}</p>}
        {entry && (
          <p className="m-0 mt-2">
            {inRouter ? (
              <Link to={href} className={linkClass}>{t('term.moreInHelp')}</Link>
            ) : (
              <a href={href} className={linkClass}>{t('term.moreInHelp')}</a>
            )}
          </p>
        )}
      </PopoverContent>
    </Popover>
  );
}
