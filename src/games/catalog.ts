import { h } from 'preact';
import type { EngineState } from '../engine/types';
import { bluffGame } from './bluff/game';
import type { BluffCard, BluffPlayerView, BluffState } from './bluff/game';
import { BluffView } from './bluff/BluffView';
import { highCardGame } from './highCard/game';
import type { HighCardState } from './highCard/game';
import { HighCardView } from './highCard/HighCardView';
import { imposterGame } from './imposter/game';
import type { ImposterPlayerView, ImposterState } from './imposter/game';
import { ImposterView } from './imposter/ImposterView';
import { unoGame } from './uno/game';
import type { UnoCard, UnoPlayerViewState, UnoState } from './uno/game';
import { UnoView } from './uno/UnoView';
import { defineGameRuntime } from './runtime';
import type { GameRuntime } from './runtime';

const highCardRuntime = defineGameRuntime(
  highCardGame,
  isCompatibleHighCardState,
  (props) => h(HighCardView, {
    G: props.G as Omit<HighCardState, 'hands'> & { hands: Record<string, number[] | number> },
    ctx: props.ctx,
    playerID: props.playerID,
    playerNames: props.playerNames,
    topology: props.topology,
    cardStyle: String(props.localSettings.cardStyle ?? 'classic'),
    onPlay: () => props.move('playCard'),
  }),
);

const imposterRuntime = defineGameRuntime(
  imposterGame,
  isCompatibleImposterState,
  (props) => h(ImposterView, {
    G: props.G as ImposterPlayerView,
    ctx: props.ctx,
    playerID: props.playerID,
    playerNames: props.playerNames,
    topology: props.topology,
    onMove: props.move,
  }),
  (ctx) => ctx.phase !== 'clue' && ctx.phase !== 'clueEnd' && ctx.phase !== 'result',
);

const bluffRuntime = defineGameRuntime(
  bluffGame,
  isCompatibleBluffState,
  (props) => h(BluffView, {
    G: props.G as BluffPlayerView,
    ctx: props.ctx,
    playerID: props.playerID,
    playerNames: props.playerNames,
    topology: props.topology,
    onMove: props.move,
  }),
);

const unoRuntime = defineGameRuntime(
  unoGame,
  isCompatibleUnoState,
  (props) => h(UnoView, {
    G: props.G as UnoPlayerViewState,
    ctx: props.ctx,
    playerID: props.playerID,
    playerNames: props.playerNames,
    topology: props.topology,
    onMove: props.move,
  }),
);

export const gameCatalog: readonly GameRuntime[] = [
  highCardRuntime,
  imposterRuntime,
  bluffRuntime,
  unoRuntime,
];
export const defaultGameId = highCardGame.id;

export function getGameRuntime(id: string): GameRuntime {
  const game = gameCatalog.find((entry) => entry.id === id);
  if (!game) throw new RangeError(`Unknown game: ${id}.`);
  return game;
}

export function findGameRuntime(id: string): GameRuntime | undefined {
  return gameCatalog.find((entry) => entry.id === id);
}

function isCompatibleHighCardState(value: unknown): value is EngineState<HighCardState> {
  if (!isRecord(value) || !isRecord(value.G) || !isRecord(value.ctx)) return false;
  const game = value.G;
  const context = value.ctx;
  const playOrder = context.playOrder;
  const hands = game.hands;
  const played = game.played;
  const scores = game.scores;
  if (
    !Array.isArray(playOrder) ||
    !playOrder.every((id) => typeof id === 'string') ||
    !isRecord(hands) ||
    !isRecord(played) ||
    !isRecord(scores) ||
    !Array.isArray(game.roundWinners) ||
    !game.roundWinners.every((id) => typeof id === 'string') ||
    !Array.isArray(game.matchWinners) ||
    !game.matchWinners.every((id) => typeof id === 'string')
  ) return false;
  const rounds = game.totalRounds;
  const round = game.round;
  return typeof value.revision === 'number' &&
    (context.phase === 'play' || context.phase === 'reveal') &&
    typeof rounds === 'number' &&
    [3, 5, 7, 13].includes(rounds) &&
    typeof round === 'number' &&
    Number.isInteger(round) &&
    round >= 1 &&
    round <= rounds &&
    playOrder.length >= 2 &&
    playOrder.every((id) =>
      Array.isArray(hands[id]) &&
      Object.hasOwn(played, id) &&
      (played[id] === null || typeof played[id] === 'number') &&
      typeof scores[id] === 'number',
    );
}

function isCompatibleImposterState(value: unknown): value is EngineState<ImposterState> {
  if (!isCompatibleEngineState(value, ['reveal', 'clue', 'clueEnd', 'vote', 'guess', 'result'], 3, 10)) return false;
  const game = value.G;
  const players = value.ctx.playOrder;
  const roles = game.roles;
  const acknowledged = game.acknowledged;
  const clues = game.clues;
  const votes = game.votes;
  const scores = game.scores;
  if (
    !Number.isInteger(game.gameNumber) ||
    (game.gameNumber as number) < 1 ||
    !Number.isInteger(game.clueRound) ||
    (game.clueRound as number) < 1 ||
    !Number.isInteger(game.imposterCount) ||
    (game.imposterCount as number) < 1 ||
    (game.imposterCount as number) >= players.length ||
    (game.clueMode !== 'spoken' && game.clueMode !== 'typed') ||
    typeof game.trackClues !== 'boolean' ||
    typeof game.votingEnabled !== 'boolean' ||
    (game.imposterHintsEnabled !== undefined && typeof game.imposterHintsEnabled !== 'boolean') ||
    typeof game.category !== 'string' ||
    typeof game.secretWord !== 'string' ||
    (game.hint !== undefined && typeof game.hint !== 'string') ||
    typeof game.randomSeed !== 'number' ||
    (game.transition !== null &&
      game.transition !== 'reveal' &&
      game.transition !== 'clue' &&
      game.transition !== 'clueEnd' &&
      game.transition !== 'vote' &&
      game.transition !== 'guess' &&
      game.transition !== 'result') ||
    (game.revealedEarly !== undefined && typeof game.revealedEarly !== 'boolean') ||
    !Array.isArray(game.imposters) ||
    game.imposters.length !== game.imposterCount ||
    !game.imposters.every((id) => typeof id === 'string' && players.includes(id)) ||
    !isRecord(roles) ||
    !isRecord(acknowledged) ||
    !isRecord(clues) ||
    !isRecord(votes) ||
    !isRecord(scores) ||
    !Array.isArray(game.clueHistory) ||
    !game.clueHistory.every((entry) => isRecord(entry) && Object.values(entry).every(isClueList))
  ) return false;
  return players.every((id) =>
    (roles[id] === 'imposter' || roles[id] === 'crew') &&
    typeof acknowledged[id] === 'boolean' &&
    typeof scores[id] === 'number',
  ) &&
    Object.values(clues).every(isClueList) &&
    Object.values(votes).every((id) => typeof id === 'string' && players.includes(id));
}

function isClueList(value: unknown): boolean {
  return typeof value === 'string' ||
    (Array.isArray(value) && value.every((clue) => typeof clue === 'string'));
}

function isCompatibleBluffState(value: unknown): value is EngineState<BluffState> {
  if (!isCompatibleEngineState(value, ['play', 'challenge'], 3, 8)) return false;
  const game = value.G;
  const players = value.ctx.playOrder;
  const hands = game.hands;
  if (
    !isRecord(hands) ||
    !players.every((id) => {
      const hand = hands[id];
      return Array.isArray(hand) && hand.every(isBluffCard);
    }) ||
    !Array.isArray(game.pile) ||
    !game.pile.every(isBluffCard) ||
    !Number.isInteger(game.currentRank) ||
    (game.currentRank as number) < 0 ||
    (game.currentRank as number) > 12 ||
    (game.claimWindow !== null && game.claimWindow !== 'open' && game.claimWindow !== 'resolved') ||
    !Array.isArray(game.passedPlayerIDs) ||
    !game.passedPlayerIDs.every((id) => typeof id === 'string' && players.includes(id)) ||
    (game.challengeCandidate !== null &&
      (typeof game.challengeCandidate !== 'string' || !players.includes(game.challengeCandidate))) ||
    (game.nextTurn !== null && (typeof game.nextTurn !== 'string' || !players.includes(game.nextTurn))) ||
    (game.winner !== null && (typeof game.winner !== 'string' || !players.includes(game.winner))) ||
    (game.lastClaim !== null && !isRecord(game.lastClaim))
  ) return false;
  const cards: BluffCard[] = [
    ...game.pile.filter(isBluffCard),
    ...Object.values(hands).flatMap((hand) =>
      Array.isArray(hand) ? hand.filter(isBluffCard) : [],
    ),
  ];
  return cards.length === 52 && new Set(cards.map((card) => card.id)).size === 52;
}

function isCompatibleUnoState(value: unknown): value is EngineState<UnoState> {
  if (!isCompatibleEngineState(value, ['play'], 2, 8)) return false;
  const game = value.G;
  const players = value.ctx.playOrder;
  const hands = game.hands;
  const scores = game.scores;
  const unoAnnounced = game.unoAnnounced;
  const currentPlayer = value.ctx.currentPlayer;
  const currentHand = isRecord(hands) ? hands[currentPlayer] : undefined;
  const pendingCardInHand = Array.isArray(currentHand) &&
    currentHand.some((card) => isUnoCard(card) && card.id === game.pendingDrawnCardId);
  if (
    !isRecord(hands) ||
    !players.every((id) => {
      const hand = hands[id];
      return Array.isArray(hand) && hand.every(isUnoCard);
    }) ||
    Object.keys(hands).length !== players.length ||
    !Array.isArray(game.drawPile) ||
    !game.drawPile.every(isUnoCard) ||
    !Array.isArray(game.discardPile) ||
    !game.discardPile.every(isUnoCard) ||
    (game.activeColor !== 'red' && game.activeColor !== 'yellow' && game.activeColor !== 'green' && game.activeColor !== 'blue') ||
    (game.direction !== 1 && game.direction !== -1) ||
    (game.nextPlayerID !== null && (typeof game.nextPlayerID !== 'string' || !players.includes(game.nextPlayerID))) ||
    !Number.isInteger(game.shuffleSeed) ||
    !isRecord(scores) ||
    !players.every((id) => typeof scores[id] === 'number') ||
    !Number.isInteger(game.round) ||
    (game.round as number) < 1 ||
    ![300, 500, 1000].includes(game.targetScore as number) ||
    typeof game.roundOver !== 'boolean' ||
    (game.roundWinner !== null && (typeof game.roundWinner !== 'string' || !players.includes(game.roundWinner))) ||
    !Array.isArray(game.matchWinners) ||
    !game.matchWinners.every((id) => typeof id === 'string' && players.includes(id)) ||
    !isRecord(unoAnnounced) ||
    !players.every((id) => typeof unoAnnounced[id] === 'boolean') ||
    (game.unoPending !== null && (typeof game.unoPending !== 'string' || !players.includes(game.unoPending))) ||
    (game.pendingDrawnCardId !== null &&
      (typeof game.pendingDrawnCardId !== 'string' ||
        !pendingCardInHand))
  ) return false;
  const cards: UnoCard[] = [
    ...Object.values(hands).flatMap((hand) =>
      Array.isArray(hand) ? hand.filter(isUnoCard) : [],
    ),
    ...game.drawPile.filter(isUnoCard),
    ...game.discardPile.filter(isUnoCard),
  ];
  return cards.length === 108 && new Set(cards.map((card) => card.id)).size === 108;
}

function isBluffCard(value: unknown): value is BluffCard {
  return isRecord(value) &&
    typeof value.id === 'string' &&
    Number.isInteger(value.rank) &&
    (value.rank as number) >= 0 &&
    (value.rank as number) <= 12 &&
    (value.suit === 'clubs' || value.suit === 'diamonds' || value.suit === 'hearts' || value.suit === 'spades');
}

function isUnoCard(value: unknown): value is UnoCard {
  return isRecord(value) &&
    typeof value.id === 'string' &&
    (value.color === 'red' || value.color === 'yellow' || value.color === 'green' || value.color === 'blue' || value.color === 'wild') &&
    (value.kind === 'number' || value.kind === 'skip' || value.kind === 'reverse' || value.kind === 'draw2' || value.kind === 'wild' || value.kind === 'draw4') &&
    (value.value === undefined || typeof value.value === 'number');
}

function isCompatibleEngineState(
  value: unknown,
  phases: readonly string[],
  minPlayers: number,
  maxPlayers: number,
): value is EngineState<Record<string, unknown>> {
  if (!isRecord(value) || !isRecord(value.G) || !isRecord(value.ctx)) return false;
  const { ctx } = value;
  const playOrder = ctx.playOrder;
  const currentPlayer = ctx.currentPlayer;
  const playOrderPos = ctx.playOrderPos;
  return typeof value.revision === 'number' &&
    Number.isInteger(value.revision) &&
    typeof ctx.numPlayers === 'number' &&
    Number.isInteger(ctx.numPlayers) &&
    ctx.numPlayers >= minPlayers &&
    ctx.numPlayers <= maxPlayers &&
    Array.isArray(playOrder) &&
    playOrder.length === ctx.numPlayers &&
    playOrder.every((id) => typeof id === 'string') &&
    new Set(playOrder).size === playOrder.length &&
    typeof currentPlayer === 'string' &&
    playOrder.includes(currentPlayer) &&
    Number.isInteger(playOrderPos) &&
    playOrder[playOrderPos as number] === currentPlayer &&
    Number.isInteger(ctx.turn) &&
    (ctx.turn as number) >= 1 &&
    typeof ctx.turnStartPlayer === 'string' &&
    playOrder.includes(ctx.turnStartPlayer) &&
    typeof ctx.phase === 'string' &&
    phases.includes(ctx.phase);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}
