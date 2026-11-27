// Public door of the pos module — the ONLY import path others may use.
export { PosView } from './components/PosView';
export { usePosOrders } from './hooks/usePosOrders';
export type { PosOrderRecord } from './data/orders';
export {
  subscribePosOrders,
  getPosState,
  getServerPosState,
  seedDemoPosOrders,
  adminCancelOrder,
  getCancelledOrders,
} from './data/orders';
export {
  subscribeSessions,
  getSessionsState,
  getServerSessionsState,
  seedDemoSessions,
} from './data/sessions';
export { AccountingView } from './components/accounting/AccountingView';
