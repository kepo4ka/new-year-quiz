export const CODE_LENGTH = 6;

/** Шестизначный код комнаты (000000..999999). */
export function makeRoomCode(rng: () => number = Math.random): string {
  let code = '';
  for (let i = 0; i < CODE_LENGTH; i++) code += Math.floor(rng() * 10);
  return code;
}

/** Оставляет только цифры и режет до длины кода. */
export function normalizeCode(input: string): string {
  return input.replace(/\D+/g, '').slice(0, CODE_LENGTH);
}

export function isCompleteCode(input: string): boolean {
  return normalizeCode(input).length === CODE_LENGTH;
}
