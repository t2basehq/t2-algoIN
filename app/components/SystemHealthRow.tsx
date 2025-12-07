'use client';

import React, { useState } from 'react';

export type StatusType = 'operational' | 'degraded' | 'down' | 'connected' | 'ok' | 'warning' | 'stale' | 'disconnected' | 'error' | 'reconnecting';

export interface Vital {
    label: string;
    value: string | number | null;
    color?: 'normal' | 'warn' | 'danger';
}

interface SystemHealthRowProps {
    icon: string;
    title: string;
    status: StatusType;
    updatedAt: Date | null;
    vitals: Vital[];
    rawData?: any;
    onExpand?: () => void;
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
 * Map status to status pill color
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
 * Get border color for left border
 */
function getBorderColor(color: 'green' | 'amber' | 'red'): string {
    switch (color) {
        case 'green':
            return '#22C55E';
        case 'amber':
            return '#FACC15';
        case 'red':
            return '#EF4444';
    }
}

/**
 * Get text color for vitals based on color prop
 */
function getVitalColor(color?: 'normal' | 'warn' | 'danger'): string {
    if (!color || color === 'normal') return '#E5E7EB';
    if (color === 'warn') return '#FACC15';
    return '#EF4444';
}

export default function SystemHealthRow({
    icon,
    title,
    status,
    updatedAt,
    vitals,
    rawData,
    onExpand,
}: SystemHealthRowProps) {
    const [isExpanded, setIsExpanded] = useState(false);
    const statusColor = getStatusPillColor(status);
    const statusText = getStatusPillText(status);
    const borderColor = getBorderColor(statusColor);

    const handleClick = () => {
        setIsExpanded(!isExpanded);
        if (onExpand) onExpand();
    };

    return (
        <div
            className="transition-all duration-200"
            style={{
                backgroundColor: '#111827',
                borderRadius: '0.5rem',
                boxShadow: '0 1px 3px 0 rgba(0, 0, 0, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.06)',
                borderLeft: `3px solid ${borderColor}`,
                cursor: 'pointer',
                overflow: 'hidden',
                padding: '1rem',
                marginTop: '1.5rem',
                marginBottom: '1.5rem',
            }}
            onClick={handleClick}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    handleClick();
                }
            }}
            aria-expanded={isExpanded}
        >
            {/* Header Row */}
            <div className="flex items-center justify-between">
                <div className="flex items-center gap-3 flex-1 min-w-0">
                    <span className="text-xl flex-shrink-0" aria-hidden="true">
                        {icon}
                    </span>
                    <span
                        className="font-bold text-base flex-shrink-0"
                        style={{ color: '#E5E7EB' }}
                    >
                        {title}
                    </span>
                </div>
                <div className="flex items-center gap-3 flex-shrink-0">
                    {/* Status Pill */}
                    <div
                        className="flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium transition-colors duration-150"
                        style={{
                            backgroundColor:
                                statusColor === 'green'
                                    ? 'rgba(34, 197, 94, 0.15)'
                                    : statusColor === 'amber'
                                      ? 'rgba(250, 204, 21, 0.15)'
                                      : 'rgba(239, 68, 68, 0.15)',
                            color:
                                statusColor === 'green'
                                    ? '#22C55E'
                                    : statusColor === 'amber'
                                      ? '#FACC15'
                                      : '#EF4444',
                        }}
                        aria-label={`${title} status ${statusText.toLowerCase()}`}
                    >
                        <span
                            className="w-1.5 h-1.5 rounded-full"
                            style={{
                                backgroundColor:
                                    statusColor === 'green'
                                        ? '#22C55E'
                                        : statusColor === 'amber'
                                          ? '#FACC15'
                                          : '#EF4444',
                            }}
                        />
                        {statusText}
                    </div>
                </div>
            </div>

            {/* Subline */}
            <div className="pt-2 pb-3">
                <span
                    className="text-sm font-medium"
                    style={{ color: '#94A3B8' }}
                >
                    Updated {formatAgo(updatedAt)}
                </span>
            </div>

            {/* Divider */}
            <div
                className="border-t mb-3"
                style={{ borderColor: 'rgba(148, 163, 184, 0.2)' }}
            />

            {/* Vitals - Two Column Layout (auto-stack on small screens) */}
            <div className="py-2">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2.5">
                    {vitals.map((vital, index) => (
                        <div key={index} className="flex flex-col">
                            <span
                                className="text-xs font-medium mb-0.5"
                                style={{ color: '#94A3B8' }}
                            >
                                {vital.label}
                            </span>
                            <span
                                className="text-sm font-normal"
                                style={{ color: getVitalColor(vital.color) }}
                            >
                                {vital.value ?? 'N/A'}
                            </span>
                        </div>
                    ))}
                </div>
            </div>

            {/* Expandable Drawer */}
            {isExpanded && rawData && (
                <div
                    className="border-t overflow-hidden transition-all duration-200 mt-3"
                    style={{
                        borderColor: 'rgba(148, 163, 184, 0.2)',
                        backgroundColor: '#0b1220',
                    }}
                >
                    <div className="pt-3">
                        <div className="mb-2">
                            <span
                                className="text-xs font-medium"
                                style={{ color: '#94A3B8' }}
                            >
                                Raw Data
                            </span>
                        </div>
                        <pre
                            className="text-xs overflow-x-auto"
                            style={{
                                color: '#E5E7EB',
                                fontFamily: 'monospace',
                                whiteSpace: 'pre-wrap',
                                wordBreak: 'break-word',
                            }}
                        >
                            {JSON.stringify(rawData, null, 2)}
                        </pre>
                    </div>
                </div>
            )}
        </div>
    );
}

