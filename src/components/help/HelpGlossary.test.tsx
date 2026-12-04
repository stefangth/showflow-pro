import { describe, expect, it } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { render } from '@/test/renderWithProviders';
import { GLOSSARY } from '@/lib/help/glossary';
import { HelpGlossary } from './HelpGlossary';

describe('HelpGlossary', () => {
  it('gives every card an anchor the inline explainers link to', () => {
    const { container } = render(<MemoryRouter><HelpGlossary lang="en" /></MemoryRouter>, { authOverrides: {} });
    for (const g of GLOSSARY) expect(container.querySelector(`#glossary-${g.term}`), g.term).not.toBeNull();
  });

  it('focuses the card named in the address', () => {
    const { container } = render(
      <MemoryRouter initialEntries={['/help#glossary-atRisk']}><HelpGlossary lang="en" /></MemoryRouter>, { authOverrides: {} },
    );
    expect(document.activeElement).toBe(container.querySelector('#glossary-atRisk'));
  });

  it('ignores an address for a term it does not have', () => {
    render(<MemoryRouter initialEntries={['/help#glossary-nope']}><HelpGlossary lang="en" /></MemoryRouter>, { authOverrides: {} });
    expect(document.activeElement).toBe(document.body);
  });
});
