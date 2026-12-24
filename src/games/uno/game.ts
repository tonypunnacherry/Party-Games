import { INVALID_MOVE } from '../../engine/types';
import type { EngineContext, GameDefinition, GameMoveContext, ScreenTopology } from '../../engine/types';

export type UnoColor = 'red' | 'yellow' | 'green' | 'blue';
export type UnoCardColor = UnoColor | 'wild';
export type UnoCardKind = 'number' | 'skip' | 'reverse' | 'draw2' | 'wild' | 'draw4';

export interface UnoCard {
  id: string;
  color: UnoCardColor;
  kind: UnoCardKind;
  value?: number;
}

export interface UnoState {
  hands: Record<string, UnoCard[]>;
  drawPile: UnoCard[];
  discardPile: UnoCard[];
  activeColor: UnoColor;
  scores: Record<string, number>;
  direction: 1 | -1;
  nextPlayerID: string | null;
  shuffleSeed: number;
  round: number;
  targetScore: number;
  roundWinner: string | null;
  roundOver: boolean;
  matchWinners: string[];
  unoPending: string | null;
  unoAnnounced: Record<string, boolean>;
  pendingDrawnCardId: string | null;
}

export interface UnoPlayerViewState {
  hands: Record<string, UnoCard[] | number>;
  drawPileCount: number;
  discardPileCount: number;
  topCard: UnoCard | null;
  activeColor: UnoColor;
  scores: Record<string, number>;
  direction: 1 | -1;
  round: number;
  targetScore: number;
  roundWinner: string | null;
  roundOver: boolean;
  matchWinners: string[];
  unoPending: string | null;
  unoAnnounced: Record<string, boolean>;
  pendingDrawnCardId: string | null;
}

export interface UnoProps {
  G: UnoPlayerViewState;
  ctx: EngineContext;
  playerID: string;
  playerNames: Readonly<Record<string, string>>;
  topology: ScreenTopology;
  onMove: (move: string, ...args: unknown[]) => void;
}

function step(G: UnoState, ctx: EngineContext, playerID: string, count = 1): string {
  const order = ctx.playOrder;
  let position = order.indexOf(playerID);
  for (let index = 0; index < count; index += 1) {
    position = (position + G.direction + order.length) % order.length;
  }
  return order[position];
}

export function createUnoDeck(): UnoCard[] {
  const colors: UnoColor[] = ['red', 'yellow', 'green', 'blue'];
  const deck: UnoCard[] = [];
  for (const color of colors) {
    deck.push({ id: `${color}-0`, color, kind: 'number', value: 0 });
    for (let value = 1; value <= 9; value += 1) {
      deck.push({ id: `${color}-${value}-a`, color, kind: 'number', value });
      deck.push({ id: `${color}-${value}-b`, color, kind: 'number', value });
    }
    for (const kind of ['skip', 'reverse', 'draw2'] as const) {
      deck.push({ id: `${color}-${kind}-a`, color, kind });
      deck.push({ id: `${color}-${kind}-b`, color, kind });
    }
  }
  for (let index = 0; index < 4; index += 1) {
    deck.push({ id: `wild-${index}`, color: 'wild', kind: 'wild' });
    deck.push({ id: `wild4-${index}`, color: 'wild', kind: 'draw4' });
  }
  return deck;
}

export function shuffleUnoDeck(cards: readonly UnoCard[], random: () => number = Math.random): UnoCard[] {
  const shuffled = [...cards];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(random() * (index + 1));
    [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
  }
  return shuffled;
}

export function isUnoCardPlayable(
  card: UnoCard,
  activeColor: UnoColor,
  topCard: UnoCard | null,
  hand: readonly UnoCard[] = [],
): boolean {
  if (card.kind === 'draw4') {
    return !hand.some((held) => held.color !== 'wild' && held.color === activeColor);
  }
  if (card.color === 'wild') return true;
  if (!topCard) return true;
  return card.color === activeColor ||
    (card.kind === topCard.kind && card.kind !== 'number') ||
    (card.kind === 'number' && topCard.kind === 'number' && card.value === topCard.value);
}

export function unoCardScore(card: UnoCard): number {
  if (card.kind === 'number') return card.value ?? 0;
  if (card.kind === 'draw2' || card.kind === 'skip' || card.kind === 'reverse') return 20;
  return 50;
}

export function unoCardLabel(card: UnoCard): string {
  if (card.kind === 'number') return String(card.value ?? '');
  if (card.kind === 'skip') return 'Skip';
  if (card.kind === 'reverse') return 'Reverse';
  if (card.kind === 'draw2') return '+2';
  if (card.kind === 'draw4') return '+4';
  return 'Wild';
}

function dealRound(
  playOrder: readonly string[],
  random: () => number,
): { hands: Record<string, UnoCard[]>; drawPile: UnoCard[]; discardPile: UnoCard[]; activeColor: UnoColor } {
  const deck = shuffleUnoDeck(createUnoDeck(), random);
  const hands: Record<string, UnoCard[]> = {};
  for (const playerID of playOrder) hands[playerID] = [];
  let cursor = 0;
  for (let cardIndex = 0; cardIndex < 7; cardIndex += 1) {
    for (const playerID of playOrder) {
      hands[playerID].push(deck[cursor]);
      cursor += 1;
    }
  }
  const remaining = deck.slice(cursor);
  let discardIndex = remaining.findIndex((card) => card.kind === 'number');
  if (discardIndex < 0) discardIndex = 0;
  const first = remaining[discardIndex];
  const drawPile = remaining.filter((_, index) => index !== discardIndex);
  const activeColor = first.color === 'wild' ? 'red' : first.color;
  return { hands, drawPile, discardPile: [first], activeColor };
}

function drawCards(G: UnoState, playerID: string, count: number): UnoState {
  const drawn: UnoCard[] = [];
  let drawPile = [...G.drawPile];
  let discardPile = [...G.discardPile];
  let shuffleSeed = G.shuffleSeed;
  for (let index = 0; index < count; index += 1) {
    if (drawPile.length === 0) {
      if (discardPile.length <= 1) break;
      const top = discardPile[discardPile.length - 1];
      shuffleSeed = (Math.imul(shuffleSeed, 1664525) + 1013904223) >>> 0;
      drawPile = shuffleUnoDeck(discardPile.slice(0, -1), pseudoRandom(shuffleSeed));
      discardPile = [top];
    }
    const card = drawPile.pop();
    if (card) drawn.push(card);
  }
  return {
    ...G,
    drawPile,
    discardPile,
    shuffleSeed,
    hands: { ...G.hands, [playerID]: [...G.hands[playerID], ...drawn] },
  };
}

function topCard(G: UnoState): UnoCard | null {
  return G.discardPile[G.discardPile.length - 1] ?? null;
}

function clearCatchWindow(G: UnoState): UnoState {
  return G.unoPending ? { ...G, unoPending: null } : G;
}

export const unoGame: GameDefinition<UnoState> = {
  id: 'uno',
  name: 'Four-Color Shed',
  minPlayers: 2,
  maxPlayers: 8,
  startingPhase: 'play',
  settings: {
    host: [{
      key: 'targetScore',
      label: 'Match target',
      description: 'Play rounds until a player reaches this score.',
      type: 'select',
      defaultValue: 500,
      options: [
        { label: '300 points', value: 300 },
        { label: '500 points', value: 500 },
        { label: '1000 points', value: 1000 },
      ],
    }],
  },
  setup: ({ playOrder, random, settings }) => {
    const targetScore = settings.targetScore;
    if (typeof targetScore !== 'number') throw new TypeError('UNO target score must be a number.');
    const shuffleSeed = Math.floor(random() * 0x100000000) >>> 0;
    const dealt = dealRound(playOrder, random);
    const scores = Object.fromEntries(playOrder.map((playerID) => [playerID, 0]));
    const unoAnnounced = Object.fromEntries(playOrder.map((playerID) => [playerID, false]));
    return {
      ...dealt,
      scores,
      direction: 1,
      nextPlayerID: null,
      shuffleSeed,
      round: 1,
      targetScore,
      roundWinner: null,
      roundOver: false,
      matchWinners: [],
      unoPending: null,
      unoAnnounced,
      pendingDrawnCardId: null,
    };
  },
  nextPlayer: (currentPlayer, playOrder, state) => {
    if (state.nextPlayerID && playOrder.includes(state.nextPlayerID)) return state.nextPlayerID;
    const position = playOrder.indexOf(currentPlayer);
    const persistedDirection = state.direction;
    return playOrder[(position + persistedDirection + playOrder.length) % playOrder.length];
  },
  moves: {},
  phases: {
    play: {
      moves: {
        playCard: ({ G, ctx, playerID }: GameMoveContext<UnoState>, cardID: unknown, chosenColor: unknown) => {
          if (G.roundOver) return INVALID_MOVE;
          if (typeof cardID !== 'string') return INVALID_MOVE;
          const hand = G.hands[playerID];
          const cardIndex = hand.findIndex((card) => card.id === cardID);
          if (cardIndex < 0) return INVALID_MOVE;
          if (G.pendingDrawnCardId !== null && G.pendingDrawnCardId !== cardID) return INVALID_MOVE;
          const card = hand[cardIndex];
          if (!isUnoCardPlayable(card, G.activeColor, topCard(G), hand)) return INVALID_MOVE;

          if (card.color === 'wild') {
            if (chosenColor !== 'red' && chosenColor !== 'yellow' && chosenColor !== 'green' && chosenColor !== 'blue') {
              return INVALID_MOVE;
            }
          } else if (chosenColor !== undefined) {
            return INVALID_MOVE;
          }

          let nextG = clearCatchWindow(G);
          const newHand = hand.filter((_, index) => index !== cardIndex);
          const hands = { ...nextG.hands, [playerID]: newHand };
          const activeColor: UnoColor = card.color === 'wild'
            ? chosenColor as UnoColor
            : card.color;
          nextG = {
            ...nextG,
            hands,
            discardPile: [...nextG.discardPile, card],
            activeColor,
            pendingDrawnCardId: null,
          };

          if (newHand.length === 1 && !nextG.unoAnnounced[playerID]) {
            nextG = { ...nextG, unoPending: playerID };
          }

          if (card.kind === 'skip') {
            const next = ctx.playOrder.length === 2
              ? playerID
              : step(nextG, ctx, playerID, 2);
            nextG = { ...nextG, nextPlayerID: next };
          } else if (card.kind === 'reverse') {
            nextG = { ...nextG, direction: nextG.direction === 1 ? -1 : 1 };
            const nextPlayerID = ctx.playOrder.length === 2
              ? playerID
              : step(nextG, ctx, playerID);
            nextG = { ...nextG, nextPlayerID };
          } else if (card.kind === 'draw2') {
            const victim = step(nextG, ctx, playerID);
            nextG = drawCards(nextG, victim, 2);
            nextG = { ...nextG, nextPlayerID: step(nextG, ctx, victim) };
          } else if (card.kind === 'draw4') {
            const victim = step(nextG, ctx, playerID);
            nextG = drawCards(nextG, victim, 4);
            nextG = { ...nextG, nextPlayerID: step(nextG, ctx, victim) };
          } else {
            nextG = { ...nextG, nextPlayerID: step(nextG, ctx, playerID) };
          }
          if (newHand.length === 0) {
            const roundScores = { ...nextG.scores };
            const roundScore = Object.entries(nextG.hands)
              .filter(([id]) => id !== playerID)
              .reduce((sum, [, remainingHand]) =>
                sum + remainingHand.reduce((handSum, remainingCard) => handSum + unoCardScore(remainingCard), 0), 0);
            roundScores[playerID] = (roundScores[playerID] ?? 0) + roundScore;
            const eligible = Object.entries(roundScores).filter(([, score]) => score >= nextG.targetScore);
            const highEligible = eligible.length
              ? Math.max(...eligible.map(([, score]) => score))
              : -1;
            const matchWinners = eligible
              .filter(([, score]) => score === highEligible)
              .map(([id]) => id);
            return {
              ...nextG,
              scores: roundScores,
              roundWinner: playerID,
              roundOver: true,
              matchWinners,
              nextPlayerID: playerID,
            };
          }
          return nextG;
        },

        drawCard: ({ G, ctx, playerID }: GameMoveContext<UnoState>) => {
          if (G.roundOver) return INVALID_MOVE;
          let nextG = clearCatchWindow(G);
          if (nextG.pendingDrawnCardId !== null) return INVALID_MOVE;
          nextG = drawCards(nextG, playerID, 1);
          const drawn = nextG.hands[playerID][nextG.hands[playerID].length - 1];
          if (drawn && isUnoCardPlayable(drawn, nextG.activeColor, topCard(nextG), nextG.hands[playerID])) {
            nextG = { ...nextG, pendingDrawnCardId: drawn.id, nextPlayerID: playerID };
          } else {
            nextG = { ...nextG, nextPlayerID: step(nextG, ctx, playerID) };
          }
          return nextG;
        },

        passTurn: ({ G, ctx, playerID }: GameMoveContext<UnoState>) => {
          if (G.roundOver || G.pendingDrawnCardId === null) return INVALID_MOVE;
          return {
            ...G,
            pendingDrawnCardId: null,
            nextPlayerID: step(G, ctx, playerID),
          };
        },

        passDrawnCard: ({ G, ctx, playerID }: GameMoveContext<UnoState>) =>
          unoGame.phases?.play.moves?.passTurn
            ? unoGame.phases.play.moves.passTurn({ G, ctx, playerID })
            : INVALID_MOVE,

        announceUno: ({ G, playerID }: GameMoveContext<UnoState>) => {
          if (G.roundOver || G.hands[playerID].length > 2 || G.unoAnnounced[playerID]) return INVALID_MOVE;
          return {
            ...G,
            unoAnnounced: { ...G.unoAnnounced, [playerID]: true },
            unoPending: G.unoPending === playerID ? null : G.unoPending,
            nextPlayerID: playerID,
          };
        },

        catchUno: ({ G, ctx, playerID }: GameMoveContext<UnoState>, targetID: unknown) => {
          if (G.roundOver || typeof targetID !== 'string' || G.unoPending !== targetID) return INVALID_MOVE;
          const nextG = drawCards(G, targetID, 2);
          return {
            ...nextG,
            unoPending: null,
            nextPlayerID: step(nextG, ctx, playerID),
          };
        },

        nextRound: ({ G, ctx, playerID }: GameMoveContext<UnoState>) => {
          if (!G.roundOver || G.matchWinners.length > 0) return INVALID_MOVE;
          if (G.roundWinner !== playerID) return INVALID_MOVE;
          const shuffleSeed = (Math.imul(G.shuffleSeed, 1664525) + G.round + 1013904223) >>> 0;
          const dealt = dealRound(ctx.playOrder, pseudoRandom(shuffleSeed));
          const unoAnnounced = Object.fromEntries(ctx.playOrder.map((id) => [id, false]));
          const nextG: UnoState = {
            ...G,
            ...dealt,
            direction: 1,
            round: G.round + 1,
            shuffleSeed,
            roundWinner: null,
            roundOver: false,
            matchWinners: [],
            unoPending: null,
            unoAnnounced,
            pendingDrawnCardId: null,
            nextPlayerID: null,
          };
          return { ...nextG, nextPlayerID: step(nextG, ctx, playerID) };
        },
      },
    },
  },
  endIf: ({ G }) => G.matchWinners.length ? { winners: G.matchWinners } : undefined,
  playerView: ({ G, playerID }) => ({
    hands: Object.fromEntries(
      Object.entries(G.hands).map(([id, hand]) => [id, id === playerID ? hand : hand.length]),
    ),
    drawPileCount: G.drawPile.length,
    discardPileCount: G.discardPile.length,
    topCard: topCard(G),
    activeColor: G.activeColor,
    scores: { ...G.scores },
    direction: G.direction,
    round: G.round,
    targetScore: G.targetScore,
    roundWinner: G.roundWinner,
    roundOver: G.roundOver,
    matchWinners: [...G.matchWinners],
    unoPending: G.unoPending,
    unoAnnounced: { ...G.unoAnnounced },
    pendingDrawnCardId: G.pendingDrawnCardId,
  }) as UnoPlayerViewState,
};

function pseudoRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}
