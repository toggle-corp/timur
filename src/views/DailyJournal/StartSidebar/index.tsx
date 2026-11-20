import {
    Suspense,
    useCallback,
    useContext,
    useDeferredValue,
    useMemo,
} from 'react';
import {
    RiGoogleFill,
    RiTerminalBoxLine,
} from 'react-icons/ri';
import { useSuspenseQuery } from '@tanstack/react-query';
import {
    gql,
    useQuery,
} from 'urql';

import Button from '#components/Button';
import DefaultMessage from '#components/DefaultMessage';
import MonthlyCalendar from '#components/MonthlyCalendar';
import UserContext from '#contexts/user';
import {
    type DayEventsAndDeadlinesQuery,
    type DayEventsAndDeadlinesQueryVariables,
} from '#generated/types/graphql';
import useGoogleCalendar from '#hooks/useGoogleCalendar';
import { type WorkItem } from '#utils/types';

import DayEventChipsSection from './DayEventChipsSection';
import GoogleCalendarSection from './GoogleCalendarSection';

import styles from './styles.module.css';

// TODO: events are paginated. use separate api
const DAY_EVENTS_AND_DEADLINES = gql`
    query DayEventsAndDeadlines($date: Date!) {
        private {
            id
            events(
                pagination: { limit: 999 },
                filters: {
                    startDate: { lte: $date }
                    endDate: { gte: $date }
                    types: [HOLIDAY, RETREAT, MISC]
                }
            ) {
                items {
                    id
                    name
                    type
                }
            }
            allDeadlines(
                filters: {
                    endDate: { lte: $date, gte: $date }
                    isArchived: { inList: [true, false] }
                }
            ) {
                id
                displayName
                isExternal
                endDate
            }
            journal(date: $date) {
                id
                date
                leaveType
                wfhType
            }
        }
    }
`;

const QUERY_CONTEXT = { suspense: true } as const;

interface DayEventsAndCalendarProps {
    selectedDate: string;
    addedDescriptions: string[];
    onWorkItemCreateFromCalendar: (override: Partial<WorkItem>) => void;
}

function DayEventsAndCalendar(props: DayEventsAndCalendarProps) {
    const {
        selectedDate,
        addedDescriptions,
        onWorkItemCreateFromCalendar,
    } = props;

    const deferredSelectedDate = useDeferredValue(selectedDate);
    const loading = selectedDate !== deferredSelectedDate;

    const { fetchEvents, isConnected } = useGoogleCalendar();

    const [dayDataResult] = useQuery<
        DayEventsAndDeadlinesQuery,
        DayEventsAndDeadlinesQueryVariables
    >({
        query: DAY_EVENTS_AND_DEADLINES,
        variables: { date: deferredSelectedDate },
        context: QUERY_CONTEXT,
        requestPolicy: 'cache-first',
    });

    const { data: googleEvents } = useSuspenseQuery({
        queryKey: ['googleCalendarEvents', isConnected, deferredSelectedDate],
        queryFn: () => (isConnected ? fetchEvents(deferredSelectedDate) : Promise.resolve([])),
        staleTime: Infinity,
    });

    return (
        <>
            <DayEventChipsSection
                loading={loading}
                selectedDate={deferredSelectedDate}
                dayData={dayDataResult.data}
                googleEvents={googleEvents}
            />
            {isConnected && (
                <GoogleCalendarSection
                    loading={loading}
                    date={deferredSelectedDate}
                    addedDescriptions={addedDescriptions}
                    onWorkItemCreateFromCalendar={onWorkItemCreateFromCalendar}
                    googleEvents={googleEvents}
                />
            )}
        </>
    );
}

interface Props {
    selectedDate: string;
    setSelectedDate: (newDate: string) => void;
    onWorkItemCreateFromCalendar: (override: Partial<WorkItem>) => void;
    onShortcutsClick: () => void;
    dayWorkItems: WorkItem[];
    lastEditedAt: number | null;
}

function StartSidebar(props: Props) {
    const {
        selectedDate,
        setSelectedDate,
        onShortcutsClick,
        onWorkItemCreateFromCalendar,
        dayWorkItems,
        lastEditedAt,
    } = props;

    const {
        isAvailable: isGoogleCalendarAvailable,
        isConnected: isGoogleCalendarConnected,
        wasConnected: wasGoogleCalendarConnected,
        expiresAt: googleCalendarExpiresAt,
        connect: connectGoogleCalendar,
        disconnect: disconnectGoogleCalendar,
    } = useGoogleCalendar();
    const { userAuth } = useContext(UserContext);
    const userEmail = userAuth?.email;

    const handleGoogleCalendarConnect = useCallback(() => {
        connectGoogleCalendar(userEmail);
    }, [connectGoogleCalendar, userEmail]);

    const googleCalendarStatusMessage = useMemo(() => {
        if (!isGoogleCalendarConnected) {
            return wasGoogleCalendarConnected
                ? 'The connection expired. Reconnect to view events from Google Calendar.'
                : 'Connect to view events from Google Calendar. ✨';
        }
        if (!googleCalendarExpiresAt) {
            return 'Connected to Google Calendar.';
        }
        const expiresOn = new Date(googleCalendarExpiresAt).toLocaleString([], {
            dateStyle: 'medium',
            timeStyle: 'short',
        });
        return `Connected. Integration expires on ${expiresOn}.`;
    }, [isGoogleCalendarConnected, wasGoogleCalendarConnected, googleCalendarExpiresAt]);

    let googleCalendarButtonLabel = 'Connect';
    if (isGoogleCalendarConnected) {
        googleCalendarButtonLabel = 'Disconnect';
    } else if (wasGoogleCalendarConnected) {
        googleCalendarButtonLabel = 'Reconnect';
    }

    const addedDescriptions = useMemo(() => {
        const list: string[] = [];
        dayWorkItems.forEach((item) => {
            if (item.description) {
                list.push(item.description.trim().toLowerCase());
            }
        });
        return list;
    }, [dayWorkItems]);

    return (
        <div className={styles.startSidebar}>
            <MonthlyCalendar
                selectedDate={selectedDate}
                onDateClick={setSelectedDate}
                lastEditedAt={lastEditedAt}
            />
            <Suspense
                fallback={(
                    <DefaultMessage
                        compact
                        filtered={false}
                        empty={false}
                        errored={false}
                        pending
                        pendingMessage="Searching the universe"
                    />
                )}
            >
                <DayEventsAndCalendar
                    selectedDate={selectedDate}
                    addedDescriptions={addedDescriptions}
                    onWorkItemCreateFromCalendar={onWorkItemCreateFromCalendar}
                />
            </Suspense>
            <div className={styles.bottomActions}>
                <Button
                    className={styles.desktopOnly}
                    name={undefined}
                    onClick={onShortcutsClick}
                    title="Show shortcuts"
                    variant="tertiary"
                    icons={<RiTerminalBoxLine />}
                >
                    Shortcuts
                </Button>
                {isGoogleCalendarAvailable && (
                    <Button
                        name={undefined}
                        title={googleCalendarStatusMessage}
                        onClick={isGoogleCalendarConnected
                            ? disconnectGoogleCalendar
                            : handleGoogleCalendarConnect}
                        variant="tertiary"
                        icons={<RiGoogleFill />}
                    >
                        {googleCalendarButtonLabel}
                    </Button>
                )}
            </div>
        </div>
    );
}

export default StartSidebar;
