/**
 * Schalter aus /me (#110). Fehlt der Stand (älterer Cache ohne "features"),
 * gilt die Funktion als aus.
 */
import type { FeatureKey, FeatureState } from '@gt/contracts';

export function hasFeature(
  me: { features?: Partial<FeatureState> } | null | undefined,
  key: FeatureKey,
): boolean {
  return me?.features?.[key] === true;
}
