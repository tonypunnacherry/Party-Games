# Copilot plan: Imposter Word Game

## Goal

Add a fast social-deduction word game that works with remote seats and local pass-and-play seats, without requiring accounts or a server.

## Default rules

- Support 3–10 players.
- Each round, all non-imposters receive the same secret word and category. The imposter receives the category but not the word.
- Players give one short clue each, then vote for the suspected imposter. Spoken clues are the default for in-person parties; typed clues are optional.
- Resolve a unique majority vote. A tie is a no-elimination result.
- After being identified, the imposter gets one guess at the secret word. Award the round to the imposter for a correct guess; otherwise award it to the group.
- Track round points and show a result before automatically starting the next round.
- Use a small, bundled, original word/category set; do not require network access.

## Implementation steps

1. Add a typed game catalog and host game-selection step. Ensure selected game identity and validated settings are included in room broadcasts and saved host snapshots.
2. Add `src/games/imposter/` with a game definition, state types, view, word data, and engine tests. Keep the secret word and each player's role private through `playerView`; never expose them in another player's serialized state.
3. Model clue, vote, reveal, and next-round as explicit phases/moves. Validate one clue and one vote per player, handle ties, and prevent a player from voting more than once.
4. Add lobby settings for rounds, imposter count, and spoken or typed clues. Reject player/settings combinations that cannot produce at least one non-imposter.
5. Build a pass-and-play-safe private reveal screen; reveal only the active seat's role/word and provide an explicit continue action.
6. Add round and match results, accessible progress, reduced-motion support, and a return-to-lobby action.
7. Add tests for role/word privacy, vote resolution, ties, guess scoring, invalid moves, settings bounds, and saved-state compatibility; update the game catalog and README.

## Acceptance criteria

- A remote player can never inspect another seat's role or secret word from their player view.
- All valid players can give clues and vote exactly once per phase.
- Ties and imposter guesses produce deterministic, visible results.
- Host and join devices agree on round, vote, and match state; refresh recovery either restores a compatible match or offers a fresh room.
- Works without network access after app assets have been loaded once.

## Risks and assumptions

- Spoken clues are confirmed with a button rather than recorded or transcribed, keeping in-person play simple and avoiding moderation/storage concerns.
- Local pass-and-play requires a privacy handoff screen and should not show the next role until the prior seat has confirmed they are ready.
