// Room geometry and spots. Metres; origin is the middle of the floor.
// The window wall is at z = -depth / 2, so "front" means the window side.
export const ROOM = { width: 6, depth: 6, height: 3 };

export const EXTRA_ID = 'extra';
export const EXTRA_LIMIT = 2.8; // keeps the extra spot inside the walls
export const MAX_NAME_LENGTH = 24;

export const FIXED_SPOTS = [
  { id: 'front-left', name: 'Front left', hint: 'window side, on your left', x: -2.6, z: -2.6 },
  { id: 'front-right', name: 'Front right', hint: 'window side, on your right', x: 2.6, z: -2.6 },
  { id: 'back-left', name: 'Back left', hint: 'far from the window, on your left', x: -2.6, z: 2.6 },
  { id: 'back-right', name: 'Back right', hint: 'far from the window, on your right', x: 2.6, z: 2.6 },
  { id: 'center', name: 'Center', hint: 'middle of the room', x: 0, z: 0 },
];

export function allSpots(extraSpot) {
  if (!extraSpot) return FIXED_SPOTS;
  return [...FIXED_SPOTS, { ...extraSpot, id: EXTRA_ID, hint: 'your own spot' }];
}

/** Returns a clean extra spot, or throws with a readable message. */
export function parseExtraSpot(input) {
  const name = typeof input?.name === 'string' ? input.name.trim() : '';
  if (!name || name.length > MAX_NAME_LENGTH) {
    throw new Error(`Name must be 1 to ${MAX_NAME_LENGTH} characters.`);
  }
  for (const axis of ['x', 'z']) {
    const value = input[axis];
    if (!Number.isFinite(value) || Math.abs(value) > EXTRA_LIMIT) {
      throw new Error('The spot must be inside the room.');
    }
  }
  return { name, x: input.x, z: input.z };
}
