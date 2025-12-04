'use client';

import {
    createContext,
    useContext,
    useState,
    useEffect,
    ReactNode,
} from 'react';
import { User, Session, AuthError } from '@supabase/supabase-js';
import { supabase, isSupabaseConfigured } from '../lib/supabase';

interface AuthContextType {
    user: User | null;
    session: Session | null;
    loading: boolean;
    signInWithGoogle: () => Promise<void>;
    signOut: () => Promise<void>;
    isAuthenticated: boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
    const [user, setUser] = useState<User | null>(null);
    const [session, setSession] = useState<Session | null>(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        // Only initialize auth if Supabase is configured
        if (!isSupabaseConfigured()) {
            console.warn(
                'Supabase not configured. Authentication features will not work.',
            );
            setLoading(false);
            return;
        }

        let mounted = true;
        let isInitialLoad = true;
        let sessionChecked = false;

        // Get initial session and refresh user data
        supabase.auth
            .getSession()
            .then(async ({ data: { session } }) => {
                if (!mounted) return;
                sessionChecked = true;

                // Only update if session actually changed to prevent unnecessary re-renders
                setSession((prevSession) => {
                    if (prevSession?.access_token === session?.access_token) {
                        return prevSession;
                    }
                    return session;
                });
                setUser((prevUser) => {
                    if (prevUser?.id === session?.user?.id) {
                        return prevUser;
                    }
                    return session?.user ?? null;
                });

                // Refresh user data to ensure we have the latest metadata (including avatar)
                if (session?.user) {
                    try {
                        const {
                            data: { user: refreshedUser },
                        } = await supabase.auth.getUser();
                        if (refreshedUser && mounted) {
                            setUser((prevUser) => {
                                // Only update if user data actually changed
                                if (
                                    prevUser?.id === refreshedUser.id &&
                                    prevUser?.updated_at ===
                                        refreshedUser.updated_at
                                ) {
                                    return prevUser;
                                }
                                return refreshedUser;
                            });
                        }
                    } catch (error) {
                        console.error('Error refreshing user data:', error);
                    }
                }

                if (mounted) {
                    setLoading(false);
                    isInitialLoad = false;
                }
            })
            .catch((error) => {
                console.error('Error getting session:', error);
                if (mounted) {
                    setLoading(false);
                    isInitialLoad = false;
                    sessionChecked = true;
                }
            });

        // Listen for auth changes (this handles OAuth callbacks automatically)
        const {
            data: { subscription },
        } = supabase.auth.onAuthStateChange(async (event, session) => {
            if (!mounted) return;

            // Skip initial session event if we already handled it in getSession
            // This prevents duplicate state updates
            if (
                isInitialLoad &&
                (event === 'INITIAL_SESSION' || event === 'SIGNED_IN')
            ) {
                // Only skip if we've already checked the session
                if (sessionChecked) {
                    return;
                }
            }

            // Only update state if session actually changed
            setSession((prevSession) => {
                if (prevSession?.access_token === session?.access_token) {
                    return prevSession;
                }
                return session;
            });
            setUser((prevUser) => {
                if (prevUser?.id === session?.user?.id) {
                    return prevUser;
                }
                return session?.user ?? null;
            });

            // Refresh user data to ensure we have the latest metadata (including avatar)
            if (session?.user) {
                try {
                    const {
                        data: { user: refreshedUser },
                    } = await supabase.auth.getUser();
                    if (refreshedUser && mounted) {
                        setUser((prevUser) => {
                            // Only update if user data actually changed
                            if (
                                prevUser?.id === refreshedUser.id &&
                                prevUser?.updated_at ===
                                    refreshedUser.updated_at
                            ) {
                                return prevUser;
                            }
                            return refreshedUser;
                        });
                    }
                } catch (error) {
                    console.error('Error refreshing user data:', error);
                }
            }

            if (mounted) {
                setLoading(false);
                isInitialLoad = false;
            }
        });

        return () => {
            mounted = false;
            subscription.unsubscribe();
        };
    }, []);

    const signInWithGoogle = async () => {
        if (!isSupabaseConfigured()) {
            const error = new Error(
                'Supabase is not configured. Please set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY in your environment variables.',
            );
            console.error(error);
            setLoading(false);
            throw error;
        }

        try {
            setLoading(true);
            // Explicitly set redirectTo to current origin
            // This tells Supabase where to redirect after OAuth
            // Supabase will validate this against the Redirect URLs list in dashboard
            const redirectUrl = window.location.origin;

            console.log(
                '[Auth] Initiating Google OAuth with redirectTo:',
                redirectUrl,
            );

            const { error } = await supabase.auth.signInWithOAuth({
                provider: 'google',
                options: {
                    redirectTo: redirectUrl,
                },
            });

            if (error) throw error;
            // Note: User will be redirected to Google, then back to the app
            // The session will be automatically handled by Supabase
        } catch (error) {
            console.error('Error signing in with Google:', error);
            setLoading(false);
            throw error;
        }
    };

    const signOut = async () => {
        try {
            setLoading(true);
            const { error } = await supabase.auth.signOut();
            if (error) throw error;
        } catch (error) {
            console.error('Error signing out:', error);
            setLoading(false);
            throw error;
        }
    };

    return (
        <AuthContext.Provider
            value={{
                user,
                session,
                loading,
                signInWithGoogle,
                signOut,
                isAuthenticated: !!user,
            }}
        >
            {children}
        </AuthContext.Provider>
    );
}

export function useAuth() {
    const context = useContext(AuthContext);
    if (context === undefined) {
        throw new Error('useAuth must be used within an AuthProvider');
    }
    return context;
}
