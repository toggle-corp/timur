import {
    expect,
    test,
} from 'vitest';

import {
    type ApiTokenScopeEnum,
    type MyApiTokensQuery,
} from '#generated/types/graphql';

import { getPresetState } from './preset';

type ScopeOption = MyApiTokensQuery['enums']['ApiTokenScopes'][number];

function option(
    key: ApiTokenScopeEnum,
    resource: string,
    action: string,
    requiredPermission?: string,
): ScopeOption {
    return {
        key,
        label: `${resource}: ${action}`,
        description: '',
        resource,
        action,
        resourceLabel: resource,
        resourceDescription: '',
        requiredPermission,
    };
}

const scopeOptions = [
    option('JOURNAL_READ', 'journal', 'read'),
    option('MY_TIME_ENTRY_READ', 'my_time_entry', 'read'),
    option('MY_TIME_ENTRY_WRITE', 'my_time_entry', 'write'),
    option('TASK_WRITE', 'task', 'write', 'Manage tasks'),
];
// The user may not use TASK_WRITE
const usableScopes: ApiTokenScopeEnum[] = ['JOURNAL_READ', 'MY_TIME_ENTRY_READ', 'MY_TIME_ENTRY_WRITE'];
const minDate = '2026-12-24';
const maxDate = '2027-12-23';

test('A link selects usable scopes in either spelling and lists the rest', () => {
    const state = getPresetState(
        {
            name: '  Laptop  ',
            expiry: '90',
            scopes: ['JOURNAL_READ', ' my_time_entry:write', 'task:write', 'bogus', ''],
        },
        scopeOptions,
        usableScopes,
        minDate,
        maxDate,
    );
    expect(state.name).toBe('Laptop');
    expect(state.expiry).toBe('90');
    // A write scope brings its read scope, as when picked in the dialog
    expect(state.scopes).toEqual(['JOURNAL_READ', 'MY_TIME_ENTRY_WRITE', 'MY_TIME_ENTRY_READ']);
    expect(state.skippedScopes).toEqual(['task: write (needs Manage tasks)', 'bogus (unknown)']);
});

test('A link picks a custom date only when it is real and in range', () => {
    const preset = (expiry: string) => getPresetState(
        { name: undefined, expiry, scopes: [] },
        scopeOptions,
        usableScopes,
        minDate,
        maxDate,
    );
    expect(preset('2027-03-01')).toMatchObject({ expiry: 'custom', customDate: '2027-03-01' });
    // Not a real date, past the last allowed day, and not a date at all
    expect(preset('2027-02-30')).toMatchObject({ expiry: '30', customDate: undefined });
    expect(preset('2028-01-01')).toMatchObject({ expiry: '30', customDate: undefined });
    expect(preset('soon')).toMatchObject({ expiry: '30', customDate: undefined });
});
