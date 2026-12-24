export function playerDisplayName(
  playerNames: Readonly<Record<string, string>>,
  playerId: string,
): string {
  const name = playerNames[playerId]?.trim();
  return name || `Player ${Number(playerId) + 1}`;
}
