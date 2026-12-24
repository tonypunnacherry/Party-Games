interface SeatTabsProps {
  seatIds: string[];
  activeSeatId: string | null;
  protectedSeatIds: string[];
  onSelect: (seatId: string) => void;
}

export function SeatTabs({ seatIds, activeSeatId, protectedSeatIds, onSelect }: SeatTabsProps) {
  if (seatIds.length < 2) return null;
  return (
    <nav class="seat-tabs" aria-label="Player seats">
      {seatIds.map((seatId) => (
        <button
          key={seatId}
          class={activeSeatId === seatId ? 'active' : ''}
          aria-pressed={activeSeatId === seatId}
          onClick={() => onSelect(seatId)}
        >
          Player {Number(seatId) + 1}{protectedSeatIds.includes(seatId) ? ' 🔒' : ''}
        </button>
      ))}
    </nav>
  );
}
