import { describe, expect, it, vi } from 'vitest';
import type { IMeshTransport } from '../network/types';
import { GameBridge } from './GameBridge';
import { GameEngine } from './GameEngine';
import { SeatPinStore } from './SeatPinStore';
import { INVALID_MOVE } from './types';
import type { GameDefinition } from './types';
import { SessionStore } from './SessionStore';
import { deal, discard, draw, privateHand, shuffle } from './constructs/deck';
import { adjacent, createGrid, rollDie } from './constructs/grid';
import { Buzzer, remainingTime, SimultaneousLock } from './constructs/realtime';
import { assignRoles, castHiddenVote, maskTeam, privateRoles } from './constructs/roles';

describe('game constructs', () => {
  it('shuffles deterministically, deals round-robin, and protects private hands', () => {
    expect(shuffle([1, 2, 3], () => 0)).toEqual([2, 3, 1]);
    expect(deal(['a', 'b', 'c', 'd'], 2, 2)).toEqual([['a', 'c'], ['b', 'd']]);
    expect(draw(['top', 'next', 'last'], 2)).toEqual({ drawn: ['top', 'next'], remaining: ['last'] });
    expect(discard(['a', 'b'], 'a')).toEqual({ hand: ['b'], discardPile: ['a'] });
    expect(privateHand(['secret'], 'p1', 'p1')).toEqual(['secret']);
    expect(privateHand(['secret'], 'p2', 'p1')).toBe(1);
    expect(() => deal([1], 2)).toThrow(/Not enough/);
  });

  it('assigns hidden roles, prevents repeat votes, and masks teams', () => {
    const roles = assignRoles(['spy', 'citizen', 'citizen'], () => 0);
    expect(roles.size).toBe(3);
    expect(privateRoles(roles, '0').get('1')).toBeNull();
    expect(castHiddenVote(new Map(), 'p1', 'yes').get('p1')).toBe('yes');
    expect(() => castHiddenVote(new Map([['p1', 'yes']]), 'p1', 'no')).toThrow(/already voted/);
    expect(maskTeam(['p1', 'p2'])).toBe(2);
    expect(maskTeam(['p1', 'p2'], ['p1'])).toEqual(['p1', 'p2']);
  });

  it('creates grids, checks orthogonal adjacency, and rolls within bounds', () => {
    expect(createGrid(2, 2, ({ x, y }) => x + y)[1][1]).toEqual({ x: 1, y: 1, value: 2 });
    expect(adjacent({ x: 0, y: 0 }, { x: 1, y: 0 })).toBe(true);
    expect(adjacent({ x: 0, y: 0 }, { x: 1, y: 1 })).toBe(false);
    expect(rollDie(6, () => 0.99)).toBe(6);
  });

  it('locks the first buzzer and tracks simultaneous submissions and deadlines', () => {
    const buzzer = new Buzzer();
    expect(buzzer.buzz('p1')).toBe(true);
    expect(buzzer.buzz('p2')).toBe(false);
    expect(buzzer.getWinner()).toBe('p1');
    const locks = new SimultaneousLock<number>();
    expect(locks.lock('p1', 42)).toBe(true);
    expect(locks.lock('p1', 4)).toBe(false);
    expect(locks.isComplete(2)).toBe(false);
    expect(locks.lock('p2', 17)).toBe(true);
    expect(locks.isComplete(2)).toBe(true);
    expect(remainingTime(1500, 1000)).toBe(500);
    expect(remainingTime(1500, 1600)).toBe(0);
  });
});

describe('GameBridge', () => {
  it('lets the host advance timed game scenes without changing the active local seat', () => {
    const game: GameDefinition<{ scene: string }> = {
      id: 'host-scene-test',
      name: 'host-scene-test',
      startingPhase: 'reveal',
      setup: () => ({ scene: 'result' }),
      moves: {},
      phases: {
        reveal: {
          moves: { advance: ({ G }) => ({ scene: `${G.scene}-done` }) },
          endIf: () => ({ next: 'play' }),
        },
        play: { moves: {} },
      },
    };
    const bridge = new GameBridge({
      game,
      numPlayers: 2,
      playerID: '1',
      isHost: true,
    });

    bridge.hostMove('0', 'advance');
    expect(bridge.getRawState()?.ctx.phase).toBe('play');
    expect(bridge.getRawState()?.G.scene).toBe('result-done');
    expect(bridge.getPlayerID()).toBe('1');
    bridge.stop();
  });

  it('authorizes several seats per peer and distributes a private view for each seat', () => {
    const listeners = new Set<(peerId: string, message: unknown) => void>();
    const statusListeners = new Set<(status: { peerId: string; connected: boolean }) => void>();
    const sent: Array<{ peerId: string; message: unknown }> = [];
    const transport: IMeshTransport = {
      send: (peerId, message) => sent.push({ peerId, message }),
      broadcast: vi.fn(),
      onMessage: (listener) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      onPeerStatus: (listener) => {
        statusListeners.add(listener);
        return () => statusListeners.delete(listener);
      },
      close: vi.fn(),
    };
    const game: GameDefinition<{ score: number; secret: string }> = {
      id: 'bridge-test',
      name: 'bridge-test',
      setup: () => ({ score: 0, secret: 'host-only' }),
      moves: {
        add: ({ G }) => ({ ...G, score: G.score + 1 }),
      },
      firstPlayer: () => '1',
      playerView: ({ G, playerID }) => playerID === '0' ? G : { score: G.score },
    };
    const bridge = new GameBridge({
      game,
      transport,
      numPlayers: 3,
      playerID: '0',
      isHost: true,
    });
    bridge.bindPeer('peer-a', ['1', '2']);
    for (const listener of listeners) {
      listener('peer-a', { type: 'move', playerID: '1', move: 'add', args: [] });
      listener('peer-a', { type: 'move', playerID: '2', move: 'add', args: [] });
    }
    const stateMessage = sent.at(-1)?.message as {
      type: string;
      states: Array<{ playerID: string; state: { G: Record<string, unknown> } }>;
    };
    expect(stateMessage.type).toBe('state');
    expect(stateMessage.states).toHaveLength(2);
    expect(stateMessage.states[0].state.G).toEqual({ score: 2 });
    expect(stateMessage.states[0].state.G).not.toHaveProperty('secret');
    for (const listener of listeners) {
      listener('unknown-peer', { type: 'move', playerID: '1', move: 'add', args: [] });
    }
    expect((bridge.getRawState()?.G as { score: number }).score).toBe(2);
    for (const listener of statusListeners) listener({ peerId: 'peer-a', connected: false });
    expect(() => bridge.bindPeer('peer-b', ['1', '2'])).not.toThrow();
    expect(sent.at(-1)?.peerId).toBe('peer-b');
    bridge.stop();
  });

  it('sends joining-player moves to the currently paired host peer', () => {
    const sent: Array<{ peerId: string; message: unknown }> = [];
    const transport: IMeshTransport = {
      send: (peerId, message) => sent.push({ peerId, message }),
      broadcast: vi.fn(),
      onMessage: () => () => undefined,
      onPeerStatus: () => () => undefined,
      close: vi.fn(),
    };
    const game: GameDefinition<{ score: number }> = {
      id: 'client-bridge-test',
      name: 'client-bridge-test',
      setup: () => ({ score: 0 }),
      moves: { add: () => undefined },
    };
    const bridge = new GameBridge({
      game,
      transport,
      numPlayers: 2,
      playerID: '1',
      isHost: false,
      hostPeerId: 'peer-3',
    });
    bridge.move('add', 5);
    expect(sent).toEqual([
      { peerId: 'peer-3', message: { type: 'request-state' } },
      { peerId: 'peer-3', message: { type: 'move', playerID: '1', move: 'add', args: [5] } },
    ]);
    bridge.stop();
  });

  it('keeps multiple private seat views synchronized on one joining device', () => {
    const hostListeners = new Set<(peerId: string, message: unknown) => void>();
    const peerListeners = new Set<(peerId: string, message: unknown) => void>();
    const hostTransport: IMeshTransport = {
      send: (_peerId, message) => { for (const listener of peerListeners) listener('host-peer', message); },
      broadcast: vi.fn(),
      onMessage: (listener) => { hostListeners.add(listener); return () => hostListeners.delete(listener); },
      onPeerStatus: () => () => undefined,
      close: vi.fn(),
    };
    const peerTransport: IMeshTransport = {
      send: (_peerId, message) => { for (const listener of hostListeners) listener('peer-a', message); },
      broadcast: vi.fn(),
      onMessage: (listener) => { peerListeners.add(listener); return () => peerListeners.delete(listener); },
      onPeerStatus: () => () => undefined,
      close: vi.fn(),
    };
    const game: GameDefinition<{ score: number; secret: string }> = {
      id: 'seat-sync-test',
      name: 'seat-sync-test',
      setup: () => ({ score: 0, secret: 'private' }),
      firstPlayer: () => '1',
      moves: { add: ({ G }) => ({ ...G, score: G.score + 1 }) },
      playerView: ({ G }) => ({ score: G.score }),
    };
    const host = new GameBridge({
      game, transport: hostTransport, numPlayers: 3, playerID: '0',
      isHost: true, playOrder: ['0', '1', '2'],
    });
    const peer = new GameBridge({
      game, transport: peerTransport, numPlayers: 3, playerID: '1',
      isHost: false, hostPeerId: 'host-peer', playOrder: ['0', '1', '2'],
    });
    host.bindPeer('peer-a', ['1', '2']);
    expect(peer.getState()?.G).toEqual({ score: 0 });
    peer.move('add');
    expect(peer.getState()?.G).toEqual({ score: 1 });
    peer.setPlayerID('2');
    peer.move('add');
    expect(peer.getState()?.G).toEqual({ score: 2 });
    expect(host.getRawState()?.G).toEqual({ score: 2, secret: 'private' });
    host.stop();
    peer.stop();
  });
});

describe('GameEngine', () => {
  const game: GameDefinition<{ count: number; phaseLog: string[] }> = {
    id: 'engine-test',
    name: 'engine-test',
    minPlayers: 2,
    maxPlayers: 4,
    setup: () => ({ count: 0, phaseLog: [] }),
    moves: {},
    startingPhase: 'play',
    phases: {
      play: {
        moves: {
          increment: ({ G }) => ({ ...G, count: G.count + 1 }),
        },
        endIf: ({ G }) => G.count === 2 ? { next: 'vote' } : undefined,
      },
      vote: {
        onBegin: ({ G }) => ({ ...G, phaseLog: [...G.phaseLog, 'vote'] }),
        moves: { finish: () => undefined },
      },
    },
    playerView: ({ G, playerID }) => playerID === '0' ? G : { count: G.count },
  };

  it('enforces turns, applies reducers, advances phases, and filters player views', () => {
    const engine = new GameEngine(game, 2);
    expect(engine.getState().ctx.currentPlayer).toBe('0');
    expect(() => engine.dispatch('1', 'increment')).toThrow(/turn/);
    engine.dispatch('0', 'increment');
    expect(engine.getState().ctx.currentPlayer).toBe('1');
    engine.dispatch('1', 'increment');
    expect(engine.getState().ctx.phase).toBe('vote');
    expect(engine.getState().G.phaseLog).toEqual(['vote']);
    expect(engine.getPlayerView('1').G).toEqual({ count: 2 });
    engine.dispatch('0', 'finish');
    expect(engine.getState().ctx.currentPlayer).toBe('1');
  });

  it('rejects invalid moves without changing state', () => {
    const invalidGame: GameDefinition<{ count: number }> = {
      id: 'invalid-test',
      name: 'invalid-test',
      setup: () => ({ count: 0 }),
      moves: { invalid: () => INVALID_MOVE },
    };
    const engine = new GameEngine(invalidGame, 1);
    expect(() => engine.dispatch('0', 'invalid')).toThrow(/not valid/);
    expect(engine.getState().G.count).toBe(0);
    expect(engine.getState().revision).toBe(0);
  });

  it('counts completed rounds from a configured starting seat', () => {
    const roundGame: GameDefinition<{ count: number }> = {
      id: 'round-test',
      name: 'round-test',
      setup: () => ({ count: 0 }),
      firstPlayer: () => '1',
      moves: { increment: ({ G }) => ({ count: G.count + 1 }) },
    };
    const engine = new GameEngine(roundGame, 3);
    engine.dispatch('1', 'increment');
    expect(engine.getState().ctx.turn).toBe(1);
    engine.dispatch('2', 'increment');
    expect(engine.getState().ctx.turn).toBe(1);
    engine.dispatch('0', 'increment');
    expect(engine.getState().ctx.turn).toBe(2);
    expect(engine.getState().ctx.currentPlayer).toBe('1');
  });

  it('lets game state determine the next player for reversible turn order', () => {
    const reverseGame: GameDefinition<{ direction: 1 | -1 }> = {
      id: 'reverse-turn-test',
      name: 'reverse-turn-test',
      setup: () => ({ direction: 1 }),
      moves: {
        reverse: ({ G }) => ({ direction: G.direction === 1 ? -1 : 1 }),
      },
      nextPlayer: (currentPlayer, playOrder, G) => {
        const index = playOrder.indexOf(currentPlayer);
        return playOrder[(index + G.direction + playOrder.length) % playOrder.length];
      },
    };
    const engine = new GameEngine(reverseGame, 3);

    engine.dispatch('0', 'reverse');

    expect(engine.getState().ctx.currentPlayer).toBe('2');
  });
});

describe('SessionStore', () => {
  it('persists a stable player token, seat, and host snapshot', () => {
    const storage = new MemoryStorage();
    const store = new SessionStore(storage);
    const token = store.getOrCreatePlayerToken();
    expect(token).toBeTruthy();
    expect(new SessionStore(storage).getOrCreatePlayerToken()).toBe(token);
    expect(store.getOrCreateSeatToken(1)).not.toBe(token);
    expect(new SessionStore(storage).getOrCreateSeatToken(1)).toBe(store.getOrCreateSeatToken(1));
    store.savePlayerId('3');
    store.saveHostPeerId('peer-2');
    store.saveHostSnapshot({ matchId: 'demo', state: { scores: [1, 2] } });
    const restored = new SessionStore(storage);
    expect(restored.getPlayerId()).toBe('3');
    restored.saveSeatId(1, '4');
    expect(restored.getSeatId(1)).toBe('4');
    expect(restored.getHostPeerId()).toBe('peer-2');
    restored.saveLastScreen('game');
    restored.saveLastRole('join');
    expect(restored.getLastScreen()).toBe('game');
    expect(restored.getLastRole()).toBe('join');
    expect(restored.getHostSnapshot()).toEqual({ matchId: 'demo', state: { scores: [1, 2] } });
    restored.clearHostSnapshot();
    expect(restored.getHostSnapshot()).toBeUndefined();
  });
});

describe('SeatPinStore', () => {
  it('protects player seats with optional, independently verified PINs', async () => {
    const storage = new MemoryStorage();
    let saltIndex = 0;
    const store = new SeatPinStore(
      storage,
      async (salt, pin) => `${salt}-${pin}`,
      () => `salt-${saltIndex++}`,
    );
    await store.setPin('seat-a', '1234');
    await store.setPin('seat-b', '5678');
    expect(store.getProtectedSeatIds().sort()).toEqual(['seat-a', 'seat-b']);
    expect(await store.verifyPin('seat-a', '1234')).toBe(true);
    expect(await store.verifyPin('seat-a', '5678')).toBe(false);
    expect(await store.verifyPin('seat-b', '5678')).toBe(true);
    await expect(store.setPin('seat-a', '12')).rejects.toThrow(/4–8 digits/);
    store.removePin('seat-a');
    expect(store.hasPin('seat-a')).toBe(false);
  });
});

class MemoryStorage implements Storage {
  private readonly data = new Map<string, string>();

  get length(): number { return this.data.size; }
  clear(): void { this.data.clear(); }
  getItem(key: string): string | null { return this.data.get(key) ?? null; }
  key(index: number): string | null { return [...this.data.keys()][index] ?? null; }
  removeItem(key: string): void { this.data.delete(key); }
  setItem(key: string, value: string): void { this.data.set(key, value); }
}
