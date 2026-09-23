// Public door of the dine-in module — the ONLY import path others may use.
export { TableBanner } from './components/TableBanner';
export { clearTableContext, useTableContext } from './hooks/useTableContext';
export { DINE_IN_TABLES } from './data/tables';
export type { HoldRecord } from './data/holds';
export {
  subscribeHolds,
  getHoldsState,
  getServerHoldsState,
  seedDemoHolds,
  createHold,
  findActiveByRefId,
  findByGuest,
  expireLapsed,
  untilForSlot,
  untilForHours,
  tableByRefId,
} from './data/holds';
