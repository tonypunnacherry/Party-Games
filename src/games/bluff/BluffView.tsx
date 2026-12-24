import { useState } from 'preact/hooks';
import type { EngineContext, ScreenTopology } from '../../engine/types';
import { CardGameLayout, CardHand, CardHandCard, CardPile, CardTableSurface } from '../../ui/cards/CardTable';
import { playerDisplayName } from '../../ui/playerNames';
import { BLUFF_RANK_NAMES, type BluffCard, type BluffPlayerView } from './game';

export interface BluffViewProps {
  G: BluffPlayerView;
  ctx: EngineContext;
  playerID: string;
  playerNames: Readonly<Record<string, string>>;
  topology: ScreenTopology;
  onMove: (move: string, ...args: unknown[]) => void;
}

export function BluffView({
  G,
  ctx,
  playerID,
  playerNames,
  topology,
  onMove,
}: BluffViewProps) {
  const [selectedCardIDs, setSelectedCardIDs] = useState<string[]>([]);
  const hand = G.hands[playerID];
  const ownCards = Array.isArray(hand) ? hand : [];
  const playerName = (id: string) => playerDisplayName(playerNames, id);
  const isChallengePhase = ctx.phase === 'challenge';
  const canChallenge = isChallengePhase
    && G.claimWindow === 'open'
    && G.lastClaim?.playerID !== playerID
    && !G.passedPlayerIDs?.includes(playerID);
  const canAccept = canChallenge && G.challengeCandidate === playerID;
  const canLay = ctx.phase === 'play'
    && ctx.currentPlayer === playerID
    && G.claimWindow !== 'open'
    && !ctx.gameover;

  return (
    <section class="game-board">
      <header class="game-heading">
        <div>
          <p class="eyebrow">BLUFF</p>
          <h1>Claim {BLUFF_RANK_NAMES[G.currentRank]}</h1>
        </div>
        <span class="mode-chip">{topology === 'shared-board' ? 'Shared board' : 'Your view'}</span>
      </header>
      <p class="game-note">
        Rank advances Ace through King, then wraps to Ace. Win only after a final claim survives the challenge window.
      </p>

      {ctx.gameover ? (
        <div class="play-area game-table bluff-table">
          <h2>{G.winner === playerID ? 'You win!' : `${playerName(G.winner ?? '')} wins!`}</h2>
          <p>The final claim was resolved.</p>
        </div>
      ) : (
        <>
          <div class="score-row" aria-label="Player hand sizes">
            {Object.entries(G.hands).map(([id, cards]) => (
              <div class={`score-card ${id === playerID ? 'is-you' : ''}`} key={id}>
                <span>{id === playerID ? 'You' : playerName(id)}</span>
                <strong>{typeof cards === 'number' ? cards : cards.length}</strong>
              </div>
            ))}
          </div>

          <CardGameLayout className="bluff-game-layout">
            <CardTableSurface label="Bluff card table" className="bluff-table">
              <div class="bluff-pile-zone">
                <CardPile
                  label="Face-down pile"
                  count={G.pileCount}
                  position={{ x: 50, y: 50 }}
                  cardBack={<span class="bluff-pile-face" aria-hidden="true">♠</span>}
                  onCardDrop={canLay ? (cardId) => {
                    if (ownCards.some((card) => card.id === cardId)) {
                      setSelectedCardIDs((current) =>
                        current.includes(cardId) ? current : [...current, cardId],
                      );
                    }
                  } : undefined}
                />
              </div>
              <div class="bluff-claim-area">
                {G.lastClaim ? (
                  <>
                    <p class="eyebrow">LAST CLAIM</p>
                    <h2>
                      {G.lastClaim.playerID === playerID ? 'Your claim' : `${playerName(G.lastClaim.playerID)}'s claim`}
                      : {G.lastClaim.count} × {BLUFF_RANK_NAMES[G.lastClaim.claimedRank]}
                    </h2>
                    {G.lastClaim.revealedCards && (
                      <>
                        <p>
                          {G.resolution?.kind === 'truthful'
                            ? 'Claim was true'
                            : G.resolution?.kind === 'false'
                              ? 'Claim was false'
                              : 'Claim accepted'}
                        </p>
                        <div class="revealed-cards bluff-revealed-cards" aria-label="Revealed cards">
                          {G.lastClaim.revealedCards.map((card) => <BluffCardFace card={card} key={card.id} />)}
                        </div>
                      </>
                    )}
                  </>
                ) : <p>Make the first claim.</p>}
              </div>

              {canChallenge && (
                <div class="bluff-table-actions">
                  <p>{canAccept ? 'You can call bluff or let it ride.' : 'You can call bluff at any time before the claim is accepted.'}</p>
                  <div class="bluff-actions">
                    <button class="button button-primary" type="button" onClick={() => onMove('challengeClaim')}>Call bluff</button>
                    {canAccept && <button class="button" type="button" onClick={() => onMove('acceptClaim')}>Let it ride</button>}
                  </div>
                </div>
              )}
              {isChallengePhase && !canAccept && G.claimWindow === 'open' && (
                <p class="bluff-table-actions">Waiting for {playerName(G.challengeCandidate ?? '')}…</p>
              )}
              {canLay && (
                <p class="bluff-drop-hint">Drag cards onto the pile, or tap cards in your hand to select them.</p>
              )}
            </CardTableSurface>

            <CardHand
              label="Your hand"
              count={ownCards.length}
              className="bluff-card-hand"
              footer={canLay && (
                <button
                  class="button button-primary"
                  type="button"
                  disabled={selectedCardIDs.length === 0}
                  onClick={() => {
                    if (selectedCardIDs.length) onMove('layCards', selectedCardIDs);
                    setSelectedCardIDs([]);
                  }}
                >
                  Lay {selectedCardIDs.length || ''} selected {selectedCardIDs.length === 1 ? 'card' : 'cards'}
                </button>
              )}
            >
              {ownCards.map((card, index) => {
                const selected = selectedCardIDs.includes(card.id);
                return (
                  <CardHandCard
                    className="bluff-hand-card"
                    key={card.id}
                    cardId={card.id}
                    label={cardLabel(card)}
                    dealIndex={index}
                    selected={selected}
                    disabled={!canLay}
                    onClick={() => setSelectedCardIDs((current) =>
                      selected ? current.filter((id) => id !== card.id) : [...current, card.id],
                    )}
                  >
                    <BluffCardFace card={card} />
                  </CardHandCard>
                );
              })}
            </CardHand>
          </CardGameLayout>
        </>
      )}
    </section>
  );
}

function cardLabel(card: BluffCard): string {
  const suits: Record<BluffCard['suit'], string> = {
    clubs: '♣',
    diamonds: '♦',
    hearts: '♥',
    spades: '♠',
  };
  return `${BLUFF_RANK_NAMES[card.rank]}${suits[card.suit]}`;
}

function BluffCardFace({ card }: { card: BluffCard }) {
  const label = cardLabel(card);
  const red = card.suit === 'hearts' || card.suit === 'diamonds';
  return (
    <span class={`bluff-card-face ${red ? 'suit-red' : ''}`} aria-label={label}>
      <span>{BLUFF_RANK_NAMES[card.rank]}<small>{label.slice(-1)}</small></span>
      <strong>{label.slice(-1)}</strong>
      <span class="card-corner-bottom">{BLUFF_RANK_NAMES[card.rank]}<small>{label.slice(-1)}</small></span>
    </span>
  );
}
