'use client';

import React from 'react';
import { createPortal } from 'react-dom';
import { StatusType, Vital } from './SystemHealthRow';

interface SystemHealthModalProps {
    isOpen: boolean;
    onClose: () => void;
    icon: string;
    title: string;
    status: StatusType;
    updatedAt: Date | null;
    vitals: Vital[];
    rawData?: any;
}

/**
 * Format time ago helper
 */
function formatAgo(timestamp: Date | null): string {
    if (!timestamp) return 'Never';
    
    const now = Date.now();
    const diff = Math.floor((now - timestamp.getTime()) / 1000);
    
    if (diff < 60) return `${diff}s ago`;
    if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
    if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
    return `${Math.floor(diff / 86400)}d ago`;
}

/**
 * Get status pill color
 */
function getStatusPillColor(status: StatusType): 'green' | 'amber' | 'red' {
    const statusLower = status.toLowerCase();
    if (statusLower === 'operational' || statusLower === 'connected' || statusLower === 'ok') {
        return 'green';
    }
    if (statusLower === 'degraded' || statusLower === 'warning' || statusLower === 'stale') {
        return 'amber';
    }
    return 'red';
}

/**
 * Get status pill text
 */
function getStatusPillText(status: StatusType): string {
    const statusLower = status.toLowerCase();
    if (statusLower === 'operational' || statusLower === 'connected' || statusLower === 'ok') {
        return 'Operational';
    }
    if (statusLower === 'degraded' || statusLower === 'warning' || statusLower === 'stale') {
        return 'Degraded';
    }
    return 'Down';
}

/**
 * Get text color for vitals
 */
function getVitalColor(color?: 'normal' | 'warn' | 'danger'): string {
    if (!color || color === 'normal') return '#E5E7EB';
    if (color === 'warn') return '#FACC15';
    return '#EF4444';
}

/**
 * Format vital value for display
 */
function formatVitalValue(value: string | number | null, label: string): string {
    if (value === null || value === undefined) return 'N/A';
    if (typeof value === 'string') return value;
    if (typeof value !== 'number') return String(value);
    
    const labelLower = label.toLowerCase();
    
    if (labelLower.includes('latency')) {
        return `${value}ms`;
    }
    if (labelLower.includes('cpu')) {
        return `${value.toFixed(1)}%`;
    }
    if (labelLower.includes('memory')) {
        return `${(value / 1024).toFixed(2)}GB`;
    }
    if (labelLower.includes('uptime')) {
        const days = Math.floor(value / 86400);
        const hours = Math.floor((value % 86400) / 3600);
        const minutes = Math.floor((value % 3600) / 60);
        if (days > 0) {
            return `${days}d ${hours}h ${minutes}m`;
        } else if (hours > 0) {
            return `${hours}h ${minutes}m`;
        } else {
            return `${minutes}m`;
        }
    }
    if (labelLower.includes('age') && labelLower.includes('tick')) {
        return `${value}s`;
    }
    
    return value.toString();
}

export default function SystemHealthModal({
    isOpen,
    onClose,
    icon,
    title,
    status,
    updatedAt,
    vitals,
    rawData,
}: SystemHealthModalProps) {
    const statusColor = getStatusPillColor(status);
    const statusText = getStatusPillText(status);

    // Handle backdrop click
    const handleBackdropClick = (e: React.MouseEvent<HTMLDivElement>) => {
        if (e.target === e.currentTarget) {
            onClose();
        }
    };

    // Handle escape key
    React.useEffect(() => {
        if (!isOpen) {
            document.body.style.overflow = 'unset';
            return;
        }

        const handleEscape = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                onClose();
            }
        };

        document.addEventListener('keydown', handleEscape);
        // Prevent body scroll when modal is open
        document.body.style.overflow = 'hidden';

        return () => {
            document.removeEventListener('keydown', handleEscape);
            document.body.style.overflow = 'unset';
        };
    }, [isOpen, onClose]);

    if (!isOpen) return null;

    const modalContent = (
        <div
            className="fixed inset-0 flex items-center justify-center p-4"
            style={{
                backgroundColor: 'rgba(0, 0, 0, 0.85)',
                backdropFilter: 'blur(8px)',
                position: 'fixed',
                top: 0,
                left: 0,
                right: 0,
                bottom: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                zIndex: 99999,
                animation: 'fadeIn 0.2s ease-out',
            }}
            onClick={handleBackdropClick}
        >
            <div
                className="relative w-full max-w-6xl max-h-[92vh] overflow-hidden rounded-2xl"
                style={{
                    backgroundColor: '#0f172a',
                    border: '1px solid rgba(148, 163, 184, 0.3)',
                    margin: 'auto',
                    display: 'flex',
                    flexDirection: 'column',
                    zIndex: 10000,
                    boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.5), 0 0 0 1px rgba(255, 255, 255, 0.05)',
                    animation: 'slideUp 0.3s ease-out',
                }}
                onClick={(e) => e.stopPropagation()}
            >
                {/* Header */}
                <div
                    className="flex items-center justify-between px-8 py-6 border-b"
                    style={{
                        borderColor: 'rgba(148, 163, 184, 0.2)',
                        background: 'linear-gradient(135deg, #1e293b 0%, #0f172a 100%)',
                    }}
                >
                    <div className="flex items-center gap-4">
                        <div
                            className="p-3 rounded-xl"
                            style={{
                                backgroundColor: 'rgba(148, 163, 184, 0.1)',
                                border: '1px solid rgba(148, 163, 184, 0.2)',
                            }}
                        >
                            <span className="text-3xl" aria-hidden="true">
                                {icon}
                            </span>
                        </div>
                        <div>
                            <h2
                                className="text-2xl font-bold"
                                style={{ color: '#E5E7EB', letterSpacing: '-0.02em' }}
                            >
                                {title}
                            </h2>
                            <p
                                className="text-sm font-medium mt-1.5"
                                style={{ color: '#94A3B8' }}
                            >
                                Updated {formatAgo(updatedAt)}
                            </p>
                        </div>
                    </div>
                    <div className="flex items-center gap-4">
                        {/* Status Pill */}
                        <div
                            className="flex items-center gap-2 px-4 py-2 rounded-full text-sm font-semibold"
                            style={{
                                backgroundColor:
                                    statusColor === 'green'
                                        ? 'rgba(34, 197, 94, 0.2)'
                                        : statusColor === 'amber'
                                          ? 'rgba(250, 204, 21, 0.2)'
                                          : 'rgba(239, 68, 68, 0.2)',
                                color:
                                    statusColor === 'green'
                                        ? '#22C55E'
                                        : statusColor === 'amber'
                                          ? '#FACC15'
                                          : '#EF4444',
                                border: `1px solid ${
                                    statusColor === 'green'
                                        ? 'rgba(34, 197, 94, 0.3)'
                                        : statusColor === 'amber'
                                          ? 'rgba(250, 204, 21, 0.3)'
                                          : 'rgba(239, 68, 68, 0.3)'
                                }`,
                                boxShadow: `0 0 12px ${
                                    statusColor === 'green'
                                        ? 'rgba(34, 197, 94, 0.2)'
                                        : statusColor === 'amber'
                                          ? 'rgba(250, 204, 21, 0.2)'
                                          : 'rgba(239, 68, 68, 0.2)'
                                }`,
                            }}
                        >
                            <span
                                className="w-2.5 h-2.5 rounded-full"
                                style={{
                                    backgroundColor:
                                        statusColor === 'green'
                                            ? '#22C55E'
                                            : statusColor === 'amber'
                                              ? '#FACC15'
                                              : '#EF4444',
                                    boxShadow: `0 0 8px ${
                                        statusColor === 'green'
                                            ? '#22C55E'
                                            : statusColor === 'amber'
                                              ? '#FACC15'
                                              : '#EF4444'
                                    }`,
                                }}
                            />
                            {statusText}
                        </div>
                        {/* Close Button */}
                        <button
                            onClick={onClose}
                            className="p-2.5 rounded-xl transition-all duration-200 hover:bg-gray-700 hover:scale-110"
                            aria-label="Close modal"
                            style={{
                                color: '#94A3B8',
                                border: '1px solid rgba(148, 163, 184, 0.2)',
                            }}
                        >
                            <svg
                                className="w-5 h-5"
                                fill="none"
                                stroke="currentColor"
                                viewBox="0 0 24 24"
                            >
                                <path
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                    strokeWidth={2}
                                    d="M6 18L18 6M6 6l12 12"
                                />
                            </svg>
                        </button>
                    </div>
                </div>

                {/* Content */}
                <div className="overflow-y-auto" style={{ maxHeight: 'calc(92vh - 140px)' }}>
                    <div className="p-8">
                        {/* Vitals Section */}
                        <div className="mb-8">
                            <h3
                                className="text-base font-bold mb-6 uppercase tracking-wider"
                                style={{ color: '#E5E7EB', letterSpacing: '0.05em' }}
                            >
                                Key Metrics
                            </h3>
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                                {vitals.map((vital, index) => (
                                    <div
                                        key={vital.key || `${vital.label}-${index}`}
                                        className="p-5 rounded-xl transition-all duration-200 hover:scale-105 hover:shadow-lg"
                                        style={{
                                            backgroundColor: '#1e293b',
                                            border: '1px solid rgba(148, 163, 184, 0.15)',
                                            boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -1px rgba(0, 0, 0, 0.06)',
                                        }}
                                    >
                                        <div
                                            className="text-xs font-semibold mb-2 uppercase tracking-wide"
                                            style={{ color: '#94A3B8' }}
                                        >
                                            {vital.label}
                                        </div>
                                        <div
                                            className="text-xl font-bold"
                                            style={{
                                                color: getVitalColor(vital.color),
                                            }}
                                        >
                                            {formatVitalValue(vital.value, vital.label)}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>

                        {/* Raw Data Section */}
                        {rawData && (
                            <div className="mt-8">
                                <h3
                                    className="text-base font-bold mb-6 uppercase tracking-wider"
                                    style={{ color: '#E5E7EB', letterSpacing: '0.05em' }}
                                >
                                    Complete API Response (JSON)
                                </h3>
                                <div
                                    className="p-6 rounded-xl overflow-auto"
                                    style={{
                                        backgroundColor: '#1e293b',
                                        border: '1px solid rgba(148, 163, 184, 0.15)',
                                        maxHeight: '500px',
                                        boxShadow: 'inset 0 2px 4px 0 rgba(0, 0, 0, 0.2)',
                                    }}
                                >
                                    <pre
                                        className="text-sm"
                                        style={{
                                            color: '#E5E7EB',
                                            fontFamily: 'ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace',
                                            whiteSpace: 'pre-wrap',
                                            wordBreak: 'break-word',
                                            margin: 0,
                                            lineHeight: 1.7,
                                        }}
                                    >
                                        {JSON.stringify(rawData, null, 2)}
                                    </pre>
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );

    // Render modal using portal to ensure it's above everything
    if (typeof window !== 'undefined') {
        return createPortal(modalContent, document.body);
    }
    
    return null;
}

