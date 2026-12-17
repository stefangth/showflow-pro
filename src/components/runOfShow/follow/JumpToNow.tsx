import { useTranslation } from 'react-i18next';
import { ArrowDown } from 'lucide-react';
import { Button } from '@/components/ui/button';

/** Shown once the viewer scrolls away from the live row: scrolls back and turns Follow on. */
export function JumpToNow({ onClick }: { onClick: () => void }) {
  const { t } = useTranslation('runOfShow');
  return (
    <Button type="button" variant="secondary" className="rounded-pill font-semibold [&_svg]:size-3.5" onClick={onClick}>
      <ArrowDown aria-hidden="true" />
      {t('follow.jumpToNow')}
    </Button>
  );
}
