/**
 * The one classname combiner every shared component uses.
 * Falsy entries are dropped, so conditionals read cleanly:
 *
 *   cx('btn', isDisabled && 'btn--disabled')
 */

export type ClassValue = string | false | null | undefined;

export function cx(...classes: ClassValue[]): string {
  return classes
    .filter((value): value is string => Boolean(value))
    .join(' ');
}
