'use client';

import { useSyncExternalStore } from 'react';
import { getPosState, getServerPosState, subscribePosOrders } from '../data/orders';
import type { PosState } from '../data/orders';

/**
 * React binding for the POS store. Server snapshot is a stable idle
 * reference — the demo seed lands in a post-mount effect inside PosView.
 */
export function usePosOrders(): PosState {
  return useSyncExternalStore(subscribePosOrders, getPosState, getServerPosState);
}