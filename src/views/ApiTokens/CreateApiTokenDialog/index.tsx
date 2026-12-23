import {
    useCallback,
    useContext,
    useId,
    useMemo,
    useRef,
    useState,
} from 'react';
import {
    RiErrorWarningLine,
    RiFileCopyLine,
} from 'react-icons/ri';
import {
    _cs,
    decodeDate,
    isDefined,
    listToGroupList,
    mapToList,
} from '@togglecorp/fujs';
import {
    gql,
    useMutation,
} from 'urql';

import Button from '#components/Button';
import DateInput from '#components/DateInput';
import Dialog from '#components/Dialog';
import Message from '#components/Message';
import SegmentedInput, { type SegmentOption } from '#components/SegmentedInput';
import TextInput from '#components/TextInput';
import DateContext from '#contexts/date';
import {
    type ApiTokenScopeEnum,
    type CreateApiTokenMutation,
    type CreateApiTokenMutationVariables,
    type MyApiTokensQuery,
} from '#generated/types/graphql';
import useCopyToClipboard from '#hooks/useCopyToClipboard';
import {
    addDays,
    formatDate,
    formatDateTime,
} from '#utils/common';
import {
    type FieldErrors,
    getFieldErrors,
} from '#utils/errors';

import {
    getEndOfDay,
    TOKEN_PREFIX,
} from '../common';

import styles from './styles.module.css';

const CREATE_API_TOKEN = gql`
    mutation CreateApiToken($data: ApiTokenCreateInput!) {
        private {
            id
            createApiToken(data: $data) {
                ok
                errors
                result {
                    secret
                    token {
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
        }
    }
`;

const NAME_MAX_LENGTH = 100;
const MAX_EXPIRY_DAYS = 365;

type ScopeOption = MyApiTokensQuery['enums']['ApiTokenScopes'][number];
type CreatedToken = NonNullable<CreateApiTokenMutation['private']['createApiToken']['result']>;

type ExpiryKey = '30' | '90' | '365' | 'custom';
interface ExpiryOption {
    key: ExpiryKey;
    label: string;
}
const expiryOptions: ExpiryOption[] = [
    { key: '30', label: '30 days' },
    { key: '90', label: '90 days' },
    { key: '365', label: '1 year' },
    { key: 'custom', label: 'Custom' },
];

type AccessLevel = 'none' | 'read' | 'write';

function getAccessOptions(
    read: ScopeOption | undefined,
    write: ScopeOption | undefined,
): SegmentOption<AccessLevel>[] {
    return [
        { key: 'none', label: 'None' },
        ...(read
            ? [{ key: 'read' as const, label: 'Read', title: read.description }]
            : []),
        ...(write
            ? [{ key: 'write' as const, label: 'Read & write', title: write.description }]
            : []),
    ];
}

interface ScopeGroup {
    key: string;
    label: string;
    description: string;
    read: ScopeOption | undefined;
    write: ScopeOption | undefined;
    accessOptions: SegmentOption<AccessLevel>[];
}

// Rows of the scope table: one per resource, with its read and write scopes
function getScopeGroups(options: ScopeOption[]): ScopeGroup[] {
    const optionsByResource = listToGroupList(options, (option) => option.resource);
    return mapToList(optionsByResource, (resourceOptions, resource) => {
        const read = resourceOptions.find((option) => option.action === 'read');
        const write = resourceOptions.find((option) => option.action === 'write');
        const primary = read ?? write;
        if (!primary) {
            return undefined;
        }
        return {
            key: resource,
            label: primary.resourceLabel,
            description: primary.resourceDescription,
            read,
            write,
            accessOptions: getAccessOptions(read, write),
        };
    }).filter(isDefined);
}

interface Props {
    scopeOptions: ScopeOption[];
    onClose: () => void;
    onCreate: () => void;
}

// Write includes read, so a resource has one access level rather than two checkboxes
function getAccessLevel(group: ScopeGroup, scopes: ApiTokenScopeEnum[]): AccessLevel {
    if (group.write && scopes.includes(group.write.key)) {
        return 'write';
    }
    if (group.read && scopes.includes(group.read.key)) {
        return 'read';
    }
    return 'none';
}

const isGrantingAccess = (level: AccessLevel) => level !== 'none';

function CreateApiTokenDialog(props: Props) {
    const {
        scopeOptions,
        onClose,
        onCreate,
    } = props;

    const { fullDate: today } = useContext(DateContext);
    const minDate = addDays(today, 1);
    const maxDate = addDays(today, MAX_EXPIRY_DAYS);
    const maxDateLabel = formatDate(decodeDate(maxDate));

    const nameInputRef = useRef<HTMLInputElement>(null);
    const nameLabelId = useId();
    const expiryLabelId = useId();
    const expirySummaryId = useId();
    const accessLabelId = useId();

    const [name, setName] = useState<string | undefined>();
    const [expiry, setExpiry] = useState<ExpiryKey>('30');
    const [customDate, setCustomDate] = useState<string | undefined>();
    // A typed date that cannot be used, shown in the summary line
    const [customDateError, setCustomDateError] = useState<string | undefined>();
    const [scopes, setScopes] = useState<ApiTokenScopeEnum[]>([]);
    const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
    const [createdToken, setCreatedToken] = useState<CreatedToken | undefined>();

    const { status: copyStatus, copy } = useCopyToClipboard();

    const [{ fetching }, createApiToken] = useMutation<
        CreateApiTokenMutation,
        CreateApiTokenMutationVariables
    >(CREATE_API_TOKEN);

    const scopeGroups = useMemo(() => getScopeGroups(scopeOptions), [scopeOptions]);

    const expiresAt = expiry === 'custom' ? customDate : addDays(today, Number(expiry));
    const expiryError = (expiry === 'custom' ? customDateError : undefined)
        ?? fieldErrors.expiresAt;

    let expirySummary: React.ReactNode;
    if (isDefined(expiryError)) {
        expirySummary = expiryError;
    } else if (isDefined(expiresAt)) {
        expirySummary = (
            <>
                Stops working on
                {' '}
                <b className={styles.emphasis}>
                    {formatDateTime(getEndOfDay(expiresAt))}
                </b>
                .
            </>
        );
    } else {
        expirySummary = `Pick any date from tomorrow to ${maxDateLabel}.`;
    }

    const handleNameChange = useCallback((value: string | undefined) => {
        setName(value);
        setFieldErrors((oldErrors) => ({ ...oldErrors, name: undefined }));
    }, []);

    const handleExpiryChange = useCallback((value: ExpiryKey) => {
        setExpiry(value);
        setFieldErrors((oldErrors) => ({ ...oldErrors, expiresAt: undefined }));
    }, []);

    const handleCustomDateChange = useCallback((value: string | undefined) => {
        setCustomDate(value);
        setFieldErrors((oldErrors) => ({ ...oldErrors, expiresAt: undefined }));
    }, []);

    const handleAccessChange = useCallback((level: AccessLevel, groupKey: string) => {
        const group = scopeGroups.find((item) => item.key === groupKey);
        if (!group) {
            return;
        }
        const groupScopes = [group.read?.key, group.write?.key].filter(isDefined);
        setScopes((oldScopes) => [
            ...oldScopes.filter((scope) => !groupScopes.includes(scope)),
            ...(level !== 'none' && group.read ? [group.read.key] : []),
            ...(level === 'write' && group.write ? [group.write.key] : []),
        ]);
        setFieldErrors((oldErrors) => ({ ...oldErrors, scopes: undefined }));
    }, [scopeGroups]);

    const handleSubmit = useCallback(async (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault();

        const trimmedName = name?.trim();
        const clientErrors: FieldErrors = {
            name: !trimmedName ? 'Name is required.' : undefined,
            expiresAt: (!expiresAt || expiresAt < minDate || expiresAt > maxDate)
                ? `Pick a date from tomorrow to ${maxDateLabel}.`
                : undefined,
            scopes: scopes.length === 0 ? 'Select at least one scope.' : undefined,
        };
        if (Object.values(clientErrors).some(isDefined)) {
            setFieldErrors(clientErrors);
            return;
        }

        const result = await createApiToken({
            data: {
                name: trimmedName ?? '',
                scopes,
                expiresAt: getEndOfDay(expiresAt ?? ''),
            },
        });
        const response = result.data?.private.createApiToken;
        if (response?.ok && isDefined(response.result)) {
            setFieldErrors({});
            setCreatedToken(response.result);
            onCreate();
            return;
        }

        const serverErrors = getFieldErrors(response?.errors);
        if (Object.keys(serverErrors).length === 0) {
            setFieldErrors({ nonFieldErrors: result.error?.message ?? 'Could not create the token. Try again.' });
            return;
        }
        setFieldErrors(serverErrors);
    }, [name, expiresAt, minDate, maxDate, maxDateLabel, scopes, createApiToken, onCreate]);

    const handleCopy = useCallback(async () => {
        if (isDefined(createdToken)) {
            await copy(createdToken.secret);
        }
    }, [copy, createdToken]);

    let content: React.ReactNode;
    if (isDefined(createdToken)) {
        const { secret, token } = createdToken;
        const visiblePrefix = `${TOKEN_PREFIX}${token.prefix}`;
        const hasKnownPrefix = secret.startsWith(visiblePrefix);

        content = (
            // NOTE: Sentry Replay blocks this subtree, so the secret is never recorded
            <div
                className={styles.reveal}
                data-sentry-block
            >
                <p className={styles.revealMeta}>
                    <b>{token.name}</b>
                    {` was created. It expires on ${formatDateTime(token.expiresAt)}.`}
                </p>
                <Message
                    variant="warning"
                    role="note"
                    banner
                    icon={<RiErrorWarningLine />}
                    description={(
                        <>
                            You won&apos;t see this token again.
                            Copy it now and keep it somewhere safe, like a password manager.
                        </>
                    )}
                />
                <div className={styles.secret}>
                    <div
                        className={styles.secretValue}
                        data-sentry-mask
                    >
                        {hasKnownPrefix ? (
                            <>
                                <span className={styles.fixed}>{TOKEN_PREFIX}</span>
                                <span className={styles.id}>{token.prefix}</span>
                                {secret.slice(visiblePrefix.length)}
                            </>
                        ) : secret}
                    </div>
                    <div className={styles.secretFoot}>
                        {hasKnownPrefix && (
                            <span>
                                <span
                                    className={styles.idKey}
                                    aria-hidden
                                />
                                Prefix shown in your token list
                            </span>
                        )}
                        <span aria-live="polite">
                            <Button
                                name={undefined}
                                onClick={handleCopy}
                                title="Copy token"
                                variant={copyStatus === 'copied' ? 'secondary' : 'tertiary'}
                                icons={copyStatus === 'idle' && <RiFileCopyLine />}
                            >
                                {copyStatus === 'idle' && 'Copy'}
                                {copyStatus === 'copied' && 'Copied ✓'}
                                {copyStatus === 'failed' && 'Copy failed, select it manually'}
                            </Button>
                        </span>
                    </div>
                </div>
                <p className={styles.usage}>
                    Send it in the
                    {' '}
                    <code>Authorization: Bearer &lt;token&gt;</code>
                    {' '}
                    header.
                </p>
                <div className={styles.actions}>
                    <Button
                        name={undefined}
                        onClick={onClose}
                        title="Done"
                        variant="primary"
                    >
                        Done
                    </Button>
                </div>
            </div>
        );
    } else {
        content = (
            <form
                className={styles.form}
                onSubmit={handleSubmit}
                noValidate
            >
                <section className={styles.section}>
                    <h4
                        id={nameLabelId}
                        className={styles.sectionLabel}
                    >
                        Name
                    </h4>
                    <TextInput
                        inputElementRef={nameInputRef}
                        name={undefined}
                        variant="general"
                        value={name}
                        onChange={handleNameChange}
                        placeholder="e.g. Laptop scripts"
                        autoComplete="off"
                        maxLength={NAME_MAX_LENGTH}
                        error={fieldErrors.name}
                        aria-labelledby={nameLabelId}
                        aria-invalid={isDefined(fieldErrors.name)}
                        required
                    />
                    <p className={styles.sectionHint}>
                        Where you use it, so you can tell tokens apart later.
                    </p>
                </section>
                <section className={styles.section}>
                    <h4
                        id={expiryLabelId}
                        className={styles.sectionLabel}
                    >
                        Expires
                    </h4>
                    <div className={styles.expiryControls}>
                        <SegmentedInput
                            name={undefined}
                            options={expiryOptions}
                            value={expiry}
                            onChange={handleExpiryChange}
                            aria-labelledby={expiryLabelId}
                            aria-describedby={expirySummaryId}
                        />
                        {expiry === 'custom' && (
                            <DateInput
                                className={styles.dateInput}
                                name={undefined}
                                variant="general"
                                value={customDate}
                                onChange={handleCustomDateChange}
                                minDate={minDate}
                                maxDate={maxDate}
                                error={fieldErrors.expiresAt}
                                onErrorChange={setCustomDateError}
                                aria-describedby={expirySummaryId}
                            />
                        )}
                    </div>
                    <p
                        id={expirySummaryId}
                        className={_cs(
                            styles.sectionHint,
                            isDefined(expiryError) && styles.error,
                        )}
                        aria-live="polite"
                    >
                        {expirySummary}
                    </p>
                </section>
                <section className={styles.section}>
                    <h4
                        id={accessLabelId}
                        className={styles.sectionLabel}
                    >
                        Access
                    </h4>
                    <ul
                        className={_cs(
                            styles.accessList,
                            isDefined(fieldErrors.scopes) && styles.errored,
                        )}
                        aria-labelledby={accessLabelId}
                    >
                        {scopeGroups.map((group) => {
                            const resourceLabelId = `${accessLabelId}-${group.key}`;
                            return (
                                <li
                                    key={group.key}
                                    className={styles.accessRow}
                                >
                                    <div className={styles.resource}>
                                        <span
                                            id={resourceLabelId}
                                            className={styles.resourceName}
                                        >
                                            {group.label}
                                        </span>
                                        <span className={styles.resourceDescription}>
                                            {group.description}
                                        </span>
                                    </div>
                                    <SegmentedInput
                                        className={styles.accessChoice}
                                        name={group.key}
                                        options={group.accessOptions}
                                        value={getAccessLevel(group, scopes)}
                                        onChange={handleAccessChange}
                                        isAccented={isGrantingAccess}
                                        aria-labelledby={resourceLabelId}
                                    />
                                </li>
                            );
                        })}
                    </ul>
                    {isDefined(fieldErrors.scopes) ? (
                        <p className={_cs(styles.sectionHint, styles.error)}>
                            {fieldErrors.scopes}
                        </p>
                    ) : (
                        <p className={styles.sectionHint}>
                            Time entries show their project only when Projects can be read.
                        </p>
                    )}
                </section>
                {isDefined(fieldErrors.nonFieldErrors) && (
                    <Message
                        variant="error"
                        role="alert"
                        banner
                        icon={<RiErrorWarningLine />}
                        description={fieldErrors.nonFieldErrors}
                    />
                )}
                <div className={styles.actions}>
                    <Button
                        name={undefined}
                        onClick={onClose}
                        title="Cancel"
                        variant="tertiary"
                        disabled={fetching}
                    >
                        Cancel
                    </Button>
                    <Button
                        name={undefined}
                        type="submit"
                        title="Create token"
                        variant="primary"
                        disabled={fetching}
                    >
                        Create token
                    </Button>
                </div>
            </form>
        );
    }

    return (
        <Dialog
            open
            onClose={onClose}
            heading={isDefined(createdToken) ? 'Copy your new token' : 'Create API token'}
            className={styles.createApiTokenDialog}
            contentClassName={styles.content}
            size="auto"
            focusElementRef={nameInputRef}
            // NOTE: Closing while the create request is pending would lose the secret
            persistent={isDefined(createdToken) || fetching}
        >
            {content}
        </Dialog>
    );
}

export default CreateApiTokenDialog;
