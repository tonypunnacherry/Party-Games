import { useState } from 'preact/hooks';
import type { ScreenTopology } from '../engine/types';

export interface LobbyPlayer {
  id: string;
  name: string;
  connected: boolean;
}

interface LobbyScreenProps {
  players: LobbyPlayer[];
  localSeatIds: string[];
  protectedSeatIds: string[];
  topology: ScreenTopology;
  onTopologyChange: (topology: ScreenTopology) => void;
  onAddPlayer: () => void;
  onAddLocalSeat: () => void;
  onSetPin: (seatId: string, pin: string) => void;
  onRemovePin: (seatId: string) => void;
  onStart: () => void;
  onBack: () => void;
  isHost: boolean;
  canAddSeats: boolean;
  canJoinGame: boolean;
  error?: string;
}

export function LobbyScreen({
  players,
  localSeatIds,
  protectedSeatIds,
  topology,
  onTopologyChange,
  onAddPlayer,
  onAddLocalSeat,
  onSetPin,
  onRemovePin,
  onStart,
  onBack,
  isHost,
  canAddSeats,
  canJoinGame,
  error,
}: LobbyScreenProps) {
  return (
    <main class="lobby-screen">
      <button class="text-button back-button" onClick={onBack}>← Home</button>
      <p class="eyebrow">THE PARTY IS FORMING</p>
      <h1>Lobby</h1>
      <p class="muted">Hotspot High-Card · 2–8 players</p>
      {error && <p class="error-message" role="alert">{error}</p>}
      <div class="player-list">
        {players.map((player) => (
          <div class="player-row" key={player.id}>
            <span class="player-avatar">{player.name === 'You' ? '⭐' : '🙂'}</span>
            <span>{player.name}</span>
            <span class={`connection-state ${player.connected ? 'online' : ''}`}>{player.connected ? 'Ready' : 'Connecting'}</span>
          </div>
        ))}
      </div>
      {canAddSeats && <button class="button button-secondary add-player" onClick={onAddLocalSeat}>＋ Add another player on this device</button>}
      {isHost && <button class="button button-secondary add-player" onClick={onAddPlayer}>＋ Pair / reconnect a device</button>}
      <section class="seat-security">
        <h2>This device’s player tabs</h2>
        <p class="muted">Optional PINs keep each player’s private cards hidden when you pass this device around.</p>
        {localSeatIds.filter((seatId) => !seatId.startsWith('pending-')).map((seatId) => (
          <SeatPinRow
            key={seatId}
            seatId={seatId}
            protected={protectedSeatIds.includes(seatId)}
            onSet={(pin) => onSetPin(seatId, pin)}
            onRemove={() => onRemovePin(seatId)}
          />
        ))}
      </section>
      <div class="topology-section">
        <h2>How should screens work?</h2>
        <button
          class={`topology-option ${topology === 'symmetric' ? 'active' : ''}`}
          onClick={() => onTopologyChange('symmetric')}
        >
          <span>📱</span><span><strong>Player screens</strong><small>Everyone sees their own private view</small></span>
        </button>
        <button
          class={`topology-option ${topology === 'shared-board' ? 'active' : ''}`}
          onClick={() => onTopologyChange('shared-board')}
        >
          <span>📺</span><span><strong>Shared TV board</strong><small>One screen shows the whole table</small></span>
        </button>
      </div>
      {isHost
        ? <button class="button button-primary start-button" onClick={onStart} disabled={players.filter((player) => player.connected).length < 2}>{canJoinGame ? 'Resume game' : 'Start playing'}</button>
        : canJoinGame
          ? <button class="button button-primary start-button" onClick={onStart}>Join game</button>
          : <p class="muted start-waiting">Waiting for the host to start…</p>}
    </main>
  );
}

function SeatPinRow({
  seatId,
  protected: protectedSeat,
  onSet,
  onRemove,
}: {
  seatId: string;
  protected: boolean;
  onSet: (pin: string) => void;
  onRemove: () => void;
}) {
  const [pin, setPin] = useState('');
  const [showForm, setShowForm] = useState(false);

  return (
    <div class="seat-pin-row">
      <span>{seatId.startsWith('pending-') ? 'New seat' : `Player ${Number(seatId) + 1}`}</span>
      {protectedSeat ? (
        <>
          <span class="pin-status">PIN protected</span>
          <button class="text-button" onClick={onRemove}>Remove PIN</button>
        </>
      ) : showForm ? (
        <>
          <input
            type="password"
            inputMode="numeric"
            pattern="[0-9]*"
            minLength={4}
            maxLength={8}
            autoComplete="new-password"
            aria-label={`Set PIN for Player ${Number(seatId) + 1}`}
            placeholder="4–8 digit PIN"
            value={pin}
            onInput={(event) => setPin((event.currentTarget as HTMLInputElement).value)}
          />
          <button
            class="text-button"
            disabled={!/^\d{4,8}$/.test(pin)}
            onClick={() => { onSet(pin); setPin(''); setShowForm(false); }}
          >
            Save PIN
          </button>
          <button class="text-button" onClick={() => setShowForm(false)}>Cancel</button>
        </>
      ) : (
        <button class="text-button" onClick={() => setShowForm(true)}>Add optional PIN</button>
      )}
    </div>
  );
}
