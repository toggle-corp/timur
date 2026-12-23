import {
    isDefined,
    listToMap,
    unique,
} from '@togglecorp/fujs';

import {
    type ApiTokenScopeEnum,
    type MyApiTokensQuery,
} from '#generated/types/graphql';
import { parseDate } from '#utils/common';

export const NAME_MAX_LENGTH = 100;

export type ScopeOption = MyApiTokensQuery['enums']['ApiTokenScopes'][number];

export type ExpiryKey = '30' | '90' | '365' | 'custom';
interface ExpiryOption {
    key: ExpiryKey;
    label: string;
}
export const expiryOptions: ExpiryOption[] = [
    { key: '30', label: '30 days' },
    { key: '90', label: '90 days' },
    { key: '365', label: '1 year' },
    { key: 'custom', label: 'Custom' },
];

// What a link to this page can fill in, e.g.
// ?create&scopes=journal:read,my_time_entry:write&name=Laptop&expiry=90
export interface CreateApiTokenPreset {
    name: string | undefined;
    // 30, 90 or 365 days, or a YYYY-MM-DD date
    expiry: string | undefined;
    // As the backend names them, e.g. journal:read
    scopes: string[];
}

interface PresetState {
    name: string | undefined;
    expiry: ExpiryKey;
    customDate: string | undefined;
    scopes: ApiTokenScopeEnum[];
    // Asked for by the link but left out, e.g. "Tasks: write (needs Manage tasks)"
    skippedScopes: string[];
}

const getScopeValue = (option: ScopeOption) => `${option.resource}:${option.action}`;

// 30, 90 or 365 days, or a date in range as a custom date; anything else is 30 days
function getPresetExpiry(
    text: string | undefined,
    minDate: string,
    maxDate: string,
): Pick<PresetState, 'expiry' | 'customDate'> {
    const fixedExpiry = expiryOptions.find(
        (option) => option.key !== 'custom' && option.key === text,
    );
    if (fixedExpiry) {
        return { expiry: fixedExpiry.key, customDate: undefined };
    }
    const date = text ? parseDate(text) : undefined;
    if (date && date >= minDate && date <= maxDate) {
        return { expiry: 'custom', customDate: date };
    }
    return { expiry: '30', customDate: undefined };
}

export function getPresetState(
    preset: CreateApiTokenPreset,
    scopeOptions: ScopeOption[],
    usableScopes: ApiTokenScopeEnum[],
    minDate: string,
    maxDate: string,
): PresetState {
    const optionsByValue = listToMap(scopeOptions, getScopeValue);
    const optionsByKey: Partial<Record<string, ScopeOption>> = listToMap(
        scopeOptions,
        (option) => option.key,
    );
    const requestedValues = unique(preset.scopes.map((value) => value.trim())).filter(Boolean);

    const skippedScopes: string[] = [];
    const scopes: ApiTokenScopeEnum[] = [];
    requestedValues.forEach((value) => {
        // journal:read as the backend names it, or JOURNAL_READ as the API's enum does
        const option = optionsByValue[value.toLowerCase()] ?? optionsByKey[value.toUpperCase()];
        if (!option) {
            skippedScopes.push(`${value} (unknown)`);
        } else if (!usableScopes.includes(option.key)) {
            skippedScopes.push(
                isDefined(option.requiredPermission)
                    ? `${option.label} (needs ${option.requiredPermission})`
                    : option.label,
            );
        } else {
            scopes.push(option.key);
            // Write includes read of the same resource, as when picked in the dialog
            const read = option.action === 'write'
                ? optionsByValue[`${option.resource}:read`]
                : undefined;
            if (read && usableScopes.includes(read.key)) {
                scopes.push(read.key);
            }
        }
    });

    return {
        name: preset.name?.trim().slice(0, NAME_MAX_LENGTH) || undefined,
        ...getPresetExpiry(preset.expiry?.trim(), minDate, maxDate),
        scopes: unique(scopes),
        skippedScopes,
    };
}
