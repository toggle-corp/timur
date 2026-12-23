import {
    useCallback,
    useEffect,
    useId,
    useRef,
    useState,
} from 'react';
import { RiCalendarLine } from 'react-icons/ri';
import {
    _cs,
    isDefined,
} from '@togglecorp/fujs';

import Button from '#components/Button';
import InputContainer, { Props as InputContainerProps } from '#components/InputContainer';
import MonthlyCalendar from '#components/MonthlyCalendar';
import Popup from '#components/Popup';
import RawInput from '#components/RawInput';
import { formatDate } from '#utils/common';

import styles from './styles.module.css';

type InheritedProps = Omit<InputContainerProps, 'input' | 'htmlFor' | 'inputSectionRef'>;

interface Props<NAME> extends InheritedProps {
    name: NAME;
    // YYYY-MM-DD
    value: string | undefined;
    onChange: (value: string | undefined, name: NAME) => void;
    minDate?: string;
    maxDate?: string;
    placeholder?: string;
    inputClassName?: string;
    // When given, typing errors are passed here to show elsewhere, and the field
    // shows only the error look; error is then also not shown as text
    onErrorChange?: (error: string | undefined) => void;
    'aria-describedby'?: string;
}

// Reads YYYY-MM-DD, allowing single-digit month and day, and rejects dates
// that do not exist such as 2027-02-30
function parseDate(text: string) {
    const match = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text.trim());
    const [, yearText, monthText, dayText] = match ?? [];
    if (!yearText || !monthText || !dayText) {
        return undefined;
    }
    const month = Number(monthText);
    const day = Number(dayText);
    const date = new Date(Date.UTC(Number(yearText), month - 1, day));
    if (date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
        return undefined;
    }
    return `${yearText}-${monthText.padStart(2, '0')}-${dayText.padStart(2, '0')}`;
}

// A date field that takes a typed YYYY-MM-DD date or a pick from the app's
// monthly calendar
function DateInput<const NAME>(props: Props<NAME>) {
    const {
        name,
        value,
        onChange,
        minDate,
        maxDate,
        placeholder = 'YYYY-MM-DD',
        inputClassName,
        onErrorChange,
        'aria-describedby': ariaDescribedBy,
        disabled,
        readOnly,
        error,
        actions,
        ...otherProps
    } = props;

    const inputId = useId();
    const popupId = useId();
    const inputSectionRef = useRef<HTMLDivElement>(null);
    const [open, setOpen] = useState(false);

    // What the user typed, kept even while it is not a valid date yet
    const [draft, setDraft] = useState(value ?? '');
    const [syncedValue, setSyncedValue] = useState(value);
    const [draftError, setDraftError] = useState<string | undefined>();

    // A value set from outside, such as a calendar pick or a reset, replaces the text
    if (value !== syncedValue) {
        setSyncedValue(value);
        setDraft(value ?? '');
        setDraftError(undefined);
    }

    useEffect(() => {
        onErrorChange?.(draftError);
    }, [draftError, onErrorChange]);

    const getRangeError = useCallback((date: string) => {
        if ((minDate && date < minDate) || (maxDate && date > maxDate)) {
            if (minDate && maxDate) {
                return `Pick a date from ${formatDate(minDate)} to ${formatDate(maxDate)}.`;
            }
            return minDate
                ? `Pick a date on or after ${formatDate(minDate)}.`
                : `Pick a date on or before ${formatDate(maxDate as string)}.`;
        }
        return undefined;
    }, [minDate, maxDate]);

    const handleTextChange = useCallback((text: string | undefined) => {
        setDraft(text ?? '');
        setDraftError(undefined);
        const date = text ? parseDate(text) : undefined;
        const newValue = date && !getRangeError(date) ? date : undefined;
        setSyncedValue(newValue);
        onChange(newValue, name);
    }, [onChange, name, getRangeError]);

    // Errors wait until the user leaves the field, so a half-typed date is not flagged
    const handleBlur = useCallback(() => {
        if (!draft.trim()) {
            return;
        }
        const date = parseDate(draft);
        if (!date) {
            setDraftError('Enter a date as YYYY-MM-DD.');
            return;
        }
        setDraftError(getRangeError(date));
        if (date === value) {
            // Shows the padded form, e.g. 2027-01-05 for 2027-1-5
            setDraft(date);
        }
    }, [draft, value, getRangeError]);

    const handleKeyDown = useCallback((event: React.KeyboardEvent<HTMLInputElement>) => {
        if (event.altKey && event.key === 'ArrowDown') {
            event.preventDefault();
            setOpen(true);
        }
    }, []);

    const handleCalendarClick = useCallback(() => {
        setOpen(true);
    }, []);

    const handleDateClick = useCallback((date: string) => {
        onChange(date, name);
        setOpen(false);
    }, [onChange, name]);

    const editable = !disabled && !readOnly;

    return (
        <>
            <InputContainer
                // eslint-disable-next-line react/jsx-props-no-spreading
                {...otherProps}
                htmlFor={inputId}
                inputSectionRef={inputSectionRef}
                disabled={disabled}
                readOnly={readOnly}
                error={onErrorChange ? undefined : (draftError ?? error)}
                errored={!!draftError || isDefined(error)}
                actions={(
                    <>
                        {actions}
                        <Button
                            name={undefined}
                            variant="transparent"
                            title="Choose from calendar"
                            onClick={handleCalendarClick}
                            disabled={!editable}
                            aria-haspopup="dialog"
                            aria-expanded={open}
                            aria-controls={popupId}
                        >
                            <RiCalendarLine />
                        </Button>
                    </>
                )}
                input={(
                    <RawInput
                        id={inputId}
                        className={_cs(styles.input, inputClassName)}
                        name={name}
                        value={draft}
                        onChange={handleTextChange}
                        onBlur={handleBlur}
                        onKeyDown={handleKeyDown}
                        placeholder={placeholder}
                        disabled={disabled}
                        readOnly={readOnly}
                        inputMode="numeric"
                        autoComplete="off"
                        aria-describedby={ariaDescribedBy}
                        aria-invalid={!!draftError || isDefined(error)}
                    />
                )}
            />
            {/* NOTE: Kept outside InputContainer's <label> so clicks in the calendar
                do not activate the label, as in SelectInputContainer */}
            <Popup
                id={popupId}
                role="dialog"
                aria-label="Choose a date"
                parentRef={inputSectionRef}
                className={styles.popup}
                open={open}
                setOpen={setOpen}
            >
                {open && (
                    <MonthlyCalendar
                        selectedDate={value}
                        onDateClick={handleDateClick}
                        minDate={minDate}
                        maxDate={maxDate}
                    />
                )}
            </Popup>
        </>
    );
}

export default DateInput;
