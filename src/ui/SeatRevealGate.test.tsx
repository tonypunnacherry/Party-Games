import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SeatRevealGate } from './SeatRevealGate';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('SeatRevealGate', () => {
  it('reveals a seat only after holding the button', () => {
    vi.useFakeTimers();
    const onReveal = vi.fn();
    render(<SeatRevealGate seatName="Alex" onReveal={onReveal} />);
    const button = screen.getByRole('button', { name: 'Press and hold to reveal Alex' });

    fireEvent.pointerDown(button, { button: 0 });
    vi.advanceTimersByTime(699);
    expect(onReveal).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(onReveal).toHaveBeenCalledOnce();
  });

  it('cancels the reveal when the hold is released early', () => {
    vi.useFakeTimers();
    const onReveal = vi.fn();
    render(<SeatRevealGate seatName="Alex" onReveal={onReveal} />);
    const button = screen.getByRole('button', { name: 'Press and hold to reveal Alex' });

    fireEvent.pointerDown(button, { button: 0 });
    fireEvent.pointerUp(button);
    vi.advanceTimersByTime(700);

    expect(onReveal).not.toHaveBeenCalled();
  });
});
