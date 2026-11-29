// A small seeded random number generator (mulberry32): the same seed gives the same sequence,
// which makes screenshot scenes and challenge setups repeatable.

export function createRandom(seed) {
  let a = seed | 0;
  return function random() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Random integer in [min, max]. */
export function randomInt(random, min, max) {
  return min + Math.floor(random() * (max - min + 1));
}

/** Random float in [min, max]. */
export function randomFloat(random, min, max) {
  return min + random() * (max - min);
}

/** Random choice from array. */
export function randomChoice(random, arr) {
  return arr[Math.floor(random() * arr.length)];
}

/** Shuffle array in place (Fisher-Yates). */
export function shuffle(random, arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}