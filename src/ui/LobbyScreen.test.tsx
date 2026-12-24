import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LobbyScreen } from './LobbyScreen';

afterEach(cleanup);

describe('LobbyScreen player controls', () => {
  it('shows seat PIN controls, lost-connection warnings, and the change-game action', () => {
    const onChangeGame = vi.fn();
    render(
      <LobbyScreen
        players={[
          { id: '0', name: 'Mina', connected: true },
          { id: '1', name: 'Sam', connected: true, connectionInfo: { kind: 'same-wifi' } },
          { id: '2', name: 'Alex', connected: false, connectionLost: true },
        ]}
        localSeatIds={['0']}
        protectedSeatIds={[]}
        availableGames={[{ id: 'bluff', name: 'Bluff' }]}
        selectedGameId="bluff"
        gameName="Bluff"
        minPlayers={3}
        maxPlayers={8}
        hostSettingDefinitions={[]}
        hostGameSettings={{}}
        localSettingDefinitions={[]}
        localGameSettings={{}}
        generalSettings={{ topology: 'symmetric', reduceMotion: false, soundHaptics: false, theme: 'system' }}
        onHostSettingChange={vi.fn()}
        onGameChange={vi.fn()}
        onLocalSettingChange={vi.fn()}
        onGeneralSettingChange={vi.fn()}
        onAddPlayer={vi.fn()}
        onAddLocalSeat={vi.fn()}
        onSetPin={vi.fn()}
        onRemovePin={vi.fn()}
        onPlayerNameChange={vi.fn()}
        onStart={vi.fn()}
        onChangeGame={onChangeGame}
        onDiscardRoom={vi.fn()}
        isHost
        canAddSeats={false}
        canJoinGame
      />,
    );

    expect((screen.getByLabelText('Name for Mina') as HTMLInputElement).value).toBe('Mina');
    expect(screen.getByText('Likely online · same Wi-Fi')).toBeTruthy();
    expect(screen.getByText('Connection lost')).toBeTruthy();
    expect(screen.getByText(/Seat reserved.*rejoin from the same device/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Abandon match and choose another game' }));
    expect(onChangeGame).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole('button', { name: 'Set PIN for Mina' }));
    expect(screen.getByLabelText('Set PIN for Mina')).toBeTruthy();
  });
});
