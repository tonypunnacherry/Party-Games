interface HomeScreenProps {
  onHost: () => void;
  onJoin: () => void;
}

export function HomeScreen({ onHost, onJoin }: HomeScreenProps) {
  return (
    <main class="home-screen">
      <div class="brand-mark" aria-hidden="true">🎉</div>
      <p class="eyebrow">NO WIFI? NO PROBLEM.</p>
      <h1>Party games,<br />all together.</h1>
      <p class="home-copy">Connect nearby phones on a hotspot. No accounts, no servers, no internet needed.</p>
      <div class="home-actions">
        <button class="button button-primary" onClick={onHost}>Host a Game</button>
        <button class="button button-secondary" onClick={onJoin}>Join a Game</button>
      </div>
      <div class="offline-badge"><span /> Works offline after first visit</div>
    </main>
  );
}
