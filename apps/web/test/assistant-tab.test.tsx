import { render } from '@testing-library/react';
import { expect, it } from 'vitest';
import { AssistantTab } from '@/components/AssistantTab';

it('shows the microphone, or the number of waiting utterances in its place', () => {
  const { container, rerender } = render(<AssistantTab edge="right" tone="card" />);
  expect(container.querySelectorAll('svg')).toHaveLength(2);
  expect(container.textContent).toBe('');
  rerender(<AssistantTab edge="right" tone="card" waiting={2} />);
  expect(container.querySelectorAll('svg')).toHaveLength(1);
  expect(container.textContent).toBe('2');
});
