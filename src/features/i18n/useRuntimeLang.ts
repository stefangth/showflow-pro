import { useTranslation } from 'react-i18next';
import { DEFAULT_LANGUAGE, type Lang } from '@/i18n/config';

/** Narrow an i18next language code to a supported `Lang`. Region codes ('de-DE') map to
 *  their base language; anything unknown or missing falls back to English. */
export function toLang(code: string | undefined): Lang {
  return code?.toLowerCase().startsWith('de') ? 'de' : DEFAULT_LANGUAGE;
}

/** The language the app is actually rendering in: the i18next runtime. Unlike
 *  `useLanguage().lang` (the stored preference), this honours AppLayout forcing English
 *  when `language_packages` is off, so `{en, de}` content picked by hand (demo chrome)
 *  always matches the `t()` strings around it. */
export function useRuntimeLang(): Lang {
  const { i18n } = useTranslation();
  return toLang(i18n.resolvedLanguage ?? i18n.language);
}
