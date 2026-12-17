import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { StatusPill } from './status-pill';
import { StatusDot } from './status-dot';
import { TONES } from './tones';

describe('TONES', () => {
  it('keeps waiting amber and risk red as distinct tones (D3)', () => {
    expect(TONES.waiting.bg).toContain('--amber-100');
    expect(TONES.risk.bg).toContain('--red-100');
    expect(TONES.waiting.bg).not.toEqual(TONES.risk.bg);
  });

  // The accent scale is fixed across modes, so an accent-50 fill under the
  // mode-flipping accent-text went light-on-light in dark mode. The pill uses
  // the mode-aware accent wash token instead (same #F4F1FF in light mode).
  it('gives every tone a ring class for the timer ring', () => {
    for (const tone of Object.values(TONES)) {
      expect(tone.ring).toMatch(/^ring-/);
    }
    expect(TONES.waiting.ring).toBe('ring-[var(--amber-500)]');
    expect(TONES.risk.ring).toBe('ring-[var(--red-500)]');
    expect(TONES.confirmed.ring).toBe('ring-[var(--green-500)]');
    expect(TONES.accent.ring).toBe('ring-accent-500');
    expect(TONES.neutral.ring).toBe('ring-muted-foreground');
  });

  it('gives the accent tone a background that flips with the mode', () => {
    expect(TONES.accent.bg).toBe('bg-accent-tint');
  });
});

describe('StatusPill', () => {
  it('applies the tone background and foreground classes', () => {
    const { container } = render(<StatusPill tone="risk">At risk</StatusPill>);
    const el = container.firstElementChild as HTMLElement;
    expect(el.className).toContain('bg-[var(--red-100)]');
    expect(el.className).toContain('text-[var(--red-600)]');
  });

  it('renders a dot only when asked', () => {
    const { container: without } = render(<StatusPill tone="confirmed">Confirmed</StatusPill>);
    const { container: with_ } = render(<StatusPill tone="confirmed" dot>Confirmed</StatusPill>);
    expect(without.querySelectorAll('span[aria-hidden="true"]').length).toBe(0);
    expect(with_.querySelectorAll('span[aria-hidden="true"]').length).toBe(1);
  });
});

describe('StatusDot', () => {
  it('is a square (rounded-[2px]), not a circle', () => {
    const { container } = render(<StatusDot tone="neutral" />);
    const el = container.firstElementChild as HTMLElement;
    expect(el.className).toContain('rounded-[2px]');
    expect(el.className).not.toContain('rounded-full');
  });
});
