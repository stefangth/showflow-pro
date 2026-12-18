import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { fireEvent } from '@testing-library/react';
import { DayDetail } from './DayDetail';
import type { ArtistDateEntry, ProducerDateEntry } from '@/lib/calendar/types';

// These tests render without an auth provider: the workspace type falls back to production.
vi.mock("@/hooks/useOrgKind", () => ({ useOrgKind: () => "production" }));

function producerEntry(overrides: Partial<ProducerDateEntry> = {}): ProducerDateEntry {
  const e: Omit<ProducerDateEntry, 'covering'> & { covering?: number } = {
    id: 'pd-1',
    date: new Date(2026, 7, 20),
    program: 'Cirque Noir',
    subProgram: null,
    venue: 'Big Top',
    city: 'Berlin',
    session1: '19:00',
    session2: null,
    session3: null,
    status: 'partially_filled',
    mainSlots: 6,
    confirmedMain: 3,
    acceptedMain: 0,
    pendingMain: 1,
    understudySlots: 0,
    confirmedUs: 0,
    custom: null,
    hireOrderId: null,
    hireOrderStatus: null,
    ...overrides,
  };
  // What fetchBookingCountsByDate returns with no understudy or lapsed ask in play.
  return { ...e, covering: overrides.covering ?? e.confirmedMain + e.acceptedMain + e.pendingMain };
}

function artistEntry(overrides: Partial<ArtistDateEntry> = {}): ArtistDateEntry {
  return {
    id: 'ad-1',
    date: new Date(2026, 7, 20),
    bookingId: null,
    program: 'Cirque Noir',
    subProgram: null,
    venue: 'Big Top',
    city: null,
    session1: '19:00',
    myStatus: 'unanswered',
    hireOrderId: null,
    ...overrides,
  };
}

function rosCtx(rows: Record<string, number>, canEdit = true, onOpen = vi.fn()) {
  return {
    summaries: new Map(
      Object.entries(rows).map(([id, rowCount]) => [id, { showDateId: id, rowCount, totalSeconds: 6120, untimedCount: 0 }])
    ),
    canEdit,
    onOpen,
  };
}

describe('DayDetail', () => {
  it('producer: shows "Confirm holds" as primary when acceptedMain>0 and fires onPrimary', () => {
    const onPrimary = vi.fn();
    render(
      <DayDetail
        role="producer"
        day={new Date(2026, 7, 20)}
        producerEntries={[producerEntry({ acceptedMain: 2 })]}
        onPrimary={onPrimary}
      />
    );
    const btn = screen.getByTestId('day-rail-primary');
    expect(btn).toHaveTextContent('Book who said yes');
    fireEvent.click(btn);
    expect(onPrimary).toHaveBeenCalledTimes(1);
  });

  it('artist: shows "Answer the ask" as primary when myStatus is suggested and fires onPrimary', () => {
    const onPrimary = vi.fn();
    render(
      <DayDetail
        role="artist"
        day={new Date(2026, 7, 20)}
        artistEntries={[artistEntry({ myStatus: 'suggested' })]}
        onPrimary={onPrimary}
      />
    );
    const btn = screen.getByTestId('day-rail-primary');
    expect(btn).toHaveTextContent('Answer the ask');
    fireEvent.click(btn);
    expect(onPrimary).toHaveBeenCalledTimes(1);
  });

  it('producer entry with slots renders a FillMeter, not a status note', () => {
    render(
      <DayDetail
        role="producer"
        day={new Date(2026, 7, 20)}
        producerEntries={[producerEntry({ mainSlots: 6, confirmedMain: 3 })]}
      />
    );
    expect(screen.getByTestId('fill-meter')).toBeInTheDocument();
    expect(screen.getByText('3/6 main')).toBeInTheDocument();
  });

  it('artist entry renders a status note (no fill meter)', () => {
    render(
      <DayDetail
        role="artist"
        day={new Date(2026, 7, 20)}
        artistEntries={[artistEntry({ myStatus: 'confirmed' })]}
      />
    );
    expect(screen.getByText('Confirmed')).toBeInTheDocument();
    expect(screen.queryByTestId('fill-meter')).not.toBeInTheDocument();
  });

  it('renders the date-card header derived from role/day/entries', () => {
    render(
      <DayDetail
        role="producer"
        day={new Date(2026, 7, 20)}
        producerEntries={[producerEntry({ mainSlots: 6, confirmedMain: 3 })]}
      />
    );
    const header = screen.getByTestId('day-rail-header');
    expect(header).toHaveTextContent('Thu 20 Aug');
    expect(header).toHaveTextContent('filling');
    expect(header).toHaveTextContent('Cirque Noir');
  });

  it('renders an empty-state note when the day has no entries', () => {
    render(<DayDetail role="producer" day={new Date(2026, 7, 20)} producerEntries={[]} />);
    expect(screen.getByTestId('day-rail-empty')).toBeInTheDocument();
  });

  it('disables the primary button and exposes the title when actionGates gates the resolved kind', () => {
    const onPrimary = vi.fn();
    render(
      <DayDetail
        role="producer"
        day={new Date(2026, 7, 20)}
        producerEntries={[producerEntry({ acceptedMain: 2 })]}
        onPrimary={onPrimary}
        actionGates={{ confirmHolds: { disabled: true, title: "You don't have permission to confirm bookings" } }}
      />
    );
    const btn = screen.getByTestId('day-rail-primary');
    expect(btn).toBeDisabled();
    expect(btn).toHaveAttribute('title', "You don't have permission to confirm bookings");
    fireEvent.click(btn);
    expect(onPrimary).not.toHaveBeenCalled();
  });

  describe('mobile info tiles (showInfoTiles)', () => {
    it('artist: renders Session + Expires tiles when the offer clock has started', () => {
      render(
        <DayDetail
          role="artist"
          day={new Date(2026, 7, 20)}
          artistEntries={[artistEntry({ myStatus: 'suggested', session1: '19:00', offerExpiresAt: '2026-08-20T17:00:00' })]}
          showInfoTiles
        />
      );
      expect(screen.getByTestId('day-detail-tiles')).toBeInTheDocument();
      expect(screen.getByTestId('day-detail-tile-session')).toHaveTextContent('19:00');
      expect(screen.getByTestId('day-detail-tile-expires')).toBeInTheDocument();
    });

    it("artist: reads the expiry's day on the date's own calendar (city zone, else workspace)", () => {
      // 22:30 UTC on 20 Aug is 00:30 on 21 Aug in Berlin but 23:30 on 20 Aug in London.
      const expires = '2026-08-20T22:30:00Z';
      const { unmount } = render(
        <DayDetail role="artist" day={new Date(2026, 7, 20)} showInfoTiles
          artistEntries={[artistEntry({ myStatus: 'suggested', offerExpiresAt: expires })]} />,
      );
      // Not the date's day in Berlin: shown as a day, not a time.
      expect(screen.getByTestId('day-detail-tile-expires')).toHaveTextContent(/\d{1,2} Aug/);
      unmount();
      render(
        <DayDetail role="artist" day={new Date(2026, 7, 20)} showInfoTiles
          artistEntries={[{ ...artistEntry({ myStatus: 'suggested', offerExpiresAt: expires }), cityTimeZone: 'Europe/London' }]} />,
      );
      // The date's day in London: shown as a time.
      expect(screen.getByTestId('day-detail-tile-expires')).toHaveTextContent(/\d{2}:\d{2}/);
      expect(screen.getByTestId('day-detail-tile-expires')).not.toHaveTextContent('Aug');
    });

    it('artist: on a multi-offer day the tiles follow the pending offer, not entries[0]', () => {
      // entries[0] is a confirmed booking with no expiry; entries[1] is the
      // pending offer the "Answer the ask" primary acts on. Tiles must describe
      // the offer, not the confirmed date.
      render(
        <DayDetail
          role="artist"
          day={new Date(2026, 7, 20)}
          artistEntries={[
            artistEntry({ id: 'ad-confirmed', myStatus: 'confirmed', session1: '14:00', offerExpiresAt: null }),
            artistEntry({ id: 'ad-offer', myStatus: 'suggested', session1: '19:00', offerExpiresAt: '2026-08-20T17:00:00' }),
          ]}
          showInfoTiles
        />
      );
      expect(screen.getByTestId('day-detail-tile-session')).toHaveTextContent('19:00');
      expect(screen.getByTestId('day-detail-tile-expires')).toBeInTheDocument();
    });

    it('artist: hides the Expires tile while offerExpiresAt is null (clock not started)', () => {
      render(
        <DayDetail
          role="artist"
          day={new Date(2026, 7, 20)}
          artistEntries={[artistEntry({ myStatus: 'suggested', session1: '19:00', offerExpiresAt: null })]}
          showInfoTiles
        />
      );
      expect(screen.getByTestId('day-detail-tile-session')).toBeInTheDocument();
      expect(screen.queryByTestId('day-detail-tile-expires')).not.toBeInTheDocument();
    });

    it('never renders tiles for a producer, even with showInfoTiles set', () => {
      render(
        <DayDetail
          role="producer"
          day={new Date(2026, 7, 20)}
          producerEntries={[producerEntry()]}
          showInfoTiles
        />
      );
      expect(screen.queryByTestId('day-detail-tiles')).not.toBeInTheDocument();
    });

    it('renders no tiles by default (desktop DayRail path is unaffected)', () => {
      render(
        <DayDetail
          role="artist"
          day={new Date(2026, 7, 20)}
          artistEntries={[artistEntry({ myStatus: 'suggested', offerExpiresAt: '2026-08-20T17:00:00' })]}
        />
      );
      expect(screen.queryByTestId('day-detail-tiles')).not.toBeInTheDocument();
    });
  });

  it('applies an incoming className to the root card element', () => {
    const { container } = render(
      <DayDetail role="producer" day={new Date(2026, 7, 20)} producerEntries={[]} className="mobile-sheet" />
    );
    expect(container.firstElementChild).toHaveClass('mobile-sheet');
  });

  it('artist: a booked date with a run of show links to it from the day card', () => {
    render(
      <DayDetail
        role="artist"
        day={new Date(2026, 7, 20)}
        artistEntries={[artistEntry({ id: 'ae-ros', myStatus: 'confirmed', runOfShow: { onAt: '20:05' } })]}
      />
    );
    const link = screen.getByTestId('day-rail-run-of-show-ae-ros');
    expect(link).toHaveAttribute('href', '/run-of-show/ae-ros');
    expect(link).toHaveTextContent('Run of show · on at 20:05');
  });

  describe('run of show status line', () => {
    const day = new Date(2026, 7, 20);

    it('renders no status line and the side-by-side footer without the context', () => {
      render(<DayDetail role="producer" day={day} producerEntries={[producerEntry({ acceptedMain: 2 })]} />);
      expect(screen.queryByTestId('day-rail-ros-pd-1')).not.toBeInTheDocument();
      expect(screen.queryByTestId('day-rail-ros-button')).not.toBeInTheDocument();
    });

    it('single date, no sheet: Not started, then primary, Create run of show and Open date stacked', () => {
      const onOpen = vi.fn();
      render(<DayDetail role="producer" day={day} producerEntries={[producerEntry({ acceptedMain: 2 })]} runOfShow={rosCtx({}, true, onOpen)} />);
      expect(screen.getByTestId('day-rail-ros-status-pd-1')).toHaveTextContent('Not started');
      // No per-line button for a single date: the footer carries it.
      expect(screen.queryByTestId('day-rail-ros-button-pd-1')).not.toBeInTheDocument();
      const primary = screen.getByTestId('day-rail-primary');
      const ros = screen.getByTestId('day-rail-ros-button');
      const secondary = screen.getByTestId('day-rail-secondary');
      expect(ros).toHaveTextContent('Create run of show');
      expect(primary.compareDocumentPosition(ros) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(ros.compareDocumentPosition(secondary) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(primary.parentElement).toHaveClass('flex-col');
      fireEvent.click(ros);
      expect(onOpen).toHaveBeenCalledWith('pd-1');
    });

    it('with rows: rows, total and the plan against the planned length', () => {
      const ctx = rosCtx({ 'pd-1': 14 });
      const { rerender } = render(
        <DayDetail role="producer" day={day} producerEntries={[producerEntry({ acceptedMain: 2, plannedMinutes: 102 })]} runOfShow={ctx} />
      );
      expect(screen.getByTestId('day-rail-ros-status-pd-1')).toHaveTextContent('14 rows · 1:42:00 · on plan');
      expect(screen.getByTestId('day-rail-ros-button')).toHaveTextContent('Edit run of show');
      rerender(<DayDetail role="producer" day={day} producerEntries={[producerEntry({ acceptedMain: 2, plannedMinutes: 99 })]} runOfShow={ctx} />);
      expect(screen.getByTestId('day-rail-ros-status-pd-1')).toHaveTextContent('14 rows · 1:42:00 · 3:00 over plan');
      rerender(<DayDetail role="producer" day={day} producerEntries={[producerEntry({ acceptedMain: 2, plannedMinutes: 105 })]} runOfShow={ctx} />);
      expect(screen.getByTestId('day-rail-ros-status-pd-1')).toHaveTextContent('14 rows · 1:42:00 · 3:00 under plan');
      rerender(<DayDetail role="producer" day={day} producerEntries={[producerEntry({ acceptedMain: 2 })]} runOfShow={ctx} />);
      expect(screen.getByTestId('day-rail-ros-status-pd-1')).toHaveTextContent(/^14 rows · 1:42:00$/);
    });

    it('a reader before any rows sees the status line but no button, and the footer stays as it is', () => {
      render(<DayDetail role="producer" day={day} producerEntries={[producerEntry({ acceptedMain: 2 })]} runOfShow={rosCtx({}, false)} />);
      expect(screen.getByTestId('day-rail-ros-status-pd-1')).toHaveTextContent('Not started');
      expect(screen.queryByTestId('day-rail-ros-button')).not.toBeInTheDocument();
      expect(screen.getByTestId('day-rail-primary').parentElement).not.toHaveClass('flex-col');
    });

    it('several dates on one day: each status line carries its own button, footer unchanged', () => {
      const onOpen = vi.fn();
      render(
        <DayDetail
          role="producer"
          day={day}
          producerEntries={[producerEntry({ acceptedMain: 2 }), producerEntry({ id: 'pd-2', acceptedMain: 2 })]}
          runOfShow={rosCtx({ 'pd-2': 3 }, true, onOpen)}
        />
      );
      expect(screen.getByTestId('day-rail-ros-button-pd-1')).toHaveTextContent('Create run of show');
      expect(screen.getByTestId('day-rail-ros-button-pd-2')).toHaveTextContent('Edit run of show');
      expect(screen.queryByTestId('day-rail-ros-button')).not.toBeInTheDocument();
      expect(screen.getByTestId('day-rail-primary').parentElement).not.toHaveClass('flex-col');
      fireEvent.click(screen.getByTestId('day-rail-ros-button-pd-2'));
      expect(onOpen).toHaveBeenCalledWith('pd-2');
    });

    it('an inline button wraps below the text instead of squeezing it to one word per line', () => {
      // jsdom has no layout, so this pins the classes that carry the fix (checked in Chromium:
      // without them the text column collapses to about 28px beside a long German label).
      render(
        <DayDetail
          role="producer"
          day={day}
          producerEntries={[producerEntry({ acceptedMain: 2 }), producerEntry({ id: 'pd-2', acceptedMain: 2 })]}
          runOfShow={rosCtx({}, true)}
        />
      );
      expect(screen.getByTestId('day-rail-ros-pd-1')).toHaveClass('flex-wrap');
      expect(screen.getByTestId('day-rail-ros-text-pd-1')).toHaveClass('flex-1', 'basis-28');
      expect(screen.getByTestId('day-rail-ros-button-pd-1')).toHaveClass('shrink-0');
    });

    it('artist role ignores the context', () => {
      render(<DayDetail role="artist" day={day} artistEntries={[artistEntry()]} runOfShow={rosCtx({})} />);
      expect(screen.queryByTestId('day-rail-ros-ad-1')).not.toBeInTheDocument();
    });
  });
});
