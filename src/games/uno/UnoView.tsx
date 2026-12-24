import { useState } from 'preact/hooks';
import { CardGameLayout, CardHand, CardHandCard, CardPile, CardTableSurface, CardTokens } from '../../ui/cards/CardTable';
import { playerDisplayName } from '../../ui/playerNames';
import type { UnoCard, UnoPlayerViewState, UnoProps } from './game';

export interface UnoViewProps extends UnoProps {}

const UNO_SEAT_POSITIONS: Record<number, Array<{ x: number; y: number }>> = {
  2: [{ x: 50, y: 86 }, { x: 50, y: 14 }],
  3: [{ x: 50, y: 86 }, { x: 18, y: 22 }, { x: 82, y: 22 }],
  4: [{ x: 50, y: 86 }, { x: 12, y: 50 }, { x: 50, y: 14 }, { x: 88, y: 50 }],
  5: [{ x: 50, y: 86 }, { x: 14, y: 72 }, { x: 14, y: 28 }, { x: 86, y: 28 }, { x: 86, y: 72 }],
  6: [{ x: 50, y: 86 }, { x: 14, y: 72 }, { x: 14, y: 28 }, { x: 50, y: 14 }, { x: 86, y: 28 }, { x: 86, y: 72 }],
  7: [{ x: 50, y: 86 }, { x: 14, y: 72 }, { x: 10, y: 50 }, { x: 14, y: 28 }, { x: 86, y: 28 }, { x: 90, y: 50 }, { x: 86, y: 72 }],
  8: [{ x: 50, y: 86 }, { x: 14, y: 72 }, { x: 10, y: 50 }, { x: 14, y: 28 }, { x: 50, y: 14 }, { x: 86, y: 28 }, { x: 90, y: 50 }, { x: 86, y: 72 }],
};

export function UnoView({ G, ctx, playerID, playerNames, topology, onMove }: UnoViewProps) {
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
  const mySeatIndex = ctx.playOrder.indexOf(playerID);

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
            <span>{id === playerID ? 'You' : playerDisplayName(playerNames, id)}</span>
            <CardTokens count={score} label="points" />
            <small>of {G.targetScore}</small>
          </div>
        ))}
      </div>

      {G.matchWinners.length ? (
        <div class="match-result game-table uno-result">
          <h2>{G.matchWinners.length === 1
            ? `${G.matchWinners[0] === playerID ? 'You win' : `${playerDisplayName(playerNames, G.matchWinners[0])} wins`}!`
            : 'It’s a tie!'}</h2>
          <p>Final score reached {G.targetScore} points.</p>
        </div>
      ) : G.roundOver ? (
        <div class="round-result game-table uno-result">
          <h2>{G.roundWinner === playerID ? 'You win the round!' : `${playerDisplayName(playerNames, G.roundWinner ?? '0')} wins the round!`}</h2>
          {G.roundWinner === playerID && (
            <button class="button button-primary" onClick={() => onMove('nextRound')}>Next round</button>
          )}
          {G.roundWinner !== playerID && (
            <p class="turn-message">Waiting for {playerDisplayName(playerNames, G.roundWinner ?? '0')} to start the next round.</p>
          )}
        </div>
      ) : (
        <>
          <CardGameLayout className="uno-game-layout">
            <CardTableSurface label="Four-Color Shed card table" className="uno-table">
              <div class="uno-seats" aria-label="Players around the table">
                {ctx.playOrder.map((id, index) => {
                  const seatOffset = (index - mySeatIndex + ctx.playOrder.length) % ctx.playOrder.length;
                  const offset = G.direction === 1 || seatOffset === 0
                    ? seatOffset
                    : ctx.playOrder.length - seatOffset;
                  const position = UNO_SEAT_POSITIONS[ctx.playOrder.length][offset];
                  const angle = Math.atan2(position.y - 50, position.x - 50);
                  const style = {
                    left: `${position.x}%`,
                    top: `${position.y}%`,
                  };
                  const handStyle = {
                    left: `calc(50% + ${Math.cos(angle) * 24}px)`,
                    top: `calc(50% + ${Math.sin(angle) * 24}px)`,
                  };
                  const count = G.hands[id];
                  const cardCount = typeof count === 'number' ? count : count?.length ?? 0;
                  return (
                    <div
                      class={`uno-seat ${id === playerID ? 'is-you' : ''} ${id === ctx.currentPlayer ? 'is-active' : ''}`}
                      key={id}
                      style={style}
                      aria-label={`${id === playerID ? 'You' : playerDisplayName(playerNames, id)}, ${cardCount} cards${id === ctx.currentPlayer ? ', current turn' : ''}`}
                    >
                      <strong>{id === playerID ? 'You' : playerDisplayName(playerNames, id)}</strong>
                      <small>{cardCount} cards</small>
                      {id !== playerID && cardCount > 0 && (
                        <span class="uno-seat-cardbacks" style={handStyle} aria-hidden="true">
                          <i /><i /><i />
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
              <div class="uno-active-color">
                <span>Active color</span>
                <strong class={`uno-color-swatch uno-card-${G.activeColor}`}>{G.activeColor}</strong>
              </div>
              <div class="uno-direction" aria-label={`Play direction: ${G.direction === 1 ? 'clockwise' : 'counterclockwise'}`}>
                <span aria-hidden="true">{G.direction === 1 ? '↻' : '↺'}</span>
                {G.direction === 1 ? 'Clockwise' : 'Counterclockwise'}
              </div>
              <CardPile
                label="Draw pile"
                count={G.drawPileCount}
                position={{ x: 36, y: 48 }}
                cardBack={<span class="uno-pile-back" aria-hidden="true">✦</span>}
                onClick={() => onMove('drawCard')}
                disabled={!isMyTurn || ctx.gameover !== undefined || G.roundOver || G.pendingDrawnCardId !== null}
                allowEmptyClick
              />
              <CardPile
                label="Discard pile"
                count={G.discardPileCount}
                animationKey={G.topCard?.id ?? 'empty'}
                position={{ x: 64, y: 48 }}
                topCard={G.topCard
                  ? <UnoCardFace card={G.topCard} className="uno-discard" />
                  : undefined}
                onCardDrop={isMyTurn ? (cardId) => {
                  const card = hand.find((held) => held.id === cardId);
                  if (!card || !playable(card)) return;
                  if (card.color === 'wild') {
                    setWildCardID(card.id);
                  } else {
                    onMove('playCard', card.id);
                  }
                } : undefined}
              />

              <div class="uno-table-status">
                <p class="turn-message">
                  {isMyTurn
                    ? G.pendingDrawnCardId ? 'You drew a playable card. Play it or pass?' : 'Your turn'
                    : `Waiting for ${playerDisplayName(playerNames, ctx.currentPlayer)}`}
                </p>
                {isMyTurn && G.pendingDrawnCardId === null && (
                  <p class="uno-table-hint">Tap the draw pile or play a card from your hand.</p>
                )}
                {G.pendingDrawnCardId && isMyTurn && (
                  <button class="button" onClick={() => onMove('passTurn')}>Keep the card and pass</button>
                )}
                {G.unoPending && isMyTurn && G.unoPending !== playerID && (
                  <button class="button" onClick={() => onMove('catchUno', G.unoPending)}>Catch missing call</button>
                )}
                {isMyTurn && hand.length <= 2 && hand.length > 0 && !G.unoAnnounced[playerID] && (
                  <button class="button" onClick={() => onMove('announceUno')}>Call one card</button>
                )}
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
              </div>
            </CardTableSurface>

            <CardHand label="Your hand" count={hand.length} className="uno-card-hand">
            {hand.map((card, index) => (
              <CardHandCard
                className={`uno-card uno-card-${card.color} ${playable(card) ? 'is-playable' : ''}`}
                key={card.id}
                cardId={card.id}
                label={`${colorName(card)} ${cardText(card)}`}
                dealIndex={index}
                disabled={!playable(card)}
                onClick={() => {
                  if (card.color !== 'wild') {
                    onMove('playCard', card.id);
                  } else {
                    setWildCardID(card.id);
                  }
                }}
              >
                <UnoCardContents card={card} />
              </CardHandCard>
            ))}
            </CardHand>
          </CardGameLayout>
        </>
      )}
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

function UnoCardFace({ card, className }: { card: UnoCard; className: string }) {
  return (
    <div class={`${className} uno-card-${card.color}`} aria-label={`${colorName(card)} ${cardText(card)}`}>
      <UnoCardContents card={card} />
    </div>
  );
}

function UnoCardContents({ card }: { card: UnoCard }) {
  return (
    <>
      <span class="uno-card-corner">{cardText(card)}</span>
      <strong>{cardText(card)}</strong>
      <span class="uno-card-corner uno-card-corner-bottom">{cardText(card)}</span>
    </>
  );
}


