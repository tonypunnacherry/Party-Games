export function remainingTime(deadline: number, now = Date.now()): number {
  return Math.max(0, deadline - now);
}

export class Buzzer {
  private winner: string | null = null;

  buzz(playerId: string): boolean {
    if (this.winner !== null) return false;
    this.winner = playerId;
    return true;
  }

  getWinner(): string | null {
    return this.winner;
  }
}

export class SimultaneousLock<T> {
  private readonly values = new Map<string, T>();

  lock(playerId: string, value: T): boolean {
    if (this.values.has(playerId)) return false;
    this.values.set(playerId, value);
    return true;
  }

  getAll(): ReadonlyMap<string, T> {
    return new Map(this.values);
  }

  isComplete(playerCount: number): boolean {
    return this.values.size >= playerCount;
  }
}
