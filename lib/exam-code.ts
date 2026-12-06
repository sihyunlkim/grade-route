import { EXAM_CODE_ALPHABET, EXAM_CODE_PREFIX, EXAM_CODE_RANDOM_LENGTH } from "./layout";

/** Returns e.g. "E7K2Q". `randomInt(n)` must return an integer in [0, n). */
export function generateExamCode(
  randomInt: (n: number) => number = cryptoRandomInt,
): string {
  let code = EXAM_CODE_PREFIX;
  for (let i = 0; i < EXAM_CODE_RANDOM_LENGTH; i++) {
    code += EXAM_CODE_ALPHABET[randomInt(EXAM_CODE_ALPHABET.length)];
  }
  return code;
}

function cryptoRandomInt(n: number): number {
  // Rejection sampling avoids modulo bias.
  const limit = Math.floor(0x100000000 / n) * n;
  const buf = new Uint32Array(1);
  do {
    globalThis.crypto.getRandomValues(buf);
  } while (buf[0] >= limit);
  return buf[0] % n;
}
