'use client';

import { useState, useEffect } from 'react';
import { useDhanProfile } from '../hooks/useDhanProfile';
import { useDhanCredentials } from '../hooks/useDhanCredentials';
import { useAuth } from '../contexts/AuthContext';
import TelegramConnectionModal from './TelegramConnectionModal';
import ActiveStrategies from './ActiveStrategies';
import CustomLoader from './CustomLoader';
import { apiFetch } from '../lib/apiClient';


export default function DhanAPIDashboard() {
    const { profileData, isLoading, error, refreshProfile } = useDhanProfile();
    const {
        credentials,
        isLoading: credentialsLoading,
        updateCredentials,
    } = useDhanCredentials();
    const { session } = useAuth();

    const [copiedToken, setCopiedToken] = useState(false);
    const [showUpdateForm, setShowUpdateForm] = useState(false);
    const [showTelegramModal, setShowTelegramModal] = useState(false);
    const [telegramChatId, setTelegramChatId] = useState<string | null>(null);
    const [isLoadingTelegram, setIsLoadingTelegram] = useState(false);

    // Debug logging
    useEffect(() => {
        console.log('[DhanAPIDashboard] Credentials state:', {
            hasCredentials: !!credentials,
            hasToken: !!credentials?.dhan_access_token,
            tokenLength: credentials?.dhan_access_token?.length || 0,
            clientId: credentials?.dhan_client_id,
            isLoading: credentialsLoading,
        });
    }, [credentials, credentialsLoading]);

    // Form state for updating token
    const [isUpdating, setIsUpdating] = useState(false);
    const [newAccessToken, setNewAccessToken] = useState('');

    // Check if token is expired and auto-open form if expired
    useEffect(() => {
        if (!profileData?.tokenValidity || !credentials?.dhan_access_token) {
            return;
        }

        try {
            // Parse the date format "06/12/2025 13:09" (DD/MM/YYYY HH:mm)
            const [datePart, timePart] = profileData.tokenValidity.split(' ');
            if (!datePart || !timePart) {
                return;
            }

            const [day, month, year] = datePart.split('/');
            const [hours, minutes] = timePart.split(':');

            const expiryDate = new Date(
                parseInt(year, 10),
                parseInt(month, 10) - 1,
                parseInt(day, 10),
                parseInt(hours, 10),
                parseInt(minutes, 10),
                0,
                0,
            );

            if (isNaN(expiryDate.getTime())) {
                return;
            }

            const now = new Date();
            const diffMs = expiryDate.getTime() - now.getTime();
            const isExpired = diffMs <= 0;

            if (isExpired) {
                setShowUpdateForm(true);
            }
        } catch (error) {
            console.error('Error checking token expiry:', error);
        }
    }, [profileData?.tokenValidity, credentials?.dhan_access_token]);

    // Check for expired token from API response and send notification
    // Note: Backend also sends notification automatically, but we check here for frontend awareness
    useEffect(() => {
        if (!profileData?.timeToExpiry) {
            return;
        }

        // Check if timeToExpiry is "Expired"
        if (profileData.timeToExpiry === 'Expired') {
            // Note: Telegram notification "TOKEN EXPIRED" is sent automatically by backend
            // when the dhan-profile API returns timeToExpiry: "Expired"
            // This useEffect is for frontend awareness/logging if needed
            console.log('[DhanAPIDashboard] Token expired detected from API response');
        }
    }, [profileData?.timeToExpiry]);

    const handleCopyToken = async (token: string) => {
        try {
            await navigator.clipboard.writeText(token);
            setCopiedToken(true);
            setTimeout(() => setCopiedToken(false), 2000);
        } catch (err) {
            console.error('Failed to copy token:', err);
        }
    };

    const handleRevoke = async () => {
        if (confirm('Are you sure you want to revoke this access token?')) {
            // TODO: Implement revoke functionality
            console.log('Revoke token');
        }
    };

    const handleUpdateToken = async (e: React.FormEvent) => {
        e.preventDefault();
        setIsUpdating(true);

        try {
            if (!newAccessToken.trim()) {
                alert('Please enter an access token');
                setIsUpdating(false);
                return;
            }

            const updateData: {
                dhan_access_token?: string;
            } = {
                dhan_access_token: newAccessToken.trim(),
            };

            const success = await updateCredentials(updateData);
            if (success) {
                // Show success message
                alert('Access token updated successfully!');

                // Note: Telegram notification "TOKEN UPDATED" is sent automatically by backend
                // when the token is updated via the API

                // Clear form state
                setShowUpdateForm(false);
                setNewAccessToken('');

                // Reload the page to fetch latest data
                window.location.reload();
            }
        } catch (error) {
            console.error('Error updating token:', error);
            alert('Failed to update access token. Please try again.');
        } finally {
            setIsUpdating(false);
        }
    };

    const truncateToken = (token: string | undefined) => {
        if (!token) return '--';
        if (token.length <= 40) return token;
        return `${token.substring(0, 30)}...`;
    };

    // Parse tokenValidity date string to Date object
    // Format: "06/12/2025 13:09" (DD/MM/YYYY HH:mm)
    // 06 = day, 12 = month, 2025 = year
    const parseTokenValidityDate = (
        tokenValidity: string | undefined,
    ): Date | null => {
        if (!tokenValidity) {
            console.log('[parseTokenValidityDate] No tokenValidity provided');
            return null;
        }

        try {
            console.log(
                '[parseTokenValidityDate] Input tokenValidity:',
                tokenValidity,
            );

            // Parse the date format "06/12/2025 13:09" (DD/MM/YYYY HH:mm)
            const [datePart, timePart] = tokenValidity.split(' ');
            console.log(
                '[parseTokenValidityDate] datePart:',
                datePart,
                'timePart:',
                timePart,
            );

            if (!datePart || !timePart) {
                console.error(
                    '[parseTokenValidityDate] Invalid format - missing date or time part',
                );
                return null;
            }

            // Format is DD/MM/YYYY, so first part is day, second is month, third is year
            const [day, month, year] = datePart.split('/');
            const [hours, minutes] = timePart.split(':');

            console.log(
                '[parseTokenValidityDate] Parsed values - day:',
                day,
                'month:',
                month,
                'year:',
                year,
                'hours:',
                hours,
                'minutes:',
                minutes,
            );

            // Create date object using local time (month is 0-indexed in JS Date)
            const expiryDate = new Date(
                parseInt(year, 10),
                parseInt(month, 10) - 1, // month is 0-indexed
                parseInt(day, 10),
                parseInt(hours, 10),
                parseInt(minutes, 10),
                0,
                0,
            );

            console.log(
                '[parseTokenValidityDate] Created expiryDate:',
                expiryDate,
            );
            console.log(
                '[parseTokenValidityDate] ExpiryDate toString:',
                expiryDate.toString(),
            );
            console.log(
                '[parseTokenValidityDate] ExpiryDate timestamp:',
                expiryDate.getTime(),
            );

            // Check if date is valid
            if (isNaN(expiryDate.getTime())) {
                console.error('[parseTokenValidityDate] Invalid date created');
                return null;
            }

            return expiryDate;
        } catch (error) {
            console.error(
                '[parseTokenValidityDate] Error parsing tokenValidity:',
                error,
            );
            return null;
        }
    };

    // Calculate time remaining until expiry from tokenValidity
    const calculateTimeToExpiry = (
        tokenValidity: string | undefined,
    ): string => {
        console.log(
            '[calculateTimeToExpiry] Starting calculation with tokenValidity:',
            tokenValidity,
        );

        const expiryDate = parseTokenValidityDate(tokenValidity);

        if (!expiryDate) {
            console.log(
                '[calculateTimeToExpiry] No expiry date, returning N/A',
            );
            return 'N/A';
        }

        const now = new Date();
        console.log('[calculateTimeToExpiry] Current time:', now.toString());
        console.log(
            '[calculateTimeToExpiry] Current time timestamp:',
            now.getTime(),
        );
        console.log(
            '[calculateTimeToExpiry] Expiry time:',
            expiryDate.toString(),
        );
        console.log(
            '[calculateTimeToExpiry] Expiry time timestamp:',
            expiryDate.getTime(),
        );

        const diffMs = expiryDate.getTime() - now.getTime();
        console.log('[calculateTimeToExpiry] Time difference (ms):', diffMs);
        console.log(
            '[calculateTimeToExpiry] Time difference (hours):',
            diffMs / (1000 * 60 * 60),
        );

        // If already expired
        if (diffMs <= 0) {
            console.log('[calculateTimeToExpiry] Token is expired');
            return 'Expired';
        }

        // Calculate time components
        // Total hours (including days converted to hours)
        const totalHours = Math.floor(diffMs / (1000 * 60 * 60));
        // Remaining minutes after hours
        const minutes = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));

        console.log(
            '[calculateTimeToExpiry] Calculated - totalHours:',
            totalHours,
            'minutes:',
            minutes,
        );

        // Format the time remaining - show only hours and minutes
        const result = `${totalHours} Hour${totalHours !== 1 ? 's' : ''}, ${minutes} Minute${minutes !== 1 ? 's' : ''}`;

        console.log('[calculateTimeToExpiry] Final result:', result);
        return result;
    };

    // Calculate status based on tokenValidity date
    // If current time < tokenValidity → Active
    // If current time >= tokenValidity → Expired
    const getTokenStatus = (
        tokenValidity: string | undefined,
    ): 'Active' | 'Expired' => {
        const expiryDate = parseTokenValidityDate(tokenValidity);

        if (!expiryDate) {
            return 'Active'; // Default to active if no validity date
        }

        const now = new Date();

        // Compare dates: if current time is less than tokenValidity, show Active
        if (now < expiryDate) {
            return 'Active';
        } else {
            return 'Expired';
        }
    };

    // Get status from profile data or calculate from tokenValidity
    // Priority: API status field (if Inactive/Expired) > tokenValidity calculation
    const displayStatus = (): 'Active' | 'Inactive' | 'Expired' => {
        // First check if API explicitly returned Inactive or Expired status
        if (profileData?.status) {
            const statusLower = String(profileData.status).toLowerCase();
            if (statusLower === 'inactive') {
                return 'Inactive';
            } else if (statusLower === 'expired') {
                return 'Expired';
            } else if (statusLower === 'active') {
                // If API says active, still check tokenValidity to be sure
                if (profileData?.tokenValidity) {
                    return getTokenStatus(profileData.tokenValidity);
                }
                return 'Active';
            }
        }

        // If no explicit status, calculate from tokenValidity if available
        if (profileData?.tokenValidity) {
            return getTokenStatus(profileData.tokenValidity);
        }

        return 'Active'; // Default to active
    };

    // Check if token is expired
    const isTokenExpired = (): boolean => {
        if (profileData?.tokenValidity) {
            return (
                calculateTimeToExpiry(profileData.tokenValidity) ===
                'Expired' ||
                getTokenStatus(profileData.tokenValidity) === 'Expired'
            );
        }
        return displayStatus() === 'Expired';
    };

    // Fetch Telegram chat ID
    useEffect(() => {
        const fetchTelegramChatId = async () => {
            if (!session?.access_token) return;

            try {
                setIsLoadingTelegram(true);
                const response = await apiFetch('/api/v1/profile', {
                    method: 'GET',
                    headers: {
                        Authorization: `Bearer ${session.access_token}`,
                        'Content-Type': 'application/json',
                    },
                });

                if (response.ok) {
                    const data = await response.json();
                    if (data.success && data.data?.telegram_chat_id) {
                        setTelegramChatId(data.data.telegram_chat_id);
                    }
                }
            } catch (error) {
                console.error('Error fetching Telegram chat ID:', error);
            } finally {
                setIsLoadingTelegram(false);
            }
        };

        fetchTelegramChatId();
    }, [session?.access_token]);

    return (
        <div className="dhan-dashboard">
            {/* Header Section */}
            <div className="dhan-dashboard-header">
                <div className="dhan-header-left">
                    <div className="dhan-logo">
                        <div className="dhan-logo-circle">
                            <span className="dhan-logo-text-inner">T2</span>
                        </div>
                        <span className="dhan-logo-text"> Access Token</span>
                    </div>
                </div>
                <div className="dhan-header-right">
                    <button
                        className="telegram-connect-button"
                        onClick={() => setShowTelegramModal(true)}
                        title={
                            telegramChatId
                                ? 'Update Telegram Chat ID'
                                : 'Connect to Telegram'
                        }
                    >
                        <svg
                            width="18"
                            height="18"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                        >
                            <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"></path>
                        </svg>
                        <span>
                            {telegramChatId
                                ? 'Update Telegram'
                                : 'Connect to Telegram'}
                        </span>
                        {telegramChatId && (
                            <span className="telegram-connected-badge">✓</span>
                        )}
                    </button>
                </div>
            </div>

            {/* Main Content */}
            <div className="dhan-token-content">
                {/* Existing Access Tokens Table */}
                <div className="dhan-tokens-section">
                    <div className="dhan-table-container">
                        {credentialsLoading ? (
                            <div className="dhan-loading">
                                <CustomLoader size="md" color="var(--primary-color)" />
                                <p>Loading credentials...</p>
                            </div>
                        ) : (
                            <table className="dhan-api-table">
                                <thead>
                                    <tr>
                                        <th>Application Name</th>
                                        <th>Access Token</th>
                                        <th>Time to Expiry</th>
                                        <th>Status</th>
                                        <th>Action</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {credentials?.dhan_access_token &&
                                        credentials.dhan_access_token.trim()
                                            .length > 0 ? (
                                        <tr>
                                            <td className="dhan-app-name">
                                                {credentials?.dhan_client_id ||
                                                    'Trading Bot'}
                                            </td>
                                            <td className="dhan-token-cell">
                                                <span className="dhan-token-text">
                                                    {truncateToken(
                                                        credentials?.dhan_access_token,
                                                    )}
                                                </span>
                                                <button
                                                    className="dhan-copy-button"
                                                    onClick={() =>
                                                        handleCopyToken(
                                                            credentials?.dhan_access_token ||
                                                            '',
                                                        )
                                                    }
                                                    title={
                                                        copiedToken
                                                            ? 'Copied!'
                                                            : 'Copy to clipboard'
                                                    }
                                                >
                                                    {copiedToken ? (
                                                        <svg
                                                            width="16"
                                                            height="16"
                                                            viewBox="0 0 24 24"
                                                            fill="none"
                                                            stroke="currentColor"
                                                            strokeWidth="2"
                                                        >
                                                            <polyline points="20 6 9 17 4 12"></polyline>
                                                        </svg>
                                                    ) : (
                                                        <svg
                                                            width="16"
                                                            height="16"
                                                            viewBox="0 0 24 24"
                                                            fill="none"
                                                            stroke="currentColor"
                                                            strokeWidth="2"
                                                        >
                                                            <rect
                                                                x="9"
                                                                y="9"
                                                                width="13"
                                                                height="13"
                                                                rx="2"
                                                                ry="2"
                                                            ></rect>
                                                            <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
                                                        </svg>
                                                    )}
                                                </button>
                                            </td>
                                            <td className="dhan-expiry">
                                                {profileData?.tokenValidity
                                                    ? calculateTimeToExpiry(
                                                        profileData.tokenValidity,
                                                    )
                                                    : profileData?.timeToExpiry ||
                                                    'N/A'}
                                            </td>
                                            <td>
                                                <span
                                                    className={`dhan-status-badge ${displayStatus().toLowerCase()}`}
                                                >
                                                    {displayStatus()}
                                                </span>
                                            </td>
                                            <td>
                                                <button
                                                    className="dhan-revoke-button"
                                                    onClick={handleRevoke}
                                                >
                                                    Revoke
                                                </button>
                                            </td>
                                        </tr>
                                    ) : (
                                        <tr>
                                            <td
                                                colSpan={5}
                                                className="dhan-no-tokens"
                                            >
                                                No access tokens found. Generate
                                                one below.
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        )}
                    </div>
                </div>

                {/* Update Access Token Form */}
                <div className="dhan-generate-section">
                    <button
                        className={`dhan-generate-toggle ${isTokenExpired() ? 'dhan-expired-indicator' : ''}`}
                        onClick={() => setShowUpdateForm(!showUpdateForm)}
                    >
                        {showUpdateForm ? '−' : '+'} Update Access Token
                        {isTokenExpired() && !showUpdateForm && (
                            <span className="dhan-expired-badge">
                                Token Expired - Click to Update
                            </span>
                        )}
                    </button>

                    {showUpdateForm && (
                        <form
                            className="dhan-generate-form"
                            onSubmit={handleUpdateToken}
                        >
                            {isTokenExpired() && (
                                <div className="dhan-expired-alert">
                                    <svg
                                        width="20"
                                        height="20"
                                        viewBox="0 0 24 24"
                                        fill="none"
                                        stroke="currentColor"
                                        strokeWidth="2"
                                    >
                                        <circle cx="12" cy="12" r="10"></circle>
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
                                        Your access token has expired. Please
                                        update it to continue.
                                    </span>
                                </div>
                            )}

                            <div className="dhan-form-group">
                                <label htmlFor="access-token-input">
                                    Access Token
                                    <span className="dhan-required">*</span>
                                </label>
                                <input
                                    type="password"
                                    id="access-token-input"
                                    value={newAccessToken}
                                    onChange={(e) =>
                                        setNewAccessToken(e.target.value)
                                    }
                                    placeholder="Paste your new DhanHQ access token here"
                                    className="dhan-form-input"
                                    required
                                />
                                <p className="dhan-form-help">
                                    Get your access token from{' '}
                                    <a
                                        href="https://dhanhq.co"
                                        target="_blank"
                                        rel="noopener noreferrer"
                                    >
                                        DhanHQ Dashboard
                                    </a>
                                </p>
                            </div>

                            <button
                                type="submit"
                                className="dhan-generate-button"
                                disabled={isUpdating || !newAccessToken.trim()}
                            >
                                {isUpdating
                                    ? 'Updating...'
                                    : 'Update Access Token'}
                            </button>
                        </form>
                    )}
                </div>

                {/* Information Message */}
                <div className="dhan-info-message">
                    <svg
                        width="20"
                        height="20"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                    >
                        <circle cx="12" cy="12" r="10"></circle>
                        <line x1="12" y1="16" x2="12" y2="12"></line>
                        <line x1="12" y1="8" x2="12.01" y2="8"></line>
                    </svg>
                    <p>
                        <strong>Security Notice:</strong> Your access token is
                        securely encrypted and stored in our database. The
                        trading bot uses this token to execute trades and fetch
                        market data on your behalf. Please keep your token
                        confidential and update it immediately if it expires to
                        ensure uninterrupted trading operations. Monitor the
                        token expiry time above and update before expiration to
                        avoid service interruptions.
                    </p>
                </div>

                {/* Active Strategies UI injected below the security notice */}
                <div id="active-strategies-section" style={{ marginTop: '32px' }}>
                    <ActiveStrategies />
                </div>
            </div>

            {/* Telegram Connection Modal */}
            <TelegramConnectionModal
                isOpen={showTelegramModal}
                onClose={() => {
                    setShowTelegramModal(false);
                    // Refresh chat ID after modal closes
                    if (session?.access_token) {
                        apiFetch('/api/v1/profile', {
                            method: 'GET',
                            headers: {
                                Authorization: `Bearer ${session.access_token}`,
                                'Content-Type': 'application/json',
                            },
                        })
                            .then((res) => res.json())
                            .then((data) => {
                                if (data.success && data.data?.telegram_chat_id) {
                                    setTelegramChatId(data.data.telegram_chat_id);
                                } else {
                                    setTelegramChatId(null);
                                }
                            })
                            .catch((err) => {
                                console.error('Error refreshing chat ID:', err);
                            });
                    }
                }}
                currentChatId={telegramChatId}
            />
        </div>
    );
}
