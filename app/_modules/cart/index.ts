// Public door of the cart module — the ONLY import path other modules may use.
export { CartDrawer } from './components/CartDrawer';
export {
  addItem,
  clearCart,
  useCart,
} from './hooks/useCart';
export type { CartLine } from './hooks/useCart';
export type { DeliveryAddress } from './data/address';
