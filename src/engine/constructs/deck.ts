export function shuffle<T>(cards: readonly T[], random: () => number = Math.random): T[] {
  const result = [...cards];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(random() * (index + 1));
    [result[index], result[swapIndex]] = [result[swapIndex], result[index]];
  }
  return result;
}

export function deal<T>(cards: readonly T[], players: number, cardsPerPlayer = 1): T[][] {
  if (!Number.isInteger(players) || players < 1) throw new RangeError('Players must be a positive integer.');
  if (!Number.isInteger(cardsPerPlayer) || cardsPerPlayer < 0) {
    throw new RangeError('Cards per player must be a non-negative integer.');
  }
  if (cards.length < players * cardsPerPlayer) throw new RangeError('Not enough cards to deal.');
  const hands = Array.from({ length: players }, () => [] as T[]);
  for (let card = 0; card < players * cardsPerPlayer; card += 1) {
    hands[card % players].push(cards[card]);
  }
  return hands;
}

export function draw<T>(deck: readonly T[], count = 1): { drawn: T[]; remaining: T[] } {
  if (!Number.isInteger(count) || count < 0) throw new RangeError('Draw count must be a non-negative integer.');
  const drawn = deck.slice(0, count);
  return { drawn, remaining: deck.slice(drawn.length) };
}

export function discard<T>(hand: readonly T[], card: T): { hand: T[]; discardPile: T[] } {
  const index = hand.indexOf(card);
  if (index < 0) throw new Error('Cannot discard a card that is not in the hand.');
  return { hand: hand.filter((_, cardIndex) => cardIndex !== index), discardPile: [card] };
}

export function privateHand<T>(hand: readonly T[], viewerId: string, ownerId: string): T[] | number {
  return viewerId === ownerId ? [...hand] : hand.length;
}
