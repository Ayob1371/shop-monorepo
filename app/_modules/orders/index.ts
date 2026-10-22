// Public door of the orders module — the ONLY import path other modules may use.
export { OrdersView } from './components/OrdersView';
export { placeOrder, useOrders, getOrderById } from './hooks/useOrders';
export type { OrderRecord, OrderLine } from './hooks/useOrders';
