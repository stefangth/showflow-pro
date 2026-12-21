import { describe, expect, it, vi } from 'vitest';
import { fireEvent, screen } from '@testing-library/react';
import { renderWithProviders } from '@/test/renderWithProviders';
import type { SectionSpan } from '@/lib/runOfShow/sections';
import { ShowSpine } from './ShowSpine';

const span = (id: string | null, title: string, seconds: number, startClock: string | null = '19:30'): SectionSpan => ({
  id, title, seconds, startClock, endClock: null, startOffset: 0, itemCount: 1, noteCount: 0,
});

describe('ShowSpine', () => {
  const spans = [span('a', 'Pregame', 1080), span('b', 'Intros', 420, '19:48'), span('c', 'Game', 5700, '19:55')];

  it('sizes each section by its length', () => {
    renderWithProviders(<ShowSpine spans={spans} />);
    const items = screen.getAllByRole('listitem');
    expect(items.map((li) => li.style.flex)).toEqual(['1080 1 0px', '420 1 0px', '5700 1 0px']);
  });

  it('drops the start time of a narrow section', () => {
    renderWithProviders(<ShowSpine spans={spans} />);
    expect(screen.getByText('19:55')).toBeInTheDocument();
    expect(screen.queryByText('19:48')).not.toBeInTheDocument();
  });

  it('jumps to a section', () => {
    const onJump = vi.fn();
    renderWithProviders(<ShowSpine spans={spans} onJump={onJump} />);
    fireEvent.click(screen.getByRole('button', { name: 'Go to Game' }));
    expect(onJump).toHaveBeenCalledWith('c');
  });

  it('renders nothing without a section or without time', () => {
    const { container, rerender } = renderWithProviders(<ShowSpine spans={[span(null, '', 600)]} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<ShowSpine spans={[span('a', 'A', 0)]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
