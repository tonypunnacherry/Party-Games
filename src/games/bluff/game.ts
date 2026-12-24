import { INVALID_MOVE } from '../../engine/types';
import type { GameDefinition } from '../../engine/types';
import { shuffle } from '../../engine/constructs/deck';

export type BluffSuit = 'clubs' | 'diamonds' | 'hearts' | 'spades';

export interface BluffCard {
  id: string;
  rank: number;
  suit: BluffSuit;
}

export interface BluffClaim {
  playerID: string;
  cards: BluffCard[];
  claimedRank: number;
  finalClaim: boolean;
}

export interface BluffResolution {
  kind: 'accepted' | 'truthful' | 'false';
  playerID: string;
  challengerID?: string;
  pileTakenBy: string;
}

export interface BluffState {
  hands: Record<string, BluffCard[]>;
  pile: BluffCard[];
  currentRank: number;
  lastClaim: BluffClaim | null;
  claimWindow: 'open' | 'resolved' | null;
  passedPlayerIDs: string[];
  challengeCandidate: string | null;
  resolution: BluffResolution | null;
  nextTurn: string | null;
  winner: string | null;
}

export interface BluffPlayerView {
  hands: Record<string, BluffCard[] | number>;
  pileCount: number;
  currentRank: number;
  lastClaim: (Omit<BluffClaim, 'cards'> & { count: number; revealedCards: BluffCard[] | null }) | null;
  claimWindow: 'open' | 'resolved' | null;
  challengeCandidate: string | null;
  passedPlayerIDs: string[];
  resolution: BluffResolution | null;
  winner: string | null;
}

export const BLUFF_RANK_NAMES = [
  'Ace', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven',
  'Eight', 'Nine', 'Ten', 'Jack', 'Queen', 'King',
] as const;

function createDeck(): BluffCard[] {
  const suits: BluffSuit[] = ['clubs', 'diamonds', 'hearts', 'spades'];
  return suits.flatMap((suit) => Array.from({ length: 13 }, (_, rank) => ({
    id: `${suit}-${rank}`,
    rank,
    suit,
  })));
}

function nextPlayer(current: string, playOrder: readonly string[]): string {
  const index = playOrder.indexOf(current);
  return playOrder[(index + 1) % playOrder.length];
}

export const bluffGame: GameDefinition<BluffState> = {
  id: 'bluff',
  name: 'Bluff',
  minPlayers: 3,
  maxPlayers: 8,
  startingPhase: 'play',
  allowMoveOutOfTurn: ({ G, ctx, playerID, moveName }) =>
    moveName === 'challengeClaim' &&
    ctx.phase === 'challenge' &&
    G.claimWindow === 'open' &&
    G.lastClaim !== null &&
    G.lastClaim.playerID !== playerID &&
    !G.passedPlayerIDs.includes(playerID),
  setup: ({ playOrder, random }) => {
    const deck = shuffle(createDeck(), random);
    const hands: Record<string, BluffCard[]> = {};
    for (let index = 0; index < deck.length; index += 1) {
      const playerID = playOrder[index % playOrder.length];
      (hands[playerID] ??= []).push(deck[index]);
    }
    return {
      hands,
      pile: [],
      currentRank: 0,
      lastClaim: null,
      claimWindow: null,
      passedPlayerIDs: [],
      challengeCandidate: null,
      resolution: null,
      nextTurn: null,
      winner: null,
    };
  },
  moves: {},
  nextPlayer,
  phases: {
    play: {
      onBegin: ({ G, ctx }) => {
        const nextTurn = G.nextTurn ?? ctx.currentPlayer;
        if (ctx.playOrder.includes(nextTurn)) ctx.currentPlayer = nextTurn;
        ctx.playOrderPos = ctx.playOrder.indexOf(ctx.currentPlayer);
        return {
          ...G,
          nextTurn: null,
          passedPlayerIDs: [],
          challengeCandidate: null,
        };
      },
      moves: {
        layCards: ({ G, ctx, playerID }, submittedCardIDs) => {
          if (!G.hands[playerID]) return INVALID_MOVE;
          if (!Array.isArray(submittedCardIDs) || submittedCardIDs.length === 0) return INVALID_MOVE;
          if (!submittedCardIDs.every((id) => typeof id === 'string')) return INVALID_MOVE;
          const uniqueIDs = new Set(submittedCardIDs);
          if (uniqueIDs.size !== submittedCardIDs.length) return INVALID_MOVE;

          const selected = G.hands[playerID].filter((card) => uniqueIDs.has(card.id));
          if (selected.length !== submittedCardIDs.length) return INVALID_MOVE;
          const remaining = G.hands[playerID].filter((card) => !uniqueIDs.has(card.id));
          const firstCandidate = nextPlayer(playerID, ctx.playOrder);

          return {
            ...G,
            hands: { ...G.hands, [playerID]: remaining },
            pile: [...G.pile, ...selected],
            lastClaim: {
              playerID,
              cards: selected,
              claimedRank: G.currentRank,
              finalClaim: remaining.length === 0,
            },
            claimWindow: 'open',
            passedPlayerIDs: [],
            challengeCandidate: firstCandidate,
            resolution: null,
            winner: null,
          };
        },
      },
      endIf: ({ G }) => G.claimWindow === 'open' ? { next: 'challenge' } : undefined,
    },
    challenge: {
      onBegin: ({ G, ctx }) => {
        if (G.challengeCandidate && ctx.playOrder.includes(G.challengeCandidate)) {
          ctx.currentPlayer = G.challengeCandidate;
          ctx.playOrderPos = ctx.playOrder.indexOf(G.challengeCandidate);
          ctx.turnStartPlayer = G.challengeCandidate;
        }
        return G;
      },
      moves: {
        challengeClaim: ({ G, ctx, playerID }) => {
          if (
            G.claimWindow !== 'open' ||
            !G.lastClaim ||
            G.lastClaim.playerID === playerID ||
            G.passedPlayerIDs.includes(playerID)
          ) {
            return INVALID_MOVE;
          }
          const claim = G.lastClaim;
          const truthful = claim.cards.every((card) => card.rank === claim.claimedRank);
          let pileTakenBy: string;
          let hands = G.hands;
          if (truthful) {
            pileTakenBy = playerID;
            hands = { ...hands, [playerID]: [...(hands[playerID] ?? []), ...G.pile] };
          } else {
            pileTakenBy = claim.playerID;
            hands = {
              ...hands,
              [claim.playerID]: [...(hands[claim.playerID] ?? []), ...G.pile],
            };
          }
          const winner = truthful && claim.finalClaim ? claim.playerID : G.winner;

          return {
            ...G,
            hands,
            pile: [],
            claimWindow: 'resolved',
            challengeCandidate: null,
            passedPlayerIDs: [],
            resolution: {
              kind: truthful ? 'truthful' : 'false',
              playerID: claim.playerID,
              challengerID: playerID,
              pileTakenBy,
            },
            currentRank: (claim.claimedRank + 1) % 13,
            nextTurn: nextPlayer(pileTakenBy, ctx.playOrder),
            winner,
          };
        },
        acceptClaim: ({ G, ctx, playerID }) => {
          if (G.claimWindow !== 'open' || G.challengeCandidate !== playerID || !G.lastClaim) {
            return INVALID_MOVE;
          }
          const passed = [...G.passedPlayerIDs, playerID];
          const eligible = ctx.playOrder.filter((id) => id !== G.lastClaim!.playerID);
          const remaining = eligible.filter((id) => !passed.includes(id));
          if (remaining.length === 0) {
            const claimer = G.lastClaim.playerID;
            const claimedFinalHand = G.lastClaim.finalClaim;
            return {
              ...G,
              claimWindow: 'resolved',
              passedPlayerIDs: passed,
              challengeCandidate: null,
              resolution: {
                kind: 'accepted',
                playerID: claimer,
                pileTakenBy: claimer,
              },
              currentRank: (G.lastClaim.claimedRank + 1) % 13,
              nextTurn: nextPlayer(claimer, ctx.playOrder),
              winner: claimedFinalHand ? claimer : G.winner,
            };
          }
          const currentIndex = ctx.playOrder.indexOf(playerID);
          const nextCandidate = remaining
            .slice()
            .sort((a, b) =>
              ((ctx.playOrder.indexOf(a) - currentIndex + ctx.playOrder.length) % ctx.playOrder.length)
              - ((ctx.playOrder.indexOf(b) - currentIndex + ctx.playOrder.length) % ctx.playOrder.length),
            )[0];
          return {
            ...G,
            passedPlayerIDs: passed,
            challengeCandidate: nextCandidate,
          };
        },
      },
      endIf: ({ G }) => G.claimWindow === 'resolved'
        ? { next: 'play' }
        : G.claimWindow === 'open'
          ? { next: 'challenge' }
          : undefined,
    },
  },
  endIf: ({ G }) => G.winner ? { winners: [G.winner] } : undefined,
  playerView: ({ G, playerID }) => {
    const revealed = G.claimWindow === 'resolved'
      && G.resolution
      && G.resolution.kind !== 'accepted';
    const viewClaim = G.lastClaim
      ? {
        playerID: G.lastClaim.playerID,
        claimedRank: G.lastClaim.claimedRank,
        finalClaim: G.lastClaim.finalClaim,
        count: G.lastClaim.cards.length,
        revealedCards: revealed ? G.lastClaim.cards : null,
      }
      : null;
    return {
      hands: Object.fromEntries(Object.entries(G.hands).map(([id, hand]) =>
        [id, id === playerID ? hand : hand.length],
      )),
      pileCount: G.pile.length,
      currentRank: G.currentRank,
      lastClaim: viewClaim,
      claimWindow: G.claimWindow,
      challengeCandidate: G.challengeCandidate,
      passedPlayerIDs: G.passedPlayerIDs,
      resolution: G.resolution,
      winner: G.winner,
    } satisfies BluffPlayerView;
  },
};
