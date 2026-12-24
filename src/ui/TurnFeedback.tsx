interface TurnFeedbackProps {
  seatName: string;
}

export function TurnFeedback({ seatName }: TurnFeedbackProps) {
  return (
    <section class="turn-feedback" role="status" aria-live="polite">
      <div class="turn-feedback-card" aria-hidden="true">🃏</div>
      <div class="turn-feedback-copy">
        <p class="eyebrow">MOVE COMPLETE</p>
        <p>Next: <strong>{seatName}</strong></p>
      </div>
      <div class="handoff-progress" aria-hidden="true"><span /></div>
    </section>
  );
}
