import { fireEvent, render, screen } from '@testing-library/react';

import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { RadioCardItem, RadioGroup } from './radio-group';

function Harness() {
  const [v, setV] = useState('a');
  return (
    <RadioGroup value={v} onValueChange={setV} aria-label="Kind">
      <RadioCardItem value="a">Alpha</RadioCardItem>
      <RadioCardItem value="b">Beta</RadioCardItem>
    </RadioGroup>
  );
}

describe('RadioCardItem', () => {
  it('renders children as a radio and selects on click', () => {
    render(<Harness />);
    const alpha = screen.getByRole('radio', { name: 'Alpha' });
    const beta = screen.getByRole('radio', { name: 'Beta' });
    expect(alpha).toHaveAttribute('data-state', 'checked');
    fireEvent.click(beta);
    expect(beta).toHaveAttribute('data-state', 'checked');
    expect(alpha).toHaveAttribute('data-state', 'unchecked');
  });
});
