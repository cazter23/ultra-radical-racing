import type { TraceValue } from './flatScenarios';

/** FNV-1a/32, little-endian Float64 values, +0 for either zero and one canonical quiet NaN.
 * Type tags, lengths and sorted object keys make arrays/events/contacts unambiguous.
 * Booleans are tagged Float64 0/1; strings are tagged UTF-16 code units as Float64 values.
 */
export function traceHash() {
  let hash = 0x811c9dc5;
  const bits = new DataView(new ArrayBuffer(8));
  function number(value: number) {
    if (Number.isNaN(value)) {
      bits.setUint32(0, 0, true);
      bits.setUint32(4, 0x7ff80000, true);
    } else bits.setFloat64(0, value === 0 ? 0 : value, true);
    for (let i = 0; i < 8; i++) hash = Math.imul(hash ^ bits.getUint8(i), 0x01000193) >>> 0;
  }
  function add(value: TraceValue): void {
    if (value === null) { number(0); return; }
    if (typeof value === 'number') { number(1); number(value); return; }
    if (typeof value === 'boolean') { number(2); number(value ? 1 : 0); return; }
    if (typeof value === 'string') {
      number(3); number(value.length);
      for (let i = 0; i < value.length; i++) number(value.charCodeAt(i));
      return;
    }
    if (Array.isArray(value)) { number(4); number(value.length); value.forEach(add); return; }
    const keys = Object.keys(value).sort();
    number(5); number(keys.length);
    for (const key of keys) { add(key); add(value[key]); }
  }
  return { add, hex: () => hash.toString(16).padStart(8, '0') };
}
