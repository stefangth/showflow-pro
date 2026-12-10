import { describe, expect, it } from 'vitest';
import { prepareCapturedHtml } from './capturedHtml';

const parse = (html: string) => new DOMParser().parseFromString(html, 'text/html');

describe('prepareCapturedHtml', () => {
  it('makes every link open in a new tab', () => {
    const doc = parse(prepareCapturedHtml('<a href="https://example.com/x">x</a>', 'http://localhost:8080'));
    expect(doc.querySelector('base')?.getAttribute('target')).toBe('_blank');
    const a = doc.querySelector('a')!;
    expect(a.getAttribute('target')).toBe('_blank');
    expect(a.getAttribute('rel')).toBe('noopener noreferrer');
  });

  it('points app links at the app the rep is using', () => {
    const html = '<a href="https://app.showflow.pro/contracts/abc?x=1#top">View and download</a>';
    const doc = parse(prepareCapturedHtml(html, 'http://localhost:8080'));
    expect(doc.querySelector('a')!.getAttribute('href')).toBe('http://localhost:8080/contracts/abc?x=1#top');
  });

  it('leaves links to other sites alone', () => {
    const html = '<a href="https://showflow.pro/privacy">p</a><a href="mailto:a@example.com">m</a>';
    const doc = parse(prepareCapturedHtml(html, 'http://localhost:8080'));
    const [p, m] = Array.from(doc.querySelectorAll('a'));
    expect(p.getAttribute('href')).toBe('https://showflow.pro/privacy');
    expect(m.getAttribute('href')).toBe('mailto:a@example.com');
  });

  it('drops links that are not web or mail links', () => {
    const html = '<a href="javascript:alert(1)">j</a><a href="data:text/html,x">d</a><a href="/relative">r</a>';
    const doc = parse(prepareCapturedHtml(html, 'http://localhost:8080'));
    for (const a of Array.from(doc.querySelectorAll('a'))) expect(a.hasAttribute('href')).toBe(false);
  });

  it('keeps the email content', () => {
    expect(prepareCapturedHtml('<p>Hello Mara</p>', 'http://localhost:8080')).toContain('Hello Mara');
  });
});
