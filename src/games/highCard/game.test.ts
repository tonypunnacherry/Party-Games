import { describe, expect, it } from 'vitest';
import { GameEngine } from '../../engine/GameEngine';
import { highCardGame } from './game';

describe('Hotspot High-Card', () => {
  it('keeps hands private and reveals a round before starting the next one', () => {
    const engine = new GameEngine(highCardGame, 2, undefined, () => 0.5);
    const initialHands = engine.getState().G.hands;
    const firstView = engine.getPlayerView('0').G as {
      hands: Record<string, number[] | number>;
    };

    expect(initialHands['0']).toHaveLength(13);
    expect(initialHands['1']).toHaveLength(13);
    expect(firstView.hands['0']).toEqual(initialHands['0']);
    expect(firstView.hands['1']).toBe(13);

    engine.dispatch('0', 'playCard');
    expect(engine.getState().ctx.currentPlayer).toBe('1');
    engine.dispatch('1', 'playCard');
    expect(engine.getState().ctx.phase).toBe('reveal');
    expect(engine.getState().G.round).toBe(1);
    expect(engine.getState().G.roundWinners).toEqual(['0', '1']);
    expect(Object.values(engine.getState().G.played).every((card) => card !== null)).toBe(true);

    engine.dispatch('0', 'nextRound');
    expect(engine.getState().ctx.phase).toBe('play');
    expect(engine.getState().G.round).toBe(2);
    expect(engine.getState().G.roundWinners).toEqual([]);
    expect(Object.values(engine.getState().G.played).every((card) => card === null)).toBe(true);
    expect(engine.getState().G.hands['0']).toHaveLength(12);
  });

  it('ends after 13 rounds and records the match winner', () => {
    const engine = new GameEngine(highCardGame, 2, undefined, () => 0.5);

    for (let round = 1; round <= 13; round += 1) {
      engine.dispatch('0', 'playCard');
      engine.dispatch('1', 'playCard');
      expect(engine.getState().ctx.phase).toBe('reveal');
      if (round < 13) engine.dispatch('0', 'nextRound');
    }

    expect(engine.getState().G.round).toBe(13);
    expect(engine.getState().ctx.gameover).toBeUndefined();
    engine.dispatch('0', 'nextRound');
    expect(engine.getState().ctx.gameover).toEqual({ winners: ['0', '1'] });
    expect(engine.getState().G.matchWinners).toEqual(['0', '1']);
  });

  it('uses the host-selected round count for the match length', () => {
    const engine = new GameEngine(highCardGame, 2, undefined, () => 0.5, { rounds: 3 });

    for (let round = 1; round <= 3; round += 1) {
      engine.dispatch('0', 'playCard');
      engine.dispatch('1', 'playCard');
      if (round < 3) engine.dispatch('0', 'nextRound');
    }

    expect(engine.getState().G.totalRounds).toBe(3);
    engine.dispatch('0', 'nextRound');
    expect(engine.getState().ctx.gameover).toEqual({ winners: ['0', '1'] });
  });

  it('chains a tied round, a solo win, and a final tie into a tied match result', () => {
    const engine = new GameEngine(highCardGame, 4, undefined, () => 0.5, { rounds: 3 });
    const G = engine.getState().G;
    G.hands = {
      '0': [1, 13, 5],
      '1': [8, 2, 6],
      '2': [8, 3, 9],
      '3': [5, 13, 9],
    };

    for (const id of engine.getState().ctx.playOrder) engine.dispatch(id, 'playCard');
    expect(engine.getState().ctx.phase).toBe('reveal');
    expect(engine.getState().G.roundWinners).toEqual(['1', '2']);
    expect(engine.getState().G.scores).toEqual({ '0': 0, '1': 1, '2': 1, '3': 0 });

    engine.dispatch('0', 'nextRound');
    for (const id of engine.getState().ctx.playOrder) engine.dispatch(id, 'playCard');
    expect(engine.getState().G.roundWinners).toEqual(['0', '3']);
    expect(engine.getState().G.scores).toEqual({ '0': 1, '1': 1, '2': 1, '3': 1 });

    engine.dispatch('0', 'nextRound');
    for (const id of engine.getState().ctx.playOrder) engine.dispatch(id, 'playCard');
    expect(engine.getState().G.roundWinners).toEqual(['2', '3']);
    expect(engine.getState().G.scores).toEqual({ '0': 1, '1': 1, '2': 2, '3': 2 });

    engine.dispatch('0', 'nextRound');
    expect(engine.getState().ctx.gameover).toEqual({ winners: ['2', '3'] });
    expect(engine.getState().G.matchWinners).toEqual(['2', '3']);
  });

  it('rejects duplicate and out-of-turn plays without changing the round', () => {
    const engine = new GameEngine(highCardGame, 3, undefined, () => 0.5);
    const initialHands = Object.fromEntries(
      Object.entries(engine.getState().G.hands).map(([id, hand]) => [id, [...hand]]),
    );

    engine.dispatch('0', 'playCard');
    expect(() => engine.dispatch('0', 'playCard')).toThrow();
    expect(() => engine.dispatch('2', 'playCard')).toThrow();
    expect(engine.getState().G.hands['0']).toHaveLength(12);
    expect(engine.getState().G.hands['1']).toEqual(initialHands['1']);
    expect(engine.getState().G.hands['2']).toEqual(initialHands['2']);
    expect(engine.getState().ctx.phase).toBe('play');
  });
});
