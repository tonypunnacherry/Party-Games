import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CardGameLayout,
  CardHand,
  CardHandCard,
  CardPile,
  CardTableSurface,
  CardTokens,
} from './CardTable';

afterEach(cleanup);

describe('shared card table components', () => {
  it('accepts a dragged card at a positioned pile and exposes a swipeable hand', () => {
    const onDrop = vi.fn();
    const dataTransfer = {
      effectAllowed: '',
      setData: vi.fn(),
      getData: vi.fn(() => 'spades-0'),
    };
    render(
      <CardGameLayout>
        <CardTableSurface label="Test card table">
          <CardPile
            label="Discard pile"
            count={2}
            position={{ x: 70, y: 50 }}
            onCardDrop={onDrop}
          />
        </CardTableSurface>
        <CardHand label="Your hand" count={1}>
          <CardHandCard cardId="spades-0" label="Ace of spades">
            Ace
          </CardHandCard>
        </CardHand>
      </CardGameLayout>,
    );

    expect(screen.getByRole('region', { name: 'Test card table' })).toBeTruthy();
    expect(screen.getByRole('group', { name: 'Your hand cards' })).toBeTruthy();
    const card = screen.getByRole('button', { name: 'Ace of spades' });
    const pile = screen.getByRole('img', { name: 'Discard pile, 2 cards' });

    fireEvent.dragStart(card, { dataTransfer });
    fireEvent.dragOver(pile, { dataTransfer });
    fireEvent.drop(pile, { dataTransfer });

    expect(dataTransfer.setData).toHaveBeenCalledWith('text/plain', 'spades-0');
    expect(onDrop).toHaveBeenCalledWith('spades-0');
  });

  it('supports clickable empty draw piles and accessible point tokens', () => {
    const onDraw = vi.fn();
    render(
      <CardGameLayout>
        <CardPile
          label="Draw pile"
          count={0}
          position={{ x: 25, y: 50 }}
          onClick={onDraw}
          allowEmptyClick
        />
        <CardTokens count={4} label="points" />
      </CardGameLayout>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Draw pile, 0 cards' }));
    expect(onDraw).toHaveBeenCalledOnce();
    expect(screen.getByLabelText('4 points')).toBeTruthy();
  });

  it('restarts the pile placement animation when a new top card arrives', () => {
    const table = (animationKey: string) => (
      <CardGameLayout>
        <CardTableSurface label="Animated table">
          <CardPile
            label="Discard pile"
            count={3}
            animationKey={animationKey}
            position={{ x: 50, y: 50 }}
          />
        </CardTableSurface>
      </CardGameLayout>
    );
    const { rerender } = render(table('card-one'));
    const firstTopCard = screen.getByRole('img', { name: 'Discard pile, 3 cards' });

    rerender(table('card-two'));

    expect(screen.getByRole('img', { name: 'Discard pile, 3 cards' })).not.toBe(firstTopCard);
  });
});
