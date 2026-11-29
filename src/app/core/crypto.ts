/**
 * Salted SHA-256 for local accounts. Falls back to a weak non-crypto digest only when
 * WebCrypto is unavailable (non-secure context), so the app keeps working offline.
 */
export async function hashPassword(salt: string, password: string): Promise<string> {
  const text = `${salt}::${password}`;
  const subtle = globalThis.crypto?.subtle;
  if (subtle) {
    const digest = await subtle.digest('SHA-256', new TextEncoder().encode(text));
    return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  }
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `fnv-${h.toString(16).padStart(8, '0')}-${text.length.toString(16)}`;
}
