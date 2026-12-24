# Copilot plan: Bluff

## Goal

Add a quick card game in which players make claims about face-down cards and can challenge another player's claim.

## Default rules

- Use the common Cheat / I Doubt It rules with 3–8 players and one standard 52-card deck.
- Deal the deck as evenly as possible. Ranks advance in order from Ace through King, then wrap to Ace.
- On a turn, a player puts one or more cards face down and claims they are the current required rank. Claims may be false.
- Before the next player plays, any other player may challenge. If the claim is false, the player who laid the cards takes the pile; if true, the challenger takes it.
- If no challenge is made, the next rank begins. The first player to empty their hand wins only after their final claim survives the challenge window.

## Implementation steps

1. Add this game to the typed game catalog and support game-specific lobby settings and saved-room identity.
2. Create `src/games/bluff/` with deck/deal logic, state types, game definition, player view, and tests.
3. Add moves for laying down cards, challenging, accepting a claim, and resolving the pile. Keep actual face-down card identities private until resolution; expose only the claim and count to other seats.
4. Use phases or explicit state transitions to prevent a challenge after the next claim starts. Validate the active player and the number/identity of cards submitted.
5. Add host settings for hand/deal presentation only if useful; keep the rules fixed for the initial version.
6. Add a table UI showing the current rank, face-down pile count, claim, each player's remaining cards, challenge action, and a clear winner screen.
7. Test dealing and card conservation, honest and false challenges, unchallenged claims, final-play challenge resolution, invalid moves, and player-view secrecy; document the rules.

## Acceptance criteria

- All 52 cards are dealt exactly once and remain accounted for after every move.
- Opponents cannot see submitted card identities before the challenge is resolved.
- Challenge outcomes assign the pile to the correct player.
- A player cannot win by emptying their hand if their final claim is challenged and found false.
- Remote play and pass-and-play both have clear claim/challenge handoffs.

## Risks and assumptions

- “Bluff” can refer to multiple games. This plan assumes the common Cheat / I Doubt It card game, not Liar's Dice.
- The face-down handoff should prevent accidental card exposure on a shared device.
