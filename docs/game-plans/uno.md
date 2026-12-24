# Copilot plan: UNO-style shedding game

## Goal

Add a colorful, accessible card-shedding game with familiar action cards and short matches. Use an original visual design and generic card backs/icons rather than official UNO artwork.

## Default rules

- Support 2–8 players and use a standard four-color numbered/action deck.
- On a turn, play a card matching the discard pile's color or rank/action, or play a wild. If no card is playable, draw one; the player may play that drawn card if legal, otherwise their turn ends.
- Implement Skip, Reverse, Draw Two, Wild, and Wild Draw Four. A Wild Draw Four is legal only when the player has no card matching the active color.
- Do not allow stacking draw penalties in the first version. A player with one card must announce it using an explicit button; failure to announce is penalized when caught before the next turn.
- A round ends when a player empties their hand. Score opponents' remaining cards and play to a configurable target score.

## Implementation steps

1. Add typed game catalog selection, settings, saved-state identity, and rendering integration.
2. Create `src/games/uno/` with typed card definitions, deterministic deck construction/shuffling, game state, move handlers, view, and unit tests.
3. Implement legal-card checks, drawing, chosen wild color, direction/reverse, skip, draw effects, one-card announcement/catch, round scoring, and match completion.
4. Keep each player's hand private in `playerView`; share only public discard/top-card, active color, hand counts, scores, direction, and current turn.
5. Add lobby setting for match target score; keep optional variants (stacking, jump-in, challenge) out of the first release.
6. Build a responsive hand UI with explicit card selection and color selection. Never rely on drag-only interaction; support keyboard/touch and clear disabled states.
7. Add tests for every action card, wild-color selection, Draw Four legality, draw/play behavior, announcement timing, scoring, ties, and card conservation; update README.

## Acceptance criteria

- Every card is in exactly one location: a player's hand, draw pile, or discard pile.
- Players see their own cards but not opponents' hands.
- Invalid plays, color choices, and turn actions are rejected by the engine.
- Reverse works for two-player and larger games; all action effects advance the correct turn.
- The match and round results are shown consistently on host and join devices.

## Risks and assumptions

- Use generic naming in UI/docs if trademark guidance requires avoiding the UNO name; do not use official card art, logos, or packaged assets.
- Wild Draw Four challenge rules and optional house rules are intentionally excluded from the initial release.
