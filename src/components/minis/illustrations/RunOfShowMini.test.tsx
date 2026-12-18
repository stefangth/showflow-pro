import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { VOCABULARY, type OrgKind } from '@/lib/orgKind';
import type { Lang } from '@/i18n/config';
import { runOfShowArt } from './RunOfShowMini';

function renderArt(kind: OrgKind, lang: Lang) {
  return render(<div>{runOfShowArt(VOCABULARY[kind].en, { kind, lang })}</div>);
}

describe('runOfShowArt (the run of show mini pictures)', () => {
  it('keeps the English theatre example for production', () => {
    renderArt('production', 'en');
    expect(screen.getAllByText('Opening number').length).toBeGreaterThan(0);
    expect(screen.getByText('Gala Night')).toBeInTheDocument();
    expect(screen.getByText('Section')).toBeInTheDocument();
  });

  it('shows a game day for sport, on a US clock in English', () => {
    renderArt('sport', 'en');
    expect(screen.getAllByText('National anthem').length).toBeGreaterThan(0);
    expect(screen.getByText('Regular season game')).toBeInTheDocument();
    expect(screen.getAllByText('7:00 PM').length).toBeGreaterThan(0);
    expect(screen.getByText('Event')).toBeInTheDocument();
    expect(screen.queryByText('Opening number')).toBeNull();
  });

  it('is German in German, for theatre', () => {
    renderArt('production', 'de');
    expect(screen.getAllByText('Eröffnungsnummer').length).toBeGreaterThan(0);
    expect(screen.getByText('Abschnitt')).toBeInTheDocument();
    expect(screen.getByText('Im Plan')).toBeInTheDocument();
    expect(screen.queryByText('Opening number')).toBeNull();
    expect(screen.queryByText('Section')).toBeNull();
  });

  it('is German in German, for sport', () => {
    renderArt('sport', 'de');
    expect(screen.getAllByText('Hymne').length).toBeGreaterThan(0);
    expect(screen.getByText('Ligaspiel')).toBeInTheDocument();
    expect(screen.getAllByText('19:00').length).toBeGreaterThan(0);
    expect(screen.queryByText('National anthem')).toBeNull();
  });

  it('has no dashes in any variant', () => {
    for (const kind of ['production', 'staffing', 'sport'] as const) {
      for (const lang of ['en', 'de'] as const) {
        const { container, unmount } = renderArt(kind, lang);
        expect(container.textContent).not.toMatch(/[\u2013\u2014]/);
        unmount();
      }
    }
  });
});
