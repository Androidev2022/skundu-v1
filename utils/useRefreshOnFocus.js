import { useCallback, useRef } from 'react';
import { useFocusEffect } from '@react-navigation/native';

/**
 * Re-runs `refresh` every time the screen comes back into focus, e.g. after
 * creating or editing something on another screen and pressing back.
 *
 * The first focus is skipped because screens already load their data on mount.
 * `refresh` can be an inline arrow; the latest one is always used.
 */
export default function useRefreshOnFocus(refresh) {
    const refreshRef = useRef(refresh);
    refreshRef.current = refresh;

    const isFirstFocus = useRef(true);

    useFocusEffect(
        useCallback(() => {
            if (isFirstFocus.current) {
                isFirstFocus.current = false;
                return;
            }
            refreshRef.current?.();
        }, [])
    );
}
