export interface HostSnapshot {
  matchId: string;
  state: unknown;
}

interface SessionData {
  playerToken: string;
  seatTokens?: Record<string, string>;
  playerId?: string;
  seatIds?: Record<string, string>;
  hostPeerId?: string;
  hostSnapshot?: HostSnapshot;
  lastScreen?: 'home' | 'pairing' | 'lobby' | 'game';
  lastRole?: 'host' | 'join';
}

const STORAGE_KEY = 'hotspot-party-session-v1';

export class SessionStore {
  private readonly storage: Storage;

  constructor(storage: Storage = window.localStorage) {
    this.storage = storage;
  }

  getOrCreatePlayerToken(): string {
    return this.getOrCreateSeatToken(0);
  }

  getOrCreateSeatToken(seatIndex: number): string {
    if (!Number.isInteger(seatIndex) || seatIndex < 0) throw new RangeError('Seat index must be a non-negative integer.');
    const data = this.read();
    data.seatTokens ??= {};
    const key = String(seatIndex);
    if (data.seatTokens[key]) return data.seatTokens[key];
    if (seatIndex === 0 && data.playerToken) {
      data.seatTokens[key] = data.playerToken;
      this.write(data);
      return data.playerToken;
    }
    const token = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    data.seatTokens[key] = token;
    if (seatIndex === 0) data.playerToken = token;
    this.write(data);
    return token;
  }

  savePlayerId(playerId: string): void {
    const data = this.read();
    data.playerId = playerId;
    this.write(data);
  }

  getPlayerId(): string | undefined {
    return this.getSeatId(0) ?? this.read().playerId;
  }

  saveSeatId(seatIndex: number, playerId: string): void {
    const data = this.read();
    data.seatIds ??= {};
    data.seatIds[String(seatIndex)] = playerId;
    if (seatIndex === 0) data.playerId = playerId;
    this.write(data);
  }

  getSeatId(seatIndex: number): string | undefined {
    return this.read().seatIds?.[String(seatIndex)];
  }

  saveHostPeerId(peerId: string): void {
    const data = this.read();
    data.hostPeerId = peerId;
    this.write(data);
  }

  getHostPeerId(): string | undefined {
    return this.read().hostPeerId;
  }

  saveHostSnapshot(snapshot: HostSnapshot): void {
    const data = this.read();
    data.hostSnapshot = snapshot;
    this.write(data);
  }

  getHostSnapshot(): HostSnapshot | undefined {
    return this.read().hostSnapshot;
  }

  clearHostSnapshot(): void {
    const data = this.read();
    delete data.hostSnapshot;
    this.write(data);
  }

  saveLastScreen(screen: NonNullable<SessionData['lastScreen']>): void {
    const data = this.read();
    data.lastScreen = screen;
    this.write(data);
  }

  getLastScreen(): SessionData['lastScreen'] {
    const screen = this.read().lastScreen;
    return screen === 'home' || screen === 'pairing' || screen === 'lobby' || screen === 'game'
      ? screen
      : undefined;
  }

  saveLastRole(role: NonNullable<SessionData['lastRole']>): void {
    const data = this.read();
    data.lastRole = role;
    this.write(data);
  }

  getLastRole(): SessionData['lastRole'] {
    const role = this.read().lastRole;
    return role === 'host' || role === 'join' ? role : undefined;
  }

  private read(): SessionData {
    const raw = this.storage.getItem(STORAGE_KEY);
    if (!raw) return { playerToken: '' };
    try {
      const parsed: unknown = JSON.parse(raw);
      if (typeof parsed === 'object' && parsed !== null && 'playerToken' in parsed && typeof parsed.playerToken === 'string') {
        return parsed as SessionData;
      }
    } catch {
      this.storage.removeItem(STORAGE_KEY);
    }
    return { playerToken: '' };
  }

  private write(data: SessionData): void {
    this.storage.setItem(STORAGE_KEY, JSON.stringify(data));
  }
}

export async function requestWakeLock(): Promise<(() => Promise<void>) | undefined> {
  const nav = navigator as Navigator & {
    wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
  };
  if (!nav.wakeLock) return undefined;
  const lock = await nav.wakeLock.request('screen');
  return () => lock.release();
}
