import { useMemo } from 'react';
import { RiErrorWarningLine } from 'react-icons/ri';
import {
    _cs,
    isDefined,
    listToGroupList,
    mapToList,
} from '@togglecorp/fujs';

import ConfirmButton from '#components/ConfirmButton';
import Message from '#components/Message';
import Pill from '#components/Pill';
import { type MyApiTokensQuery } from '#generated/types/graphql';
import useFormattedRelativeDate from '#hooks/useFormattedRelativeDate';
import { formatDate } from '#utils/common';

import { TOKEN_PREFIX } from '../common';

import styles from './styles.module.css';

export type ApiToken = MyApiTokensQuery['private']['myApiTokens'][number];
type ScopeOption = MyApiTokensQuery['enums']['ApiTokenScopes'][number];
export type DisplayStatus = 'active' | 'soon' | 'expired' | 'revoked';

const statusPillVariants: Record<DisplayStatus, 'success' | 'warning' | 'error' | 'default'> = {
    active: 'success',
    soon: 'warning',
    expired: 'error',
    revoked: 'default',
};

interface ScopeSummary {
    key: string;
    label: string;
    access: string;
    description: string;
}

// One entry per resource, e.g. "Journal" with "read, write"
function getScopeSummaries(
    scopes: string[],
    scopeOptionsByKey: Partial<Record<string, ScopeOption>>,
): ScopeSummary[] {
    const options = scopes.map((scope) => scopeOptionsByKey[scope]).filter(isDefined);
    const optionsByResource = listToGroupList(options, (option) => option.resource);
    return mapToList(optionsByResource, (resourceOptions, resource) => {
        const hasRead = resourceOptions.some((option) => option.action === 'read');
        const hasWrite = resourceOptions.some((option) => option.action === 'write');
        return {
            key: resource,
            label: resourceOptions[0]?.resourceLabel ?? resource,
            access: [hasRead && 'read', hasWrite && 'write'].filter(Boolean).join(', '),
            description: resourceOptions.map((option) => option.description).join(' '),
        };
    });
}

interface Props {
    token: ApiToken;
    displayStatus: DisplayStatus;
    statusLabel: string | undefined;
    scopeOptionsByKey: Partial<Record<string, ScopeOption>>;
    onRevoke: (id: string) => void;
    revokeDisabled: boolean;
    revokeError: string | undefined;
}

function ApiTokenRow(props: Props) {
    const {
        token,
        displayStatus,
        statusLabel,
        scopeOptionsByKey,
        onRevoke,
        revokeDisabled,
        revokeError,
    } = props;

    const createdRelative = useFormattedRelativeDate(token.createdAt);
    const expiresRelative = useFormattedRelativeDate(token.expiresAt);
    const lastUsedRelative = useFormattedRelativeDate(token.lastUsedAt);
    const revokedRelative = useFormattedRelativeDate(token.revokedAt);

    const maskedToken = `${TOKEN_PREFIX}${token.prefix}…`;
    const isLive = displayStatus === 'active' || displayStatus === 'soon';

    const scopeSummaries = useMemo(
        () => getScopeSummaries(token.scopes, scopeOptionsByKey),
        [token.scopes, scopeOptionsByKey],
    );

    const createdText = `Created ${createdRelative.toLowerCase()}`;
    const lastUsedText = token.lastUsedAt
        ? `Last used ${lastUsedRelative.toLowerCase()}`
        : 'Never used';

    // Expired and revoked tokens are labelled with their status
    let lifetimeLabel: string | undefined;
    let lifetimeValue: string;
    let lifetimeNote: string;
    if (displayStatus === 'revoked') {
        lifetimeLabel = statusLabel;
        lifetimeValue = revokedRelative;
        lifetimeNote = `Was due to expire ${formatDate(token.expiresAt)}`;
    } else if (displayStatus === 'expired') {
        lifetimeLabel = statusLabel;
        lifetimeValue = formatDate(token.expiresAt);
        lifetimeNote = expiresRelative;
    } else {
        lifetimeLabel = 'Expires';
        lifetimeValue = formatDate(token.expiresAt);
        lifetimeNote = expiresRelative;
    }

    return (
        <article
            className={_cs(
                styles.apiTokenRow,
                !isLive && styles.inactive,
            )}
            aria-label={token.name}
        >
            <div className={styles.identity}>
                <div className={styles.titleLine}>
                    <h4 className={styles.name}>
                        {token.name}
                    </h4>
                    {/* Expired and revoked tokens show what happened in the lifetime column */}
                    {isLive && (
                        <Pill
                            className={styles.statusPill}
                            size="sm"
                            variant={statusPillVariants[displayStatus]}
                            icon={(
                                <span
                                    className={styles.statusDot}
                                    aria-hidden
                                />
                            )}
                        >
                            {statusLabel}
                        </Pill>
                    )}
                </div>
                <div className={styles.facts}>
                    <code className={styles.prefix}>{maskedToken}</code>
                    <span title={formatDate(token.createdAt)}>
                        {createdText}
                    </span>
                    <span>
                        {lastUsedText}
                    </span>
                </div>
                <ul
                    className={styles.scopes}
                    aria-label="Scopes"
                >
                    {scopeSummaries.map((scope) => (
                        <li
                            key={scope.key}
                            className={styles.scope}
                            title={scope.description}
                        >
                            <span className={styles.scopeResource}>{scope.label}</span>
                            <span className={styles.scopeAccess}>{scope.access}</span>
                        </li>
                    ))}
                </ul>
            </div>
            <div
                className={_cs(
                    styles.lifetime,
                    displayStatus === 'soon' && styles.warning,
                    displayStatus === 'expired' && styles.error,
                )}
            >
                <span className={styles.lifetimeLabel}>{lifetimeLabel}</span>
                <span className={styles.lifetimeValue}>{lifetimeValue}</span>
                <span className={styles.lifetimeNote}>{lifetimeNote}</span>
            </div>
            <div className={styles.actions}>
                {isLive && (
                    <ConfirmButton
                        name={token.id}
                        onClick={onRevoke}
                        title="Revoke token"
                        variant="tertiary"
                        disabled={revokeDisabled}
                        confirmDisabled={revokeDisabled}
                        confirmHeading={`Revoke "${token.name}"?`}
                        confirmDescription={(
                            <div className={styles.confirmDescription}>
                                <p>
                                    Scripts using
                                    {' '}
                                    <span className={styles.mono}>{maskedToken}</span>
                                    {' '}
                                    will get an error from their next request.
                                    You can&apos;t undo this.
                                </p>
                                {isDefined(revokeError) && (
                                    <Message
                                        variant="error"
                                        role="alert"
                                        banner
                                        icon={<RiErrorWarningLine />}
                                        description={revokeError}
                                    />
                                )}
                            </div>
                        )}
                        confirmLabel="Revoke token"
                    >
                        Revoke
                    </ConfirmButton>
                )}
                {isDefined(revokeError) && (
                    <small
                        className={styles.revokeError}
                        role="status"
                    >
                        {revokeError}
                    </small>
                )}
            </div>
        </article>
    );
}

export default ApiTokenRow;
