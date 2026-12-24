import { INVALID_MOVE } from './types';
import type { EngineContext, EngineState, GameDefinition, GameMove } from './types';
import type { GameSettingValue } from './types';
import { resolveGameSettings } from './settings';

export class GameEngine<G> {
  readonly game: GameDefinition<G>;
  private state: EngineState<G>;

  constructor(
    game: GameDefinition<G>,
    numPlayers: number,
    initialState?: EngineState<G>,
    random: () => number = Math.random,
    settings: Readonly<Record<string, GameSettingValue>> = {},
  ) {
    const minPlayers = game.minPlayers ?? 1;
    const maxPlayers = game.maxPlayers ?? 8;
    if (!Number.isInteger(numPlayers) || numPlayers < minPlayers || numPlayers > maxPlayers) {
      throw new RangeError(`${game.name} supports ${minPlayers}–${maxPlayers} players.`);
    }
    this.game = game;
    const playOrder = game.playOrder?.(numPlayers) ?? Array.from({ length: numPlayers }, (_, index) => String(index));
    if (playOrder.length !== numPlayers || new Set(playOrder).size !== numPlayers) {
      throw new Error('Game play order must contain each player seat exactly once.');
    }
    if (initialState) {
      if (initialState.ctx.numPlayers !== numPlayers) throw new Error('Saved game player count does not match this lobby.');
      if (initialState.ctx.playOrder.join('\0') !== playOrder.join('\0')) {
        throw new Error('Saved game seats do not match this lobby.');
      }
      this.state = initialState;
      return;
    }

    const phase = game.startingPhase ?? 'default';
    if (game.phases && !game.phases[phase]) throw new Error(`Unknown starting phase: ${phase}`);
    const currentPlayer = game.firstPlayer?.(playOrder) ?? playOrder[0];
    if (!playOrder.includes(currentPlayer)) throw new Error('Starting player must be included in the play order.');
    const ctx: EngineContext = {
      numPlayers,
      playOrder,
      playOrderPos: playOrder.indexOf(currentPlayer),
      currentPlayer,
      turnStartPlayer: currentPlayer,
      turn: 1,
      phase,
    };
    const resolvedSettings = resolveGameSettings(game.settings?.host, settings);
    let G = game.setup({ numPlayers, playOrder, random, settings: resolvedSettings });
    const onBegin = game.phases?.[phase]?.onBegin;
    if (onBegin) G = onBegin({ G, ctx }) ?? G;
    this.state = { G, ctx, revision: 0 };
  }

  getState(): EngineState<G> {
    return this.state;
  }

  getPlayerView(playerID: string): Omit<EngineState<G>, 'G'> & { G: unknown } {
    const playerView = this.game.playerView;
    return {
      ...this.state,
      G: playerView
        ? playerView({ G: this.state.G, ctx: this.state.ctx, playerID })
        : this.state.G,
    };
  }

  dispatch(playerID: string, moveName: string, args: unknown[] = []): EngineState<G> {
    const { G, ctx } = this.state;
    if (ctx.gameover !== undefined) throw new Error('The game is already over.');
    if (!ctx.playOrder.includes(playerID)) throw new Error(`Unknown player seat: ${playerID}`);
    if (
      playerID !== ctx.currentPlayer &&
      !this.game.allowMoveOutOfTurn?.({ G, ctx, playerID, moveName })
    ) {
      throw new Error(`It is ${ctx.currentPlayer}'s turn.`);
    }

    const phase = this.game.phases?.[ctx.phase];
    const move = phase?.moves?.[moveName] ?? this.game.moves[moveName];
    if (!move) throw new Error(`Move "${moveName}" is not available in phase "${ctx.phase}".`);
    const result = move({ G, ctx, playerID }, ...args);
    if (result === INVALID_MOVE) throw new Error(`Move "${moveName}" is not valid right now.`);
    const nextG = result ?? G;
    const nextState: EngineState<G> = {
      G: nextG,
      ctx: { ...ctx },
      revision: this.state.revision + 1,
    };

    const gameover = this.game.endIf?.({ G: nextG, ctx: nextState.ctx });
    if (gameover) {
      nextState.ctx.gameover = gameover === true ? true : gameover;
      this.state = nextState;
      return this.state;
    }

    const phaseResult = phase?.endIf?.({ G: nextG, ctx: nextState.ctx });
    if (phaseResult) {
      const nextPhase = typeof phaseResult === 'object'
        ? phaseResult.next
        : typeof phase?.next === 'function'
          ? phase.next({ G: nextG, ctx: nextState.ctx })
          : phase?.next;
      if (!nextPhase) {
        nextState.ctx.gameover = true;
        this.state = nextState;
        return this.state;
      }
      this.state = this.transitionPhase(nextState, nextPhase);
      return this.state;
    }

    this.advanceTurn(nextState);
    this.state = nextState;
    return this.state;
  }

  setPhase(phaseName: string): EngineState<G> {
    this.state = this.transitionPhase(this.state, phaseName);
    return this.state;
  }

  private transitionPhase(state: EngineState<G>, phaseName: string): EngineState<G> {
    if (!this.game.phases?.[phaseName]) throw new Error(`Unknown phase: ${phaseName}`);
    const ctx = { ...state.ctx, phase: phaseName };
    const firstPlayer = this.game.firstPlayer?.(ctx.playOrder) ?? ctx.playOrder[0];
    if (!ctx.playOrder.includes(firstPlayer)) throw new Error('Starting player must be included in the play order.');
    ctx.currentPlayer = firstPlayer;
    ctx.turnStartPlayer = firstPlayer;
    ctx.playOrderPos = ctx.playOrder.indexOf(firstPlayer);
    ctx.turn += 1;
    const G = this.game.phases[phaseName].onBegin?.({ G: state.G, ctx }) ?? state.G;
    return { G, ctx, revision: state.revision + 1 };
  }

  private advanceTurn(state: EngineState<G>): void {
    const { ctx } = state;
    const currentPosition = ctx.playOrder.indexOf(ctx.currentPlayer);
    const defaultNext = ctx.playOrder[(currentPosition + 1) % ctx.playOrder.length];
    const next = this.game.nextPlayer?.(ctx.currentPlayer, ctx.playOrder, state.G) ?? defaultNext;
    if (!ctx.playOrder.includes(next)) throw new Error(`Next player "${next}" is not in the play order.`);
    ctx.playOrderPos = ctx.playOrder.indexOf(next);
    ctx.currentPlayer = next;
    if (next === ctx.turnStartPlayer) ctx.turn += 1;
  }
}

export type { EngineContext, EngineState, GameDefinition, GameMove };
export { INVALID_MOVE };
