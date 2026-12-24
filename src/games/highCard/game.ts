import { INVALID_MOVE } from '../../engine/types';
import type { GameDefinition } from '../../engine/types';
import { shuffle } from '../../engine/constructs/deck';

export interface HighCardState {
  hands: Record<string, number[]>;
  played: Record<string, number | null>;
  scores: Record<string, number>;
  round: number;
  totalRounds: number;
  roundWinners: string[];
  matchWinners: string[];
}

const maxRounds = 13;

export const highCardGame: GameDefinition<HighCardState> = {
  id: 'hotspot-high-card',
  name: 'hotspot-high-card',
  minPlayers: 2,
  maxPlayers: 8,
  startingPhase: 'play',
  settings: {
    host: [{
      key: 'rounds',
      label: 'Rounds',
      description: 'How many rounds to play before the final results.',
      type: 'select',
      defaultValue: 13,
      options: [3, 5, 7, 13].map((value) => ({ label: String(value), value })),
    }],
    local: [{
      key: 'cardStyle',
      label: 'Card style',
      description: 'Choose how cards look on this device.',
      type: 'select',
      defaultValue: 'classic',
      options: [
        { label: 'Classic', value: 'classic' },
        { label: 'High contrast', value: 'high-contrast' },
      ],
    }],
  },
  setup: ({ playOrder, random, settings }) => {
    const hands: Record<string, number[]> = {};
    const played: Record<string, number | null> = {};
    const scores: Record<string, number> = {};
    for (const playerID of playOrder) {
      hands[playerID] = shuffle(Array.from({ length: maxRounds }, (_, index) => index + 1), random);
      played[playerID] = null;
      scores[playerID] = 0;
    }
    const totalRounds = settings.rounds;
    if (typeof totalRounds !== 'number') throw new TypeError('High Card rounds must be a number.');
    return { hands, played, scores, round: 1, totalRounds, roundWinners: [], matchWinners: [] };
  },
  moves: {},
  phases: {
    play: {
      moves: {
        playCard: ({ G, playerID }) => {
          if (G.played[playerID] !== null || !G.hands[playerID]?.length) return INVALID_MOVE;
          const card = G.hands[playerID][0];
          const played = { ...G.played, [playerID]: card };
          const playedCards = Object.values(played).filter((value): value is number => value !== null);
          let scores = G.scores;
          let roundWinners = G.roundWinners;
          if (playedCards.length === Object.keys(G.hands).length) {
            const highest = Math.max(...playedCards);
            roundWinners = Object.entries(played)
              .filter(([, value]) => value === highest)
              .map(([id]) => id);
            scores = { ...scores };
            for (const winner of roundWinners) scores[winner] += 1;
          }
          return {
            ...G,
            hands: { ...G.hands, [playerID]: G.hands[playerID].slice(1) },
            played,
            scores,
            roundWinners,
          };
        },
      },
      endIf: ({ G }) => Object.values(G.played).every((card) => card !== null)
        ? { next: 'reveal' }
        : undefined,
    },
    reveal: {
      moves: {
        nextRound: ({ G, ctx }) => {
          if (G.round >= G.totalRounds) {
            const highScore = Math.max(...Object.values(G.scores));
            const matchWinners = Object.entries(G.scores)
              .filter(([, score]) => score === highScore)
              .map(([id]) => id);
            return { ...G, matchWinners };
          }
          return {
            ...G,
            round: G.round + 1,
            played: Object.fromEntries(ctx.playOrder.map((id) => [id, null])),
            roundWinners: [],
          };
        },
      },
      endIf: ({ G }) => G.matchWinners.length
        ? undefined
        : { next: 'play' },
    },
  },
  endIf: ({ G }) => G.matchWinners.length ? { winners: G.matchWinners } : undefined,
  playerView: ({ G, playerID }) => ({
    ...G,
    hands: Object.fromEntries(
      Object.entries(G.hands).map(([id, hand]) => [id, id === playerID ? hand : hand.length]),
    ),
  }),
};
