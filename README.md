# Hotspot Party Games

An offline-first, static Preact PWA for nearby multiplayer party games. Pair phones by scanning compressed WebRTC signaling QR codes; there is no signaling service or game backend.

The reusable, client-authoritative state engine is in `src/engine/GameEngine.ts`; game definitions provide setup, moves, phases, turn order, end conditions, and per-player views. A device starts with one seat and can add more in the lobby; seats on that device appear as switchable game tabs. Optional salted-hash PIN gates reduce accidental peeking during pass-and-play. Since game state runs entirely on user devices, PINs are a casual privacy barrier, not protection against someone inspecting or modifying that device.

## Run locally

```sh
npm install
npm run dev
npx vitest run
npm run build
```

For hotspot play, each phone needs to load/install the app while online at least once (or receive the built static files through an available local web server), then connect to the same Wi-Fi hotspot. The default **Offline hotspot** pairing mode uses no ICE servers; **Internet STUN** is an optional mode for networks with internet access.

The production build in `dist/` is static and can be published to GitHub Pages. The installed PWA precaches its app assets for subsequent offline launches. Camera access requires browser permission; manual copy/paste signaling is available from the pairing screen if scanning is unavailable.
