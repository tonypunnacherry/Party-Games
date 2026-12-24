# Copilot plan: 28 Card Game

## Goal

Add a four-player partnership trick-taking game using the common 28-point South Asian ruleset, while keeping uncertain regional rules configurable only after the base rules are verified.

## Default rules to confirm

- Four players in two fixed partnerships; partners sit opposite each other.
- Use a 32-card deck of 7, 8, 9, 10, Jack, Queen, King, Ace in each suit.
- Card points are Jack = 3, Nine = 2, Ace = 1, Ten = 1; other ranks = 0, for 28 total points.
- Play eight tricks. Players must follow suit when possible; highest trump wins, otherwise highest card of the led suit wins.
- The first bidder names a contract; the winning bidder's team must meet its bid in card points to win the hand.
- Use a hidden-trump selection/reveal flow, with the trump suit revealed according to the agreed local rules.

## Implementation steps

1. Confirm with target players the exact bidding order, minimum bid, trump reveal timing, follow-suit rule, scoring, and whether any bonus points/penalties apply. Record the chosen rules in the UI and tests before coding.
2. Add typed game catalog selection and a four-player eligibility message before a host starts the game.
3. Create `src/games/twenty-eight/` with a 32-card deck, state types, game definition, player view, and rule-focused tests.
4. Implement private hands, bidding/contract validation, trump privacy, trick play, follow-suit validation, trick winner calculation, and team point totals.
5. Implement hand scoring and match progression from the confirmed rule variant. Do not mix alternate variants into the first version.
6. Build a table view with partnership seats, bidding status, hidden/revealed trump state, trick cards, captured points, and match score.
7. Test deck conservation, legal/illegal follow-suit play, trump and non-trump trick winners, bidding, point totals, partnership scoring, privacy, and saved-state recovery; document the selected variant.

## Acceptance criteria

- Exactly four seats are required and partners are consistently opposite.
- Other players cannot see a player's hand or hidden trump before the reveal.
- Follow-suit and trick resolution are enforced by the engine.
- All 28 card points are accounted for each hand, and the winning team is determined by the documented contract rules.
- The game identifies its exact ruleset in its lobby/help UI.

## Risks and assumptions

- “28 card game” rules vary by region. This plan uses a widely played 32-card, 28-point partnership variant as a starting point, not a universal rulebook.
- Do not begin implementation until the local bidding, trump, and scoring variant is agreed.
