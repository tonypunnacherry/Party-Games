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
  const isHost = ctx.playOrder[0] === playerID;
  const acknowledged = G.acknowledged[playerID];
  const [sharingClue, setSharingClue] = useState(false);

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
          <p class="eyebrow">CLUE ROUND {G.clueRound} · OPEN DISCUSSION</p>
          <h2>Discuss clues freely</h2>
          <p class="turn-message">
            Say clues aloud as often as you like. No turn declarations are needed.
            Add typed clues as often as useful; the host decides when to finish the round.
          </p>
          <PrivateWordReminder
            key={playerID}
            category={G.category}
            ownRole={G.ownRole}
            secretWord={G.ownSecretWord}
            imposterHint={G.imposterHint}
          />
          {sharingClue || !G.clues[playerID]?.length ? (
            <ClueForm
              onSubmit={(clue) => {
                onMove('submitClue', clue);
                setSharingClue(false);
              }}
            />
          ) : <button class="button" onClick={() => setSharingClue(true)}>Add another typed clue</button>}
          {Object.keys(G.clues).length > 0 && (
            <ol class="imposter-clue-list" aria-label="Typed clues shared">
              {ctx.playOrder.flatMap((id) =>
                (G.clues[id] ?? []).map((clue, index) => (
                  <li class="done" key={`${id}-${index}`}>
                    <strong title={id === playerID ? 'You' : playerName(id)}>
                      {id === playerID ? 'You' : playerName(id)}
                    </strong>
                    <small>{clue}</small>
                  </li>
                )),
              )}
            </ol>
          )}
          {isHost && (
            <div class="choice-grid">
              <button class="button" onClick={() => onMove('finishClueRound')}>Finish clue round</button>
              <button class="button" onClick={() => onMove('revealImposter')}>Reveal imposter</button>
              <button class="button button-primary" onClick={() => onMove('startVote')}>Vote</button>
              <button class="button button-secondary" onClick={() => onMove('nextGame')}>Next word</button>
            </div>
          )}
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
          {isHost && (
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
          {G.clueHistory.length > 0 && (
            <details>
              <summary>Review earlier clue rounds</summary>
              {G.clueHistory.map((roundClues, index) => (
                <p key={index}>
                  Round {index + 1}:{' '}
                  {ctx.playOrder.flatMap((id) => (roundClues[id] ?? []).map((clue) =>
                    `${id === playerID ? 'You' : playerName(id)}: ${clue}`,
                  )).join(' · ')}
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
          {G.revealedEarly
            ? <h2>The imposter is revealed.</h2>
            : G.tieVote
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
          {G.revealedImposters && (
            <>
              <p>
                Imposter{G.revealedImposters.length === 1 ? '' : 's'}:{' '}
                {G.revealedImposters.map(playerName).join(', ')}
              </p>
              <p>The word was <strong>{G.category}: {G.revealedSecretWord}</strong></p>
            </>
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

interface PrivateWordReminderProps {
  category: string;
  ownRole: ImposterPlayerView['ownRole'];
  secretWord: string | null;
  imposterHint: string | null;
}

function PrivateWordReminder({ category, ownRole, secretWord, imposterHint }: PrivateWordReminderProps) {
  const [visible, setVisible] = useState(false);
  const label = ownRole === 'crew' ? 'category & word' : 'category & role';

  return (
    <div class="imposter-private-reminder">
      <button
        class="button"
        aria-expanded={visible}
        onClick={() => setVisible((current) => !current)}
      >
        {visible ? 'Hide my ' + label : 'Show my ' + label}
      </button>
      {visible && (
        <div>
          <p>Category: <strong>{category}</strong></p>
          {ownRole === 'crew'
            ? <p>Word: <strong>{secretWord}</strong></p>
            : (
              <>
                <p>You are the imposter. You were not given the word.</p>
                {imposterHint && <p>Hint: <strong>{imposterHint}</strong></p>}
              </>
            )}
        </div>
      )}
    </div>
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
