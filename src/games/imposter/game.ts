import { INVALID_MOVE } from '../../engine/types';
import type { GameDefinition, GameSettingValue } from '../../engine/types';
import { shuffle } from '../../engine/constructs/deck';
import { IMPOSTER_WORDS } from './words';

export type ImposterRole = 'imposter' | 'crew';
export type RoundWinner = 'imposter' | 'group';
export type ImposterClueMode = 'spoken' | 'typed';

export interface ImposterState {
  round: number;
  totalRounds: number;
  imposterCount: number;
  clueMode: ImposterClueMode;
  category: string;
  secretWord: string;
  randomSeed: number;
  roles: Record<string, ImposterRole>;
  imposters: string[];
  acknowledged: Record<string, boolean>;
  clues: Record<string, string>;
  votes: Record<string, string>;
  identifiedPlayer: string | null;
  identifiedImposter: boolean;
  tieVote: boolean;
  guesserId: string | null;
  guess: string | null;
  guessCorrect: boolean | null;
  roundWinner: RoundWinner | null;
  roundWinnerIds: string[];
  scores: Record<string, number>;
  matchWinners: string[];
  nextRoundRequested: boolean;
}

export interface ImposterPlayerView {
  round: number;
  totalRounds: number;
  imposterCount: number;
  clueMode: ImposterClueMode;
  category: string;
  ownRole: ImposterRole;
  ownSecretWord: string | null;
  acknowledged: Record<string, boolean>;
  clues: Record<string, string>;
  votes: Record<string, string>;
  identifiedPlayer: string | null;
  tieVote: boolean;
  guesserId: string | null;
  guess: string | null;
  guessCorrect: boolean | null;
  roundWinner: RoundWinner | null;
  roundWinnerIds: string[];
  scores: Record<string, number>;
  matchWinners: string[];
}

function settingNumber(settings: Readonly<Record<string, GameSettingValue>>, key: string, fallback: number): number {
  const value = settings[key];
  return typeof value === 'number' ? value : fallback;
}

function makeRound(
  playOrder: readonly string[],
  round: number,
  totalRounds: number,
  imposterCount: number,
  clueMode: ImposterClueMode,
  scores: Record<string, number>,
  random: () => number,
  randomSeed: number,
  matchWinners: string[] = [],
): ImposterState {
  const wordIndex = Math.floor(random() * IMPOSTER_WORDS.length);
  const word = IMPOSTER_WORDS[wordIndex];
  const roles: Record<string, ImposterRole> = {};
  playOrder.forEach((id) => { roles[id] = 'crew'; });
  const imposters = shuffle([...playOrder], random).slice(0, imposterCount);
  imposters.forEach((id) => { roles[id] = 'imposter'; });

  return {
    round,
    totalRounds,
    imposterCount,
    clueMode,
    category: word.category,
    secretWord: word.word,
    randomSeed,
    roles,
    imposters,
    acknowledged: Object.fromEntries(playOrder.map((id) => [id, false])),
    clues: {},
    votes: {},
    identifiedPlayer: null,
    identifiedImposter: false,
    tieVote: false,
    guesserId: null,
    guess: null,
    guessCorrect: null,
    roundWinner: null,
    roundWinnerIds: [],
    scores,
    matchWinners,
    nextRoundRequested: false,
  };
}

function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function winnerIds(G: ImposterState, winner: RoundWinner): string[] {
  return Object.entries(G.roles)
    .filter(([, role]) => winner === 'imposter' ? role === 'imposter' : role === 'crew')
    .map(([id]) => id);
}

export const imposterGame: GameDefinition<ImposterState> = {
  id: 'imposter-word',
  name: 'Imposter Word',
  minPlayers: 3,
  maxPlayers: 10,
  startingPhase: 'reveal',
  settings: {
    host: [
      {
        key: 'rounds',
        label: 'Rounds',
        description: 'How many rounds to play.',
        type: 'select',
        defaultValue: 3,
        options: [3, 5, 7].map((value) => ({ label: String(value), value })),
      },
      {
        key: 'imposters',
        label: 'Imposters',
        description: 'Number of players who receive no secret word.',
        type: 'select',
        defaultValue: 1,
        options: [1, 2].map((value) => ({ label: String(value), value })),
      },
      {
        key: 'clueMode',
        label: 'Clue style',
        description: 'Speak clues aloud together or type them.',
        type: 'select',
        defaultValue: 'spoken',
        options: [
          { label: 'Speak aloud', value: 'spoken' },
          { label: 'Type clues', value: 'typed' },
        ],
      },
    ],
  },
  setup: ({ numPlayers, playOrder, random, settings }) => {
    const totalRounds = settingNumber(settings, 'rounds', 3);
    const imposterCount = settingNumber(settings, 'imposters', 1);
    const clueMode = settings.clueMode;
    if (!Number.isInteger(totalRounds) || totalRounds < 1 || totalRounds > 7) {
      throw new RangeError('Imposter rounds must be from 1 to 7.');
    }
    if (!Number.isInteger(imposterCount) || imposterCount < 1 || imposterCount >= numPlayers) {
      throw new RangeError('Imposter count must leave at least one crew player.');
    }
    if (clueMode !== 'spoken' && clueMode !== 'typed') {
      throw new TypeError('Imposter clue style must be spoken or typed.');
    }
    const scores = Object.fromEntries(playOrder.map((id) => [id, 0]));
    const randomSeed = Math.floor(random() * 0x100000000) >>> 0;
    return makeRound(playOrder, 1, totalRounds, imposterCount, clueMode, scores, random, randomSeed);
  },
  moves: {},
  nextPlayer: (currentPlayer, playOrder) =>
    playOrder[(playOrder.indexOf(currentPlayer) + 1) % playOrder.length],
  firstPlayer: (playOrder) => playOrder[0],
  phases: {
    reveal: {
      moves: {
        revealReady: ({ G, playerID }) => {
          if (G.acknowledged[playerID]) return INVALID_MOVE;
          return { ...G, acknowledged: { ...G.acknowledged, [playerID]: true } };
        },
      },
      endIf: ({ G }) => Object.values(G.acknowledged).every(Boolean) ? { next: 'clue' } : undefined,
    },
    clue: {
      moves: {
        submitClue: ({ G, playerID }, clueArg) => {
          if (typeof clueArg !== 'string') return INVALID_MOVE;
          const clue = clueArg.trim();
          if (
            G.clueMode === 'typed' && !clue ||
            clue.length > 32 ||
            G.clues[playerID] !== undefined
          ) return INVALID_MOVE;
          return { ...G, clues: { ...G.clues, [playerID]: clue } };
        },
      },
      endIf: ({ G, ctx }) =>
        ctx.playOrder.every((id) => G.clues[id] !== undefined) ? { next: 'vote' } : undefined,
    },
    vote: {
      moves: {
        castVote: ({ G, ctx, playerID }, voteArg) => {
          if (typeof voteArg !== 'string') return INVALID_MOVE;
          if (G.votes[playerID] !== undefined) return INVALID_MOVE;
          if (!ctx.playOrder.includes(voteArg) || voteArg === playerID) return INVALID_MOVE;
          const votes = { ...G.votes, [playerID]: voteArg };
          let nextG: ImposterState = { ...G, votes };
          if (ctx.playOrder.every((id) => votes[id] !== undefined)) {
            const counts = new Map<string, number>();
            Object.values(votes).forEach((id) => counts.set(id, (counts.get(id) ?? 0) + 1));
            let highest = 0;
            let winners: string[] = [];
            counts.forEach((count, id) => {
              if (count > highest) {
                highest = count;
                winners = [id];
              } else if (count === highest) winners.push(id);
            });
            const hasMajority = winners.length === 1 && highest > ctx.numPlayers / 2;
            const identifiedPlayer = hasMajority ? winners[0] : null;
            const identifiedImposter = identifiedPlayer !== null && G.imposters.includes(identifiedPlayer);
            const tieVote = !hasMajority;
            nextG = {
              ...nextG,
              identifiedPlayer,
              identifiedImposter,
              tieVote,
              guesserId: identifiedImposter ? identifiedPlayer : null,
            };
            if (!identifiedImposter) {
              const roundWinnerIds = winnerIds(nextG, 'group');
              const scores = { ...nextG.scores };
              roundWinnerIds.forEach((id) => { scores[id] += 1; });
              nextG = {
                ...nextG,
                roundWinner: 'group',
                roundWinnerIds,
                scores,
              };
            }
          }
          return nextG;
        },
      },
      endIf: ({ G }) => {
        if (G.identifiedPlayer === null && G.tieVote) return { next: 'result' };
        if (G.identifiedPlayer !== null && !G.identifiedImposter) return { next: 'result' };
        if (G.identifiedImposter) return { next: 'guess' };
        return undefined;
      },
    },
    guess: {
      onBegin: ({ G, ctx }) => {
        if (G.guesserId) {
          ctx.currentPlayer = G.guesserId;
          ctx.turnStartPlayer = G.guesserId;
          ctx.playOrderPos = ctx.playOrder.indexOf(G.guesserId);
        }
        return G;
      },
      moves: {
        submitGuess: ({ G, playerID }, guessArg) => {
          if (typeof guessArg !== 'string') return INVALID_MOVE;
          if (playerID !== G.guesserId || G.guess !== null) return INVALID_MOVE;
          const guess = guessArg.trim();
          if (!guess || guess.length > 32) return INVALID_MOVE;
          const guessCorrect = guess.toLocaleLowerCase() === G.secretWord.toLocaleLowerCase();
          const roundWinner: RoundWinner = guessCorrect ? 'imposter' : 'group';
          const roundWinnerIds = winnerIds(G, roundWinner);
          const scores = { ...G.scores };
          roundWinnerIds.forEach((id) => { scores[id] += 1; });
          return {
            ...G,
            guess,
            guessCorrect,
            roundWinner,
            roundWinnerIds,
            scores,
          };
        },
      },
      endIf: ({ G }) => G.guessCorrect !== null ? { next: 'result' } : undefined,
    },
    result: {
      moves: {
        nextRound: ({ G, ctx }) => {
          if (G.round >= G.totalRounds) {
            const highScore = Math.max(...Object.values(G.scores));
            const matchWinners = Object.entries(G.scores)
              .filter(([, score]) => score === highScore)
              .map(([id]) => id);
            return { ...G, matchWinners };
          }
          const randomSeed = (Math.imul(G.randomSeed, 1664525) + G.round + 1013904223) >>> 0;
          const nextRound = makeRound(
            ctx.playOrder,
            G.round + 1,
            G.totalRounds,
            G.imposterCount,
            G.clueMode ?? 'spoken',
            G.scores,
            seededRandom(randomSeed),
            randomSeed,
          );
          return { ...nextRound, nextRoundRequested: true };
        },
      },
      endIf: ({ G }) => G.nextRoundRequested ? { next: 'reveal' } : undefined,
    },
  },
  endIf: ({ G }) => G.matchWinners.length
    ? { winners: G.matchWinners }
    : undefined,
  playerView: ({ G, playerID }) => {
    const ownRole = G.roles[playerID];
    return {
      round: G.round,
      totalRounds: G.totalRounds,
      imposterCount: G.imposterCount,
      clueMode: G.clueMode ?? 'spoken',
      category: G.category,
      ownRole,
      ownSecretWord: ownRole === 'crew' ? G.secretWord : null,
      acknowledged: G.acknowledged,
      clues: G.clues,
      votes: G.identifiedPlayer !== null || G.tieVote ? G.votes : {},
      identifiedPlayer: G.identifiedPlayer,
      tieVote: G.tieVote,
      guesserId: G.guesserId,
      guess: G.guess,
      guessCorrect: G.guessCorrect,
      roundWinner: G.roundWinner,
      roundWinnerIds: G.roundWinnerIds,
      scores: G.scores,
      matchWinners: G.matchWinners,
    };
  },
};
