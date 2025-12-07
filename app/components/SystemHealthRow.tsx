'use client';

import React, { useState } from 'react';
import { useValueChangeFlash, ChangeType } from '../hooks/useValueChangeFlash';

export type StatusType = 'operational' | 'degraded' | 'down' | 'connected' | 'ok' | 'warning' | 'stale' | 'disconnected' | 'error' | 'reconnecting';

export interface Vital {
    label: string;
    value: string | number | null;
    color?: 'normal' | 'warn' | 'danger';
    /**
     * Unique key for tracking changes (e.g., 'latency', 'uptime', 'memory')
     */
    key?: string;
    /**
     * Function to determine if a change is good or bad
     * Returns true for good change, false for bad change
     */
    isGoodChange?: (oldValue: any, newValue: any) => boolean;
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

/**
 * Get text color with flash state
 */
function getVitalColorWithFlash(
    defaultColor: string,
    flashState: ChangeType,
): string {
    if (flashState === 'good') {
        return '#22C55E'; // Green for good changes
    }
    if (flashState === 'bad') {
        return '#EF4444'; // Red for bad changes
    }
    return defaultColor; // Default color when no change
}

/**
 * Determine if a change is good based on vital label and value type
 */
function getDefaultIsGoodChange(
    label: string,
    oldValue: any,
    newValue: any,
): boolean {
    const labelLower = label.toLowerCase();

    // For numeric values, determine based on label context
    if (typeof oldValue === 'number' && typeof newValue === 'number') {
        // Higher is better: uptime, memory (if not over limit), subscribed symbols
        if (
            labelLower.includes('uptime') ||
            labelLower.includes('subscribed') ||
            labelLower.includes('symbols')
        ) {
            return newValue > oldValue;
        }

        // Lower is better: latency, tick age, reconnects, cpu, memory usage
        if (
            labelLower.includes('latency') ||
            labelLower.includes('age') ||
            labelLower.includes('reconnect') ||
            labelLower.includes('cpu')
        ) {
            return newValue < oldValue;
        }

        // Default: increase is good
        return newValue > oldValue;
    }

    // For boolean values: true is generally good
    if (typeof oldValue === 'boolean' && typeof newValue === 'boolean') {
        return newValue && !oldValue;
    }

    // For string values: check for status improvements
    if (typeof oldValue === 'string' && typeof newValue === 'string') {
        const goodStatuses = ['yes', 'valid', 'operational', 'connected', 'ok'];
        const badStatuses = ['no', 'invalid', 'down', 'disconnected', 'error'];

        const oldLower = oldValue.toLowerCase();
        const newLower = newValue.toLowerCase();

        // If changed from bad to good
        if (badStatuses.includes(oldLower) && goodStatuses.includes(newLower)) {
            return true;
        }
        // If changed from good to bad
        if (goodStatuses.includes(oldLower) && badStatuses.includes(newLower)) {
            return false;
        }
    }

    // Default: any change is neutral (no flash)
    return false;
}

/**
 * Format vital value for display
 */
function formatVitalValue(value: string | number | null, label: string): string {
    if (value === null || value === undefined) return 'N/A';
    
    // If it's already a string, return as is
    if (typeof value === 'string') return value;
    
    // Format numeric values based on label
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
        // Format uptime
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
    
    // Default: return as string
    return value.toString();
}

/**
 * Individual Vital Item Component with change detection
 */
function VitalItem({ vital }: { vital: Vital }) {
    // Use the change flash hook
    const flashState = useValueChangeFlash(vital.value, {
        isGoodChange: vital.isGoodChange || ((oldVal, newVal) => 
            getDefaultIsGoodChange(vital.label, oldVal, newVal)
        ),
        flashDuration: 2000,
    });

    // Get default color
    const defaultColor = getVitalColor(vital.color);
    
    // Get color with flash state
    const displayColor = getVitalColorWithFlash(defaultColor, flashState);
    
    // Format value for display
    const displayValue = formatVitalValue(vital.value, vital.label);

    return (
        <div className="flex flex-col">
            <span
                className="text-xs font-medium mb-0.5"
                style={{ color: '#94A3B8' }}
            >
                {vital.label}
            </span>
            <span
                className="text-sm font-normal transition-colors duration-200"
                style={{ color: displayColor }}
            >
                {displayValue}
            </span>
        </div>
    );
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
                        <VitalItem
                            key={vital.key || `${vital.label}-${index}`}
                            vital={vital}
                        />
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

