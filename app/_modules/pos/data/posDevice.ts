import type {
  PosPaymentRequestContract,
  PosPaymentResultContract,
} from '@contracts';

/**
 * The SINGLE touchpoint with the card terminal (soft-check). Mock today:
 * a ~1.5s device wait, and every 4th call times out so the failure path
 * stays demonstrable. Melt day: replace the body with the terminal's LAN
 * API call — components change zero lines (see README DEPLOYMENT note).
 * The Persian failure reason is mock-only; a real device reports its own
 * response codes.
 */
let callCount = 0;

function randomDigits(length: number): string {
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += String(Math.floor(Math.random() * 10));
  }
  return out;
}

export function sendToCardPos(
  request: PosPaymentRequestContract,
): Promise<PosPaymentResultContract> {
  callCount += 1;
  const willTimeout = callCount % 4 === 0;
  void request; // the real call posts {amount, orderCode} to the device
  return new Promise((resolve) => {
    setTimeout(() => {
      if (willTimeout) {
        resolve({ success: false, failedReason: 'دستگاه پاسخ نداد (Timeout)' });
        return;
      }
      resolve({
        success: true,
        rrn: randomDigits(6),
        traceNo: randomDigits(4),
        maskedPan: '6274-12**-****-4821',
        atISO: new Date().toISOString(),
      });
    }, 1_500);
  });
}
