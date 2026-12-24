import type { HighCardState } from './game';
import type { ScreenTopology } from '../../engine/types';

interface HighCardViewProps {
  G: Omit<HighCardState, 'hands'> & { hands: Record<string, number[] | number> };
  ctx: { currentPlayer: string; gameover?: unknown };
  playerID: string;
  topology: ScreenTopology;
  onPlay: () => void;
}

export function HighCardView({ G, ctx, playerID, topology, onPlay }: HighCardViewProps) {
  const hand = G.hands[playerID];
  const myCard = Array.isArray(hand) ? hand[0] : undefined;
  const canPlay = ctx.currentPlayer === playerID && myCard !== undefined && G.played[playerID] === null;

  return (
    <section class="game-board">
      <header class="game-heading">
        <div>
          <p class="eyebrow">ROUND {G.round}</p>
          <h1>Hotspot High-Card</h1>
        </div>
        <span class="mode-chip">{topology === 'shared-board' ? 'Shared board' : 'Your view'}</span>
      </header>
      <div class="score-row" aria-label="Player scores">
        {Object.entries(G.scores).map(([id, score]) => (
          <div class={`score-card ${id === playerID ? 'is-you' : ''}`} key={id}>
            <span>{id === playerID ? 'You' : `Player ${Number(id) + 1}`}</span>
            <strong>{score}</strong>
          </div>
        ))}
      </div>
      <div class="play-area">
        <p class="muted">{G.played[playerID] === null ? `It's Player ${Number(ctx.currentPlayer) + 1}'s turn` : 'Round complete!'}</p>
        {topology === 'shared-board' && (
          <div class="revealed-cards">
            {Object.entries(G.played).map(([id, card]) => (
              <div class="revealed-card" key={id}>
                <span>Player {Number(id) + 1}</span>
                <strong>{card ?? '·'}</strong>
              </div>
            ))}
          </div>
        )}
        {topology === 'symmetric' && (
          <div class="card-display">{myCard !== undefined ? myCard : '✓'}</div>
        )}
        <button class="button button-primary play-button" onClick={onPlay} disabled={!canPlay}>
          {G.played[playerID] === null ? 'Play your card' : 'Waiting for players…'}
        </button>
      </div>
      <p class="game-note">Highest card wins the round. Cards stay secret until everyone has played.</p>
    </section>
  );
}
