// Public surface of shared/lib — other modules import from here ONLY.
export { cx, type ClassValue } from './cx';
export {
  getErrorMessage,
  normalizeError,
  type NormalizedError,
  type NormalizeErrorOptions,
} from './errors';
export {
  dirOf,
  getLang,
  setLang,
  toggleLang,
  useLang,
  type Dir,
  type Lang,
  type LanguageState,
} from './i18n';
export { formatDate, formatNumber, formatPrice, type FormatLocale } from './format';
export { useElapsedTick } from './useElapsedTick';
export {
  getShopConfig,
  getServerShopConfig,
  subscribeConfig,
  updateShopConfig,
  getConfigAudit,
  type ConfigChangeRecord,
} from './shopConfig';
