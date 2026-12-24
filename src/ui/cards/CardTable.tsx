import type { ComponentChildren } from 'preact';
import { createContext } from 'preact';
import { useContext, useRef, useState } from 'preact/hooks';

export interface CardPosition {
  x: number;
  y: number;
}

interface CardGameLayoutProps {
  children: ComponentChildren;
  className?: string;
}

interface CardDragState {
  draggedCardId: string | null;
  setDraggedCardId: (cardId: string | null) => void;
}

const CardDragContext = createContext<CardDragState | null>(null);

function useCardDragState(): CardDragState {
  const state = useContext(CardDragContext);
  if (!state) throw new Error('Card table items must be inside a CardGameLayout.');
  return state;
}

export function CardGameLayout({ children, className = '' }: CardGameLayoutProps) {
  const [draggedCardId, setDraggedCardId] = useState<string | null>(null);
  return (
    <CardDragContext.Provider value={{ draggedCardId, setDraggedCardId }}>
    <div class={`card-game-layout ${draggedCardId ? 'is-dragging-card' : ''} ${className}`}>{children}</div>
    </CardDragContext.Provider>
  );
}

interface CardTableSurfaceProps {
  children: ComponentChildren;
  label: string;
  className?: string;
}

export function CardTableSurface({ children, label, className = '' }: CardTableSurfaceProps) {
  return (
    <div class={`game-table card-table-surface ${className}`} role="region" aria-label={label}>
      {children}
    </div>
  );
}

interface CardPileProps {
  label: string;
  count: number;
  position: CardPosition;
  animationKey?: string | number;
  topCard?: ComponentChildren;
  cardBack?: ComponentChildren;
  onClick?: () => void;
  onCardDrop?: (cardId: string) => void;
  disabled?: boolean;
  allowEmptyClick?: boolean;
}

export function CardPile({
  label,
  count,
  position,
  animationKey,
  topCard,
  cardBack,
  onClick,
  onCardDrop,
  disabled = false,
  allowEmptyClick = false,
}: CardPileProps) {
  const { draggedCardId, setDraggedCardId } = useCardDragState();
  const [dropActive, setDropActive] = useState(false);
  const pileLabel = `${label}, ${count} ${count === 1 ? 'card' : 'cards'}`;
  const cardFace = count > 0 || allowEmptyClick
    ? topCard ?? cardBack ?? <span class="card-back-face" aria-hidden="true">✦</span>
    : <span class="card-pile-empty-face" aria-hidden="true">Empty</span>;

  return (
    <div
      class={`card-pile-anchor ${onCardDrop ? 'is-drop-target' : ''} ${dropActive ? 'is-drop-active' : ''}`}
      style={{ left: `${position.x}%`, top: `${position.y}%` }}
      onDragOver={(event) => {
        if (onCardDrop) event.preventDefault();
      }}
      onDragEnter={(event) => {
        if (onCardDrop && event.dataTransfer) setDropActive(true);
      }}
      onDragLeave={() => setDropActive(false)}
      onDrop={(event) => {
        if (!onCardDrop) return;
        event.preventDefault();
        const cardId = event.dataTransfer?.getData('text/plain') || draggedCardId;
        if (cardId) onCardDrop(cardId);
        setDropActive(false);
        setDraggedCardId(null);
      }}
    >
      <div class="card-pile-cards">
        {count > 2 && <span key={`${count}-back`} class="card-pile-shadow card-pile-shadow-back" aria-hidden="true" />}
        {count > 1 && <span key={`${count}-front`} class="card-pile-shadow card-pile-shadow-front" aria-hidden="true" />}
        {onClick ? (
          <button
            type="button"
            key={animationKey ?? count}
            class="card-pile-top card-pile-button"
            aria-label={pileLabel}
            disabled={disabled || (count === 0 && !allowEmptyClick)}
            onClick={onClick}
          >
            {cardFace}
          </button>
        ) : (
          <div key={animationKey ?? count} class="card-pile-top" role="img" aria-label={pileLabel}>
            {cardFace}
          </div>
        )}
      </div>
      <span class="card-pile-name">{label}</span>
      <span key={count} class="card-pile-count" aria-hidden="true">{count}</span>
    </div>
  );
}

interface CardHandCardProps {
  cardId: string;
  label: string;
  children: ComponentChildren;
  selected?: boolean;
  disabled?: boolean;
  className?: string;
  dealIndex?: number;
  onClick?: () => void;
}

export function CardHandCard({
  cardId,
  label,
  children,
  selected,
  disabled = false,
  className = '',
  dealIndex = 0,
  onClick,
}: CardHandCardProps) {
  const { setDraggedCardId } = useCardDragState();
  const initialAnimationDelay = useRef(`${Math.min(dealIndex * 20, 280)}ms`);
  return (
    <button
      type="button"
      class={`card-hand-card ${selected ? 'is-selected' : ''} ${className}`}
      style={{ animationDelay: initialAnimationDelay.current }}
      aria-label={label}
      aria-pressed={selected}
      draggable={!disabled}
      disabled={disabled}
      onClick={onClick}
      onDragStart={(event) => {
        if (disabled || !event.dataTransfer) {
          event.preventDefault();
          return;
        }
        event.dataTransfer.effectAllowed = 'copy';
        event.dataTransfer.setData('text/plain', cardId);
        setDraggedCardId(cardId);
      }}
      onDragEnd={() => setDraggedCardId(null)}
    >
      {children}
    </button>
  );
}

interface CardHandProps {
  children: ComponentChildren;
  label: string;
  count: number;
  className?: string;
  footer?: ComponentChildren;
}

export function CardHand({ children, label, count, className = '', footer }: CardHandProps) {
  return (
    <section class={`card-hand-dock ${className}`} aria-label={label}>
      <div class="card-hand-heading">
        <strong>{label}</strong>
        <span>{count} {count === 1 ? 'card' : 'cards'}</span>
      </div>
      <div class="card-hand-track" role="group" aria-label={`${label} cards`}>
        {children}
      </div>
      {footer && <div class="card-hand-footer">{footer}</div>}
    </section>
  );
}

interface CardTokensProps {
  count: number;
  label?: string;
}

export function CardTokens({ count, label = 'points' }: CardTokensProps) {
  const tokenCount = Math.max(0, Math.floor(count));
  return (
    <span class="card-token-count" aria-label={`${tokenCount} ${label}`}>
      <span class="card-token-stack" aria-hidden="true">
        {Array.from({ length: Math.min(tokenCount, 3) }, (_, index) => (
          <span class="card-token" key={index} />
        ))}
      </span>
      <strong>{tokenCount}</strong>
    </span>
  );
}
