import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GameEngine } from '../../engine/GameEngine';
import { imposterGame } from './game';
import type { ImposterPlayerView, ImposterState } from './game';
import { ImposterView } from './ImposterView';

afterEach(cleanup);

describe('ImposterView private word reminder', () => {
  it('lets each seat reveal their own prompt during discussion without revealing the imposter word', () => {
    const engine = new GameEngine<ImposterState>(imposterGame, 4, undefined, () => 0.25);
    for (const id of engine.getState().ctx.playOrder) engine.dispatch(id, 'revealReady');

    const { ctx } = engine.getState();
    const imposterID = engine.getState().G.imposters[0];
    const crewID = ctx.playOrder.find((id) => id !== imposterID)!;
    const secretWord = engine.getState().G.secretWord;
    const category = engine.getState().G.category;
    const commonProps = {
      ctx,
      playerNames: {},
      topology: 'symmetric' as const,
      onMove: vi.fn(),
    };
    const viewFor = (playerID: string) => (
      <ImposterView
        {...commonProps}
        G={engine.getPlayerView(playerID).G as ImposterPlayerView}
        playerID={playerID}
      />
    );

    const { rerender } = render(viewFor(crewID));
    fireEvent.click(screen.getByRole('button', { name: 'Show my category & word' }));
    expect(screen.getByText(category)).toBeTruthy();
    expect(screen.getByText(secretWord)).toBeTruthy();

    rerender(viewFor(imposterID));
    expect(screen.queryByText(secretWord)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Show my category & role' }));
    expect(screen.getByText(category)).toBeTruthy();
    expect(screen.getByText('You are the imposter. You were not given the word.')).toBeTruthy();
    expect(screen.queryByText(secretWord)).toBeNull();

    rerender(viewFor(crewID));
    expect(screen.getByRole('button', { name: 'Show my category & word' })).toBeTruthy();
    expect(screen.queryByText(secretWord)).toBeNull();
  });
});
