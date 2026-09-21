// Public door of the API layer — modules import TYPES from here ONLY.
// Values (mock now, fetch later) stay in each module's own data/ files.
export type {
  CategoryId,
  CategoryContract,
  MenuItemContract,
  DeliveryAddressContract,
  OrderLineContract,
  OrderContract,
  ZoneId,
  ZoneContract,
  BedContract,
  TimeSlotContract,
  LiveEventContract,
  PaymentMethod,
  TableKind,
  TableRefContract,
  DiningMode,
  FavoriteRefContract,
} from './contracts';
