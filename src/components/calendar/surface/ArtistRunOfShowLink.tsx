import { ListOrdered } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, useInRouterContext } from 'react-router-dom';
import { runOfShowPath } from '@/config/app.config';
import { termLabel } from '@/i18n/terms';
import { useOrgKind } from '@/hooks/useOrgKind';
import { cn } from '@/lib/utils';
import { formatWallClock } from '@/lib/dates';
import { Metric } from '@/components/ui/metric';

interface ArtistRunOfShowLinkProps {
  dateId: string;
  /** The artist's first clock time on the sheet, or null when they are on no timed row. */
  onAt: string | null;
  testId: string;
  className?: string;
}

/**
 * "Run of show · on at 19:42" for a booked artist on the Availability calendar (the
 * approved entry point B). Navigates in-app when a router is mounted; a plain link
 * otherwise, so the lens components still render in isolation.
 */
export function ArtistRunOfShowLink({ dateId, onAt, testId, className }: ArtistRunOfShowLinkProps) {
  const { t, i18n } = useTranslation('availability');
  const orgKind = useOrgKind();
  const inRouter = useInRouterContext();
  const href = runOfShowPath(dateId);
  const classes = cn('inline-flex items-center gap-1 whitespace-nowrap text-xs font-medium text-primary hover:underline', className);
  const content = (
    <>
      <ListOrdered className="h-3 w-3" aria-hidden="true" />
      {termLabel('runOfShow', i18n.language?.startsWith('de') ? 'de' : 'en', orgKind)}
      {onAt && (
        <>
          {' · '}
          {t('calendar.allDates.runOfShowOnAt')}{' '}
          <Metric size="inline" className="text-xs font-semibold">
            {formatWallClock(onAt)}
          </Metric>
        </>
      )}
    </>
  );

  return inRouter ? (
    <Link to={href} data-testid={testId} className={classes}>
      {content}
    </Link>
  ) : (
    <a href={href} data-testid={testId} className={classes}>
      {content}
    </a>
  );
}
