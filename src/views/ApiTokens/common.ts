import { decodeDate } from '@togglecorp/fujs';

export const TOKEN_PREFIX = 'tc_timur_';
export const MAX_ACTIVE_TOKENS = 10;

// End of the given local date (YYYY-MM-DD), when a token picked for that date expires
export function getEndOfDay(date: string) {
    const value = decodeDate(date);
    value.setHours(23, 59, 59, 0);
    return value.toISOString();
}
