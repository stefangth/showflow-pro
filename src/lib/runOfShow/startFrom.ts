import type { RunOfShowTemplate } from '@/data/runOfShow';

export type StartFromMode = 'date' | 'template' | 'blank';

/** The templates with the default for this show first, the rest in list order (by name). */
export function sortTemplatesForShow(templates: RunOfShowTemplate[], showId: string | null): RunOfShowTemplate[] {
  if (!showId) return templates;
  const first = templates.filter((tpl) => tpl.defaultShowId === showId);
  return [...first, ...templates.filter((tpl) => tpl.defaultShowId !== showId)];
}

/**
 * Which tab Start from opens on (plan decision 10): the default template for this show,
 * else the suggested earlier date, else the first template, else Blank. A tab that is not
 * offered is skipped.
 */
export function defaultStartFromMode(args: {
  hasDefaultTemplate: boolean;
  hasSuggestion: boolean;
  hasTemplates: boolean;
  hasSources: boolean;
  canStartBlank: boolean;
}): StartFromMode | null {
  if (args.hasDefaultTemplate) return 'template';
  if (args.hasSuggestion) return 'date';
  if (args.hasTemplates) return 'template';
  if (args.canStartBlank) return 'blank';
  if (args.hasSources) return 'date';
  return null;
}

