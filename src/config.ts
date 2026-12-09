/**
 * Dedication shown on the start screen.
 * Edit the two strings below; they are the only place this line is defined.
 */
export const dedication = {
  ko: "친구를 위해 만든 장기판",
  ja: "友だちのために作ったチャンギ盤",
} as const;

export type Lang = keyof typeof dedication;
