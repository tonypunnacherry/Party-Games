export function assignRoles<T>(roles: readonly T[], random: () => number = Math.random): Map<string, T> {
  if (roles.length === 0) throw new RangeError('At least one role is required.');
  const shuffled = [...roles];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(random() * (index + 1));
    [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
  }
  return new Map(shuffled.map((role, index) => [String(index), role]));
}

export function castHiddenVote<T>(votes: ReadonlyMap<string, T>, playerId: string, choice: T): Map<string, T> {
  if (votes.has(playerId)) throw new Error('This player has already voted.');
  return new Map(votes).set(playerId, choice);
}

export function maskTeam<T>(team: readonly T[], viewerTeam?: readonly T[]): T[] | number {
  return viewerTeam ? [...team] : team.length;
}

export function privateRoles<T>(
  roles: ReadonlyMap<string, T>,
  viewerId: string,
): Map<string, T | null> {
  return new Map([...roles].map(([playerId, role]) => [playerId, playerId === viewerId ? role : null]));
}
