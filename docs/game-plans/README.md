# Game implementation plans

These are Copilot-ready plans for adding the requested games to Party Games. They account for the current host-authoritative engine, per-player views, local pass-and-play seats, room settings, and saved-room recovery.

## Status

Implemented: [Imposter Word Game](./imposter-word-game.md), [Bluff](./bluff.md), and the [UNO-style shedding game](./uno.md).

Planned only: [Texas Hold'em Poker](./hold-em-poker.md) and [28 Card Game](./28-card-game.md).

## Recommended implementation order

1. [Imposter Word Game](./imposter-word-game.md) — best first addition: short social rounds, low rules overhead, and a good fit for a phone-hosted group.
2. [Bluff](./bluff.md) — familiar bluffing play with modest UI and engine complexity.
3. [UNO-style shedding game](./uno.md) — broad appeal, but more turn effects and edge cases to test.
4. [Texas Hold'em Poker](./hold-em-poker.md) — worthwhile, but betting rounds, all-ins, and hand evaluation need a larger rules/test effort.
5. [28 Card Game](./28-card-game.md) — worthwhile for its audience; confirm the local rule variant before implementation.

The recommended first release is Imposter, Bluff, and the UNO-style game. The plans for Hold'em and 28 are retained so those games can be implemented consistently later. No game rules or official game artwork should be copied from a proprietary app; use original UI and generic card visuals.

## Shared integration work

Before adding the first game, implement a typed game catalog and selection flow. The current app is wired directly to High Card in `src/App.tsx`; a catalog should make game identity, settings, rendering, saved-game compatibility, and lobby eligibility explicit without weakening the engine's per-game types. Keep game rules in separate `src/games/<id>/` modules with focused engine tests.
