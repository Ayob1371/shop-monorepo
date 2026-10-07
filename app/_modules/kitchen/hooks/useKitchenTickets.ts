'use client';

import { useSyncExternalStore } from 'react';
import {
  getServerTicketsSnapshot,
  getTicketsSnapshot,
  subscribeTickets,
} from '../data/tickets';
import type { KitchenTicket } from '../data/tickets';

/**
 * React binding for the board store. Server snapshot is a stable empty
 * array, so hydration never races the demo seed — the seed lands in a
 * post-mount effect inside KitchenBoard.
 */
export function useKitchenTickets(): KitchenTicket[] {
  return useSyncExternalStore(subscribeTickets, getTicketsSnapshot, getServerTicketsSnapshot);
}