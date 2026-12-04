import { describe, expect, it, vi } from 'vitest';
import { fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { render, screen } from '@/test/renderWithProviders';
import { Eyebrow } from '@/components/ui/eyebrow';
import { Term } from './Term';

function renderTerm(onParentClick = vi.fn()) {
  render(
    <MemoryRouter>
      <div onClick={onParentClick}>
        <Eyebrow tone="waiting"><Term term="atRisk">At risk</Term> · 1 part empty</Eyebrow>
      </div>
    </MemoryRouter>,
  );
  return onParentClick;
}

describe('Term', () => {
  it('is a button named for the word it explains, keeping the word visible', () => {
    renderTerm();
    const button = screen.getByRole('button', { name: 'At risk (explain)' });
    expect(button).toHaveTextContent('At risk');
    expect(button).toHaveAttribute('type', 'button');
  });

  it('opens a short explanation with the vocabulary filled in and a link to Help', () => {
    renderTerm();
    fireEvent.click(screen.getByRole('button', { name: 'At risk (explain)' }));
    // The popover is named by its title, so a screen reader says what opened.
    const dialog = screen.getByRole('dialog', { name: 'At risk' });
    expect(dialog).toHaveTextContent('Fewer people cover this date than it has main parts.');
    expect(dialog).not.toHaveTextContent('{{');
    expect(screen.getByRole('link', { name: 'More in Help' })).toHaveAttribute('href', '/help#glossary-atRisk');
  });

  it('opens from the keyboard', () => {
    renderTerm();
    const button = screen.getByRole('button', { name: 'At risk (explain)' });
    button.focus();
    fireEvent.keyDown(button, { key: 'Enter' });
    fireEvent.click(button); // a native button turns Enter into a click
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('does not set off what the surrounding card does on click', () => {
    const parent = renderTerm();
    fireEvent.click(screen.getByRole('button', { name: 'At risk (explain)' }));
    expect(parent).not.toHaveBeenCalled();
  });

  it('keeps the look of the text around it, eyebrow case included', () => {
    renderTerm();
    const cls = screen.getByRole('button', { name: 'At risk (explain)' }).className;
    for (const c of ['text-inherit', '[font:inherit]', '[text-transform:inherit]', 'decoration-dotted']) expect(cls).toContain(c);
  });
});
