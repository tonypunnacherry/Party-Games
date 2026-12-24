import { describe, expect, it } from 'vitest';
import { GameEngine } from '../../engine/GameEngine';
import { findGameRuntime } from '../catalog';
import { imposterGame } from './game';
import type { ImposterPlayerView, ImposterState } from './game';
import { IMPOSTER_WORDS } from './words';

function engineFor(settings: Record<string, string | number | boolean> = {}) {
  return new GameEngine<ImposterState>(imposterGame, 4, undefined, () => 0.25, settings);
}

function acknowledgeAll(engine: GameEngine<ImposterState>) {
  for (const id of engine.getState().ctx.playOrder) {
    engine.dispatch(id, 'revealReady');
  }
  expect(engine.getState().ctx.phase).toBe('clue');
}

function startVote(engine: GameEngine<ImposterState>) {
  engine.dispatch(engine.getState().ctx.playOrder[0], 'startVote');
}

describe('Imposter Word', () => {
  it('skips local seat delays during open clue and result phases', () => {
    const ctx = engineFor().getState().ctx;
    const requiresHandoff = findGameRuntime('imposter-word')!.requiresSeatHandoff;

    expect(requiresHandoff(ctx)).toBe(true);
    ctx.phase = 'clue';
    expect(requiresHandoff(ctx)).toBe(false);
    ctx.phase = 'clueEnd';
    expect(requiresHandoff(ctx)).toBe(false);
    ctx.phase = 'vote';
    expect(requiresHandoff(ctx)).toBe(true);
    ctx.phase = 'result';
    expect(requiresHandoff(ctx)).toBe(false);
  });

  it('provides a large dictionary of distinct, hinted words', () => {
    expect(IMPOSTER_WORDS.length).toBeGreaterThanOrEqual(150);
    expect(new Set(IMPOSTER_WORDS.map(({ word }) => word)).size).toBe(IMPOSTER_WORDS.length);
    expect(IMPOSTER_WORDS.every(({ category, hint }) => category.length > 0 && hint.length > 0)).toBe(true);
  });

  it('keeps roles and the secret word private in player views', () => {
    const engine = engineFor();
    const full = engine.getState().G;
    const imposterID = full.imposters[0];
    expect(full.roles[imposterID]).toBe('imposter');

    const imposterView = engine.getPlayerView(imposterID).G as ImposterPlayerView;
    expect(imposterView.ownRole).toBe('imposter');
    expect(imposterView.ownSecretWord).toBeNull();

    const crewID = engine.getState().ctx.playOrder.find((id) => !full.imposters.includes(id))!;
    const crewView = engine.getPlayerView(crewID).G as ImposterPlayerView;
    expect(crewView.ownRole).toBe('crew');
    expect(crewView.ownSecretWord).toBe(full.secretWord);
    expect(crewView).not.toHaveProperty('roles');
    expect(crewView).not.toHaveProperty('imposters');
  });

  it('does not assign the imposter to a fixed seat', () => {
    const imposterSeats = [0.25, 0.75].map((seed) =>
      new GameEngine(imposterGame, 4, undefined, () => seed).getState().G.imposters[0],
    );
    expect(new Set(imposterSeats).size).toBe(2);
  });

  it('allows open discussion and optional typed clues before the host chooses to vote', () => {
    const engine = engineFor();
    const firstGame = engine.getState().G;
    acknowledgeAll(engine);
    expect(engine.getState().G.clueRound).toBe(1);
    expect(engine.getState().G.secretWord).toBe(firstGame.secretWord);
    expect(engine.getState().G.imposters).toEqual(firstGame.imposters);

    engine.dispatch('2', 'submitClue', ['a typed clue']);
    expect(engine.getState().ctx.phase).toBe('clue');
    expect(engine.getState().G.clues).toEqual({ '2': ['a typed clue'] });
    expect(engine.getPlayerView('2').G).toMatchObject({ revealedImposters: null, revealedSecretWord: null });
    engine.dispatch('2', 'submitClue', ['another clue']);
    expect(engine.getState().G.clues['2']).toEqual(['a typed clue', 'another clue']);

    startVote(engine);
    const imposterID = firstGame.imposters[0];
    const otherID = engine.getState().ctx.playOrder.find((id) => id !== imposterID)!;
    for (const id of engine.getState().ctx.playOrder) {
      engine.dispatch(id, 'castVote', [id === imposterID ? otherID : imposterID]);
    }
    expect(engine.getState().ctx.phase).toBe('guess');
    engine.dispatch(imposterID, 'submitGuess', [firstGame.secretWord]);
    expect(engine.getState().G.guessCorrect).toBe(true);
    expect(engine.getState().G.roundWinner).toBe('imposter');
    expect(engine.getState().G.scores[imposterID]).toBe(1);
    expect(engine.getState().ctx.phase).toBe('result');
  });

  it('treats a tied or tied-for-top vote as no elimination and awards the group', () => {
    const engine = engineFor();
    acknowledgeAll(engine);
    startVote(engine);
    const votes: Record<string, string> = { '0': '1', '1': '0', '2': '1', '3': '0' };
    for (const id of engine.getState().ctx.playOrder) engine.dispatch(id, 'castVote', [votes[id]]);
    expect(engine.getState().ctx.phase).toBe('result');
    expect(engine.getState().G.tieVote).toBe(true);
    expect(engine.getState().G.identifiedPlayer).toBeNull();
    expect(engine.getState().G.roundWinner).toBe('group');
  });

  it('requires a majority rather than a unique plurality to identify an imposter', () => {
    const engine = new GameEngine(imposterGame, 5, undefined, () => 0.25, { imposters: 1 });
    acknowledgeAll(engine);
    startVote(engine);
    const [target, ...voters] = engine.getState().ctx.playOrder;
    const votes: Record<string, string> = {
      [target]: voters[0],
      [voters[0]]: target,
      [voters[1]]: target,
      [voters[2]]: voters[3],
      [voters[3]]: voters[1],
    };
    for (const id of engine.getState().ctx.playOrder) {
      engine.dispatch(id, 'castVote', [votes[id]]);
    }
    expect(engine.getState().ctx.phase).toBe('result');
    expect(engine.getState().G.identifiedPlayer).toBeNull();
    expect(engine.getState().G.tieVote).toBe(true);
  });

  it('awards the group when the identified player is not the imposter', () => {
    const engine = engineFor();
    acknowledgeAll(engine);
    startVote(engine);
    const target = engine.getState().ctx.playOrder.find((id) => !engine.getState().G.imposters.includes(id))!;
    const voters = engine.getState().ctx.playOrder.filter((id) => id !== target);
    const votes = Object.fromEntries(engine.getState().ctx.playOrder.map((id) => [
      id,
      id === target ? voters[0] : target,
    ]));
    for (const id of engine.getState().ctx.playOrder) engine.dispatch(id, 'castVote', [votes[id]]);
    expect(engine.getState().ctx.phase).toBe('result');
    expect(engine.getState().G.identifiedPlayer).toBe(target);
    expect(engine.getState().G.identifiedImposter).toBe(false);
    expect(engine.getState().G.roundWinner).toBe('group');
  });

  it('rejects invalid clues, duplicate votes, self-votes, and bad guesses', () => {
    const engine = engineFor();
    acknowledgeAll(engine);
    expect(() => engine.dispatch('0', 'submitClue', [''])).toThrow();
    engine.dispatch('0', 'submitClue', ['alpha']);
    engine.dispatch('0', 'submitClue', ['beta']);
    expect(engine.getState().G.clues['0']).toEqual(['alpha', 'beta']);
    expect(() => engine.dispatch('0', 'castVote', ['0'])).toThrow();
    startVote(engine);
    engine.dispatch('0', 'castVote', ['1']);
    expect(() => engine.dispatch('0', 'castVote', ['2'])).toThrow();
  });

  it('does not require spoken clue confirmations and can reveal the imposter at the host’s choice', () => {
    const engine = engineFor();
    acknowledgeAll(engine);
    expect(engine.getState().G.clues).toEqual({});
    engine.dispatch('0', 'revealImposter');
    expect(engine.getState().ctx.phase).toBe('result');
    expect(engine.getState().G.revealedEarly).toBe(true);
    const view = engine.getPlayerView('0').G as ImposterPlayerView;
    expect(view.revealedImposters).toEqual(engine.getState().G.imposters);
    expect(view.revealedSecretWord).toBe(engine.getState().G.secretWord);
  });

  it('keeps vote optional and lets the host deal a new word without voting', () => {
    const engine = engineFor();
    acknowledgeAll(engine);
    expect(engine.getState().ctx.phase).toBe('clue');
    engine.dispatch('0', 'nextGame');
    expect(engine.getState().ctx.phase).toBe('reveal');
    expect(engine.getState().G.gameNumber).toBe(2);
  });

  it('keeps host controls available during open discussion and rejects them from other seats', () => {
    const engine = engineFor();
    acknowledgeAll(engine);
    engine.dispatch('2', 'submitClue', ['optional clue']);
    expect(() => engine.dispatch('1', 'revealImposter')).toThrow();
    expect(engine.getState().ctx.phase).toBe('clue');
    engine.dispatch('0', 'startVote');
    expect(engine.getState().ctx.phase).toBe('vote');
  });

  it('lets only the host finish a clue round and start another one', () => {
    const engine = engineFor();
    acknowledgeAll(engine);
    engine.dispatch('1', 'submitClue', ['first clue']);
    engine.dispatch('1', 'submitClue', ['second clue']);

    expect(() => engine.dispatch('2', 'finishClueRound')).toThrow();
    engine.dispatch('0', 'finishClueRound');
    expect(engine.getState().ctx.phase).toBe('clueEnd');
    expect(engine.getState().G.clueHistory).toEqual([{ '1': ['first clue', 'second clue'] }]);
    expect(() => engine.dispatch('2', 'nextClueRound')).toThrow();
    engine.dispatch('0', 'nextClueRound');

    expect(engine.getState().ctx.phase).toBe('clue');
    expect(engine.getState().G.clueRound).toBe(2);
    expect(engine.getState().G.clues).toEqual({});
  });

  it('reveals an optional hint only to an imposter when enabled', () => {
    const engine = engineFor({ imposterHints: true });
    const imposterID = engine.getState().G.imposters[0];
    const crewID = engine.getState().ctx.playOrder.find((id) => id !== imposterID)!;

    expect(engine.getPlayerView(imposterID).G).toMatchObject({ imposterHintsEnabled: true });
    expect(engine.getPlayerView(imposterID).G).toHaveProperty(
      'imposterHint',
      IMPOSTER_WORDS.find(({ word }) => word === engine.getState().G.secretWord)?.hint,
    );
    expect(engine.getPlayerView(crewID).G).toHaveProperty('imposterHint', null);
  });

  it('allows a new game after a voted game while keeping cumulative scores', () => {
    const engine = engineFor();
    acknowledgeAll(engine);
    startVote(engine);
    const target = engine.getState().ctx.playOrder.find((id) =>
      !engine.getState().G.imposters.includes(id),
    )!;
    const other = engine.getState().ctx.playOrder.find((id) => id !== target)!;
    for (const id of engine.getState().ctx.playOrder) {
      engine.dispatch(id, 'castVote', [id === target ? other : target]);
    }
    expect(engine.getState().ctx.phase).toBe('result');
    const scores = engine.getState().G.scores;
    engine.dispatch(engine.getState().ctx.currentPlayer, 'nextGame');
    expect(engine.getState().ctx.phase).toBe('reveal');
    expect(engine.getState().G.gameNumber).toBe(2);
    expect(engine.getState().G.scores).toEqual(scores);
  });

  it('rejects impossible imposter settings', () => {
    expect(() => new GameEngine(imposterGame, 3, undefined, () => 0.5, { imposters: 3 }))
      .toThrow();
  });
});
