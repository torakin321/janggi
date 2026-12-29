import { chaseCount, repeatsPosition, type ChasePly } from "./chase.ts";

export interface RuleFlags {
  bikjang: boolean;
  perpetualCheck: boolean;
  repetition: boolean;
  chase: boolean;
}

export const DEFAULT_RULES: RuleFlags = {
  bikjang: false,
  perpetualCheck: true,
  repetition: true,
  chase: true,
};

export function normalizeRules(value: Partial<RuleFlags> | undefined): RuleFlags {
  return {
    bikjang: value?.bikjang === true,
    perpetualCheck: value?.perpetualCheck !== false,
    repetition: value?.repetition !== false,
    chase: value?.chase !== false,
  };
}

export function variantName(flags: RuleFlags): string {
  return `janggi_b${flags.bikjang ? 1 : 0}p${flags.perpetualCheck ? 1 : 0}f${flags.repetition ? 1 : 0}`;
}

export function perpetualCheckResult(
  plies: ChasePly[],
  keys: string[],
): "1-0" | "0-1" | "1/2-1/2" | null {
  if (repeatsPosition(keys) < 3) return null;
  const first = keys.indexOf(keys.at(-1) ?? "");
  const cycle = plies.slice(Math.max(0, first));
  const cho = cycle.filter((ply) => ply.side === "cho");
  const han = cycle.filter((ply) => ply.side === "han");
  const choPerp = cho.length > 0 && cho.every((ply) => ply.check);
  const hanPerp = han.length > 0 && han.every((ply) => ply.check);
  if (choPerp && hanPerp) return "1/2-1/2";
  if (choPerp) return "0-1";
  if (hanPerp) return "1-0";
  return null;
}

export function chaseBlocksMove(flags: RuleFlags, plies: ChasePly[], side: "cho" | "han"): boolean {
  return flags.chase && chaseCount(plies, side) >= 3;
}
