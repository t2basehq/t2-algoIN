'use client';

import { useState, useEffect, useRef } from 'react';

export type ChangeType = 'good' | 'bad' | null;

interface UseValueChangeFlashOptions {
    /**
     * Function to determine if a change is good or bad
     * Returns true for good change, false for bad change
     */
    isGoodChange?: (oldValue: any, newValue: any) => boolean;
    /**
     * Duration in milliseconds to show the flash (default: 2000ms)
     */
    flashDuration?: number;
}

/**
 * Hook to track value changes and provide flash state
 * Returns the current flash state: 'good', 'bad', or null
 */
export function useValueChangeFlash<T>(
    currentValue: T,
    options: UseValueChangeFlashOptions = {}
): ChangeType {
    const { isGoodChange, flashDuration = 2000 } = options;
    const [flashState, setFlashState] = useState<ChangeType>(null);
    const prevValueRef = useRef<T | null>(null);
    const timeoutRef = useRef<NodeJS.Timeout | null>(null);

    useEffect(() => {
        // Skip on initial render
        if (prevValueRef.current === null) {
            prevValueRef.current = currentValue;
            return;
        }

        // Check if value has changed
        if (prevValueRef.current !== currentValue) {
            // Clear any existing timeout
            if (timeoutRef.current) {
                clearTimeout(timeoutRef.current);
            }

            // Determine if change is good or bad
            let isGood = false;
            if (isGoodChange) {
                isGood = isGoodChange(prevValueRef.current, currentValue);
            } else {
                // Default: numeric increase is good, decrease is bad
                // For strings/other types, any change is neutral (no flash)
                if (
                    typeof prevValueRef.current === 'number' &&
                    typeof currentValue === 'number'
                ) {
                    isGood = currentValue > prevValueRef.current;
                }
            }

            // Set flash state
            setFlashState(isGood ? 'good' : 'bad');

            // Clear flash after duration
            timeoutRef.current = setTimeout(() => {
                setFlashState(null);
            }, flashDuration);

            // Update previous value
            prevValueRef.current = currentValue;
        }

        return () => {
            if (timeoutRef.current) {
                clearTimeout(timeoutRef.current);
            }
        };
    }, [currentValue, isGoodChange, flashDuration]);

    return flashState;
}

