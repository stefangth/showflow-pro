import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { Label } from '@/components/ui/label';
import { StatusPill } from '@/components/ui/status-pill';
import { Switch } from '@/components/ui/switch';
import { useViewerZone } from '@/hooks/useWorkspaceZone';
import { clockIn } from '@/lib/timeZones';
import { MARK, WithMetric } from '../live/WithMetric';

/**
 * The bottom of a follow view: the Follow switch and when the view last heard from the server,
 * in the viewer's own zone. While a poll is failing it says Reconnecting instead
 * (approval item A, built as proposed).
 */
export function FollowFooter({
  follow,
  onFollowChange,
  updatedAt,
  reconnecting,
  viewerZone,
}: {
  follow: boolean;
  onFollowChange: (v: boolean) => void;
  updatedAt: Date | null;
  reconnecting: boolean;
  /** Defaults to the signed in viewer's zone, else this device's. */
  viewerZone?: string;
}) {
  const { t } = useTranslation('runOfShow');
  const id = useId();
  const fallbackZone = useViewerZone();
  const zone = viewerZone ?? fallbackZone;

  return (
    <div className="flex items-center gap-3 border-t border-border bg-card px-4 py-3">
      <div className="flex items-center gap-2">
        <Switch id={id} checked={follow} onCheckedChange={onFollowChange} />
        <Label htmlFor={id} className="text-body font-normal">
          {t('follow.follow')}
        </Label>
      </div>
      <div className="ml-auto">
        {reconnecting ? (
          <StatusPill tone="neutral">{t('follow.reconnecting')}</StatusPill>
        ) : (
          updatedAt && (
            <p className="m-0 text-caption text-muted-foreground">
              <WithMetric text={t('follow.updated', { time: MARK })} value={clockIn(zone, updatedAt, true)} size="inline" />
            </p>
          )
        )}
      </div>
    </div>
  );
}
