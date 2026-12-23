import {
    _cs,
    isDefined,
} from '@togglecorp/fujs';

import InputHint from '#components/InputHint';
import InputLabel from '#components/InputLabel';
import useBasicLayout from '#hooks/useBasicLayout';
import { type SpacingType } from '#utils/types';

import styles from './styles.module.css';

export interface Props {
    actions?: React.ReactNode;
    actionsContainerClassName?: string;
    hintContainerClassName?: string;
    iconsContainerClassName?: string;
    disabled?: boolean;
    error?: React.ReactNode;
    // Shows the error look without text, for a field whose error is shown elsewhere
    errored?: boolean;
    hint?: React.ReactNode;
    icons?: React.ReactNode;
    input: React.ReactNode;
    inputSectionClassName?: string;
    label?: React.ReactNode;
    labelClassName?: string;
    readOnly?: boolean;
    required?: boolean;
    variant?: 'form' | 'general';
    withAsterisk?: boolean;
    className?: string;
    containerRef?: React.RefObject<HTMLLabelElement | null>;
    inputSectionRef?: React.RefObject<HTMLDivElement | null>;
    spacing?: SpacingType;
    htmlFor: string;
}

function InputContainer(props: Props) {
    const {
        containerRef,
        inputSectionRef,
        actions,
        className,
        disabled,
        error,
        errored,
        hint,
        icons,
        input,
        inputSectionClassName,
        label,
        labelClassName,
        readOnly,
        required,
        variant = 'form',
        withAsterisk,
        actionsContainerClassName,
        hintContainerClassName,
        iconsContainerClassName,
        spacing = 'sm',
        htmlFor,
    } = props;

    const isRequired = withAsterisk ?? required;
    const {
        content: inputSectionContent,
        containerClassName: inputSectionContainerClassName,
    } = useBasicLayout({
        className: _cs(styles.inputSection, inputSectionClassName),
        icons,
        iconsContainerClassName: _cs(iconsContainerClassName, styles.iconsContainer),
        actions,
        actionsContainerClassName,
        children: input,
        childrenContainerClassName: styles.input,
        spacing,
        withoutWrap: true,
        variant: 'xs',
    });

    return (
        <label
            htmlFor={htmlFor}
            ref={containerRef}
            className={_cs(
                styles.inputContainer,
                readOnly && styles.readOnly,
                variant === 'form' && styles.form,
                variant === 'general' && styles.general,
                disabled && styles.disabled,
                (errored || isDefined(error)) && styles.errored,
                className,
            )}
        >
            <InputLabel
                className={labelClassName}
                disabled={disabled}
                required={isRequired}
            >
                {label}
            </InputLabel>
            <div
                ref={inputSectionRef}
                className={inputSectionContainerClassName}
            >
                {inputSectionContent}
            </div>
            {hint && (
                <InputHint className={hintContainerClassName}>
                    {hint}
                </InputHint>
            )}
            {isDefined(error) && (
                <InputHint error>
                    {error}
                </InputHint>
            )}
        </label>
    );
}

export default InputContainer;
