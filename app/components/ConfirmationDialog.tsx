'use client';

import { useEffect } from 'react';

interface ConfirmationDialogProps {
    isOpen: boolean;
    title: string;
    message: string;
    confirmText?: string;
    cancelText?: string;
    onConfirm: () => void;
    onCancel: () => void;
    type?: 'danger' | 'warning' | 'info';
    isLoading?: boolean;
}

export default function ConfirmationDialog({
    isOpen,
    title,
    message,
    confirmText = 'Confirm',
    cancelText = 'Cancel',
    onConfirm,
    onCancel,
    type = 'danger',
    isLoading = false,
}: ConfirmationDialogProps) {
    // Handle ESC key to close
    useEffect(() => {
        if (!isOpen) return;

        const handleEscape = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                onCancel();
            }
        };

        document.addEventListener('keydown', handleEscape);
        return () => document.removeEventListener('keydown', handleEscape);
    }, [isOpen, onCancel]);

    if (!isOpen) return null;

    const typeStyles = {
        danger: {
            confirmButton: 'confirm-button-danger',
            icon: '⚠️',
        },
        warning: {
            confirmButton: 'confirm-button-warning',
            icon: '⚠️',
        },
        info: {
            confirmButton: 'confirm-button-info',
            icon: 'ℹ️',
        },
    };

    const styles = typeStyles[type];

    return (
        <div className="confirmation-dialog-backdrop" onClick={onCancel}>
            <div 
                className="confirmation-dialog"
                onClick={(e) => e.stopPropagation()}
            >
                <div className="confirmation-dialog-header">
                    <span className="confirmation-dialog-icon">
                        {styles.icon}
                    </span>
                    <h3 className="confirmation-dialog-title">{title}</h3>
                </div>
                
                <div className="confirmation-dialog-body">
                    <p className="confirmation-dialog-message">{message}</p>
                </div>
                
                <div className="confirmation-dialog-footer">
                    <button
                        className="confirmation-dialog-button cancel-button"
                        onClick={onCancel}
                        disabled={isLoading}
                    >
                        {cancelText}
                    </button>
                    <button
                        className={`confirmation-dialog-button ${styles.confirmButton}`}
                        onClick={onConfirm}
                        disabled={isLoading}
                    >
                        {isLoading ? (
                            <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                <span 
                                    className="button-spinner" 
                                    style={{ 
                                        width: '16px', 
                                        height: '16px',
                                        borderWidth: '2px',
                                    }}
                                ></span>
                                <span>Processing...</span>
                            </span>
                        ) : (
                            confirmText
                        )}
                    </button>
                </div>
            </div>
        </div>
    );
}

