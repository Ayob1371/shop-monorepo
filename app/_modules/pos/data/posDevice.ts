import type {
  PosPaymentRequestContract,
  PosPaymentResultContract,
} from '@contracts';

/**
 * Safe placeholder for the future terminal adapter.
 *
 * Never fabricate a successful card response, RRN, trace number, or PAN.
 * Replace this function only when a real terminal/provider integration is
 * configured and its response can be verified by the server.
 */
export async function sendToCardPos(
  _request: PosPaymentRequestContract,
): Promise<PosPaymentResultContract> {
  return {
    success: false,
    failedReason: 'اتصال واقعی کارت‌خوان پیکربندی نشده است',
  };
}
