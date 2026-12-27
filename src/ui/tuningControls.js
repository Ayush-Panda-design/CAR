/**
 * Adds a lil-gui control for every number, switch and colour in a config object, with one
 * folder per nested object. The controls edit the object itself, so changes apply live.
 *
 * onChange(path) is called with the keys leading to the value, such as ['gearbox', 'ratios'].
 */
export function addTuningControls(folder, object, onChange, path = []) {
  for (const [key, value] of Object.entries(object)) {
    const keys = [...path, key];
    const changed = () => onChange(keys);
    if (typeof value === 'boolean') {
      folder.add(object, key).onChange(changed);
    } else if (typeof value === 'number') {
      if (/color/i.test(key)) folder.addColor(object, key).onChange(changed);
      else addNumber(folder, object, key, value).onChange(changed);
    } else if (value && typeof value === 'object' && !Object.values(value).every((item) => typeof item === 'string')) {
      const child = folder.addFolder(key);
      child.close();
      addTuningControls(child, value, onChange, keys);
    }
  }
}

/** Ranges are worked out from the starting value: from zero to three times its size. */
function addNumber(folder, object, key, value) {
  const size = Math.abs(value) || 1;
  const step = 10 ** (Math.floor(Math.log10(size)) - 2);
  const limit = Math.ceil((size * 3) / step) * step;
  return folder.add(object, key, value < 0 ? -limit : 0, limit, step);
}
