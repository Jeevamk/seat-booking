// Auto-fill: the customer says "3 seats" first, then taps one seat, and we
// pick that seat plus its free neighbours so the group sits together.

/** Seat number where the right half of a row starts (the aisle is before it). */
export function aisleStart(rowLength) {
  return Math.floor(rowLength / 2) + 1
}

/**
 * Picks up to `need` free seats side by side in the clicked seat's row.
 *
 * - Always includes the clicked seat.
 * - Never crosses the aisle (people on both sides are not "together").
 * - Prefers seats to the right of the click, and slides left when the
 *   right side runs out (a wall, the aisle, or a taken seat).
 * - If fewer than `need` seats are free together, returns all that are,
 *   and the customer taps again for the rest.
 *
 * rowSeats: the row's seats sorted by number. isFree(seat): can it be picked?
 */
export function pickBlock(rowSeats, clicked, need, isFree) {
  if (need <= 0 || !isFree(clicked)) return []

  const split = aisleStart(rowSeats.length)
  const rightSide = clicked.number >= split
  const side = rowSeats.filter((seat) => (seat.number >= split) === rightSide)

  // Grow left and right from the click while the neighbours are free.
  const at = side.findIndex((seat) => seat.id === clicked.id)
  let lo = at
  let hi = at
  while (lo > 0 && isFree(side[lo - 1])) lo--
  while (hi < side.length - 1 && isFree(side[hi + 1])) hi++
  const run = side.slice(lo, hi + 1) // the free seats around the click

  if (run.length <= need) return run

  // Start at the clicked seat, but slide left if that would run past the end.
  const start = Math.min(at - lo, run.length - need)
  return run.slice(start, start + need)
}
