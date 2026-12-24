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
        <div class="play-area">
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

          <div class="play-area">
            <p class="eyebrow">FACE-DOWN PILE · {G.pileCount} CARDS</p>
            {G.lastClaim ? (
              <div>
                <h2>
                  {G.lastClaim.playerID === playerID ? 'Your claim' : `Player ${Number(G.lastClaim.playerID) + 1}'s claim`}
                  : {G.lastClaim.count} × {BLUFF_RANK_NAMES[G.lastClaim.claimedRank]}
                </h2>
                {G.lastClaim.revealedCards && (
                  <p>
                    Revealed: {G.lastClaim.revealedCards.map(cardLabel).join(', ')}
                    {' '}— {G.resolution?.kind === 'truthful'
                      ? 'claim was true'
                      : G.resolution?.kind === 'false'
                        ? 'claim was false'
                        : 'accepted'}
                  </p>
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
                    <label class="revealed-card" key={card.id}>
                      <input
                        type="checkbox"
                        checked={selectedCardIDs.includes(card.id)}
                        onChange={(event) => setSelectedCardIDs((current) =>
                          event.currentTarget.checked
                            ? [...current, card.id]
                            : current.filter((id) => id !== card.id),
                        )}
                      />
                      <strong>{cardLabel(card)}</strong>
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
                <button class="button button-primary" type="button" onClick={() => onMove('challengeClaim')}>Challenge</button>
                <button class="button" type="button" onClick={() => onMove('acceptClaim')}>Accept claim</button>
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
