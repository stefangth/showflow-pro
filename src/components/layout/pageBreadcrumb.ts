import { createContext, createElement, useContext, useEffect, useState, type ReactNode } from 'react';

/** What a page adds after Home: the nav route it sits under (labelled like the nav) and its own name. */
export type PageCrumbs = { parentRoute: string | null; current: string };

type Ctx = { crumbs: PageCrumbs | null; setCrumbs: (c: PageCrumbs | null) => void };
const PageBreadcrumbContext = createContext<Ctx | null>(null);

/** Wraps the app shell, so a page deeper than the nav (a run of show) can name itself in the top bar. */
export function PageBreadcrumbProvider({ children }: { children: ReactNode }) {
  const [crumbs, setCrumbs] = useState<PageCrumbs | null>(null);
  return createElement(PageBreadcrumbContext.Provider, { value: { crumbs, setCrumbs } }, children);
}

/** The crumbs the current page set, or null for a page the nav already names. */
export function usePageCrumbs(): PageCrumbs | null {
  return useContext(PageBreadcrumbContext)?.crumbs ?? null;
}

/**
 * Sets the top bar breadcrumb to Home > parent route > current while the page is mounted.
 * Pass a null current to leave the default (e.g. while the page is still loading).
 */
export function usePageBreadcrumb(parentRoute: string | null, current: string | null): void {
  const setCrumbs = useContext(PageBreadcrumbContext)?.setCrumbs;
  useEffect(() => {
    if (!setCrumbs || current === null) return;
    setCrumbs({ parentRoute, current });
    return () => setCrumbs(null);
  }, [setCrumbs, parentRoute, current]);
}
