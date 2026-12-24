import { cleanup, render, screen } from '@testing-library/preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GameEngine } from '../../engine/GameEngine';
import { unoGame } from './game';
import type { UnoPlayerViewState, UnoState } from './game';
import { UnoView } from './UnoView';

afterEach(cleanup);

function renderUnoResult(overrides: Partial<UnoState>) {
  const engine = new GameEngine<UnoState>(unoGame, 3, undefined, () => 0.25);
  Object.assign(engine.getState().G, overrides);
  const playerID = '0';
  render(
    <UnoView
      G={engine.getPlayerView(playerID).G as UnoPlayerViewState}
      ctx={engine.getState().ctx}
      playerID={playerID}
      playerNames={{ '1': 'Alexandra Longname' }}
      topology="symmetric"
      onMove={vi.fn()}
    />,
  );
}

describe('UnoView results', () => {
  it('shows the seat ring in play order and marks reverse direction', () => {
    renderUnoResult({ direction: -1 });

    const seats = screen.getByLabelText('Players around the table');
    expect(seats.children).toHaveLength(3);
    expect(seats.children[1].getAttribute('aria-label')).toBe('Alexandra Longname, 7 cards');
    expect(seats.children[1].querySelectorAll('.uno-seat-cardbacks i')).toHaveLength(3);
    expect(screen.getByLabelText('Play direction: counterclockwise')).toBeTruthy();
  });

  it('shows the round winner and a clear wait state to other players', () => {
    renderUnoResult({ roundOver: true, roundWinner: '1' });

    expect(screen.getByRole('heading', { name: 'Alexandra Longname wins the round!' })).toBeTruthy();
    expect(screen.getByText('Waiting for Alexandra Longname to start the next round.')).toBeTruthy();
  });

  it('shows named winners in the match result for other players', () => {
    renderUnoResult({ matchWinners: ['1'] });

    expect(screen.getByRole('heading', { name: 'Alexandra Longname wins!' })).toBeTruthy();
  });
});
