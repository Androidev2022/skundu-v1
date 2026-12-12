import React, {
    createContext,
    useCallback,
    useContext,
    useEffect,
    useMemo,
    useState,
} from 'react';

import * as SecureStore from 'expo-secure-store';

import {
    can as canDo,
    canAny as canAnyOf,
    getPrimaryRole,
    homeRouteFor,
} from './roles';

const TOKEN_KEY = 'auth_token';
const USER_KEY = 'auth_user';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
    const [user, setUser] = useState(null);
    const [token, setToken] = useState(null);
    const [isLoading, setIsLoading] = useState(true);

    // Restore the session on app start.
    useEffect(() => {
        (async () => {
            try {
                const storedToken = await SecureStore.getItemAsync(TOKEN_KEY);

                if (storedToken) {
                    const raw = await SecureStore.getItemAsync(USER_KEY);
                    setToken(storedToken);
                    setUser(raw ? JSON.parse(raw) : null);
                }
            } catch (_) {
                // Fall through to the logged-out state.
            } finally {
                setIsLoading(false);
            }
        })();
    }, []);

    const signIn = useCallback(async (nextToken, nextUser) => {
        await SecureStore.setItemAsync(TOKEN_KEY, nextToken);
        await SecureStore.setItemAsync(USER_KEY, JSON.stringify(nextUser ?? null));

        setToken(nextToken);
        setUser(nextUser ?? null);
    }, []);

    const signOut = useCallback(async () => {
        await SecureStore.deleteItemAsync(TOKEN_KEY);
        await SecureStore.deleteItemAsync(USER_KEY);

        setToken(null);
        setUser(null);
    }, []);

    const value = useMemo(
        () => ({
            user,
            token,
            isLoading,
            role: getPrimaryRole(user),
            homeRoute: homeRouteFor(user),
            can: (permission) => canDo(user, permission),
            canAny: (permissions) => canAnyOf(user, permissions),
            signIn,
            signOut,
        }),
        [user, token, isLoading, signIn, signOut]
    );

    return (
        <AuthContext.Provider value={value}>
            {children}
        </AuthContext.Provider>
    );
}

export function useAuth() {
    const context = useContext(AuthContext);

    if (!context) {
        throw new Error('useAuth must be used inside <AuthProvider>.');
    }

    return context;
}
