import { useEffect, useRef, useState } from 'preact/hooks';

interface SeatHandoffProps {
  seatName: string;
  onReveal: () => void;
}

export function SeatHandoff({ seatName, onReveal }: SeatHandoffProps) {
  const timer = useRef<number | null>(null);
  const [holding, setHolding] = useState(false);

  const cancelHold = () => {
    if (timer.current !== null) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
    setHolding(false);
  };

  useEffect(() => () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
  }, []);

  const startHold = (nonPrimaryButton: boolean) => {
    if (nonPrimaryButton) return;
    cancelHold();
    setHolding(true);
    timer.current = window.setTimeout(() => {
      timer.current = null;
      setHolding(false);
      onReveal();
    }, 700);
  };

  return (
    <section class="seat-handoff" role="dialog" aria-modal="true" aria-labelledby="seat-handoff-title">
      <div class="seat-handoff-card" aria-hidden="true">🃏</div>
      <p class="eyebrow">PASS THE DEVICE</p>
      <h2 id="seat-handoff-title">{seatName}</h2>
      <p class="muted">Make sure the previous player can’t see the screen, then hold to reveal.</p>
      <button
        class={`button button-primary hold-to-reveal ${holding ? 'is-holding' : ''}`}
        type="button"
        aria-label={`Press and hold to reveal ${seatName}`}
        onPointerDown={(event) => {
          event.preventDefault();
          startHold(event.button > 0);
        }}
        onPointerUp={cancelHold}
        onPointerLeave={cancelHold}
        onPointerCancel={cancelHold}
        onContextMenu={(event) => event.preventDefault()}
        onKeyDown={(event) => {
          if ((event.key === 'Enter' || event.key === ' ') && !event.repeat) {
            event.preventDefault();
            onReveal();
          }
        }}
      >
        <span class="hold-progress" aria-hidden="true" />
        <span>Hold to pass</span>
      </button>
    </section>
  );
}
