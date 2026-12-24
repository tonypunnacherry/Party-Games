import type { EngineContext, ScreenTopology } from '../../engine/types';
import { useState } from 'preact/hooks';
import type { ImposterPlayerView } from './game';
import { playerDisplayName } from '../../ui/playerNames';

export interface ImposterViewProps {
  G: ImposterPlayerView;
  ctx: EngineContext;
  playerID: string;
  playerNames: Readonly<Record<string, string>>;
  topology: ScreenTopology;
  onMove: (move: string, ...args: unknown[]) => void;
}

export function ImposterView({ G, ctx, playerID, playerNames, topology, onMove }: ImposterViewProps) {
  const playerName = (id: string) => playerDisplayName(playerNames, id);
  const isActive = ctx.currentPlayer === playerID;
  const acknowledged = G.acknowledged[playerID];

  return (
    <section class="game-board" aria-label="Imposter Word game">
      <header class="game-heading">
        <div>
          <p class="eyebrow">GAME {G.gameNumber}</p>
          <h1>Imposter Word</h1>
        </div>
        <span class="mode-chip">{topology === 'shared-board' ? 'Shared board' : 'Your view'}</span>
      </header>

      {G.votingEnabled && (
        <div class="score-row" aria-label="Player scores">
          {ctx.playOrder.map((id) => (
            <div class={`score-card ${id === playerID ? 'is-you' : ''}`} key={id}>
              <span>{id === playerID ? 'You' : playerName(id)}</span>
              <strong>{G.scores[id] ?? 0}</strong>
            </div>
          ))}
        </div>
      )}

      {ctx.phase === 'reveal' && (
        <div class="play-area game-table imposter-stage">
          {acknowledged ? (
            <>
              <p class="turn-message">Waiting for the other seats to confirm.</p>
              <button class="button" disabled>Secret confirmed</button>
            </>
          ) : (
            <>
              <p class="eyebrow">GAME {G.gameNumber} · PRIVATE SEAT</p>
              {isActive ? (
                <>
                  <h2>{G.category}</h2>
                  {G.ownRole === 'imposter'
                    ? <p><strong>You are the imposter.</strong><br />You do not know the secret word.</p>
                    : <p><strong>Secret word:</strong> {G.ownSecretWord}</p>}
                  <button class="button button-primary" onClick={() => onMove('revealReady')}>
                    Hide and confirm
                  </button>
                </>
              ) : (
                <p class="turn-message">Waiting for {playerName(ctx.currentPlayer)} to finish the private reveal.</p>
              )}
            </>
          )}
        </div>
      )}

      {ctx.phase === 'clue' && (
        <div class="play-area game-table imposter-stage">
          <p class="eyebrow">CLUE ROUND {G.clueRound} · {Object.keys(G.clues).length + 1} OF {ctx.numPlayers}</p>
          <h2>{isActive ? 'Your turn to clue' : `Listening to ${playerName(ctx.currentPlayer)}`}</h2>
          <p class="turn-message">
            {isActive
              ? G.clueMode === 'spoken'
                ? 'Say one short clue out loud. Keep it subtle, then tap Clue given.'
                : 'Type one short clue for the group.'
              : 'Listen to the clue, then discuss as a group.'}
          </p>
          {isActive && (G.clueMode === 'spoken'
            ? <button class="button button-primary" onClick={() => onMove('submitClue', '')}>I gave my clue</button>
            : <ClueForm onSubmit={(clue) => onMove('submitClue', clue)} />)}
          <ol class="imposter-clue-list" aria-label="Clue round progress">
            {ctx.playOrder.map((id) => (
              <li class={G.clues[id] !== undefined ? 'done' : id === ctx.currentPlayer ? 'active' : ''} key={id}>
                <span>{G.clues[id] !== undefined ? '✓' : id === ctx.currentPlayer ? '•' : '○'}</span>
                <strong>{id === playerID ? 'You' : playerName(id)}</strong>
                <small>{G.clues[id] !== undefined
                  ? G.clueMode === 'spoken' ? 'Clue given' : G.clues[id]
                  : id === ctx.currentPlayer ? 'Speaking now' : 'Up next'}</small>
              </li>
            ))}
          </ol>
        </div>
      )}

      {ctx.phase === 'clueEnd' && (
        <div class="play-area game-table imposter-stage">
          <p class="eyebrow">CLUE ROUND {G.clueRound} COMPLETE</p>
          <h2>{G.trackClues ? 'Ready for another round?' : 'Keep discussing or finish this game'}</h2>
          <p class="turn-message">
            {isActive
              ? G.votingEnabled
                ? 'The same word and roles stay in play. Continue clueing, vote when ready, or skip the vote.'
                : 'The same word and roles stay in play. Continue at your own pace, or deal a new word.'
              : `Waiting for ${playerName(ctx.currentPlayer)} to choose what happens next.`}
          </p>
          {isActive && (
            <div class="choice-grid">
              <button class="button" onClick={() => onMove('nextClueRound')}>Another clue round</button>
              {G.votingEnabled && (
                <button class="button button-primary" onClick={() => onMove('startVote')}>Vote now</button>
              )}
              <button class="button button-secondary" onClick={() => onMove('nextGame')}>
                {G.votingEnabled ? 'Skip vote and deal a new word' : 'Deal a new word'}
              </button>
            </div>
          )}
          {G.clueHistory.length > 0 && G.clueMode === 'typed' && (
            <details>
              <summary>Review earlier clue rounds</summary>
              {G.clueHistory.map((roundClues, index) => (
                <p key={index}>
                  Round {index + 1}: {ctx.playOrder.map((id) => roundClues[id] ?? '').filter(Boolean).join(' · ')}
                </p>
              ))}
            </details>
          )}
        </div>
      )}

      {ctx.phase === 'vote' && (
        <div class="play-area game-table imposter-stage">
          <p class="eyebrow">AFTER {G.clueRound} CLUE ROUND{G.clueRound === 1 ? '' : 'S'} · FINAL VOTE</p>
          <h2>{isActive ? 'Who is the imposter?' : `${playerName(ctx.currentPlayer)} is voting`}</h2>
          <p class="turn-message">{isActive ? 'Choose one player. Votes stay hidden until everyone has voted.' : 'The group has finished clueing. The final vote is underway.'}</p>
          {isActive && (
            <div class="choice-grid">
              {ctx.playOrder.filter((id) => id !== playerID).map((id) => (
                <button class="button" key={id} onClick={() => onMove('castVote', id)}>
                  {playerName(id)}
                </button>
              ))}
            </div>
          )}
          <p class="vote-progress">{Object.keys(G.votes).length} of {ctx.numPlayers} votes submitted</p>
        </div>
      )}

      {ctx.phase === 'guess' && (
        <div class="play-area game-table imposter-stage">
          {G.guesserId === playerID ? (
            <>
              <p class="eyebrow">YOU WERE IDENTIFIED</p>
              <h2>Guess the secret word</h2>
              <ClueForm label="Your guess" onSubmit={(guess) => onMove('submitGuess', guess)} />
            </>
          ) : (
            <p class="turn-message">Waiting for {playerName(G.guesserId ?? '')} to make the imposter guess.</p>
          )}
        </div>
      )}

      {ctx.phase === 'result' && (
        <div class="play-area game-table imposter-stage">
          <p class="eyebrow">GAME {G.gameNumber} RESULT</p>
          {G.tieVote
            ? <h2>No majority — no elimination.</h2>
            : G.guessCorrect !== null
              ? <h2>{G.guessCorrect ? 'The imposter wins!' : 'The crew wins!'}</h2>
              : G.roundWinner === 'group'
                ? <h2>The crew wins!</h2>
                : <h2>The imposter wins!</h2>}
          {G.guesserId && G.guess !== null && (
            <p>{playerName(G.guesserId)} guessed “{G.guess}”.</p>
          )}
          {G.identifiedPlayer && (
            <p>{G.tieVote ? 'No unique vote' : `${playerName(G.identifiedPlayer)} was identified.`}</p>
          )}
          {ctx.currentPlayer === playerID ? (
            <button class="button button-primary" onClick={() => onMove('nextGame')}>
              Play again
            </button>
          ) : <p>Waiting for {playerName(ctx.currentPlayer)} to start another game.</p>}
        </div>
      )}
    </section>
  );
}

interface ClueFormProps {
  label?: string;
  onSubmit: (value: string) => void;
}

function ClueForm({ label = 'Your clue', onSubmit }: ClueFormProps) {
  const [input, setInput] = useState('');
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (input.trim()) {
          onSubmit(input);
          setInput('');
        }
      }}
    >
      <label>
        {label}
        <input
          maxLength={32}
          value={input}
          onInput={(event) => setInput((event.currentTarget as HTMLInputElement).value)}
        />
      </label>
      <button class="button button-primary" type="submit" disabled={!input.trim()}>
        {label === 'Your clue' ? 'Submit clue' : 'Submit guess'}
      </button>
    </form>
  );
}

export type { ImposterPlayerView } from './game';
