// Public door of the home module — the ONLY import path other modules may use.
export { HomeView } from './components/HomeView';
// Data exports — server-safe (no @ui imports), used by club/receipt modules.
export { MENU_ITEMS, CATEGORIES } from './data/menu';
