import {
    useCallback,
    useEffect,
    useId,
    useMemo,
    useState,
} from 'react';
import { RiErrorWarningLine } from 'react-icons/ri';
import { useSearchParams } from 'react-router-dom';
import {
    _cs,
    compareDate,
    compareNumber,
    isDefined,
    listToMap,
} from '@togglecorp/fujs';
import {
    gql,
    useMutation,
    useQuery,
} from 'urql';

import BackLink from '#components/BackLink';
import Button from '#components/Button';
import List from '#components/List';
import Message from '#components/Message';
import Page from '#components/Page';
import SelectInput from '#components/SelectInput';
import {
    type ApiTokenStatusEnum,
    type MyApiTokensQuery,
    type MyApiTokensQueryVariables,
    type RevokeApiTokenMutation,
    type RevokeApiTokenMutationVariables,
} from '#generated/types/graphql';
import useCurrentDate from '#hooks/useCurrentDate';
import { getFieldErrors } from '#utils/errors';

import { type CreateApiTokenPreset } from './CreateApiTokenDialog/preset';
import ApiTokenRow, {
    type ApiToken,
    type DisplayStatus,
} from './ApiTokenRow';
import { MAX_ACTIVE_TOKENS } from './common';
import CreateApiTokenDialog from './CreateApiTokenDialog';

import styles from './styles.module.css';

const MY_API_TOKENS = gql`
    query MyApiTokens {
        enums {
            ApiTokenScopes {
                key
                label
                description
                resource
                action
                resourceLabel
                resourceDescription
                requiredPermission
            }
            ApiTokenStatus {
                key
                label
            }
        }
        private {
            id
            myUsableApiTokenScopes
            myApiTokens {
                id
                name
                prefix
                scopes
                createdAt
                expiresAt
                lastUsedAt
                revokedAt
                status
            }
        }
    }
`;

const REVOKE_API_TOKEN = gql`
    mutation RevokeApiToken($id: ID!) {
        private {
            id
            revokeApiToken(id: $id) {
                ok
                errors
                result {
                    id
                    revokedAt
                    status
                }
            }
        }
    }
`;

// Same window as the expiry reminder email
const EXPIRES_SOON_MS = 7 * 24 * 60 * 60 * 1000;
// Token statuses only change at expiry, so a coarse clock is enough
const CLOCK_INTERVAL_MS = 60 * 1000;

interface TokenItem {
    token: ApiToken;
    displayStatus: DisplayStatus;
}

const displayStatusRank: Record<DisplayStatus, number> = {
    soon: 0,
    active: 0,
    expired: 1,
    revoked: 2,
};

const displayStatusToStatus: Record<DisplayStatus, ApiTokenStatusEnum> = {
    soon: 'ACTIVE',
    active: 'ACTIVE',
    expired: 'EXPIRED',
    revoked: 'REVOKED',
};

// Expiry is checked against the current time, so tokens that expire while the page is open
// show as expired without a refetch
function getDisplayStatus(token: ApiToken, now: number): DisplayStatus {
    if (token.status === 'REVOKED') {
        return 'revoked';
    }
    const msLeft = new Date(token.expiresAt).getTime() - now;
    if (token.status === 'EXPIRED' || msLeft <= 0) {
        return 'expired';
    }
    return msLeft <= EXPIRES_SOON_MS ? 'soon' : 'active';
}

// Active tokens by soonest expiry, then expired, then revoked, latest first
function compareTokenItems(a: TokenItem, b: TokenItem) {
    const rankDiff = compareNumber(
        displayStatusRank[a.displayStatus],
        displayStatusRank[b.displayStatus],
    );
    if (rankDiff !== 0) {
        return rankDiff;
    }
    if (a.displayStatus === 'expired') {
        return compareDate(a.token.expiresAt, b.token.expiresAt, -1);
    }
    if (a.displayStatus === 'revoked') {
        return compareDate(a.token.revokedAt, b.token.revokedAt, -1);
    }
    return compareDate(a.token.expiresAt, b.token.expiresAt);
}

const tokenKeySelector = (item: TokenItem) => item.token.id;

interface FilterOption {
    key: StatusFilter;
    label: string;
}
const filterKeySelector = (option: FilterOption) => option.key;
const filterLabelSelector = (option: FilterOption) => option.label;

type StatusFilter = 'all' | ApiTokenStatusEnum;

// A link with ?create opens the create dialog, filled in from the other keys
const PRESET_KEYS = ['create', 'scopes', 'name', 'expiry'];

function getPreset(searchParams: URLSearchParams): CreateApiTokenPreset {
    return {
        name: searchParams.get('name') ?? undefined,
        expiry: searchParams.get('expiry') ?? undefined,
        scopes: (searchParams.get('scopes') ?? '').split(','),
    };
}

// "Active" covers tokens that expire soon as well
function matchesFilter(filter: StatusFilter, displayStatus: DisplayStatus) {
    return filter === 'all' || displayStatusToStatus[displayStatus] === filter;
}

// eslint-disable-next-line import/prefer-default-export
export function Component() {
    const limitMessageId = useId();
    const now = useCurrentDate(CLOCK_INTERVAL_MS).getTime();

    // Captured on open, so a failed list refetch does not unmount the dialog
    const [dialogData, setDialogData] = useState<{
        scopeOptions: MyApiTokensQuery['enums']['ApiTokenScopes'];
        usableScopes: MyApiTokensQuery['private']['myUsableApiTokenScopes'];
        preset?: CreateApiTokenPreset;
    } | undefined>();
    const [searchParams, setSearchParams] = useSearchParams();
    const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
    const [revokeError, setRevokeError] = useState<{ id: string, message: string } | undefined>();

    const [
        { data, fetching, error },
        reexecuteQuery,
    ] = useQuery<MyApiTokensQuery, MyApiTokensQueryVariables>({
        query: MY_API_TOKENS,
    });

    const [
        { fetching: revokePending },
        revokeApiToken,
    ] = useMutation<RevokeApiTokenMutation, RevokeApiTokenMutationVariables>(
        REVOKE_API_TOKEN,
    );

    const tokens = useMemo(
        () => (data?.private.myApiTokens ?? [])
            .map((token) => ({ token, displayStatus: getDisplayStatus(token, now) }))
            .sort(compareTokenItems),
        [data, now],
    );

    // The statuses come from the backend, after "All"
    const statusOptions = data?.enums.ApiTokenStatus;
    const filterKeys = useMemo(
        (): StatusFilter[] => ['all', ...(statusOptions ?? []).map((option) => option.key)],
        [statusOptions],
    );
    const filterCounts = useMemo(
        () => listToMap(
            filterKeys,
            (key) => key,
            (key) => tokens.filter(({ displayStatus }) => matchesFilter(key, displayStatus)).length,
        ),
        [filterKeys, tokens],
    );
    const activeCount = tokens.filter(
        ({ displayStatus }) => matchesFilter('ACTIVE', displayStatus),
    ).length;
    // Filters only help once some tokens no longer work
    const showFilters = activeCount < tokens.length;
    const appliedFilter = showFilters ? statusFilter : 'all';

    const visibleTokens = tokens.filter(
        ({ displayStatus }) => matchesFilter(appliedFilter, displayStatus),
    );
    const showsInactive = visibleTokens.some(
        ({ displayStatus }) => !matchesFilter('ACTIVE', displayStatus),
    );

    const limitReached = activeCount >= MAX_ACTIVE_TOKENS;

    const scopeOptions = data?.enums.ApiTokenScopes;

    const scopeOptionsByKey = useMemo(
        () => listToMap(scopeOptions ?? [], (option) => option.key),
        [scopeOptions],
    );

    const statusLabels = useMemo(
        () => listToMap(
            data?.enums.ApiTokenStatus ?? [],
            (option) => option.key,
            (option) => option.label,
        ),
        [data],
    );

    const filterOptions: FilterOption[] = filterKeys.map((key) => ({
        key,
        label: `${key === 'all' ? 'All' : statusLabels[key]} (${filterCounts[key]})`,
    }));
    const appliedFilterLabel = appliedFilter === 'all' ? undefined : statusLabels[appliedFilter];
    const filteredEmptyMessage = isDefined(appliedFilterLabel)
        ? `No ${appliedFilterLabel.toLowerCase()} tokens`
        : undefined;

    const usableScopes = data?.private.myUsableApiTokenScopes;

    const handleCreateClick = useCallback(() => {
        if (scopeOptions && usableScopes) {
            setDialogData({ scopeOptions, usableScopes });
        }
    }, [scopeOptions, usableScopes]);

    // Opens the dialog from a link once the scopes have loaded, then clears the link's keys
    // so a reload does not open it again. Past the token limit, the limit message shows instead.
    const createRequested = searchParams.has('create');
    useEffect(() => {
        if (!createRequested || !scopeOptions || !usableScopes) {
            return;
        }
        if (!limitReached) {
            setDialogData({
                scopeOptions,
                usableScopes,
                preset: getPreset(searchParams),
            });
        }
        setSearchParams((oldParams) => {
            const newParams = new URLSearchParams(oldParams);
            PRESET_KEYS.forEach((key) => newParams.delete(key));
            return newParams;
        }, { replace: true });
    }, [createRequested, scopeOptions, usableScopes, limitReached, searchParams, setSearchParams]);

    const handleCreateDialogClose = useCallback(() => {
        setDialogData(undefined);
    }, []);

    const handleCreate = useCallback(() => {
        reexecuteQuery({ requestPolicy: 'network-only' });
    }, [reexecuteQuery]);

    const handleRevoke = useCallback(async (id: string) => {
        setRevokeError(undefined);
        const result = await revokeApiToken({ id });
        const response = result.data?.private.revokeApiToken;
        if (response?.ok) {
            return;
        }
        const { nonFieldErrors } = getFieldErrors(response?.errors);
        setRevokeError({
            id,
            message: nonFieldErrors ?? result.error?.message ?? 'Could not revoke the token.',
        });
        // The token may have expired or been revoked elsewhere
        reexecuteQuery({ requestPolicy: 'network-only' });
    }, [revokeApiToken, reexecuteQuery]);

    const rendererParams = useCallback(
        (_: string, { token, displayStatus }: TokenItem) => ({
            token,
            displayStatus,
            statusLabel: displayStatus === 'soon'
                ? 'Expires soon'
                : statusLabels[displayStatusToStatus[displayStatus]],
            scopeOptionsByKey,
            usableScopes,
            onRevoke: handleRevoke,
            revokeDisabled: revokePending,
            revokeError: revokeError?.id === token.id ? revokeError.message : undefined,
        }),
        [statusLabels, scopeOptionsByKey, usableScopes, handleRevoke, revokePending, revokeError],
    );

    const createDisabled = limitReached || !scopeOptions || !usableScopes;

    return (
        <Page
            documentTitle="Timur - API Tokens"
            className={styles.apiTokens}
            contentClassName={styles.mainContent}
        >
            <BackLink>
                Back
            </BackLink>
            <div className={styles.pageHead}>
                <div>
                    <h3>API Tokens</h3>
                    <p className={styles.description}>
                        A token lets a script call the Timur API as you.
                        It can only do what its scopes allow.
                    </p>
                </div>
                <div className={styles.headActions}>
                    {tokens.length > 0 && (
                        <span className={styles.count}>
                            <strong>{activeCount}</strong>
                            {` of ${MAX_ACTIVE_TOKENS} active`}
                        </span>
                    )}
                    <Button
                        name={undefined}
                        onClick={handleCreateClick}
                        title="Create token"
                        variant="primary"
                        disabled={createDisabled}
                        aria-describedby={limitReached ? limitMessageId : undefined}
                    >
                        Create token
                    </Button>
                </div>
            </div>
            {limitReached && (
                <Message
                    id={limitMessageId}
                    variant="warning"
                    role="status"
                    banner
                    icon={<RiErrorWarningLine />}
                    description={(
                        <>
                            {`You have ${MAX_ACTIVE_TOKENS} active tokens, the most allowed. `}
                            Revoke one you no longer use to create a new one.
                        </>
                    )}
                />
            )}
            {showFilters && (
                <SelectInput
                    className={styles.filters}
                    name="statusFilter"
                    variant="general"
                    aria-label="Show tokens"
                    options={filterOptions}
                    keySelector={filterKeySelector}
                    labelSelector={filterLabelSelector}
                    value={appliedFilter}
                    onChange={setStatusFilter}
                    nonClearable
                />
            )}
            <section
                className={_cs(styles.tokens, visibleTokens.length > 0 && styles.withTokens)}
                aria-label="API tokens"
            >
                <List
                    messageClassName={visibleTokens.length === 0 ? styles.message : undefined}
                    data={visibleTokens}
                    keySelector={tokenKeySelector}
                    renderer={ApiTokenRow}
                    rendererParams={rendererParams}
                    pending={fetching}
                    errored={isDefined(error)}
                    filtered={appliedFilter !== 'all'}
                    emptyMessage="You have no API tokens"
                    emptyDescription={(
                        <div className={styles.emptyDescription}>
                            Create one to log time or read your journal from a script.
                            You pick what it can access and when it expires.
                        </div>
                    )}
                    filteredEmptyMessage={filteredEmptyMessage}
                    errorMessage="Could not load your API tokens"
                    compact={visibleTokens.length > 0}
                    showSeparator
                />
            </section>
            {showsInactive && (
                <p className={styles.listNote}>
                    Expired and revoked tokens no longer work.
                    Each leaves this list 30 days after it expired or was revoked.
                </p>
            )}
            {dialogData && (
                <CreateApiTokenDialog
                    scopeOptions={dialogData.scopeOptions}
                    usableScopes={dialogData.usableScopes}
                    preset={dialogData.preset}
                    onClose={handleCreateDialogClose}
                    onCreate={handleCreate}
                />
            )}
        </Page>
    );
}

Component.displayName = 'ApiTokens';
