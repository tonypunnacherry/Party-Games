import { describe, expect, it } from 'vitest';
import { GameEngine } from '../../engine/GameEngine';
import { highCardGame } from './game';

describe('Hotspot High-Card', () => {
  it('keeps unplayed cards private and scores the winner after all turns', () => {
    const engine = new GameEngine(highCardGame, 2, undefined, () => 0);
    const initialHands = engine.getState().G.hands;
    const firstView = engine.getPlayerView('0').G as {
      hands: Record<string, number[] | number>;
    };
    expect(firstView.hands['0']).toEqual(initialHands['0']);
    expect(typeof firstView.hands['0']).toBe('object');
    expect(firstView.hands['1']).toBe(1);

    engine.dispatch('0', 'playCard');
    expect(engine.getState().ctx.currentPlayer).toBe('1');
    engine.dispatch('1', 'playCard');
    expect(engine.getState().ctx.gameover).toBe(true);
    const winner = Object.entries(initialHands).find(([, hand]) =>
      hand[0] === Math.max(...Object.values(initialHands).map((value) => value[0])),
    )?.[0];
    expect(winner).toBeDefined();
    expect(engine.getState().G.scores[winner ?? '']).toBe(1);
  });
});
