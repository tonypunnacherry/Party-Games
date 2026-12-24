# Copilot plan: Hold'em Poker

## Goal

Add a no-money Texas Hold'em game for friends, with private hole cards, community cards, chip betting, and a clear showdown.

## Default rules

- Support 2–8 players and play with a standard 52-card deck.
- Use configurable starting chips and blinds. Rotate the dealer button each hand.
- Deal two private cards per player and expose the flop, turn, and river in order.
- Support fold, check, call, bet, and raise, including all-ins. No real-money features.
- Evaluate the best five-card hand from each player's seven available cards; split tied pots evenly and carry any remainder by a deterministic seat order.
- Use side pots for all-in players so no player can win chips they did not cover.

## Implementation steps

1. Add typed game catalog selection, host settings, persisted selected-game identity, and player-count gating.
2. Create `src/games/holdem/` with card/deck types, game state, game definition, player view, and a standalone five-card hand evaluator with exhaustive ranking tests.
3. Model deal, pre-flop, flop, turn, river, and showdown as explicit phases. Track dealer/blind positions and each player's contribution, remaining stack, fold/all-in status, and current bet.
4. Validate action legality and minimum raise rules in the engine, not only in the UI. Handle short all-in raises without incorrectly reopening betting.
5. Implement main/side-pot construction and split-pot settlement, including tied hands and odd chips.
6. Keep hole cards private per seat; expose community cards and public betting state to all players.
7. Add responsive action controls and local-seat privacy handoffs; document that chips are virtual and have no cash value.
8. Test hand rankings, ties, betting closure, blinds, all-ins, side pots, odd chips, invalid actions, privacy, and recovery from saved states.

## Acceptance criteria

- Hand evaluation correctly ranks all standard poker categories, kickers, and ties.
- Betting ends only when every non-folded player has matched the current bet or is all-in.
- Pot settlement distributes every chip exactly once, including side pots.
- Hole cards are visible only to their owner before showdown.
- No real-money, purchase, or cash-out behavior exists.

## Risks and assumptions

- Texas Hold'em is assumed by “Hold em Poker”; no other poker variant is included.
- This is the most rules-intensive plan and should follow the typed game catalog and simpler party games.
