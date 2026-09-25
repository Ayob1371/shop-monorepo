// Public door of the pos module — the ONLY import path others may use.
export { PosView } from './components/PosView';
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
