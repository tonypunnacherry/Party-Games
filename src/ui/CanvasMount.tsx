import type { ComponentChildren } from 'preact';
import { useEffect, useRef } from 'preact/hooks';

interface CanvasMountProps {
  children?: ComponentChildren;
  onCanvas?: (canvas: HTMLCanvasElement) => void;
  label?: string;
}

export function CanvasMount({ children, onCanvas, label = 'Game canvas' }: CanvasMountProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (canvasRef.current) onCanvas?.(canvasRef.current);
  }, [onCanvas]);

  return (
    <div class="canvas-mount">
      <canvas ref={canvasRef} aria-label={label} />
      {children}
    </div>
  );
}
