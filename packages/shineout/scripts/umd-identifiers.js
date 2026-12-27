// Terser skips reserved words and names that would shadow live bindings.
// Use every single-character name first. For longer names, starting with
// 18 common letters gave the smallest gzip in full-bundle comparisons.
const letters = 'etnroaisclupdfhmgyvbkwxzjq';
const single = letters + letters.toUpperCase() + '$_';
const leading = letters.slice(0, 18);
const suffix = single + '0123456789';

module.exports = {
  singleCount: single.length,
  get(index) {
    if (index < single.length) return single[index];
    const offset = index - single.length;
    let name = leading[offset % leading.length];
    let rest = Math.floor(offset / leading.length);
    // Enumerate nonempty suffixes by length, without repeating a shorter name.
    do {
      name += suffix[rest % suffix.length];
      rest = Math.floor(rest / suffix.length) - 1;
    } while (rest >= 0);
    return name;
  },
};
