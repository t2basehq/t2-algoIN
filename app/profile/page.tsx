'use client';

import { useState, useEffect } from 'react';
import { useMarketData } from '../hooks/useMarketData';
import { useKillSwitch } from '../contexts/KillSwitchContext';
import { useAuth } from '../contexts/AuthContext';
import { useDhanCredentials } from '../hooks/useDhanCredentials';
import Header from '../components/Header';
import PageLayout from '../components/PageLayout';
import DhanAPIKeys from '../components/DhanAPIKeys';
import ConfirmationDialog from '../components/ConfirmationDialog';
import ProtectedRoute from '../components/ProtectedRoute';

function ProfilePageContent() {
    const { connectionStatus } = useMarketData();

    const {
        isKilled,
        showKillConfirm,
        showRestartConfirm,
        closeKillConfirm,
        closeRestartConfirm,
        kill,
        restart,
    } = useKillSwitch();

    const { user } = useAuth();
    const {
        credentials,
        isLoading: credentialsLoading,
        error: credentialsError,
        updateCredentials,
    } = useDhanCredentials();

    // Form state
    const [dhanAccessToken, setDhanAccessToken] = useState('');
    const [dhanClientId, setDhanClientId] = useState('');
    const [isSaving, setIsSaving] = useState(false);
    const [saveError, setSaveError] = useState<string | null>(null);
    const [saveSuccess, setSaveSuccess] = useState(false);
    const [hasClientId, setHasClientId] = useState(false); // Track if client ID already exists

    const handleKillConfirm = async () => {
        try {
            await kill();
        } catch (error) {
            alert('Failed to kill connections. Please try again.');
        }
    };

    const handleRestartConfirm = async () => {
        try {
            await restart();
        } catch (error) {
            alert('Failed to restart connections. Please try again.');
        }
    };

    // Load existing credentials into form when they're fetched
    useEffect(() => {
        if (credentials) {
            setDhanAccessToken(credentials.dhan_access_token || '');
            const existingClientId = credentials.dhan_client_id || '';
            setDhanClientId(existingClientId);
            // If client ID exists, mark it as saved (read-only)
            setHasClientId(!!existingClientId);
        }
    }, [credentials]);

    const handleSave = async (e: React.FormEvent) => {
        e.preventDefault();
        setIsSaving(true);
        setSaveError(null);
        setSaveSuccess(false);

        try {
            // Only include client_id if it doesn't exist yet (first time save)
            const updateData: {
                dhan_access_token?: string;
                dhan_client_id?: string;
            } = {
                dhan_access_token: dhanAccessToken.trim() || undefined,
            };

            // Only send client_id if it's the first time (not already saved)
            if (!hasClientId && dhanClientId.trim()) {
                updateData.dhan_client_id = dhanClientId.trim();
            }

            const success = await updateCredentials(updateData);

            if (success) {
                setSaveSuccess(true);
                // Mark client ID as saved if it was included
                if (!hasClientId && dhanClientId.trim()) {
                    setHasClientId(true);
                }
                // Clear success message after 3 seconds
                setTimeout(() => setSaveSuccess(false), 3000);
            } else {
                setSaveError('Failed to save credentials. Please try again.');
            }
        } catch (error: any) {
            setSaveError(error.message || 'Failed to save credentials');
        } finally {
            setIsSaving(false);
        }
    };

    const handleReset = () => {
        setDhanAccessToken(credentials?.dhan_access_token || '');
        setDhanClientId(credentials?.dhan_client_id || '');
        setSaveError(null);
        setSaveSuccess(false);
    };

    return (
        <>
            <Header connectionStatus={connectionStatus} />
            <PageLayout>
                <div
                    className={`container ${isKilled ? 'killswitch-active' : ''}`}
                    data-killswitch-state={isKilled ? 'killed' : 'active'}
                >
                    <main>
                        <div className="profile-content">
                            <div className="profile-header">
                                <h1>Profile Settings</h1>
                                <p className="profile-subtitle">
                                    Manage your DhanHQ API credentials
                                </p>
                            </div>

                            {/* User Info Card */}
                            <div className="profile-card">
                                <div className="profile-card-header">
                                    <h2>Account Information</h2>
                                </div>
                                <div className="profile-card-content">
                                    <div className="profile-info-item">
                                        <label>Email</label>
                                        <div className="profile-info-value">
                                            {user?.email ||
                                                user?.user_metadata?.email ||
                                                user?.identities?.[0]
                                                    ?.identity_data?.email ||
                                                'Not available'}
                                        </div>
                                    </div>
                                    <div className="profile-info-item">
                                        <label>Name</label>
                                        <div className="profile-info-value">
                                            {user?.user_metadata?.full_name ||
                                                user?.user_metadata?.name ||
                                                user?.email?.split('@')[0] ||
                                                'User'}
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {/* DhanHQ API Keys Section */}
                            <DhanAPIKeys />

                            {/* DhanHQ Credentials Card */}
                            <div className="profile-card">
                                <div className="profile-card-header">
                                    <h2>DhanHQ API Credentials</h2>
                                    <p className="profile-card-description">
                                        Enter your DhanHQ access token and
                                        client ID. These will be securely
                                        encrypted and stored in your profile.
                                    </p>
                                </div>
                                <div className="profile-card-content">
                                    {credentialsLoading ? (
                                        <div className="profile-loading">
                                            <div className="spinner"></div>
                                            <p>Loading credentials...</p>
                                        </div>
                                    ) : (
                                        <form
                                            onSubmit={handleSave}
                                            className="credentials-form"
                                        >
                                            {credentialsError && (
                                                <div className="form-error">
                                                    <svg
                                                        width="20"
                                                        height="20"
                                                        viewBox="0 0 24 24"
                                                        fill="none"
                                                        stroke="currentColor"
                                                        strokeWidth="2"
                                                    >
                                                        <circle
                                                            cx="12"
                                                            cy="12"
                                                            r="10"
                                                        ></circle>
                                                        <line
                                                            x1="12"
                                                            y1="8"
                                                            x2="12"
                                                            y2="12"
                                                        ></line>
                                                        <line
                                                            x1="12"
                                                            y1="16"
                                                            x2="12.01"
                                                            y2="16"
                                                        ></line>
                                                    </svg>
                                                    <span>
                                                        {credentialsError}
                                                    </span>
                                                </div>
                                            )}

                                            {saveError && (
                                                <div className="form-error">
                                                    <svg
                                                        width="20"
                                                        height="20"
                                                        viewBox="0 0 24 24"
                                                        fill="none"
                                                        stroke="currentColor"
                                                        strokeWidth="2"
                                                    >
                                                        <circle
                                                            cx="12"
                                                            cy="12"
                                                            r="10"
                                                        ></circle>
                                                        <line
                                                            x1="12"
                                                            y1="8"
                                                            x2="12"
                                                            y2="12"
                                                        ></line>
                                                        <line
                                                            x1="12"
                                                            y1="16"
                                                            x2="12.01"
                                                            y2="16"
                                                        ></line>
                                                    </svg>
                                                    <span>{saveError}</span>
                                                </div>
                                            )}

                                            {saveSuccess && (
                                                <div className="form-success">
                                                    <svg
                                                        width="20"
                                                        height="20"
                                                        viewBox="0 0 24 24"
                                                        fill="none"
                                                        stroke="currentColor"
                                                        strokeWidth="2"
                                                    >
                                                        <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path>
                                                        <polyline points="22 4 12 14.01 9 11.01"></polyline>
                                                    </svg>
                                                    <span>
                                                        Credentials saved
                                                        successfully!
                                                    </span>
                                                </div>
                                            )}

                                            <div className="form-group">
                                                <label htmlFor="dhan-access-token">
                                                    DhanHQ Access Token
                                                    <span className="form-required">
                                                        *
                                                    </span>
                                                </label>
                                                <input
                                                    type="password"
                                                    id="dhan-access-token"
                                                    value={dhanAccessToken}
                                                    onChange={(e) =>
                                                        setDhanAccessToken(
                                                            e.target.value,
                                                        )
                                                    }
                                                    placeholder="Enter your DhanHQ access token"
                                                    className="form-input"
                                                    required
                                                    disabled={isSaving}
                                                />
                                                <p className="form-help">
                                                    Get your access token from{' '}
                                                    <a
                                                        href="https://dhan.co"
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                        className="form-link"
                                                    >
                                                        DhanHQ Dashboard
                                                    </a>
                                                </p>
                                            </div>

                                            <div className="form-group">
                                                <label htmlFor="dhan-client-id">
                                                    DhanHQ Client ID
                                                    {!hasClientId && (
                                                        <span className="form-required">
                                                            *
                                                        </span>
                                                    )}
                                                    {hasClientId && (
                                                        <span className="form-badge">
                                                            Saved
                                                        </span>
                                                    )}
                                                </label>
                                                <input
                                                    type="text"
                                                    id="dhan-client-id"
                                                    value={dhanClientId}
                                                    onChange={(e) =>
                                                        !hasClientId &&
                                                        setDhanClientId(
                                                            e.target.value,
                                                        )
                                                    }
                                                    placeholder={
                                                        hasClientId
                                                            ? 'Client ID (saved)'
                                                            : 'Enter your DhanHQ client ID'
                                                    }
                                                    className={`form-input ${hasClientId ? 'form-input-readonly' : ''}`}
                                                    required={!hasClientId}
                                                    disabled={
                                                        isSaving || hasClientId
                                                    }
                                                    readOnly={hasClientId}
                                                />
                                                <p className="form-help">
                                                    {hasClientId
                                                        ? 'Client ID is saved and cannot be changed. Only the access token can be updated.'
                                                        : 'Your DhanHQ client ID (usually a numeric value). This will be saved permanently.'}
                                                </p>
                                            </div>

                                            <div className="form-actions">
                                                <button
                                                    type="button"
                                                    onClick={handleReset}
                                                    className="form-button form-button-secondary"
                                                    disabled={isSaving}
                                                >
                                                    Reset
                                                </button>
                                                <button
                                                    type="submit"
                                                    className="form-button form-button-primary"
                                                    disabled={
                                                        isSaving ||
                                                        !dhanAccessToken.trim() ||
                                                        (!hasClientId &&
                                                            !dhanClientId.trim())
                                                    }
                                                >
                                                    {isSaving ? (
                                                        <>
                                                            <div className="button-spinner"></div>
                                                            <span>
                                                                Saving...
                                                            </span>
                                                        </>
                                                    ) : (
                                                        <span>
                                                            Save Credentials
                                                        </span>
                                                    )}
                                                </button>
                                            </div>
                                        </form>
                                    )}
                                </div>
                            </div>
                        </div>
                    </main>
                </div>
            </PageLayout>

            <ConfirmationDialog
                isOpen={showKillConfirm}
                title="Kill All Connections"
                message="Are you sure you want to kill all API and WebSocket connections? This will stop all data feeds and connections."
                confirmText="Kill All"
                cancelText="Cancel"
                type="danger"
                onConfirm={handleKillConfirm}
                onCancel={closeKillConfirm}
            />

            <ConfirmationDialog
                isOpen={showRestartConfirm}
                title="Restart All Connections"
                message="Are you sure you want to restart all API and WebSocket connections? This will reconnect all data feeds."
                confirmText="Restart All"
                cancelText="Cancel"
                type="info"
                onConfirm={handleRestartConfirm}
                onCancel={closeRestartConfirm}
            />
        </>
    );
}

export default function ProfilePage() {
    return (
        <ProtectedRoute>
            <ProfilePageContent />
        </ProtectedRoute>
    );
}
