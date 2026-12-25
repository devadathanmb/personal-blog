import type { FeatureConfig } from '../types'

/** The settings of a feature in `FEATURES`, or null when it is switched off. */
export function getFeature<T>(feature: FeatureConfig<T>): T | null {
  return feature && feature[0] ? feature[1] : null
}
