/** Small seeded random number generator (mulberry32). The same seed gives the same sequence. */
export class Random {
  constructor(seed) {
    this.state = seed >>> 0;
  }

  /** A generator for one named purpose, so extra calls in one system never affect another. */
  static for(seed, ...labels) {
    let hash = 2166136261 ^ seed;
    for (const character of labels.join('/')) {
      hash = Math.imul(hash ^ character.charCodeAt(0), 16777619);
    }
    return new Random(hash);
  }

  /** 0 (inclusive) to 1 (exclusive). */
  next() {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  range(min, max) {
    return min + (max - min) * this.next();
  }

  /** Whole number from min to max, both included. */
  int(min, max) {
    return Math.floor(this.range(min, max + 1));
  }

  chance(probability) {
    return this.next() < probability;
  }

  pick(list) {
    return list[Math.floor(this.next() * list.length)];
  }
}
