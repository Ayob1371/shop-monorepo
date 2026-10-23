// Public door of the reservation module — the ONLY import path other modules may use.
export { ReserveView } from './components/ReserveView';
export { useSpaces, type SpaceRowOverride } from './data/useSpaces';
export {
  SPACES,
  spaceById,
  type SpaceView,
  type SpaceKind,
  type CourtyardId,
} from './data/spaces';
