/**
 * Error normalization for the client layer.
 *
 * Deliberately dependency-free: we duck-type tRPC errors instead of
 * importing @trpc/*, so shared/lib stays pure and trivially testable.
 */

/** Persian copy per tRPC error code (mirrors the backend error map). */
const CODE_MESSAGES: Record<string, string> = {
  BAD_REQUEST: 'درخواست ارسالی نامعتبر است.',
  UNAUTHORIZED: 'ابتدا وارد حساب خود شوید.',
  FORBIDDEN: 'اجازهٔ انجام این کار را ندارید.',
  NOT_FOUND: 'مورد درخواستی پیدا نشد.',
  CONFLICT: 'این مقدار از قبل ثبت شده است.',
  PAYLOAD_TOO_LARGE: 'حجم دادهٔ ارسالی بیش از حد مجاز است.',
  TIMEOUT: 'زمان انتظار به پایان رسید؛ دوباره تلاش کنید.',
  INTERNAL_SERVER_ERROR: 'خطای غیرمنتظره در سرور؛ دوباره تلاش کنید.',
};

const FALLBACK_MESSAGE = 'خطای غیرمنتظره‌ای رخ داد؛ دوباره تلاش کنید.';
const NETWORK_MESSAGE = 'ارتباط با سرور برقرار نشد؛ اتصال اینترنت را بررسی کنید.';

/** Matches "Failed to fetch", "NetworkError when attempting to fetch resource", … */
const NETWORK_ERROR_PATTERN = /fetch|network/i;

export interface NormalizedError {
  /** Human-friendly Persian message — always non-empty. */
  message: string;
  /** Per-field messages (zod), keyed by input name. */
  fieldErrors: Record<string, string>;
}

export interface NormalizeErrorOptions {
  /**
   * Per-context replacements for coded errors. Example: the login form turns
   * the generic UNAUTHORIZED copy into «ایمیل یا رمز عبور اشتباه است.».
   */
  codeOverrides?: Partial<Record<string, string>>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function pickString(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

/**
 * zod's flatten() shape sends string[] per field (zod v4) — join them.
 * Plain strings are kept as-is; anything else is dropped.
 */
function pickFieldMessage(value: unknown): string | undefined {
  if (typeof value === 'string' && value.length > 0) return value;

  if (Array.isArray(value)) {
    const parts = value.filter(
      (part): part is string => typeof part === 'string' && part.length > 0,
    );
    return parts.length > 0 ? parts.join('، ') : undefined;
  }

  return undefined;
}

function pickFieldErrors(value: unknown): Record<string, string> {
  if (!isRecord(value)) return {};

  const fieldErrors: Record<string, string> = {};
  for (const [field, message] of Object.entries(value)) {
    const text = pickFieldMessage(message);
    if (text !== undefined) fieldErrors[field] = text;
  }
  return fieldErrors;
}

/**
 * Converts any thrown value into a predictable shape for forms and toasts.
 * Priority: network heuristic → code override → code map → raw message → fallback.
 */
export function normalizeError(
  error: unknown,
  options: NormalizeErrorOptions = {},
): NormalizedError {
  if (!isRecord(error)) return { message: FALLBACK_MESSAGE, fieldErrors: {} };

  const data = isRecord(error.data) ? error.data : {};
  const code = pickString(data.code);
  const rawMessage = pickString(error.message) ?? '';
  const fieldErrors = pickFieldErrors(data.fieldErrors);

  if (code === undefined && NETWORK_ERROR_PATTERN.test(rawMessage)) {
    return { message: NETWORK_MESSAGE, fieldErrors };
  }

  const override = code !== undefined ? options.codeOverrides?.[code] : undefined;
  const message =
    override ??
    (code !== undefined ? CODE_MESSAGES[code] : undefined) ??
    (rawMessage !== '' ? rawMessage : FALLBACK_MESSAGE);

  return { message, fieldErrors };
}

/** One-liner for catch blocks that only need a display message. */
export function getErrorMessage(error: unknown, options: NormalizeErrorOptions = {}): string {
  return normalizeError(error, options).message;
}
