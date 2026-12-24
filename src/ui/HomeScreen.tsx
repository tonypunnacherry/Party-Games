interface HomeScreenProps {
  onHost: () => void;
  onStartFresh: () => void;
  onJoin: () => void;
  hasSavedGame: boolean;
  canResumeSavedGame: boolean;
}

export function HomeScreen({ onHost, onStartFresh, onJoin, hasSavedGame, canResumeSavedGame }: HomeScreenProps) {
  return (
    <main class="home-screen">
      <div class="brand-mark" aria-hidden="true">🎉</div>
      <p class="eyebrow">ONE PHONE HOSTS. EVERYONE PLAYS.</p>
      <h1>Party games,<br />all together.</h1>
      <p class="home-copy">Put everyone on the same Wi-Fi or phone hotspot. The host opens the room; friends scan a QR code to join. No accounts needed.</p>
      <div class="home-actions">
        {hasSavedGame ? (
          <>
            {canResumeSavedGame
              ? (
                <button class="button button-primary" onClick={onHost}>
                  <span>Resume saved game</span>
                  <small>Continue the previous room</small>
                </button>
              )
              : <p class="saved-game-warning">This save is from an older version and can’t be resumed. Start a fresh room.</p>}
            <button class="button button-secondary" onClick={onStartFresh}>
              <span>Start a fresh room</span>
              <small>Discard the saved game</small>
            </button>
          </>
        ) : (
          <button class="button button-primary" onClick={onHost}>
            <span>Host a game</span>
            <small>Start a room and invite friends</small>
          </button>
        )}
        <button class="button button-secondary" onClick={onJoin}>
          <span>Join a game</span>
          <small>Scan a QR code or paste a join code</small>
        </button>
      </div>
      <div class="offline-badge"><span /> Works offline after the first visit</div>
    </main>
  );
}
