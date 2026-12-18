import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import { inViewerZone } from '@/lib/dates';
import { formatLocalClock } from '@/lib/dateLabels';

interface Props {
  body: string;
  createdAt: string;
  authorName: string;
  isMe: boolean;
}

export function MessageBubble({ body, createdAt, authorName, isMe }: Props) {
  const { t } = useTranslation('chats');
  return (
    <div className={cn('flex flex-col gap-1', isMe ? 'items-end' : 'items-start')}>
      <div className="flex items-center gap-2 px-1">
        <span className="text-xs font-medium">{isMe ? t('bubble.you') : authorName}</span>
        <span className="text-xs text-muted-foreground">{formatLocalClock(inViewerZone(new Date(createdAt)))}</span>
      </div>
      <div
        className={cn(
          'max-w-[80%] rounded-2xl px-3 py-2 text-sm whitespace-pre-wrap break-words',
          isMe ? 'bg-primary text-primary-foreground rounded-br-sm' : 'bg-well-tint rounded-bl-sm'
        )}
      >
        {body}
      </div>
    </div>
  );
}
