import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SeatHandoff } from './SeatHandoff';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('SeatHandoff', () => {
  it('reveals from the pass screen after holding its button', () => {
    vi.useFakeTimers();
    const onReveal = vi.fn();
    render(<SeatHandoff seatName="Alex" onReveal={onReveal} />);
    const button = screen.getByRole('button', { name: 'Press and hold to reveal Alex' });

    fireEvent.pointerDown(button, { button: 0 });
    vi.advanceTimersByTime(700);

    expect(onReveal).toHaveBeenCalledOnce();
  });
});
