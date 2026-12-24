import { useEffect, useState } from 'preact/hooks';
import type { GameSettingDefinition, GameSettingValue } from '../engine/types';
import type { GeneralLocalSettings } from '../engine/LocalSettingsStore';
import type { ConnectionInfo } from '../network/types';

export interface LobbyPlayer {
  id: string;
  name: string;
  connected: boolean;
  connectionLost?: boolean;
  connectionInfo?: ConnectionInfo;
}

interface LobbyScreenProps {
  players: LobbyPlayer[];
  localSeatIds: string[];
  protectedSeatIds: string[];
  availableGames: Array<{ id: string; name: string }>;
  selectedGameId: string;
  gameName: string;
  minPlayers: number;
  maxPlayers: number;
  hostSettingDefinitions: GameSettingDefinition[];
  hostGameSettings: Record<string, GameSettingValue>;
  localSettingDefinitions: GameSettingDefinition[];
  localGameSettings: Record<string, GameSettingValue>;
  generalSettings: GeneralLocalSettings;
  onHostSettingChange: (key: string, value: GameSettingValue) => void;
  onGameChange: (gameId: string) => void;
  onLocalSettingChange: (key: string, value: GameSettingValue) => void;
  onGeneralSettingChange: (key: keyof GeneralLocalSettings, value: GameSettingValue) => void;
  onAddPlayer: () => void;
  onAddLocalSeat: () => void;
  onSetPin: (seatId: string, pin: string) => void;
  onRemovePin: (seatId: string) => void;
  onPlayerNameChange: (seatId: string, name: string) => void;
  onStart: () => void;
  onChangeGame: () => void;
  onDiscardRoom: () => void;
  isHost: boolean;
  canAddSeats: boolean;
  canJoinGame: boolean;
  error?: string;
}

export function LobbyScreen({
  players,
  localSeatIds,
  protectedSeatIds,
  availableGames,
  selectedGameId,
  gameName,
  minPlayers,
  maxPlayers,
  hostSettingDefinitions,
  hostGameSettings,
  localSettingDefinitions,
  localGameSettings,
  generalSettings,
  onHostSettingChange,
  onGameChange,
  onLocalSettingChange,
  onGeneralSettingChange,
  onAddPlayer,
  onAddLocalSeat,
  onSetPin,
  onRemovePin,
  onPlayerNameChange,
  onStart,
  onChangeGame,
  onDiscardRoom,
  isHost,
  canAddSeats,
  canJoinGame,
  error,
}: LobbyScreenProps) {
  const connectedCount = players.filter((player) => player.connected).length;
  const canStart = canJoinGame || (connectedCount >= minPlayers && connectedCount <= maxPlayers);

  return (
    <section class="lobby-screen">
      <p class="eyebrow">{isHost ? 'YOUR ROOM' : 'YOU’RE IN'}</p>
      <h1>Party room</h1>
      {isHost && canAddSeats ? (
        <label class="game-picker setting-row">
          <span class="setting-copy"><strong>Choose a game</strong><small>Players can join before you start.</small></span>
          <select value={selectedGameId} onChange={(event) => onGameChange(event.currentTarget.value)}>
            {availableGames.map((game) => <option value={game.id} key={game.id}>{game.name}</option>)}
          </select>
        </label>
      ) : <p class="muted">{gameName} · {minPlayers}–{maxPlayers} players</p>}
      {error && <p class="error-message" role="alert">{error}</p>}
      <section class="lobby-status" aria-live="polite">
        {isHost ? (
          <>
            <strong>{connectedCount} {connectedCount === 1 ? 'player' : 'players'} connected</strong>
            <p>{canStart
              ? 'You have enough players. Start whenever you’re ready.'
              : `This game needs ${minPlayers}–${maxPlayers} players. Invite friends and their status will appear here.`}</p>
          </>
        ) : (
          <>
            <strong>{canJoinGame ? 'The host started the game' : 'Connected to the host'}</strong>
            <p>{canJoinGame ? 'Tap Join game when you’re ready.' : 'You’ll see everyone here. The host will start the game.'}</p>
          </>
        )}
      </section>
      <div class="player-list">
        <h2>Players <span>{connectedCount} joined</span></h2>
        {players.map((player) => {
          const localSeat = localSeatIds.includes(player.id) && !player.id.startsWith('pending-');
          return (
            <div class="player-row" key={player.id}>
              <span class="player-avatar">{player.name === 'You' || player.name.endsWith('(you)') ? '⭐' : '🙂'}</span>
              <div class="player-row-main">
                <div class="player-row-title">
                  {(isHost || localSeat) && !player.id.startsWith('pending-')
                    ? <PlayerNameField player={player} onSave={onPlayerNameChange} />
                    : <span class="player-name">{player.name}</span>}
                  <span class={`connection-state ${player.connected ? 'online' : ''} ${player.connectionLost ? 'lost' : ''}`}>
                    {player.connected ? 'Joined' : player.connectionLost ? 'Connection lost' : 'Not connected'}
                  </span>
                </div>
                {player.connectionLost && (
                  <small class="connection-warning" role="status">
                    Seat reserved. Rejoin from the same device and scan the host’s current invite code.
                  </small>
                )}
                {player.connected && player.connectionInfo && (
                  <small
                    class="connection-route"
                    title={player.connectionInfo.detail ?? 'Estimated from the WebRTC route; network type may be affected by VPNs or router policies.'}
                  >
                    {connectionKindLabel(player.connectionInfo.kind)}
                  </small>
                )}
                {localSeat && (
                  <SeatPinRow
                    seatName={player.name}
                    protected={protectedSeatIds.includes(player.id)}
                    onSet={(pin) => onSetPin(player.id, pin)}
                    onRemove={() => onRemovePin(player.id)}
                  />
                )}
              </div>
            </div>
          );
        })}
      </div>
      {isHost && <button class="button button-secondary add-player" onClick={onAddPlayer}>＋ Invite a player — show QR code</button>}
      {canAddSeats && <button class="button button-secondary add-player" onClick={onAddLocalSeat}>＋ Add another player on this device</button>}
      {hostSettingDefinitions.length > 0 && (
        <section class="lobby-settings">
          <h2>{gameName} settings <span>{isHost ? 'Host controls' : 'Set by host'}</span></h2>
          {hostSettingDefinitions.map((definition) => (
            <GameSettingControl
              key={definition.key}
              definition={definition}
              value={hostGameSettings[definition.key] ?? definition.defaultValue}
              disabled={!isHost || canJoinGame}
              onChange={(value) => onHostSettingChange(definition.key, value)}
            />
          ))}
        </section>
      )}
      {isHost
        ? (
          <>
            <button class="button button-primary start-button" onClick={onStart} disabled={!canStart}>
              {canJoinGame ? 'Resume game' : 'Start game'}
            </button>
            {canJoinGame && (
              <button class="button button-secondary change-game-button" onClick={onChangeGame}>
                Abandon match and choose another game
              </button>
            )}
            {!canStart && <p class="start-hint">This game needs {minPlayers}–{maxPlayers} connected players to start.</p>}
          </>
        )
        : canJoinGame
          ? <button class="button button-primary start-button" onClick={onStart}>Join game</button>
          : <p class="muted start-waiting">Waiting for the host to start…</p>}
      <section class="lobby-settings">
        <h2>Device settings <span>Only this device</span></h2>
        {generalSettingDefinitions.map(({ key, definition }) => (
          <GameSettingControl
            key={key}
            definition={definition}
            value={generalSettings[key]}
            onChange={(value) => onGeneralSettingChange(key, value)}
          />
        ))}
        {localSettingDefinitions.length > 0 && (
          <>
            <h3>{gameName} on this device</h3>
            {localSettingDefinitions.map((definition) => (
              <GameSettingControl
                key={definition.key}
                definition={definition}
                value={localGameSettings[definition.key] ?? definition.defaultValue}
                onChange={(value) => onLocalSettingChange(definition.key, value)}
              />
            ))}
          </>
        )}
      </section>
      {isHost && (
        <button class="text-button discard-room-button" onClick={onDiscardRoom}>
          End room and discard saved game
        </button>
      )}
    </section>
  );
}

function connectionKindLabel(kind: ConnectionInfo['kind']): string {
  switch (kind) {
    case 'checking': return 'Checking connection route…';
    case 'offline-hotspot': return 'Likely offline hotspot';
    case 'same-wifi': return 'Likely online · same Wi-Fi';
    case 'across-wifi': return 'Likely online · across Wi-Fi';
    case 'unknown': return 'Network type unknown';
  }
}

function PlayerNameField({
  player,
  onSave,
}: {
  player: LobbyPlayer;
  onSave: (seatId: string, name: string) => void;
}) {
  const [draft, setDraft] = useState(player.name);
  useEffect(() => setDraft(player.name), [player.name]);

  const save = () => {
    const name = draft.trim().slice(0, 24);
    if (name !== player.name) onSave(player.id, name);
  };

  return (
    <input
      class="player-name-input"
      type="text"
      maxLength={24}
      aria-label={`Name for ${player.name}`}
      value={draft}
      onInput={(event) => setDraft((event.currentTarget as HTMLInputElement).value)}
      onBlur={save}
      onKeyDown={(event) => {
        if (event.key === 'Enter') event.currentTarget.blur();
      }}
    />
  );
}

const generalSettingDefinitions: Array<{ key: keyof GeneralLocalSettings; definition: GameSettingDefinition }> = [
  {
    key: 'topology',
    definition: {
      key: 'topology',
      label: 'Screen layout',
      description: 'Choose what this device shows during play.',
      type: 'select',
      defaultValue: 'symmetric',
      options: [
        { label: 'Player screens', value: 'symmetric' },
        { label: 'Shared board', value: 'shared-board' },
      ],
    },
  },
  {
    key: 'reduceMotion',
    definition: {
      key: 'reduceMotion',
      label: 'Reduce motion',
      description: 'Use simpler transitions on this device.',
      type: 'toggle',
      defaultValue: false,
    },
  },
  {
    key: 'soundHaptics',
    definition: {
      key: 'soundHaptics',
      label: 'Sound and vibration',
      description: 'Play a short cue when a round or match ends.',
      type: 'toggle',
      defaultValue: false,
    },
  },
  {
    key: 'theme',
    definition: {
      key: 'theme',
      label: 'Theme',
      type: 'select',
      defaultValue: 'system',
      options: [
        { label: 'Use device setting', value: 'system' },
        { label: 'Light', value: 'light' },
        { label: 'Dark', value: 'dark' },
      ],
    },
  },
];

function GameSettingControl({
  definition,
  value,
  disabled = false,
  onChange,
}: {
  definition: GameSettingDefinition;
  value: GameSettingValue;
  disabled?: boolean;
  onChange: (value: GameSettingValue) => void;
}) {
  return (
    <label class="setting-row">
      <span class="setting-copy">
        <strong>{definition.label}</strong>
        {definition.description && <small>{definition.description}</small>}
      </span>
      {definition.type === 'toggle' ? (
        <input
          type="checkbox"
          checked={value === true}
          disabled={disabled}
          onChange={(event) => onChange((event.currentTarget as HTMLInputElement).checked)}
        />
      ) : definition.type === 'select' ? (
        <select
          value={String(value)}
          disabled={disabled}
          onChange={(event) => {
            const selected = definition.options.find((option) => String(option.value) === event.currentTarget.value);
            if (selected) onChange(selected.value);
          }}
        >
          {definition.options.map((option) => (
            <option value={String(option.value)} key={String(option.value)}>{option.label}</option>
          ))}
        </select>
      ) : (
        <input
          type="number"
          min={definition.min}
          max={definition.max}
          step={definition.step ?? 1}
          value={String(value)}
          disabled={disabled}
          onInput={(event) => {
            const next = Number((event.currentTarget as HTMLInputElement).value);
            if (Number.isFinite(next)) onChange(next);
          }}
        />
      )}
    </label>
  );
}

function SeatPinRow({
  seatName,
  protected: protectedSeat,
  onSet,
  onRemove,
}: {
  seatName: string;
  protected: boolean;
  onSet: (pin: string) => void;
  onRemove: () => void;
}) {
  const [pin, setPin] = useState('');
  const [showForm, setShowForm] = useState(false);

  return (
    <div class="seat-pin-row">
      {protectedSeat ? (
        <>
          <span class="pin-status">PIN set</span>
          <button class="text-button" aria-label={`Remove PIN for ${seatName}`} onClick={onRemove}>Remove PIN</button>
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
            aria-label={`Set PIN for ${seatName}`}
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
        <button class="text-button" aria-label={`Set PIN for ${seatName}`} onClick={() => setShowForm(true)}>Set PIN</button>
      )}
    </div>
  );
}
