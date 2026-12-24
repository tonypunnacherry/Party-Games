import { GameEngine } from './GameEngine';
import type { EngineState, GameDefinition } from './types';
import type { GameSettingValue } from './types';
import type { IMeshTransport } from '../network/types';

type PlayerViewState = Omit<EngineState<unknown>, 'G'> & { G: unknown };

interface MoveMessage {
  type: 'move';
  playerID: string;
  move: string;
  args: unknown[];
}

interface StateBundle {
  type: 'state';
  states: Array<{ playerID: string; state: PlayerViewState }>;
}

interface StateRequest {
  type: 'request-state';
}

export interface GameBridgeOptions<G> {
  game: GameDefinition<G>;
  transport?: IMeshTransport;
  numPlayers: number;
  playerID: string;
  isHost: boolean;
  hostPeerId?: string;
  playOrder?: string[];
  initialState?: EngineState<G>;
  settings?: Readonly<Record<string, GameSettingValue>>;
}

export class GameBridge<G> {
  readonly engine?: GameEngine<G>;
  private readonly transport?: IMeshTransport;
  private readonly isHost: boolean;
  private readonly hostPeerId: string;
  private readonly peerSeats = new Map<string, Set<string>>();
  private readonly playerViews = new Map<string, PlayerViewState>();
  private readonly errorListeners = new Set<(error: Error) => void>();
  private readonly subscribers = new Set<(state: PlayerViewState) => void>();
  private readonly unsubscribeMessage?: () => void;
  private readonly unsubscribePeerStatus?: () => void;
  private playerID: string;
  private state: PlayerViewState | null = null;

  constructor(options: GameBridgeOptions<G>) {
    this.transport = options.transport;
    this.isHost = options.isHost;
    this.playerID = options.playerID;
    this.hostPeerId = options.hostPeerId ?? 'host';
    const game = options.playOrder
      ? { ...options.game, playOrder: () => options.playOrder ?? [] }
      : options.game;
    if (this.isHost) {
      this.engine = new GameEngine(game, options.numPlayers, options.initialState, Math.random, options.settings);
      this.updateLocalView();
    }
    this.unsubscribeMessage = this.transport?.onMessage((peerId, message) => this.receive(peerId, message));
    if (this.isHost) {
      this.unsubscribePeerStatus = this.transport?.onPeerStatus(({ peerId, connected }) => {
        if (!connected) this.peerSeats.delete(peerId);
      });
    }
    if (!this.isHost) {
      if (!this.transport) throw new Error('A joining player needs a game transport.');
      this.transport.send(this.hostPeerId, { type: 'request-state' } satisfies StateRequest);
    }
  }

  getPlayerID(): string {
    return this.playerID;
  }

  getState(): PlayerViewState | null {
    return this.state;
  }

  getRawState(): EngineState<G> | null {
    return this.engine?.getState() ?? null;
  }

  setPlayerID(playerID: string): void {
    this.playerID = playerID;
    if (this.isHost) {
      this.updateLocalView();
    } else {
      this.state = this.playerViews.get(playerID) ?? null;
      this.notifySubscribers();
    }
  }

  bindPeer(peerId: string, playerIDs: string | readonly string[]): void {
    if (!this.isHost) throw new Error('Only the host can assign player seats.');
    const seats = typeof playerIDs === 'string' ? [playerIDs] : [...playerIDs];
    if (!seats.length || new Set(seats).size !== seats.length) throw new Error('A device must have unique player seats.');
    for (const [otherPeerId, otherSeats] of this.peerSeats) {
      if (otherPeerId !== peerId && seats.some((seat) => otherSeats.has(seat))) {
        throw new Error('A player seat is already assigned to another device.');
      }
    }
    this.peerSeats.set(peerId, new Set(seats));
    this.publishState(peerId);
  }

  move(move: string, ...args: unknown[]): void {
    if (this.isHost) {
      this.applyHostMove(this.playerID, move, args);
      return;
    }
    if (!this.transport) throw new Error('No game transport is connected.');
    try {
      this.transport.send(this.hostPeerId, {
        type: 'move',
        playerID: this.playerID,
        move,
        args,
      } satisfies MoveMessage);
    } catch (cause) {
      this.reportError(asError(cause));
    }
  }

  hostMove(playerID: string, move: string, ...args: unknown[]): void {
    if (!this.isHost) {
      this.reportError(new Error('Only the host can advance the game automatically.'));
      return;
    }
    this.applyHostMove(playerID, move, args);
  }

  subscribe(listener: (state: PlayerViewState) => void): () => void {
    this.subscribers.add(listener);
    if (this.state) listener(this.state);
    return () => this.subscribers.delete(listener);
  }

  onError(listener: (error: Error) => void): () => void {
    this.errorListeners.add(listener);
    return () => this.errorListeners.delete(listener);
  }

  stop(): void {
    this.unsubscribeMessage?.();
    this.unsubscribePeerStatus?.();
    this.subscribers.clear();
    this.errorListeners.clear();
    this.playerViews.clear();
  }

  private receive(peerId: string, message: unknown): void {
    if (!isRecord(message) || typeof message.type !== 'string') return;
    if (this.isHost && message.type === 'request-state') {
      if (this.peerSeats.has(peerId)) this.publishState(peerId);
      return;
    }
    if (this.isHost && message.type === 'move') {
      if (!isMoveMessage(message) || !this.peerSeats.get(peerId)?.has(message.playerID)) {
        this.reportError(new Error('A device attempted to move for a seat it does not own.'));
        return;
      }
      try {
        this.engine?.dispatch(message.playerID, message.move, message.args);
        this.updateLocalView();
        this.publishState();
      } catch (cause) {
        this.reportError(asError(cause));
      }
      return;
    }
    if (!this.isHost && isStateBundle(message)) {
      this.playerViews.clear();
      for (const item of message.states) this.playerViews.set(item.playerID, item.state);
      this.state = this.playerViews.get(this.playerID) ?? null;
      this.notifySubscribers();
    }
  }

  private updateLocalView(): void {
    this.state = this.engine?.getPlayerView(this.playerID) ?? null;
    this.notifySubscribers();
  }

  private applyHostMove(playerID: string, move: string, args: unknown[]): void {
    if (!this.engine) {
      this.reportError(new Error('Host game engine is unavailable.'));
      return;
    }
    try {
      this.engine.dispatch(playerID, move, args);
      this.updateLocalView();
      this.publishState();
    } catch (cause) {
      this.reportError(asError(cause));
    }
  }

  private publishState(peerId?: string): void {
    if (!this.transport || !this.engine) return;
    const recipients = peerId
      ? [[peerId, this.peerSeats.get(peerId)] as const]
      : [...this.peerSeats.entries()];
    for (const [targetPeerId, seats] of recipients) {
      if (!seats?.size) continue;
      const states = [...seats].map((playerID) => ({
        playerID,
        state: this.engine!.getPlayerView(playerID) as PlayerViewState,
      }));
      this.transport.send(targetPeerId, { type: 'state', states } satisfies StateBundle);
    }
  }

  private notifySubscribers(): void {
    if (!this.state) return;
    for (const listener of this.subscribers) listener(this.state);
  }

  private reportError(error: Error): void {
    for (const listener of this.errorListeners) listener(error);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isMoveMessage(value: Record<string, unknown>): value is Record<string, unknown> & MoveMessage {
  return value.type === 'move' &&
    typeof value.playerID === 'string' &&
    typeof value.move === 'string' &&
    Array.isArray(value.args);
}

function isStateBundle(value: Record<string, unknown>): value is Record<string, unknown> & StateBundle {
  return value.type === 'state' &&
    Array.isArray(value.states) &&
    value.states.every((entry) =>
      isRecord(entry) &&
      typeof entry.playerID === 'string' &&
      isRecord(entry.state) &&
      'G' in entry.state &&
      'ctx' in entry.state &&
      typeof entry.state.revision === 'number',
    );
}

function asError(cause: unknown): Error {
  return cause instanceof Error ? cause : new Error('The game move failed.');
}
