import { describe, expect, it } from 'vitest';
import { GameEngine } from '../../engine/GameEngine';
import { imposterGame } from './game';
import type { ImposterPlayerView, ImposterState } from './game';

function engineFor(settings: Record<string, string | number | boolean> = {}) {
  return new GameEngine<ImposterState>(imposterGame, 4, undefined, () => 0.25, settings);
}

function acknowledgeAll(engine: GameEngine<ImposterState>) {
  for (const id of engine.getState().ctx.playOrder) {
    engine.dispatch(id, 'revealReady');
  }
}

function giveClues(engine: GameEngine<ImposterState>, prefix = 'clue') {
  for (const id of engine.getState().ctx.playOrder) {
    engine.dispatch(id, 'submitClue', [`${prefix}-${id}`]);
  }
}

function startVote(engine: GameEngine<ImposterState>) {
  engine.dispatch(engine.getState().ctx.currentPlayer, 'startVote');
}

describe('Imposter Word', () => {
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

  it('allows multiple clue rounds with the same word and roles before one final vote', () => {
    const engine = engineFor();
    const firstGame = engine.getState().G;
    acknowledgeAll(engine);
    expect(engine.getState().ctx.phase).toBe('clue');
    giveClues(engine, 'first');
    expect(engine.getState().ctx.phase).toBe('clueEnd');
    engine.dispatch(engine.getState().ctx.currentPlayer, 'nextClueRound');
    expect(engine.getState().ctx.phase).toBe('clue');
    expect(engine.getState().G.clueRound).toBe(2);
    expect(engine.getState().G.secretWord).toBe(firstGame.secretWord);
    expect(engine.getState().G.imposters).toEqual(firstGame.imposters);
    giveClues(engine, 'second');
    expect(engine.getState().G.clueHistory).toEqual([
      { '0': 'first-0', '1': 'first-1', '2': 'first-2', '3': 'first-3' },
    ]);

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
    giveClues(engine);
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
    giveClues(engine);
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
    giveClues(engine);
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
    const engine = engineFor({ clueMode: 'typed' });
    acknowledgeAll(engine);
    expect(() => engine.dispatch('0', 'submitClue', [''])).toThrow();
    engine.dispatch('0', 'submitClue', ['alpha']);
    expect(() => engine.dispatch('0', 'submitClue', ['beta'])).toThrow();
    for (const id of ['1', '2', '3']) engine.dispatch(id, 'submitClue', [`clue-${id}`]);
    expect(() => engine.dispatch('0', 'castVote', ['0'])).toThrow();
    startVote(engine);
    engine.dispatch('0', 'castVote', ['1']);
    expect(() => engine.dispatch('0', 'castVote', ['2'])).toThrow();
  });

  it('lets in-person groups record spoken clues without typing them', () => {
    const engine = engineFor();
    acknowledgeAll(engine);
    for (const id of engine.getState().ctx.playOrder) engine.dispatch(id, 'submitClue', ['']);
    expect(engine.getState().ctx.phase).toBe('clueEnd');
    expect(Object.values(engine.getState().G.clues)).toEqual(['', '', '', '']);

    const typed = engineFor({ clueMode: 'typed' });
    acknowledgeAll(typed);
    expect(() => typed.dispatch('0', 'submitClue', [''])).toThrow();
  });

  it('can turn off clue tracking and voting for word distribution only', () => {
    const engine = engineFor({ trackClues: false, voting: false });
    acknowledgeAll(engine);
    expect(engine.getState().ctx.phase).toBe('clueEnd');
    expect(() => engine.dispatch('0', 'startVote')).toThrow();
    engine.dispatch(engine.getState().ctx.currentPlayer, 'nextGame');
    expect(engine.getState().ctx.phase).toBe('reveal');
    expect(engine.getState().G.gameNumber).toBe(2);
  });

  it('allows a new game after a voted game while keeping cumulative scores', () => {
    const engine = engineFor();
    acknowledgeAll(engine);
    giveClues(engine);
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
