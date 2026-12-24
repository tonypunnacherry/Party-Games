import { useState } from 'preact/hooks';
import type { UnoCard, UnoPlayerViewState, UnoProps } from './game';

export interface UnoViewProps extends UnoProps {}

export function UnoView({ G, ctx, playerID, topology, onMove }: UnoViewProps) {
  const [wildCardID, setWildCardID] = useState<string | null>(null);
  const ownHand = G.hands[playerID];
  const hand = Array.isArray(ownHand) ? ownHand : [];
  const isMyTurn = ctx.currentPlayer === playerID;
  const playable = (card: UnoCard) => {
    if (!isMyTurn || ctx.gameover !== undefined || G.roundOver) return false;
    if (G.pendingDrawnCardId !== null) return G.pendingDrawnCardId === card.id;
    if (card.kind === 'draw4') {
      return !hand.some((held) => held.color !== 'wild' && held.color === G.activeColor);
    }
    if (card.color === 'wild') return true;
    if (!G.topCard) return true;
    return card.color === G.activeColor ||
      (card.kind === G.topCard.kind && card.kind !== 'number') ||
      (card.kind === 'number' && G.topCard.kind === 'number' && card.value === G.topCard.value);
  };

  return (
    <section class="game-board">
      <header class="game-heading">
        <div>
          <p class="eyebrow">{G.matchWinners.length ? 'MATCH COMPLETE' : `ROUND ${G.round}`}</p>
          <h1>Four-Color Shed</h1>
        </div>
        <span class="mode-chip">{topology === 'shared-board' ? 'Shared board' : 'Your view'}</span>
      </header>

      <div class="score-row" aria-label="Player scores">
        {Object.entries(G.scores).map(([id, score]) => (
          <div class={`score-card ${id === playerID ? 'is-you' : ''}`} key={id}>
            <span>{id === playerID ? 'You' : `Player ${Number(id) + 1}`}</span>
            <strong>{score} / {G.targetScore}</strong>
          </div>
        ))}
      </div>

      {G.matchWinners.length ? (
        <div class="match-result game-table uno-result">
          <h2>{G.matchWinners.length === 1
            ? `${G.matchWinners[0] === playerID ? 'You win' : `Player ${Number(G.matchWinners[0]) + 1} wins`}!`
            : 'It’s a tie!'}</h2>
          <p>Final score reached {G.targetScore} points.</p>
        </div>
      ) : G.roundOver ? (
        <div class="round-result game-table uno-result">
          <h2>{G.roundWinner === playerID ? 'You win the round!' : `Player ${Number(G.roundWinner ?? 0) + 1} wins the round!`}</h2>
          {G.roundWinner === playerID && (
            <button class="button button-primary" onClick={() => onMove('nextRound')}>Next round</button>
          )}
        </div>
      ) : (
        <>
          <div class="uno-play-area game-table uno-table">
            <div>
              <p class="eyebrow">Active color</p>
              <strong>{G.activeColor}</strong>
            </div>
            <div class={`uno-discard ${G.topCard ? `uno-card-${G.topCard.color}` : ''}`} aria-label={`Top discard card: ${G.topCard ? colorName(G.topCard) + ' ' + cardText(G.topCard) : 'none'}`}>
              {G.topCard ? (
                <>
                  <span class="uno-card-corner">{cardText(G.topCard)}</span>
                  <strong>{cardText(G.topCard)}</strong>
                  <span class="uno-card-corner uno-card-corner-bottom">{cardText(G.topCard)}</span>
                </>
              ) : '—'}
            </div>
            <div>
              <p class="eyebrow">Draw pile</p>
              <strong>{G.drawPileCount} cards</strong>
            </div>
          </div>

          <p class="turn-message">
            {isMyTurn
              ? G.pendingDrawnCardId ? 'You drew a playable card. Play it or it will stay in your hand?' : 'Your turn'
              : `Waiting for Player ${Number(ctx.currentPlayer) + 1}`}
          </p>

          {G.unoPending && isMyTurn && G.unoPending !== playerID && (
            <button class="button" onClick={() => onMove('catchUno', G.unoPending)}>Catch missing call</button>
          )}

          {isMyTurn && hand.length <= 2 && hand.length > 0 && !G.unoAnnounced[playerID] && (
            <button class="button" onClick={() => onMove('announceUno')}>Call one card</button>
          )}

          <div class={`uno-hand ${topology === 'shared-board' ? 'uno-hand-shared' : ''}`} aria-label="Your hand">
            {hand.map((card) => (
              <button
                class={`uno-card uno-card-${card.color} ${playable(card) ? 'is-playable' : ''}`}
                key={card.id}
                disabled={!playable(card)}
                aria-label={`${colorName(card)} ${cardText(card)}`}
                onClick={() => {
                  if (card.color !== 'wild') {
                    onMove('playCard', card.id);
                  } else {
                    setWildCardID(card.id);
                  }
                }}
              >
                <span class="uno-card-corner">{cardText(card)}</span>
                <strong>{cardText(card)}</strong>
                <span class="uno-card-corner uno-card-corner-bottom">{cardText(card)}</span>
              </button>
            ))}
          </div>
          {wildCardID && isMyTurn && (
            <div class="uno-color-picker" aria-label="Choose a color">
              <p>Choose the next color</p>
              {(['red', 'yellow', 'green', 'blue'] as const).map((color) => (
                <button
                  class={`uno-color-choice uno-card-${color}`}
                  key={color}
                  onClick={() => {
                    onMove('playCard', wildCardID, color);
                    setWildCardID(null);
                  }}
                >
                  {color}
                </button>
              ))}
              <button class="text-button" onClick={() => setWildCardID(null)}>Cancel</button>
            </div>
          )}

          {isMyTurn && G.pendingDrawnCardId === null && (
            <button class="button button-primary" onClick={() => onMove('drawCard')}>Draw one</button>
          )}
        </>
      )}

      <div class="uno-hand-counts" aria-label="Hand counts">
        {Object.entries(G.hands).map(([id, cards]) => (
          <span key={id}>{id === playerID ? 'You' : `Player ${Number(id) + 1}`}: {typeof cards === 'number' ? cards : cards.length}</span>
        ))}
      </div>
    </section>
  );
}

export type UnoViewState = UnoPlayerViewState;
export type UnoViewContext = UnoProps['ctx'];

function cardText(card: UnoCard): string {
  if (card.kind === 'number') return String(card.value ?? '');
  if (card.kind === 'skip') return 'Skip';
  if (card.kind === 'reverse') return 'Reverse';
  if (card.kind === 'draw2') return '+2';
  if (card.kind === 'draw4') return '+4';
  return 'Wild';
}

function colorName(card: UnoCard): string {
  return card.color === 'wild' ? 'Wild' : card.color;
}


