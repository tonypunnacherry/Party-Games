import { useState } from 'preact/hooks';

interface PinGateProps {
  seatId: string;
  error?: string;
  onUnlock: (pin: string) => void;
  onBack: () => void;
}

export function PinGate({ seatId, error, onUnlock, onBack }: PinGateProps) {
  const [pin, setPin] = useState('');
  return (
    <section class="pin-gate" role="dialog" aria-modal="true" aria-labelledby="pin-title">
      <div class="pin-icon">🔒</div>
      <p class="eyebrow">PRIVATE PLAYER TAB</p>
      <h1 id="pin-title">Player {Number(seatId) + 1}</h1>
      <p class="muted">Enter this player’s PIN to reveal their private game view.</p>
      <input
        type="password"
        inputMode="numeric"
        pattern="[0-9]*"
        autoComplete="current-password"
        aria-label="Player PIN"
        value={pin}
        onInput={(event) => setPin((event.currentTarget as HTMLInputElement).value)}
        onKeyDown={(event) => { if (event.key === 'Enter') onUnlock(pin); }}
      />
      {error && <p class="error-message" role="alert">{error}</p>}
      <button class="button button-primary" onClick={() => onUnlock(pin)}>Unlock seat</button>
      <button class="text-button" onClick={onBack}>Back to lobby</button>
    </section>
  );
}
