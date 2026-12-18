import { describe, it, expect } from 'vitest';
import { screen } from '@testing-library/react';
import { renderWithProviders } from '@/test/renderWithProviders';
import { ArtistRunOfShowLink } from './ArtistRunOfShowLink';
import type { OrgKind } from '@/lib/orgKind';

const org = (kind: OrgKind) => ({ id: 'o1', name: 'A', slug: 'a', status: 'active', is_demo: false, org_kind: kind, org_kind_set_at: null });

describe('ArtistRunOfShowLink', () => {
  it('names the module after the active workspace type', () => {
    const { unmount } = renderWithProviders(<ArtistRunOfShowLink dateId="d1" onAt={null} testId="link" />, {
      authOverrides: { currentOrg: org('sport') },
    });
    expect(screen.getByTestId('link')).toHaveTextContent('Game day rundown');
    unmount();
    renderWithProviders(<ArtistRunOfShowLink dateId="d1" onAt={null} testId="link" />, {
      authOverrides: { currentOrg: org('production') },
    });
    expect(screen.getByTestId('link')).toHaveTextContent('Run of show');
  });
});
