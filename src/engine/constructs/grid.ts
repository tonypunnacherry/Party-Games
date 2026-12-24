export interface Coordinate {
  x: number;
  y: number;
}

export interface Tile<T> extends Coordinate {
  value: T;
}

export function createGrid<T>(width: number, height: number, create: (point: Coordinate) => T): Tile<T>[][] {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) {
    throw new RangeError('Grid dimensions must be positive integers.');
  }
  return Array.from({ length: height }, (_, y) =>
    Array.from({ length: width }, (_, x) => ({ x, y, value: create({ x, y }) })),
  );
}

export function adjacent(a: Coordinate, b: Coordinate): boolean {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y) === 1;
}

export function rollDie(sides = 6, random: () => number = Math.random): number {
  if (!Number.isInteger(sides) || sides < 1) throw new RangeError('A die must have at least one side.');
  return Math.floor(random() * sides) + 1;
}
