/** Numbers from 0 to below 1, the same each run for a `seed`. */
export function numbersFrom(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}
