import type { ComponentChildren } from 'preact';
import { GameBridge } from '../engine/GameBridge';
import type { EngineContext, GameSettingValue } from '../engine/types';
import type { EngineState, GameDefinition } from '../engine/types';
import type { IMeshTransport } from '../network/types';

export interface RuntimeGameState {
  G: unknown;
  ctx: EngineState<unknown>['ctx'];
  revision: number;
}

export interface GameViewProps {
  G: unknown;
  ctx: RuntimeGameState['ctx'];
  playerID: string;
  playerNames: Readonly<Record<string, string>>;
  topology: 'symmetric' | 'shared-board';
  localSettings: Readonly<Record<string, GameSettingValue>>;
  move: (name: string, ...args: unknown[]) => void;
}

export interface RuntimeBridgeOptions {
  transport?: IMeshTransport;
  numPlayers: number;
  playerID: string;
  isHost: boolean;
  hostPeerId?: string;
  playOrder?: string[];
  initialState?: EngineState<unknown>;
  settings?: Readonly<Record<string, GameSettingValue>>;
}

export interface RuntimeBridge {
  bindPeer(peerId: string, playerIDs: string | readonly string[]): void;
  getRawState(): EngineState<unknown> | null;
  move(move: string, ...args: unknown[]): void;
  hostMove(playerID: string, move: string, ...args: unknown[]): void;
  onError(listener: (error: Error) => void): () => void;
  setPlayerID(playerID: string): void;
  stop(): void;
  subscribe(listener: (state: RuntimeGameState) => void): () => void;
}

export interface GameRuntime {
  id: string;
  name: string;
  minPlayers: number;
  maxPlayers: number;
  settings: NonNullable<GameDefinition<object>['settings']>;
  requiresSeatHandoff: (ctx: EngineContext) => boolean;
  createBridge(options: RuntimeBridgeOptions): RuntimeBridge;
  isCompatibleState(value: unknown): value is EngineState<unknown>;
  renderView(props: GameViewProps): ComponentChildren;
}

export function defineGameRuntime<G extends object>(
  definition: GameDefinition<G>,
  isCompatibleState: (value: unknown) => value is EngineState<G>,
  renderView: (props: GameViewProps) => ComponentChildren,
  requiresSeatHandoff: (ctx: EngineContext) => boolean = () => true,
): GameRuntime {
  return {
    id: definition.id,
    name: definition.name,
    minPlayers: definition.minPlayers ?? 1,
    maxPlayers: definition.maxPlayers ?? 8,
    settings: definition.settings ?? {},
    requiresSeatHandoff,
    isCompatibleState: (value): value is EngineState<unknown> => isCompatibleState(value),
    renderView,
    createBridge(options) {
      const bridge = new GameBridge<G>({
        ...options,
        game: definition,
        initialState: options.initialState as EngineState<G> | undefined,
      });
      return {
        bindPeer: (peerId, playerIDs) => bridge.bindPeer(peerId, playerIDs),
        getRawState: () => bridge.getRawState() as EngineState<unknown> | null,
        move: (move, ...args) => bridge.move(move, ...args),
        hostMove: (playerID, move, ...args) => bridge.hostMove(playerID, move, ...args),
        onError: (listener) => bridge.onError(listener),
        setPlayerID: (playerID) => bridge.setPlayerID(playerID),
        stop: () => bridge.stop(),
        subscribe: (listener) => bridge.subscribe((state) => listener(state as RuntimeGameState)),
      };
    },
  };
}
