import { describe, expect, it } from 'vitest';
import { GameEngine } from '../../engine/GameEngine';
import { createUnoDeck, unoGame } from './game';
import type { UnoCard, UnoState } from './game';

function redNumber(value: number, suffix = 'test'): UnoCard {
  return { id: `red-${value}-${suffix}`, color: 'red', kind: 'number', value };
}

function setUnoHands(
  engine: GameEngine<UnoState>,
  hands: Record<string, UnoCard[]>,
  topCard: UnoCard = redNumber(1, 'top'),
) {
  const G = engine.getState().G;
  G.hands = hands;
  G.discardPile = [topCard];
  G.drawPile = [];
  G.activeColor = topCard.color === 'wild' ? 'red' : topCard.color;
  G.direction = 1;
  G.nextPlayerID = null;
  G.pendingDrawnCardId = null;
  G.unoPending = null;
}

describe('Four-Color Shed', () => {
  it('creates a standard 108-card deck and conserves every card', () => {
    const deck = createUnoDeck();
    expect(deck).toHaveLength(108);
    expect(new Set(deck.map((card) => card.id)).size).toBe(108);

    for (const engine of [
      new GameEngine(unoGame, 2, undefined, () => 0.5),
      new GameEngine(unoGame, 8, undefined, () => 0.25),
    ]) {
      const G = engine.getState().G as UnoState;
      const cards = [
        ...Object.values(G.hands).flat(),
        ...G.drawPile,
        ...G.discardPile,
      ];
      expect(cards).toHaveLength(108);
      expect(new Set(cards.map((card) => card.id)).size).toBe(108);
    }
  });

  it('keeps opponent hands private and exposes only public information', () => {
    const engine = new GameEngine(unoGame, 3, undefined, () => 0.5);
    const view = engine.getPlayerView('0').G as {
      hands: Record<string, UnoCard[] | number>;
      topCard: UnoCard;
    };
    expect(Array.isArray(view.hands['0'])).toBe(true);
    expect(view.hands['1']).toBe(7);
    expect(view.hands['2']).toBe(7);
    expect(view.topCard).toBeDefined();
  });

  it('draws one and may play only the drawn card', () => {
    const engine = new GameEngine(unoGame, 2, undefined, () => 0.5);
    const G = engine.getState().G;
    G.hands['0'] = [redNumber(5)];
    G.hands['1'] = [redNumber(9, 'opponent')];
    G.discardPile = [redNumber(3, 'top')];
    G.activeColor = 'red';
    G.drawPile = [
      { id: 'drawn-wild', color: 'wild', kind: 'wild' },
      { id: 'drawn-red', color: 'red', kind: 'number', value: 7 },
    ];

    engine.dispatch('0', 'drawCard');
    expect(engine.getState().G.pendingDrawnCardId).toBe('drawn-red');
    expect(engine.getState().G.hands['0']).toHaveLength(2);
    expect(engine.getState().ctx.currentPlayer).toBe('0');
    expect(() => engine.dispatch('0', 'playCard', ['drawn-red'])).not.toThrow();
  });

  it('recycles the discard pile without mutating prior state', () => {
    const engine = new GameEngine(unoGame, 2, undefined, () => 0.5);
    const G = engine.getState().G;
    G.drawPile = [];
    G.discardPile = [redNumber(1, 'recycle'), redNumber(2, 'top')];
    G.activeColor = 'red';

    engine.dispatch('0', 'drawCard');

    expect(G.drawPile).toEqual([]);
    expect(G.discardPile).toHaveLength(2);
    expect(engine.getState().G.drawPile).toEqual([]);
    expect(engine.getState().G.discardPile).toEqual([redNumber(2, 'top')]);
    expect(engine.getState().G.pendingDrawnCardId).toBe('red-1-recycle');
  });

  it('rejects wild draw four when a matching-color card is held', () => {
    const engine = new GameEngine(unoGame, 2, undefined, () => 0.5);
    const G = engine.getState().G;
    G.hands['0'] = [
      { id: 'red-match', color: 'red', kind: 'number', value: 2 },
      { id: 'wild4', color: 'wild', kind: 'draw4' },
    ];
    G.discardPile = [redNumber(8, 'top')];
    G.activeColor = 'red';

    expect(() => engine.dispatch('0', 'playCard', ['wild4', 'blue']))
      .toThrow(/not valid/i);
  });

  it('applies skip, reverse, and two-player reverse correctly', () => {
    const skipEngine = new GameEngine(unoGame, 3, undefined, () => 0.5);
    const skipG = skipEngine.getState().G;
    skipG.hands['0'] = [
      { id: 'skip-red', color: 'red', kind: 'skip' },
      redNumber(7, 'keep'),
    ];
    skipG.discardPile = [redNumber(1, 'top')];
    skipG.activeColor = 'red';
    skipEngine.dispatch('0', 'playCard', ['skip-red']);
    expect(skipEngine.getState().ctx.currentPlayer).toBe('2');

    const reverseEngine = new GameEngine(unoGame, 3, undefined, () => 0.5);
    const reverseG = reverseEngine.getState().G;
    reverseG.hands['0'] = [
      { id: 'reverse-red', color: 'red', kind: 'reverse' },
      redNumber(7, 'keep'),
    ];
    reverseG.discardPile = [redNumber(1, 'top')];
    reverseG.activeColor = 'red';
    reverseEngine.dispatch('0', 'playCard', ['reverse-red']);
    expect(reverseEngine.getState().G.direction).toBe(-1);
    expect(reverseEngine.getState().ctx.currentPlayer).toBe('2');

    const twoEngine = new GameEngine(unoGame, 2, undefined, () => 0.5);
    const twoG = twoEngine.getState().G;
    twoG.hands['0'] = [
      { id: 'reverse-two', color: 'red', kind: 'reverse' },
      redNumber(7, 'keep'),
    ];
    twoG.discardPile = [redNumber(1, 'top')];
    twoG.activeColor = 'red';
    twoEngine.dispatch('0', 'playCard', ['reverse-two']);
    expect(twoEngine.getState().ctx.currentPlayer).toBe('0');
  });

  it('chains reverses in four seats and keeps direction consistent after ordinary plays', () => {
    const engine = new GameEngine(unoGame, 4, undefined, () => 0.5);
    setUnoHands(engine, {
      '0': [
        { id: 'reverse-a', color: 'red', kind: 'reverse' },
        redNumber(8, 'a'),
        redNumber(9, 'a'),
      ],
      '1': [redNumber(2, 'b')],
      '2': [redNumber(3, 'c'), redNumber(6, 'c')],
      '3': [
        { id: 'reverse-b', color: 'red', kind: 'reverse' },
        redNumber(4, 'd'),
        redNumber(5, 'd'),
      ],
    });
    engine.getState().G.hands['1'].push(redNumber(7, 'b'));

    engine.dispatch('0', 'playCard', ['reverse-a']);
    expect(engine.getState().G.direction).toBe(-1);
    expect(engine.getState().ctx.currentPlayer).toBe('3');

    engine.dispatch('3', 'playCard', ['reverse-b']);
    expect(engine.getState().G.direction).toBe(1);
    expect(engine.getState().ctx.currentPlayer).toBe('0');

    engine.dispatch('0', 'playCard', ['red-8-a']);
    expect(engine.getState().ctx.currentPlayer).toBe('1');
    engine.dispatch('1', 'playCard', ['red-2-b']);
    engine.dispatch('2', 'playCard', ['red-3-c']);
    engine.dispatch('3', 'playCard', ['red-4-d']);
    expect(engine.getState().ctx.currentPlayer).toBe('0');
    expect(engine.getState().G.direction).toBe(1);
  });

  it('lets a two-player reverse skip the opponent, including consecutive reverses', () => {
    const engine = new GameEngine(unoGame, 2, undefined, () => 0.5);
    setUnoHands(engine, {
      '0': [
        { id: 'reverse-a', color: 'red', kind: 'reverse' },
        { id: 'reverse-b', color: 'blue', kind: 'reverse' },
        { id: 'blue-3', color: 'blue', kind: 'number', value: 3 },
        { id: 'blue-7', color: 'blue', kind: 'number', value: 7 },
      ],
      '1': [
        { id: 'blue-5', color: 'blue', kind: 'number', value: 5 },
        { id: 'blue-6', color: 'blue', kind: 'number', value: 6 },
      ],
    });

    engine.dispatch('0', 'playCard', ['reverse-a']);
    expect(engine.getState().G.direction).toBe(-1);
    expect(engine.getState().ctx.currentPlayer).toBe('0');

    engine.dispatch('0', 'playCard', ['reverse-b']);
    expect(engine.getState().G.direction).toBe(1);
    expect(engine.getState().ctx.currentPlayer).toBe('0');

    engine.dispatch('0', 'playCard', ['blue-3']);
    expect(engine.getState().ctx.currentPlayer).toBe('1');
    engine.dispatch('1', 'playCard', ['blue-5']);
    expect(engine.getState().ctx.currentPlayer).toBe('0');
  });

  it('applies a reverse drawn on the current turn and follows the reversed order', () => {
    const engine = new GameEngine(unoGame, 3, undefined, () => 0.5);
    setUnoHands(engine, {
      '0': [{ id: 'held-blue', color: 'blue', kind: 'number', value: 7 }],
      '1': [redNumber(4, 'one')],
      '2': [redNumber(5, 'two')],
    });
    engine.getState().G.drawPile = [
      { id: 'drawn-reverse', color: 'red', kind: 'reverse' },
    ];

    engine.dispatch('0', 'drawCard');
    expect(engine.getState().G.pendingDrawnCardId).toBe('drawn-reverse');
    engine.dispatch('0', 'playCard', ['drawn-reverse']);
    expect(engine.getState().G.direction).toBe(-1);
    expect(engine.getState().ctx.currentPlayer).toBe('2');
    expect(engine.getState().G.pendingDrawnCardId).toBeNull();
  });

  it('chains reverse, draw-two, and skip effects in the active direction', () => {
    const engine = new GameEngine(unoGame, 3, undefined, () => 0.5);
    setUnoHands(engine, {
      '0': [
        { id: 'reverse', color: 'red', kind: 'reverse' },
        { id: 'skip', color: 'red', kind: 'skip' },
        redNumber(5, 'zero'),
      ],
      '1': [redNumber(6, 'one'), redNumber(4, 'one-spare')],
      '2': [
        { id: 'draw-two', color: 'red', kind: 'draw2' },
        redNumber(7, 'two'),
      ],
    });
    engine.getState().G.drawPile = [redNumber(8, 'penalty-a'), redNumber(9, 'penalty-b')];

    engine.dispatch('0', 'playCard', ['reverse']);
    expect(engine.getState().ctx.currentPlayer).toBe('2');
    engine.dispatch('2', 'playCard', ['draw-two']);
    expect(engine.getState().G.hands['1']).toHaveLength(4);
    expect(engine.getState().ctx.currentPlayer).toBe('0');
    engine.dispatch('0', 'playCard', ['skip']);
    expect(engine.getState().ctx.currentPlayer).toBe('1');
    expect(engine.getState().G.direction).toBe(-1);
  });

  it('scores a final reverse before the next round resets direction', () => {
    const engine = new GameEngine(unoGame, 2, undefined, () => 0.5);
    setUnoHands(engine, {
      '0': [{ id: 'last-reverse', color: 'red', kind: 'reverse' }],
      '1': [
        redNumber(9, 'opponent'),
        { id: 'opponent-skip', color: 'blue', kind: 'skip' },
        { id: 'opponent-wild', color: 'wild', kind: 'wild' },
      ],
    });

    engine.dispatch('0', 'playCard', ['last-reverse']);
    expect(engine.getState().G.roundOver).toBe(true);
    expect(engine.getState().G.roundWinner).toBe('0');
    expect(engine.getState().G.direction).toBe(-1);
    expect(engine.getState().G.scores['0']).toBe(79);

    engine.dispatch('0', 'nextRound');
    expect(engine.getState().G.round).toBe(2);
    expect(engine.getState().G.direction).toBe(1);
    expect(engine.getState().ctx.currentPlayer).toBe('1');
  });

  it('applies draw penalties and does not allow stacking', () => {
    const engine = new GameEngine(unoGame, 3, undefined, () => 0.5);
    const G = engine.getState().G;
    G.hands['0'] = [
      { id: 'draw2-red', color: 'red', kind: 'draw2' },
      redNumber(7, 'keep'),
    ];
    G.hands['1'] = [redNumber(1, 'a'), redNumber(2, 'b')];
    G.discardPile = [redNumber(3, 'top')];
    G.activeColor = 'red';
    G.drawPile = [
      redNumber(4, 'draw-a'),
      redNumber(5, 'draw-b'),
      redNumber(6, 'draw-c'),
    ];

    engine.dispatch('0', 'playCard', ['draw2-red']);
    expect(engine.getState().G.hands['1']).toHaveLength(4);
    expect(engine.getState().ctx.currentPlayer).toBe('2');
  });

  it('requires a one-card call and supports catching it', () => {
    const engine = new GameEngine(unoGame, 2, undefined, () => 0.5);
    const initial = engine.getState().G;
    initial.hands['0'] = [redNumber(1, 'only'), redNumber(2, 'second')];
    initial.hands['1'] = [redNumber(3, 'opponent')];
    initial.discardPile = [redNumber(4, 'top')];
    initial.activeColor = 'red';

    engine.dispatch('0', 'announceUno');
    let G = engine.getState().G;
    engine.dispatch('0', 'playCard', ['red-2-second']);
    expect(engine.getState().G.unoPending).toBeNull();

    const catchEngine = new GameEngine(unoGame, 2, undefined, () => 0.5);
    G = catchEngine.getState().G;
    G.hands['0'] = [redNumber(1, 'one'), redNumber(2, 'two')];
    G.hands['1'] = [redNumber(3, 'opponent')];
    G.drawPile = [redNumber(5, 'd1'), redNumber(6, 'd2')];
    G.activeColor = 'red';
    G.discardPile = [redNumber(4, 'top')];
    catchEngine.dispatch('0', 'playCard', ['red-2-two']);
    expect(catchEngine.getState().G.unoPending).toBe('0');
    catchEngine.dispatch('1', 'catchUno', ['0']);
    expect(catchEngine.getState().G.hands['0']).toHaveLength(3);
  });

  it('scores remaining cards and ends a match at the target', () => {
    const engine = new GameEngine(unoGame, 2, undefined, () => 0.5, { targetScore: 300 });
    const G = engine.getState().G;
    G.targetScore = 79;
    G.hands['0'] = [redNumber(1, 'winner')];
    G.hands['1'] = [
      redNumber(9, 'nine'),
      { id: 'skip', color: 'yellow', kind: 'skip' },
      { id: 'wild', color: 'wild', kind: 'draw4' },
    ];
    G.discardPile = [redNumber(2, 'top')];
    G.activeColor = 'red';

    engine.dispatch('0', 'playCard', ['red-1-winner']);
    expect(engine.getState().G.scores['0']).toBe(79);
    expect(engine.getState().ctx.gameover).toEqual({ winners: ['0'] });
  });

  it('applies a final Draw Two before scoring and rejects actions after the round ends', () => {
    const engine = new GameEngine(unoGame, 2, undefined, () => 0.5, { targetScore: 500 });
    const G = engine.getState().G;
    G.hands['0'] = [{ id: 'last-draw2', color: 'red', kind: 'draw2' }];
    G.hands['1'] = [redNumber(1, 'held')];
    G.discardPile = [redNumber(4, 'top')];
    G.drawPile = [redNumber(2, 'penalty-a'), redNumber(3, 'penalty-b')];
    G.activeColor = 'red';

    engine.dispatch('0', 'playCard', ['last-draw2']);

    expect(engine.getState().G.hands['1']).toHaveLength(3);
    expect(engine.getState().G.scores['0']).toBe(6);
    expect(engine.getState().G.roundOver).toBe(true);
    expect(() => engine.dispatch('0', 'drawCard')).toThrow();
  });
});
