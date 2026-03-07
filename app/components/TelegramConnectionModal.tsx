'use client';

import { useState, useEffect } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { apiFetch } from '../lib/apiClient';


interface TelegramConnectionModalProps {
    isOpen: boolean;
    onClose: () => void;
    currentChatId?: string | null;
}

export default function TelegramConnectionModal({
    isOpen,
    onClose,
    currentChatId,
}: TelegramConnectionModalProps) {
    const { session } = useAuth();
    const [chatId, setChatId] = useState('');
    const [isSaving, setIsSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [success, setSuccess] = useState(false);
    const [isAccordionOpen, setIsAccordionOpen] = useState(false);

    // Initialize chatId with current value if available
    useEffect(() => {
        if (isOpen) {
            setChatId(currentChatId || '');
            setError(null);
            setSuccess(false);
        }
    }, [isOpen, currentChatId]);

    // Handle ESC key to close
    useEffect(() => {
        if (!isOpen) return;

        const handleEscape = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                onClose();
            }
        };

        document.addEventListener('keydown', handleEscape);
        return () => document.removeEventListener('keydown', handleEscape);
    }, [isOpen, onClose]);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError(null);
        setSuccess(false);

        if (!chatId.trim()) {
            setError('Please enter your Telegram Chat ID');
            return;
        }

        // Validate chat ID format (should be numeric)
        if (!/^-?\d+$/.test(chatId.trim())) {
            setError('Chat ID must be a valid number');
            return;
        }

        setIsSaving(true);

        try {
            const response = await apiFetch('/api/v1/profile', {
                method: 'PATCH',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${session?.access_token}`,
                },
                body: JSON.stringify({
                    telegram_chat_id: chatId.trim(),
                }),
            });

            if (!response.ok) {
                const errorData = await response.json().catch(() => ({}));
                throw new Error(
                    errorData.message ||
                        `Failed to save chat ID: ${response.statusText}`,
                );
            }

            setSuccess(true);
            setTimeout(() => {
                onClose();
                // Optionally reload the page to refresh data
                window.location.reload();
            }, 1500);
        } catch (err: any) {
            setError(err.message || 'Failed to save chat ID. Please try again.');
        } finally {
            setIsSaving(false);
        }
    };

    const handleRemove = async () => {
        if (!confirm('Are you sure you want to remove your Telegram Chat ID?')) {
            return;
        }

        setError(null);
        setIsSaving(true);

        try {
            const response = await apiFetch('/api/v1/profile', {
                method: 'PATCH',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${session?.access_token}`,
                },
                body: JSON.stringify({
                    telegram_chat_id: null,
                }),
            });

            if (!response.ok) {
                throw new Error('Failed to remove chat ID');
            }

            setSuccess(true);
            setTimeout(() => {
                onClose();
                window.location.reload();
            }, 1500);
        } catch (err: any) {
            setError(err.message || 'Failed to remove chat ID. Please try again.');
        } finally {
            setIsSaving(false);
        }
    };

    if (!isOpen) return null;

    return (
        <div className="telegram-modal-overlay" onClick={onClose}>
            <div
                className="telegram-modal"
                onClick={(e) => e.stopPropagation()}
            >
                <div className="telegram-modal-header">
                    <div className="telegram-modal-title-section">
                        <span className="telegram-modal-icon">📱</span>
                        <h2>Connect to Telegram</h2>
                    </div>
                    <button
                        className="telegram-modal-close"
                        onClick={onClose}
                        aria-label="Close"
                    >
                        ×
                    </button>
                </div>

                <div className="telegram-modal-content">
                    <div className="telegram-modal-info">
                        <p className="telegram-info-text">
                            Enter your Telegram Chat ID to receive notifications
                            about order events, system status, and swing TP hits.
                        </p>
                        <div className="telegram-help-box">
                            <button
                                type="button"
                                className="telegram-accordion-header"
                                onClick={() => setIsAccordionOpen(!isAccordionOpen)}
                                aria-expanded={isAccordionOpen}
                            >
                                <strong>How to get your Chat ID:</strong>
                                <svg
                                    className={`telegram-accordion-icon ${isAccordionOpen ? 'open' : ''}`}
                                    width="20"
                                    height="20"
                                    viewBox="0 0 24 24"
                                    fill="none"
                                    stroke="currentColor"
                                    strokeWidth="2"
                                >
                                    <polyline points="6 9 12 15 18 9"></polyline>
                                </svg>
                            </button>
                            {isAccordionOpen && (
                                <div className="telegram-accordion-content">
                                    <ol>
                                        <li>
                                            Click to open{' '}
                                            <a
                                                href="https://t.me/T2Base_bot"
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="telegram-link"
                                            >
                                                T2Base_bot
                                            </a>
                                        </li>
                                        <li>
                                            Start a conversation with your Telegram bot
                                        </li>
                                        <li>
                                            Send any message to the bot
                                        </li>
                                        <li>
                                            Visit:{' '}
                                            <a
                                                href="https://api.telegram.org/bot8241216328:AAGxpa-R6KLqXypvk1DDK1jj7RjS3dnGvr0/getUpdates"
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="telegram-link"
                                            >
                                                Telegram for Chat Id
                                            </a>
                                        </li>
                                        <li>
                                            Look for{' '}
                                            <code>"chat":{'{"id":123456789}'}</code> in
                                            the response
                                        </li>
                                        <li>Copy the number (e.g., 123456789)</li>
                                    </ol>
                                </div>
                            )}
                        </div>
                    </div>

                    <form onSubmit={handleSubmit}>
                        <div className="telegram-form-group">
                            <label htmlFor="telegram-chat-id">
                                Telegram Chat ID
                                <span className="telegram-required">*</span>
                            </label>
                            <input
                                type="text"
                                id="telegram-chat-id"
                                value={chatId}
                                onChange={(e) => setChatId(e.target.value)}
                                placeholder="Enter your Telegram Chat ID (e.g., 123456789)"
                                className="telegram-form-input"
                                disabled={isSaving}
                                required
                            />
                            {currentChatId && (
                                <p className="telegram-current-value">
                                    Current Chat ID: <code>{currentChatId}</code>
                                </p>
                            )}
                        </div>

                        {error && (
                            <div className="telegram-error-message">
                                <svg
                                    width="16"
                                    height="16"
                                    viewBox="0 0 24 24"
                                    fill="none"
                                    stroke="currentColor"
                                    strokeWidth="2"
                                >
                                    <circle cx="12" cy="12" r="10"></circle>
                                    <line x1="12" y1="8" x2="12" y2="12"></line>
                                    <line
                                        x1="12"
                                        y1="16"
                                        x2="12.01"
                                        y2="16"
                                    ></line>
                                </svg>
                                <span>{error}</span>
                            </div>
                        )}

                        {success && (
                            <div className="telegram-success-message">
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
                                <span>
                                    {currentChatId
                                        ? 'Chat ID updated successfully!'
                                        : 'Chat ID saved successfully!'}
                                </span>
                            </div>
                        )}

                        <div className="telegram-modal-actions">
                            {currentChatId && (
                                <button
                                    type="button"
                                    className="telegram-button remove-button"
                                    onClick={handleRemove}
                                    disabled={isSaving}
                                >
                                    Remove
                                </button>
                            )}
                            <button
                                type="button"
                                className="telegram-button cancel-button"
                                onClick={onClose}
                                disabled={isSaving}
                            >
                                Cancel
                            </button>
                            <button
                                type="submit"
                                className="telegram-button primary-button"
                                disabled={isSaving || !chatId.trim()}
                            >
                                {isSaving
                                    ? 'Saving...'
                                    : currentChatId
                                      ? 'Update'
                                      : 'Connect'}
                            </button>
                        </div>
                    </form>
                </div>
            </div>
        </div>
    );
}

