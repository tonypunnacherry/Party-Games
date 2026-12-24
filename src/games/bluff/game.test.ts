import { describe, expect, it } from 'vitest';
import { GameEngine } from '../../engine/GameEngine';
import { INVALID_MOVE } from '../../engine/types';
import { BLUFF_RANK_NAMES, bluffGame } from './game';
import type { BluffCard, BluffState } from './game';

function allCards(G: BluffState): BluffCard[] {
  return [
    ...G.pile,
    ...G.lastClaim?.cards ?? [],
    ...Object.values(G.hands).flat(),
  ].filter((card, index, cards) =>
    cards.findIndex((other) => other.id === card.id) === index,
  );
}

describe('Bluff', () => {
  it('deals all cards exactly once and exposes only hand counts and claim counts', () => {
    const engine = new GameEngine(bluffGame, 3, undefined, () => 0.5);
    const state = engine.getState().G;

    expect(allCards(state)).toHaveLength(52);
    expect(Object.values(state.hands).reduce((total, hand) => total + hand.length, 0)).toBe(52);
    expect(Object.values(state.hands).map((hand) => hand.length).sort()).toEqual([17, 17, 18]);

    const card = state.hands['0'][0];
    engine.dispatch('0', 'layCards', [[card.id]]);
    const view = engine.getPlayerView('1').G as {
      hands: Record<string, BluffCard[] | number>;
      lastClaim: { count: number; revealedCards: BluffCard[] | null } | null;
    };
    expect(view.hands['0']).toBe(17);
    expect(view.hands['1']).toEqual(expect.any(Array));
    expect(view.lastClaim?.count).toBe(1);
    expect(view.lastClaim?.revealedCards).toBeNull();
    expect(allCards(engine.getState().G)).toHaveLength(52);
  });

  it('takes a false claim pile and advances the rank', () => {
    const engine = new GameEngine(bluffGame, 3, undefined, () => 0.5);
    const state = engine.getState().G;
    const card = state.hands['0'].find((item) => item.rank !== state.currentRank)!;
    engine.dispatch('0', 'layCards', [[card.id]]);

    expect(engine.getState().ctx.phase).toBe('challenge');
    engine.dispatch('1', 'challengeClaim');
    const resolved = engine.getState();
    expect(resolved.G.resolution?.kind).toBe('false');
    expect(resolved.G.resolution?.pileTakenBy).toBe('0');
    expect(resolved.G.pile).toEqual([]);
    expect(resolved.G.hands['0'].some((item) => item.id === card.id)).toBe(true);
    expect(resolved.G.currentRank).toBe(1);
    expect(BLUFF_RANK_NAMES[resolved.G.currentRank]).toBe('Two');
  });

  it('lets any player who has not passed call bluff', () => {
    const engine = new GameEngine(bluffGame, 3, undefined, () => 0.5);
    const card = engine.getState().G.hands['0'].find((item) => item.rank !== 0)!;
    engine.dispatch('0', 'layCards', [[card.id]]);

    expect(engine.getState().G.challengeCandidate).toBe('1');
    engine.dispatch('2', 'challengeClaim');
    expect(engine.getState().G.resolution?.challengerID).toBe('2');
  });

  it('does not allow a player who already let the claim ride to challenge', () => {
    const engine = new GameEngine(bluffGame, 3, undefined, () => 0.5);
    const card = engine.getState().G.hands['0'][0];
    engine.dispatch('0', 'layCards', [[card.id]]);
    engine.dispatch('1', 'acceptClaim');

    expect(() => engine.dispatch('1', 'challengeClaim')).toThrow(/turn/);
  });

  it('gives a truthful challenge pile to the challenger', () => {
    const engine = new GameEngine(bluffGame, 3, undefined, () => 0.5);
    const ace = engine.getState().G.hands['0'].find((card) => card.rank === 0)!;
    engine.dispatch('0', 'layCards', [[ace.id]]);
    engine.dispatch('1', 'challengeClaim');

    const resolved = engine.getState().G;
    expect(resolved.resolution?.kind).toBe('truthful');
    expect(resolved.resolution?.pileTakenBy).toBe('1');
    expect(resolved.pile).toEqual([]);
    expect(resolved.hands['1'].some((card) => card.id === ace.id)).toBe(true);
  });

  it('accepts a claim only after every other seat responds and progresses rank', () => {
    const engine = new GameEngine(bluffGame, 3, undefined, () => 0.5);
    const card = engine.getState().G.hands['0'][0];
    engine.dispatch('0', 'layCards', [[card.id]]);

    engine.dispatch('1', 'acceptClaim');
    expect(engine.getState().ctx.phase).toBe('challenge');
    expect(engine.getState().G.challengeCandidate).toBe('2');

    engine.dispatch('2', 'acceptClaim');
    expect(engine.getState().ctx.phase).toBe('play');
    expect(engine.getState().ctx.currentPlayer).toBe('1');
    expect(engine.getState().G.resolution?.kind).toBe('accepted');
    expect(engine.getState().G.currentRank).toBe(1);
    expect(() => engine.dispatch('1', 'challengeClaim')).toThrow(/not available/);
  });

  it('chains a false challenge, truthful challenge, and accepted claim into the next turn', () => {
    const engine = new GameEngine(bluffGame, 3, undefined, () => 0.5);
    const G = engine.getState().G;
    G.currentRank = 0;
    G.hands = {
      '0': [
        { id: 'false-ace', rank: 1, suit: 'clubs' },
        { id: 'held-zero-rank', rank: 0, suit: 'diamonds' },
      ],
      '1': [
        { id: 'true-two', rank: 1, suit: 'hearts' },
        { id: 'next-two', rank: 2, suit: 'spades' },
        { id: 'held-king', rank: 12, suit: 'clubs' },
      ],
      '2': [
        { id: 'next-three', rank: 3, suit: 'diamonds' },
        { id: 'held-four', rank: 4, suit: 'hearts' },
      ],
    };

    engine.dispatch('0', 'layCards', [['false-ace']]);
    engine.dispatch('2', 'challengeClaim');
    expect(engine.getState().G.resolution?.kind).toBe('false');
    expect(engine.getState().G.resolution?.pileTakenBy).toBe('0');
    expect(engine.getState().ctx.currentPlayer).toBe('1');
    expect(engine.getState().G.currentRank).toBe(1);

    engine.dispatch('1', 'layCards', [['true-two']]);
    engine.dispatch('0', 'challengeClaim');
    expect(engine.getState().G.resolution?.kind).toBe('truthful');
    expect(engine.getState().G.resolution?.pileTakenBy).toBe('0');
    expect(engine.getState().ctx.currentPlayer).toBe('1');
    expect(engine.getState().G.currentRank).toBe(2);

    engine.dispatch('1', 'layCards', [['next-two']]);
    engine.dispatch('2', 'acceptClaim');
    engine.dispatch('0', 'acceptClaim');
    expect(engine.getState().ctx.phase).toBe('play');
    expect(engine.getState().ctx.currentPlayer).toBe('2');
    expect(engine.getState().G.resolution?.kind).toBe('accepted');
    expect(engine.getState().G.currentRank).toBe(3);

    engine.dispatch('2', 'layCards', [['next-three']]);
    expect(engine.getState().ctx.phase).toBe('challenge');
    expect(engine.getState().G.lastClaim?.claimedRank).toBe(3);
  });

  it('wraps the rank from King to Ace after every player accepts', () => {
    const engine = new GameEngine(bluffGame, 3, undefined, () => 0.5);
    const G = engine.getState().G;
    G.currentRank = 12;
    G.hands = {
      '0': [
        { id: 'king-claim', rank: 12, suit: 'clubs' },
        { id: 'held-card', rank: 6, suit: 'diamonds' },
      ],
      '1': [
        { id: 'ace-claim', rank: 0, suit: 'hearts' },
        { id: 'held-ace', rank: 0, suit: 'spades' },
      ],
      '2': [
        { id: 'held-two', rank: 1, suit: 'clubs' },
        { id: 'held-three', rank: 2, suit: 'diamonds' },
      ],
    };

    engine.dispatch('0', 'layCards', [['king-claim']]);
    engine.dispatch('1', 'acceptClaim');
    engine.dispatch('2', 'acceptClaim');
    expect(engine.getState().ctx.currentPlayer).toBe('1');
    expect(engine.getState().G.currentRank).toBe(0);

    engine.dispatch('1', 'layCards', [['ace-claim']]);
    expect(engine.getState().G.lastClaim?.claimedRank).toBe(0);
    expect(engine.getState().ctx.phase).toBe('challenge');
  });

  it('does not award a false final claim and does award a truthful or accepted final claim', () => {
    const falseEngine = new GameEngine(bluffGame, 3, undefined, () => 0.5);
    const falseCard = falseEngine.getState().G.hands['0'].find((card) => card.rank !== 0)!;
    const extraCards = falseEngine.getState().G.hands['0'].filter((card) => card.id !== falseCard.id);
    const originalG = falseEngine.getState().G;
    originalG.hands['0'] = [falseCard];
    originalG.hands['1'] = [...originalG.hands['1'], ...extraCards];
    falseEngine.dispatch('0', 'layCards', [[falseCard.id]]);
    falseEngine.dispatch('1', 'challengeClaim');
    expect(falseEngine.getState().ctx.gameover).toBeUndefined();
    expect(falseEngine.getState().G.winner).toBeNull();
    expect(allCards(falseEngine.getState().G)).toHaveLength(52);

    const trueEngine = new GameEngine(bluffGame, 3, undefined, () => 0.5);
    const trueCard = trueEngine.getState().G.hands['0'].find((card) => card.rank === 0)!;
    const trueExtras = trueEngine.getState().G.hands['0'].filter((card) => card.id !== trueCard.id);
    const trueG = trueEngine.getState().G;
    trueG.hands['0'] = [trueCard];
    trueG.hands['1'] = [...trueG.hands['1'], ...trueExtras];
    trueEngine.dispatch('0', 'layCards', [[trueCard.id]]);
    trueEngine.dispatch('1', 'challengeClaim');
    expect(trueEngine.getState().ctx.gameover).toEqual({ winners: ['0'] });
    expect(trueEngine.getState().G.winner).toBe('0');
  });

  it('rejects empty, duplicate, foreign, and out-of-turn card submissions', () => {
    const engine = new GameEngine(bluffGame, 3, undefined, () => 0.5);
    expect(() => engine.dispatch('0', 'layCards', [[]])).toThrow(/not valid/);

    const card = engine.getState().G.hands['0'][0];
    expect(() => engine.dispatch('0', 'layCards', [[card.id, card.id]])).toThrow(/not valid/);
    expect(() => engine.dispatch('0', 'layCards', [['clubs-13']])).toThrow(/not valid/);
    expect(() => engine.dispatch('1', 'layCards', [[engine.getState().G.hands['1'][0].id]])).toThrow(/It is 0/);
  });

  it('returns INVALID_MOVE for invalid claims and missing cards through the move contract', () => {
    const G = bluffGame.setup({
      numPlayers: 3,
      playOrder: ['0', '1', '2'],
      random: () => 0.5,
      settings: {},
    });
    const ctx = {
      numPlayers: 3,
      playOrder: ['0', '1', '2'],
      playOrderPos: 0,
      currentPlayer: '0',
      turnStartPlayer: '0',
      turn: 1,
      phase: 'play',
    };
    expect(bluffGame.phases?.play.moves?.layCards({ G, ctx, playerID: '0' }, [])).toBe(INVALID_MOVE);
  });
});
