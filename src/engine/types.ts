export type ScreenTopology = 'symmetric' | 'shared-board';
export type GameSettingValue = string | number | boolean;

export type GameSettingDefinition =
  | {
    key: string;
    label: string;
    description?: string;
    type: 'toggle';
    defaultValue: boolean;
  }
  | {
    key: string;
    label: string;
    description?: string;
    type: 'select';
    defaultValue: string | number;
    options: Array<{ label: string; value: string | number }>;
  }
  | {
    key: string;
    label: string;
    description?: string;
    type: 'number';
    defaultValue: number;
    min: number;
    max: number;
    step?: number;
  };

export interface GameSettingsDefinition {
  host?: GameSettingDefinition[];
  local?: GameSettingDefinition[];
}

export interface GameConfig<G extends object = object> {
  id: string;
  name: string;
  topology: ScreenTopology;
  game: GameDefinition<G>;
}

export interface EngineContext {
  numPlayers: number;
  playOrder: string[];
  playOrderPos: number;
  currentPlayer: string;
  turnStartPlayer: string;
  turn: number;
  phase: string;
  gameover?: unknown;
}

export interface EngineState<G> {
  G: G;
  ctx: EngineContext;
  revision: number;
}

export interface GameMoveContext<G> {
  G: G;
  ctx: EngineContext;
  playerID: string;
}

export const INVALID_MOVE = Symbol('INVALID_MOVE');

export type GameMove<G> = (
  context: GameMoveContext<G>,
  ...args: unknown[]
) => G | void | typeof INVALID_MOVE;

export interface GamePhase<G> {
  moves?: Record<string, GameMove<G>>;
  onBegin?: (context: Omit<GameMoveContext<G>, 'playerID'>) => G | void;
  endIf?: (context: Omit<GameMoveContext<G>, 'playerID'>) => boolean | { next: string } | void;
  next?: string | ((context: Omit<GameMoveContext<G>, 'playerID'>) => string | undefined);
}

export interface GameDefinition<G> {
  id: string;
  name: string;
  minPlayers?: number;
  maxPlayers?: number;
  settings?: GameSettingsDefinition;
  setup: (context: {
    numPlayers: number;
    playOrder: string[];
    random: () => number;
    settings: Readonly<Record<string, GameSettingValue>>;
  }) => G;
  moves: Record<string, GameMove<G>>;
  startingPhase?: string;
  phases?: Record<string, GamePhase<G>>;
  playOrder?: (numPlayers: number) => string[];
  firstPlayer?: (playOrder: readonly string[]) => string;
  nextPlayer?: (currentPlayer: string, playOrder: readonly string[], G: G) => string;
  allowMoveOutOfTurn?: (args: {
    G: G;
    ctx: EngineContext;
    playerID: string;
    moveName: string;
  }) => boolean;
  endIf?: (context: Omit<GameMoveContext<G>, 'playerID'>) => unknown;
  playerView?: (context: Omit<GameMoveContext<G>, 'playerID'> & { playerID: string }) => unknown;
}
