import { INVALID_MOVE } from '../../engine/types';
import type { GameDefinition, GameSettingValue } from '../../engine/types';
import { shuffle } from '../../engine/constructs/deck';
import { IMPOSTER_WORDS } from './words';

export type ImposterRole = 'imposter' | 'crew';
export type RoundWinner = 'imposter' | 'group';
export type ImposterClueMode = 'spoken' | 'typed';
type ImposterPhase = 'reveal' | 'clue' | 'clueEnd' | 'vote' | 'guess' | 'result';

export interface ImposterState {
  gameNumber: number;
  clueRound: number;
  imposterCount: number;
  clueMode: ImposterClueMode;
  trackClues: boolean;
  votingEnabled: boolean;
  imposterHintsEnabled: boolean;
  category: string;
  secretWord: string;
  hint: string;
  randomSeed: number;
  roles: Record<string, ImposterRole>;
  imposters: string[];
  acknowledged: Record<string, boolean>;
  clues: Record<string, string[]>;
  clueHistory: Array<Record<string, string[]>>;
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
  transition: ImposterPhase | null;
  revealedEarly: boolean;
}

export interface ImposterPlayerView {
  gameNumber: number;
  clueRound: number;
  imposterCount: number;
  clueMode: ImposterClueMode;
  trackClues: boolean;
  votingEnabled: boolean;
  imposterHintsEnabled: boolean;
  category: string;
  ownRole: ImposterRole;
  ownSecretWord: string | null;
  imposterHint: string | null;
  revealedSecretWord: string | null;
  acknowledged: Record<string, boolean>;
  clues: Record<string, string[]>;
  clueHistory: Array<Record<string, string[]>>;
  votes: Record<string, string>;
  identifiedPlayer: string | null;
  tieVote: boolean;
  guesserId: string | null;
  guess: string | null;
  guessCorrect: boolean | null;
  roundWinner: RoundWinner | null;
  roundWinnerIds: string[];
  scores: Record<string, number>;
  revealedImposters: string[] | null;
  revealedEarly: boolean;
}

function settingNumber(settings: Readonly<Record<string, GameSettingValue>>, key: string, fallback: number): number {
  const value = settings[key];
  return typeof value === 'number' ? value : fallback;
}

function makeGame(
  playOrder: readonly string[],
  gameNumber: number,
  imposterCount: number,
  clueMode: ImposterClueMode,
  trackClues: boolean,
  votingEnabled: boolean,
  imposterHintsEnabled: boolean,
  scores: Record<string, number>,
  random: () => number,
  randomSeed: number,
): ImposterState {
  const wordIndex = Math.floor(random() * IMPOSTER_WORDS.length);
  const word = IMPOSTER_WORDS[wordIndex];
  const roles: Record<string, ImposterRole> = {};
  playOrder.forEach((id) => { roles[id] = 'crew'; });
  const imposters = shuffle([...playOrder], random).slice(0, imposterCount);
  imposters.forEach((id) => { roles[id] = 'imposter'; });

  return {
    gameNumber,
    clueRound: 1,
    imposterCount,
    clueMode,
    trackClues,
    votingEnabled,
    imposterHintsEnabled,
    category: word.category,
    secretWord: word.word,
    hint: word.hint,
    randomSeed,
    roles,
    imposters,
    acknowledged: Object.fromEntries(playOrder.map((id) => [id, false])),
    clues: {},
    clueHistory: [],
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
    transition: null,
    revealedEarly: false,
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

function nextGame(G: ImposterState, playOrder: readonly string[]): ImposterState {
  const randomSeed = (Math.imul(G.randomSeed, 1664525) + G.gameNumber + 1013904223) >>> 0;
  return {
    ...makeGame(
      playOrder,
      G.gameNumber + 1,
      G.imposterCount,
      G.clueMode,
      G.trackClues,
      G.votingEnabled,
      G.imposterHintsEnabled === true,
      G.scores,
      seededRandom(randomSeed),
      randomSeed,
    ),
    transition: 'reveal',
  };
}

function addTypedCluesToHistory(G: ImposterState): Array<Record<string, string[]>> {
  return Object.keys(G.clues).length > 0
    ? [...G.clueHistory, normalizeClues(G.clues)]
    : G.clueHistory;
}

function submitClue(G: ImposterState, playerID: string, clueArg: unknown): ImposterState | typeof INVALID_MOVE {
  if (typeof clueArg !== 'string') return INVALID_MOVE;
  const clue = clueArg.trim();
  if (!clue || clue.length > 32) return INVALID_MOVE;
  const priorClues = G.clues[playerID];
  const clues = Array.isArray(priorClues) ? priorClues : priorClues ? [priorClues] : [];
  return { ...G, clues: { ...G.clues, [playerID]: [...clues, clue] } };
}

function normalizeClues(clues: Record<string, string | string[]>): Record<string, string[]> {
  return Object.fromEntries(Object.entries(clues).map(([id, value]) => [
    id,
    Array.isArray(value) ? [...value] : [value],
  ]));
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
        key: 'imposters',
        label: 'Imposters',
        description: 'Number of players who receive no secret word.',
        type: 'select',
        defaultValue: 1,
        options: [1, 2].map((value) => ({ label: String(value), value })),
      },
      {
        key: 'imposterHints',
        label: 'Give imposters a hint',
        description: 'Give imposters one related word from the same category.',
        type: 'toggle',
        defaultValue: false,
      },
    ],
  },
  setup: ({ numPlayers, playOrder, random, settings }) => {
    const imposterCount = settingNumber(settings, 'imposters', 1);
    const imposterHintsEnabled = settings.imposterHints === true;
    if (!Number.isInteger(imposterCount) || imposterCount < 1 || imposterCount >= numPlayers) {
      throw new RangeError('Imposter count must leave at least one crew player.');
    }
    const scores = Object.fromEntries(playOrder.map((id) => [id, 0]));
    const randomSeed = Math.floor(random() * 0x100000000) >>> 0;
    return makeGame(
      playOrder,
      1,
      imposterCount,
      'spoken',
      false,
      true,
      imposterHintsEnabled,
      scores,
      random,
      randomSeed,
    );
  },
  moves: {},
  nextPlayer: (currentPlayer, playOrder) =>
    playOrder[(playOrder.indexOf(currentPlayer) + 1) % playOrder.length],
  firstPlayer: (playOrder) => playOrder[0],
  allowMoveOutOfTurn: ({ ctx, playerID, moveName }) =>
    ctx.phase === 'clue' &&
    (moveName === 'submitClue' ||
      (['finishClueRound', 'revealImposter', 'startVote', 'nextGame'].includes(moveName) &&
        playerID === ctx.playOrder[0])),
  phases: {
    reveal: {
      onBegin: ({ G }) => ({ ...G, transition: null }),
      moves: {
        revealReady: ({ G, playerID }) => {
          if (G.acknowledged[playerID]) return INVALID_MOVE;
          return { ...G, acknowledged: { ...G.acknowledged, [playerID]: true } };
        },
      },
      endIf: ({ G }) => Object.values(G.acknowledged).every(Boolean) ? { next: 'clue' } : undefined,
    },
    clue: {
      onBegin: ({ G }) => ({ ...G, transition: null }),
      moves: {
        submitClue: ({ G, playerID }, clueArg) => submitClue(G, playerID, clueArg),
        revealImposter: ({ G, ctx, playerID }) => playerID === ctx.playOrder[0]
          ? { ...G, revealedEarly: true, transition: 'result' }
          : INVALID_MOVE,
        startVote: ({ G, ctx, playerID }) => playerID === ctx.playOrder[0]
          ? { ...G, clueHistory: addTypedCluesToHistory(G), transition: 'vote' }
          : INVALID_MOVE,
        finishClueRound: ({ G, ctx, playerID }) => playerID === ctx.playOrder[0]
          ? {
            ...G,
            clueHistory: addTypedCluesToHistory(G),
            transition: 'clueEnd',
          }
          : INVALID_MOVE,
        nextGame: ({ G, ctx, playerID }) => playerID === ctx.playOrder[0]
          ? nextGame(G, ctx.playOrder)
          : INVALID_MOVE,
      },
      endIf: ({ G }) => G.transition ? { next: G.transition } : undefined,
    },
    clueEnd: {
      moves: {
        nextClueRound: ({ G, ctx, playerID }) => playerID === ctx.playOrder[0]
          ? {
            ...G,
            clueRound: G.clueRound + 1,
            clues: {},
            transition: 'clue',
          }
          : INVALID_MOVE,
        startVote: ({ G, ctx, playerID }) => playerID === ctx.playOrder[0] && G.votingEnabled
          ? { ...G, transition: 'vote' }
          : INVALID_MOVE,
        nextGame: ({ G, ctx, playerID }) => playerID === ctx.playOrder[0]
          ? nextGame(G, ctx.playOrder)
          : INVALID_MOVE,
      },
      endIf: ({ G }) => G.transition ? { next: G.transition } : undefined,
      onBegin: ({ G }) => ({ ...G, transition: null }),
    },
    vote: {
      onBegin: ({ G }) => ({ ...G, transition: null }),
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
        nextGame: ({ G, ctx }) => nextGame(G, ctx.playOrder),
      },
      endIf: ({ G }) => G.transition === 'reveal' ? { next: 'reveal' } : undefined,
      onBegin: ({ G }) => ({ ...G, transition: null }),
    },
  },
  playerView: ({ G, playerID, ctx }) => {
    const ownRole = G.roles[playerID];
    return {
      gameNumber: G.gameNumber,
      clueRound: G.clueRound,
      imposterCount: G.imposterCount,
      clueMode: G.clueMode,
      trackClues: G.trackClues,
      votingEnabled: G.votingEnabled,
      imposterHintsEnabled: G.imposterHintsEnabled === true,
      category: G.category,
      ownRole,
      ownSecretWord: ownRole === 'crew' ? G.secretWord : null,
      imposterHint: ownRole === 'imposter' && G.imposterHintsEnabled === true
        ? G.hint ?? null
        : null,
      revealedSecretWord: ctx.phase === 'result' ? G.secretWord : null,
      acknowledged: G.acknowledged,
      clues: normalizeClues(G.clues),
      clueHistory: G.clueHistory.map(normalizeClues),
      votes: G.identifiedPlayer !== null || G.tieVote ? G.votes : {},
      identifiedPlayer: G.identifiedPlayer,
      tieVote: G.tieVote,
      guesserId: G.guesserId,
      guess: G.guess,
      guessCorrect: G.guessCorrect,
      roundWinner: G.roundWinner,
      roundWinnerIds: G.roundWinnerIds,
      scores: G.scores,
      revealedImposters: ctx.phase === 'result' ? G.imposters : null,
      revealedEarly: G.revealedEarly,
    };
  },
};
