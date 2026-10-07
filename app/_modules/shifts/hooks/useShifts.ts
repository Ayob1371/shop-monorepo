'use client';

import { useSyncExternalStore } from 'react';
import {
  getServerShiftsState,
  getShiftsState,
  subscribeShifts,
} from '../data/shifts';
import type { ShiftsState } from '../data/shifts';

/**
 * React binding for the shift store. Server snapshot is a stable idle
 * reference, so hydration never races the demo seed — the seed lands in
 * a post-mount effect inside ShiftsView.
 */
export function useShifts(): ShiftsState {
  return useSyncExternalStore(subscribeShifts, getShiftsState, getServerShiftsState);
}