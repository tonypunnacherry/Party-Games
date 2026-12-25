# Hotspot Party Games

An offline-first, static Preact PWA for nearby multiplayer party games. Pair phones by scanning compressed WebRTC signaling QR codes; there is no signaling service or game backend.

The reusable, client-authoritative state engine is in `src/engine/GameEngine.ts`; game definitions provide setup, moves, phases, turn order, end conditions, and per-player views. A device starts with one seat and can add more in the lobby; players can set display names there, and local seats get brief visual turn-change feedback before a single hold-to-reveal pass screen. A hold-to-reveal gate or optional salted-hash PIN helps prevent accidental peeking during pass-and-play. Since game state runs entirely on user devices, PINs are a casual privacy barrier, not protection against someone inspecting or modifying that device.

The lobby currently offers High Card, Imposter Word, Bluff, and Four-Color Shed (an original UNO-style game). The host selects the game before starting; player counts and host settings are checked for that game. The saved [game plans](./docs/game-plans/README.md) include these games plus Texas Hold'em and 28 Card Game, which are not implemented yet.

## Game and device settings

Game definitions can declare `settings.host` and `settings.local` in `src/engine/types.ts`. Host settings are editable in the lobby, shared with the room, and passed to `setup` as `settings`; local game settings and general device preferences are stored only on that device. Setting definitions support toggles, selects, and bounded numeric values. High Card uses a host setting for match length and a local setting for card contrast.

Card-game views share game-agnostic presentation primitives in `src/ui/cards/CardTable.tsx`: a felt table, percentage-positioned piles, a horizontally swipeable bottom hand, drag-and-drop card targets, and point tokens. Hands scroll as spaced cards with gentle snap and deal-in motion; newly placed cards land with a short animation. Games provide their own card faces and rules, so the shared UI does not assume a particular deck or suit system. Bluff supports dragging cards to the pile to select them (with tap-to-select as a touch-friendly fallback); Four-Color Shed supports dragging playable cards to the discard pile.

The app restores the last room step and saved host game after a page refresh. A refresh ends WebRTC connections, so the host generates a fresh invite and other devices must rejoin. Rejoining on the same device reclaims its saved seat. A host can resume a compatible saved game or discard it and start a fresh room.

## Run locally

```sh
npm install
npm run dev
npx vitest run
npm run build
```

At startup the app checks `https://api4.ipify.org?format=json` with a 1.5-second abort timeout instead of trusting `navigator.onLine`. A successful IPv4 response enables the configured public STUN servers; a timeout or failed lookup uses host-only ICE candidates for offline Wi-Fi/hotspot pairing. The address is hashed locally with SHA-256, but this version does not yet use that hash for automatic nearby-device discovery.

Pairing remains direct WebRTC with QR/manual signaling and no signaling backend. New QR codes are compressed `#o=`/`#a=` links, can be copied or shared with the device share sheet, and continue to accept older compressed codes. When an answer link opens in another browser tab, the app attempts to pass it to the already-running host through `BroadcastChannel`; the host's active peer connections are not replaced by a second app instance. The PWA launch handler requests focus of an existing installed app, and its generated service worker serves the cached app shell for navigations regardless of the URL fragment.

This improves offline candidate gathering and tab handoff, but it cannot guarantee a WebRTC route on every network. STUN does not relay traffic and cannot bypass blocked UDP, symmetric NAT, VPN restrictions, or router guest/client isolation; the app does not currently use TURN or Trystero signaling/nearby discovery. If pairing fails, try a non-guest network, disable VPNs, check for AP/client isolation, or use a hotspot. A fresh invite is required after a connection or page refresh because each WebRTC invite is tied to a specific peer connection.

The production build in `dist/` is static and can be published to GitHub Pages. The installed PWA precaches its app assets for subsequent offline launches. Camera access requires browser permission; manual copy/paste signaling is available from the pairing screen if scanning is unavailable.

## Deploy to GitHub Pages

1. Push the repository to the `main` branch on GitHub.
2. Open **Settings > Pages** in the repository.
3. Under **Build and deployment**, select **GitHub Actions** as the source.
4. Push a commit or run the **Deploy to GitHub Pages** workflow manually.

The workflow in `.github/workflows/deploy-pages.yml` installs dependencies, builds the PWA, and publishes `dist/`. The app uses relative asset paths, so it works from both a project Pages URL and a custom domain.
