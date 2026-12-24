import { INVALID_MOVE } from '../../engine/types';
import type { GameDefinition } from '../../engine/types';
import { shuffle } from '../../engine/constructs/deck';

export interface HighCardState {
  hands: Record<string, number[]>;
  played: Record<string, number | null>;
  scores: Record<string, number>;
  round: number;
}

export const highCardGame: GameDefinition<HighCardState> = {
  id: 'hotspot-high-card',
  name: 'hotspot-high-card',
  minPlayers: 2,
  maxPlayers: 8,
  setup: ({ playOrder, random }) => {
    const hands: Record<string, number[]> = {};
    const played: Record<string, number | null> = {};
    const scores: Record<string, number> = {};
    const cards = shuffle(Array.from({ length: 13 }, (_, index) => index + 1), random);
    for (let index = 0; index < playOrder.length; index += 1) {
      const playerID = playOrder[index];
      hands[playerID] = [cards[index]];
      played[playerID] = null;
      scores[playerID] = 0;
    }
    return { hands, played, scores, round: 1 };
  },
  moves: {
    playCard: ({ G, playerID }) => {
      if (G.played[playerID] !== null || !G.hands[playerID]?.length) return INVALID_MOVE;
      const card = G.hands[playerID][0];
      const played = { ...G.played, [playerID]: card };
      const playedCards = Object.values(played).filter((value): value is number => value !== null);
      let scores = G.scores;
      if (playedCards.length === Object.keys(G.hands).length) {
        const highest = Math.max(...playedCards);
        const winnerId = Object.entries(played).find(([, value]) => value === highest)?.[0];
        if (winnerId) scores = { ...scores, [winnerId]: scores[winnerId] + 1 };
      }
      return { ...G, hands: { ...G.hands, [playerID]: [] }, played, scores };
    },
  },
  endIf: ({ G }) => Object.values(G.played).every((card) => card !== null),
  playerView: ({ G, playerID }) => ({
    ...G,
    hands: Object.fromEntries(
      Object.entries(G.hands).map(([id, hand]) => [id, id === playerID ? hand : hand.length]),
    ),
  }),
};
