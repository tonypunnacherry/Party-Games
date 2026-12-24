import { useState } from 'preact/hooks';
import type { EngineContext, ScreenTopology } from '../../engine/types';
import { BLUFF_RANK_NAMES, type BluffCard, type BluffPlayerView } from './game';

export interface BluffViewProps {
  G: BluffPlayerView;
  ctx: EngineContext;
  playerID: string;
  topology: ScreenTopology;
  onMove: (move: string, ...args: unknown[]) => void;
}

export function BluffView({
  G,
  ctx,
  playerID,
  topology,
  onMove,
}: BluffViewProps) {
  const [selectedCardIDs, setSelectedCardIDs] = useState<string[]>([]);
  const hand = G.hands[playerID];
  const ownCards = Array.isArray(hand) ? hand : [];
  const isChallengePhase = ctx.phase === 'challenge';
  const canChallenge = isChallengePhase
    && G.claimWindow === 'open'
    && G.challengeCandidate === playerID;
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

      {ctx.gameover ? (
        <div class="play-area game-table bluff-table">
          <h2>{G.winner === playerID ? 'You win!' : `Player ${Number(G.winner) + 1} wins!`}</h2>
          <p>The final claim was resolved.</p>
        </div>
      ) : (
        <>
          <div class="score-row" aria-label="Player hand sizes">
            {Object.entries(G.hands).map(([id, cards]) => (
              <div class={`score-card ${id === playerID ? 'is-you' : ''}`} key={id}>
                <span>{id === playerID ? 'You' : `Player ${Number(id) + 1}`}</span>
                <strong>{typeof cards === 'number' ? cards : cards.length}</strong>
              </div>
            ))}
          </div>

          <div class="play-area game-table bluff-table">
            <div class="bluff-pile-stack" aria-label={`${G.pileCount} cards in the face-down pile`}>
              {G.pileCount === 0
                ? <div class="bluff-empty-pile">Pile empty</div>
                : Array.from({ length: Math.min(G.pileCount, 3) }, (_, index) => (
                  <div class="bluff-pile-card" key={`${G.pileCount}-${index}`} aria-hidden="true">♠</div>
                ))}
              <span class="bluff-pile-count">{G.pileCount} cards</span>
            </div>
            <p class="eyebrow">FACE-DOWN PILE</p>
            {G.lastClaim ? (
              <div>
                <h2>
                  {G.lastClaim.playerID === playerID ? 'Your claim' : `Player ${Number(G.lastClaim.playerID) + 1}'s claim`}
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
              </div>
            ) : (
              <p>Make the first claim.</p>
            )}

            {canLay && (
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  if (selectedCardIDs.length) onMove('layCards', selectedCardIDs);
                  setSelectedCardIDs([]);
                }}
              >
                <div class="revealed-cards" aria-label="Your hand">
                  {ownCards.map((card) => (
                    <label class={`bluff-hand-card ${selectedCardIDs.includes(card.id) ? 'is-selected' : ''}`} key={card.id}>
                      <input
                        type="checkbox"
                        checked={selectedCardIDs.includes(card.id)}
                        onChange={(event) => setSelectedCardIDs((current) =>
                          event.currentTarget.checked
                            ? [...current, card.id]
                            : current.filter((id) => id !== card.id),
                        )}
                      />
                      <BluffCardFace card={card} />
                    </label>
                  ))}
                </div>
                <button class="button button-primary" type="submit" disabled={selectedCardIDs.length === 0}>
                  Lay selected cards face down
                </button>
              </form>
            )}

            {canChallenge && (
              <div>
                <p>You have the challenge window.</p>
                <div class="bluff-actions">
                  <button class="button button-primary" type="button" onClick={() => onMove('challengeClaim')}>Call bluff</button>
                  <button class="button" type="button" onClick={() => onMove('acceptClaim')}>Let it ride</button>
                </div>
              </div>
            )}
            {isChallengePhase && !canChallenge && G.claimWindow === 'open' && (
              <p>Waiting for Player {Number(G.challengeCandidate) + 1}…</p>
            )}
          </div>
        </>
      )}
      <p class="game-note">
        Rank advances Ace through King, then wraps to Ace. Win only after a final claim survives the challenge window.
      </p>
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
