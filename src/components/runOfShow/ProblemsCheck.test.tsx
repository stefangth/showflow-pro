import { describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, within } from '@testing-library/react';
import { renderWithProviders } from '@/test/renderWithProviders';
import type { RunOfShowProblem } from '@/lib/runOfShow/problems';
import { ProblemsCheck } from './ProblemsCheck';

const problems: RunOfShowProblem[] = [
  { kind: 'notBooked', tone: 'risk', rowId: 'r5', artistId: 'a1', name: 'Jordan Reyes', rowTitle: 'Halftime show', startClock: '20:30' },
  { kind: 'overPlan', tone: 'waiting', rowId: 's3', seconds: 480, endClock: '21:38', plannedEndClock: '21:30' },
  { kind: 'noLength', tone: 'waiting', rowId: 'r2', rowTitle: 'Starting lineups', startClock: '19:48' },
  { kind: 'notOnRow', tone: 'waiting', artistId: 'a3', name: 'Sam Ortiz' },
];

function open() {
  fireEvent.click(screen.getByTestId('run-of-show-checks'));
  return screen.getByRole('dialog');
}

describe('ProblemsCheck', () => {
  it('renders nothing without problems', () => {
    const { container } = renderWithProviders(<ProblemsCheck problems={[]} onJump={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('shows the count on the chip', () => {
    renderWithProviders(<ProblemsCheck problems={problems} onJump={vi.fn()} />);
    expect(screen.getByTestId('run-of-show-checks')).toHaveTextContent('4 to check');
    expect(screen.getByRole('button', { name: '4 things to check. Open the list' })).toBeInTheDocument();
  });

  it('lists each problem in order with what is wrong', () => {
    renderWithProviders(<ProblemsCheck problems={problems} onJump={vi.fn()} />);
    const list = open();
    const lines = within(list).getAllByRole('listitem');
    expect(lines.map((l) => l.dataset.problem)).toEqual(['notBooked', 'overPlan', 'noLength', 'notOnRow']);
    expect(lines[0]).toHaveTextContent('Jordan Reyes is no longer booked');
    expect(lines[0]).toHaveTextContent('Still on Halftime show at 20:30.');
    expect(lines[1]).toHaveTextContent('Runs 8:00 past the planned end');
    expect(lines[1]).toHaveTextContent('The rows end at 21:38. The planned end is 21:30.');
    expect(lines[2]).toHaveTextContent('Starting lineups has no length');
    expect(lines[3]).toHaveTextContent('Sam Ortiz is booked but on no row');
  });

  it('jumps to the row or section and closes the list', () => {
    const onJump = vi.fn();
    renderWithProviders(<ProblemsCheck problems={problems} onJump={onJump} />);
    const list = open();
    fireEvent.click(within(list).getAllByRole('button', { name: 'Go to row' })[0]);
    expect(onJump).toHaveBeenCalledWith('r5');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    fireEvent.click(within(open()).getByRole('button', { name: 'Go to section' }));
    expect(onJump).toHaveBeenLastCalledWith('s3');
  });

  it('offers the person action only when given', () => {
    const onClick = vi.fn();
    const { unmount } = renderWithProviders(<ProblemsCheck problems={problems.slice(3)} onJump={vi.fn()} />);
    expect(within(open()).queryByRole('button')).not.toBeInTheDocument();
    unmount();
    renderWithProviders(
      <ProblemsCheck problems={problems.slice(3)} onJump={vi.fn()} personAction={{ label: 'Open editor', onClick }} />,
    );
    fireEvent.click(within(open()).getByRole('button', { name: 'Open editor' }));
    expect(onClick).toHaveBeenCalled();
  });
});
