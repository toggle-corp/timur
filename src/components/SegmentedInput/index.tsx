import {
    useCallback,
    useId,
} from 'react';
import { _cs } from '@togglecorp/fujs';

import styles from './styles.module.css';

export interface SegmentOption<KEY extends string> {
    key: KEY;
    label: string;
    title?: string;
}

interface Props<KEY extends string, NAME> {
    className?: string;
    name: NAME;
    options: SegmentOption<KEY>[];
    value: KEY;
    onChange: (value: KEY, name: NAME) => void;
    // Options that grant something get the accent when selected, e.g. "Read" but not "None"
    isAccented?: (key: KEY) => boolean;
    'aria-label'?: string;
    'aria-labelledby'?: string;
    'aria-describedby'?: string;
}

// A row of native radio buttons styled as one control, so arrow keys move between options
function SegmentedInput<const KEY extends string, const NAME>(props: Props<KEY, NAME>) {
    const {
        className,
        name,
        options,
        value,
        onChange,
        isAccented,
        'aria-label': ariaLabel,
        'aria-labelledby': ariaLabelledBy,
        'aria-describedby': ariaDescribedBy,
    } = props;

    const groupName = useId();

    const handleChange = useCallback((event: React.ChangeEvent<HTMLInputElement>) => {
        // NOTE: value is always one of the option keys
        onChange(event.currentTarget.value as KEY, name);
    }, [onChange, name]);

    return (
        <div
            className={_cs(styles.segmentedInput, className)}
            role="radiogroup"
            aria-label={ariaLabel}
            aria-labelledby={ariaLabelledBy}
            aria-describedby={ariaDescribedBy}
        >
            {options.map((option) => (
                <label
                    key={option.key}
                    htmlFor={`${groupName}-${option.key}`}
                    className={_cs(
                        styles.segment,
                        option.key === value && styles.selected,
                        option.key === value && isAccented?.(option.key) && styles.accented,
                    )}
                    title={option.title}
                >
                    <input
                        id={`${groupName}-${option.key}`}
                        className={styles.radio}
                        type="radio"
                        name={groupName}
                        value={option.key}
                        checked={option.key === value}
                        onChange={handleChange}
                    />
                    {/* NOTE: data-label reserves the bold width, so selecting
                        an option does not resize the control */}
                    <span
                        className={styles.label}
                        data-label={option.label}
                    >
                        {option.label}
                    </span>
                </label>
            ))}
        </div>
    );
}

export default SegmentedInput;
