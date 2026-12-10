/**
 * Prepare a captured email's HTML for the demo outbox preview.
 *
 * The preview iframe stays script-free and cross-origin, but it may open popups, so a
 * rep can click "View and download" and land on the contract. Every link opens in a
 * new tab, and links into the production app (the default APP_URL the edge functions
 * build emails with) are pointed at the app the rep is actually using, so a local or
 * staging demo opens its own contract, not production's.
 */
const EMAIL_APP_HOSTS = new Set(['app.showflow.pro']);

export function prepareCapturedHtml(html: string, appOrigin: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const appHost = new URL(appOrigin).host;

  for (const a of Array.from(doc.querySelectorAll('a[href]'))) {
    const href = a.getAttribute('href') ?? '';
    let url: URL | null = null;
    try {
      url = new URL(href);
    } catch {
      /* relative or malformed: nothing a captured email should open */
    }
    // Popups escape the sandbox, so only web and mail links stay clickable.
    if (!url || !['http:', 'https:', 'mailto:'].includes(url.protocol)) {
      a.removeAttribute('href');
      continue;
    }
    if ((url.protocol === 'http:' || url.protocol === 'https:') && (EMAIL_APP_HOSTS.has(url.host) || url.host === appHost)) {
      a.setAttribute('href', `${appOrigin}${url.pathname}${url.search}${url.hash}`);
    }
    a.setAttribute('target', '_blank');
    a.setAttribute('rel', 'noopener noreferrer');
  }

  const base = doc.createElement('base');
  base.setAttribute('target', '_blank');
  doc.head.prepend(base);

  return `<!DOCTYPE html>${doc.documentElement.outerHTML}`;
}
