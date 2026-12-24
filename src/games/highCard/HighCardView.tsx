import type { HighCardState } from './game';
import type { ScreenTopology } from '../../engine/types';
import { CardTableSurface, CardTokens } from '../../ui/cards/CardTable';
import { playerDisplayName } from '../../ui/playerNames';

interface HighCardViewProps {
  G: Omit<HighCardState, 'hands'> & { hands: Record<string, number[] | number> };
  ctx: { currentPlayer: string; phase: string; gameover?: unknown };
  playerID: string;
  playerNames: Readonly<Record<string, string>>;
  topology: ScreenTopology;
  cardStyle: string;
  onPlay: () => void;
}

export function HighCardView({ G, ctx, playerID, playerNames, topology, cardStyle, onPlay }: HighCardViewProps) {
  const playerName = (id: string) => playerDisplayName(playerNames, id);
  const hand = G.hands[playerID];
  const myCard = G.played[playerID] ?? (Array.isArray(hand) ? hand[0] : undefined);
  const canPlay = ctx.phase === 'play' &&
    ctx.currentPlayer === playerID &&
    myCard !== undefined &&
    G.played[playerID] === null;
  const showingRoundResult = ctx.phase === 'reveal' && !ctx.gameover;
  const isMatchOver = Boolean(ctx.gameover);

  return (
    <section class="game-board">
      <header class="game-heading">
        <div>
          <p class="eyebrow">{isMatchOver ? 'MATCH COMPLETE' : `ROUND ${G.round} OF ${G.totalRounds}`}</p>
          <h1>Hotspot High-Card</h1>
        </div>
        <span class="mode-chip">{topology === 'shared-board' ? 'Shared board' : 'Your view'}</span>
      </header>
      <progress
        class="round-progress"
        value={G.round}
        max={G.totalRounds}
        aria-label={`Round ${G.round} of ${G.totalRounds}`}
      />
      <div class="score-row" aria-label="Player scores">
        {Object.entries(G.scores).map(([id, score]) => (
          <div class={`score-card ${id === playerID ? 'is-you' : ''}`} key={id}>
            <span>{id === playerID ? 'You' : playerName(id)}</span>
            <CardTokens count={score} label="round wins" />
          </div>
        ))}
      </div>
      <CardTableSurface
        label="High Card table"
        className={`play-area high-card-table ${showingRoundResult ? 'round-reveal' : ''} ${isMatchOver ? 'match-finished' : ''}`}
      >
        {isMatchOver ? (
          <div class="match-result">
            <span class="result-confetti" aria-hidden="true">🏆</span>
            <p class="eyebrow">ALL {G.totalRounds} ROUNDS PLAYED</p>
            <h2>{G.matchWinners.length > 1 ? 'It’s a tie!' : `${playerName(G.matchWinners[0] ?? '')} wins!`}</h2>
            <p>{G.matchWinners.map((id) => id === playerID ? 'You' : playerName(id)).join(' and ')} {G.matchWinners.length > 1 ? 'share' : 'takes'} the match.</p>
            <div class="final-scores">
              {Object.entries(G.scores).map(([id, score]) => (
                <span key={id}>{id === playerID ? 'You' : playerName(id)} <strong>{score}</strong></span>
              ))}
            </div>
          </div>
        ) : showingRoundResult ? (
          <div class="round-result">
            <p class="eyebrow">ROUND {G.round} COMPLETE</p>
            <h2>{G.roundWinners.length > 1
              ? 'A tie!'
              : `${G.roundWinners[0] === playerID ? 'You' : playerName(G.roundWinners[0] ?? '')} win${G.roundWinners[0] === playerID ? '' : 's'} this round!`}</h2>
            <div class="revealed-cards">
              {Object.entries(G.played).map(([id, card]) => (
                <div class={`high-card-seat ${G.roundWinners.includes(id) ? 'round-winner' : ''}`} key={id}>
                  <span>{id === playerID ? 'You' : playerName(id)}</span>
                  {card === null ? <div class="playing-card playing-card-mini card-placeholder">?</div> : <HighCardFace value={card} />}
                </div>
              ))}
            </div>
            <p class="transition-copy">Next round starting…</p>
            <div class="transition-progress" aria-hidden="true"><span /></div>
          </div>
        ) : (
          <>
            <p class="turn-message">
              {canPlay ? 'Your turn — play your card' : G.played[playerID] !== null
                ? 'Your card is played. Waiting for the others…'
                : `Waiting for ${playerName(ctx.currentPlayer)} to play…`}
            </p>
            {topology === 'shared-board' && (
              <div class="revealed-cards">
                {Object.entries(G.played).map(([id, card]) => (
                  <div class="high-card-seat" key={id}>
                    <span>{id === playerID ? 'You' : playerName(id)}</span>
                    {card === null ? <div class="playing-card playing-card-mini card-placeholder">?</div> : <HighCardFace value={card} />}
                  </div>
                ))}
              </div>
            )}
            {topology === 'symmetric' && (
              myCard !== undefined
                ? <HighCardFace value={myCard} large className={cardStyle === 'high-contrast' ? 'high-contrast-card' : ''} />
                : <div class="playing-card playing-card-large card-placeholder">✓</div>
            )}
            <button class="button button-primary play-button" onClick={onPlay} disabled={!canPlay}>
              {canPlay ? 'Play your card' : 'Waiting for players…'}
            </button>
          </>
        )}
      </CardTableSurface>
      <p class="game-note">Highest card wins each round. The player with the most round wins takes the match.</p>
    </section>
  );
}

function HighCardFace({ value, large = false, className = '' }: { value: number; large?: boolean; className?: string }) {
  const rank = value === 1 ? 'A' : value === 11 ? 'J' : value === 12 ? 'Q' : value === 13 ? 'K' : String(value);
  const suit = ['♠', '♥', '♦', '♣'][(value - 1) % 4];
  const red = suit === '♥' || suit === '♦';
  return (
    <div class={`playing-card ${large ? 'playing-card-large' : 'playing-card-mini'} ${red ? 'suit-red' : ''} ${className}`}>
      <span class="card-corner">{rank}<small>{suit}</small></span>
      <strong>{suit}</strong>
      <span class="card-corner card-corner-bottom">{rank}<small>{suit}</small></span>
    </div>
  );
}
