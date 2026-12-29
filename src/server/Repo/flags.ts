const envValue = (key: string): string | undefined =>
  typeof process !== 'undefined' ? process.env[key] : undefined;

const isTrue = (value: string | undefined): boolean =>
  value === 'true' || value === '1';

export const isProduction = (): boolean =>
  envValue('NODE_ENV') === 'production';

/**
 * Seed-data fallback for reads when the content service is unreachable.
 * Enabled in local dev/playtest; disabled in production unless
 * CHRONICLE_SEED_FALLBACK=true is set explicitly.
 */
export const seedReadFallbackEnabled = (): boolean => {
  const flag = envValue('CHRONICLE_SEED_FALLBACK');
  return flag !== undefined ? isTrue(flag) : !isProduction();
};

/**
 * Local Redis fallback for authoring writes while the content service has no
 * write endpoints. Disabled in production unless CHRONICLE_LOCAL_AUTHORING=true.
 */
export const localAuthoringEnabled = (): boolean => {
  const flag = envValue('CHRONICLE_LOCAL_AUTHORING');
  return flag !== undefined ? isTrue(flag) : !isProduction();
};
