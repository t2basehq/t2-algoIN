'use client';

import React from 'react';
import { useParams, useRouter } from 'next/navigation';
import useSWR from 'swr';
import { apiFetch } from '../../lib/apiClient';
import { useAuth } from '../../contexts/AuthContext';
import '../statistics.css';

const authFetcher = ([url, token]: [string, string]) => 
    apiFetch(url, { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' }).then(res => res.json());

export default function StrategyStatisticsPage() {
    const params = useParams();
    const router = useRouter();
    const { session } = useAuth();
    const token = session?.access_token;
    
    // Safely decode the strategy name from the URL
    const strategyName = params?.id ? decodeURIComponent(params.id as string) : 'Strategy';

    // Fetch real API data
    const { data, error, isLoading } = useSWR(
        token ? [`/api/v1/sessions/trades`, token] : null,
        authFetcher
    );

    if (isLoading) {
        return <div className="stats-page-container" style={{ justifyContent: 'center', alignItems: 'center' }}>
            <span style={{ color: 'var(--text-muted)' }}>Loading strategy performance...</span>
        </div>;
    }

    if (error) {
        return <div className="stats-page-container" style={{ justifyContent: 'center', alignItems: 'center' }}>
            <span style={{ color: 'var(--danger-color)' }}>Failed to load strategy statistics.</span>
        </div>;
    }

    const { 
        total_trades = 0, 
        total_wins = 0, 
        total_loss = 0, 
        winrate = '0%', 
        total_pnl = '₹0', 
        trade_history = [] 
    } = data || {};

    return (
        <div className="stats-page-container">
            {/* Header Section */}
            <div className="stats-header">
                <div className="stats-header-left">
                    <div className="stats-icon-wrapper">
                        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <line x1="18" y1="20" x2="18" y2="10"></line>
                            <line x1="12" y1="20" x2="12" y2="4"></line>
                            <line x1="6" y1="20" x2="6" y2="14"></line>
                        </svg>
                    </div>
                    <div className="stats-title-group">
                        <h1 className="stats-title">{strategyName} Strategy</h1>
                        <span className="stats-subtitle">Trading Performance Dashboard</span>
                    </div>
                </div>

                <div className="stats-header-right">
                    <button className="stats-back-btn" onClick={() => router.back()}>
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <line x1="19" y1="12" x2="5" y2="12"></line>
                            <polyline points="12 19 5 12 12 5"></polyline>
                        </svg>
                        Back to Dashboard
                    </button>
                </div>
            </div>

            <div className="stats-board">
                {/* KPI Cards Grid */}
                <div className="stats-kpi-grid">
                    <div className="stats-kpi-card">
                        <span className="stats-kpi-label">Total Trades</span>
                        <span className="stats-kpi-value">{total_trades}</span>
                    </div>
                    <div className="stats-kpi-card">
                        <span className="stats-kpi-label">Wins</span>
                        <span className="stats-kpi-value" style={{ color: 'var(--success-color)' }}>{total_wins}</span>
                    </div>
                    <div className="stats-kpi-card">
                        <span className="stats-kpi-label">Losses</span>
                        <span className="stats-kpi-value" style={{ color: 'var(--danger-color)' }}>{total_loss}</span>
                    </div>
                    <div className="stats-kpi-card">
                        <span className="stats-kpi-label">Win Rate</span>
                        <span className="stats-kpi-value">{winrate}</span>
                    </div>
                    <div className="stats-kpi-card stats-kpi-highlighted">
                        <span className="stats-kpi-label">Total P&L</span>
                        <span className="stats-kpi-value" style={{ 
                            color: total_pnl.includes('+') ? 'var(--success-color)' : (total_pnl.includes('-') && total_pnl !== '-₹0') ? 'var(--danger-color)' : 'var(--text-primary)' 
                        }}>
                            {total_pnl}
                        </span>
                    </div>
                    <div className="stats-kpi-card">
                        <span className="stats-kpi-label">Tax Paid</span>
                        <span className="stats-kpi-value">-</span>
                    </div>
                </div>

                {/* Trade History Title & Controls */}
                <div className="stats-history-header">
                    <h2 className="stats-history-title">Trade History</h2>
                </div>

                {/* Trade History Table */}
                <div className="stats-table-wrapper">
                    <table className="stats-table">
                        <thead>
                            <tr>
                                <th>Trade ID</th>
                                <th>Entry Time</th>
                                <th>Exit Time</th>
                                <th>Entry Price</th>
                                <th>Exit Price</th>
                                <th>Qty</th>
                                <th>P&L</th>
                                <th>Result</th>
                            </tr>
                        </thead>
                        <tbody>
                            {trade_history.map((trade: any, index: number) => (
                                <tr key={index}>
                                    <td style={{ color: 'var(--text-secondary)' }}>{trade.trade_id}</td>
                                    <td>{trade.entry_time}</td>
                                    <td>{trade.exit_time}</td>
                                    <td>{trade.entry_price}</td>
                                    <td>{trade.exit_price}</td>
                                    <td>{trade.quantity}</td>
                                    <td style={{ 
                                        color: trade.individual_pnl.includes('+') ? 'var(--success-color)' : (trade.individual_pnl.includes('-') && trade.individual_pnl !== '-₹0' && trade.individual_pnl !== '₹0') ? 'var(--danger-color)' : 'var(--text-primary)'
                                    }}>
                                        {trade.individual_pnl}
                                    </td>
                                    <td>
                                        <span style={{
                                            padding: '4px 8px',
                                            borderRadius: '4px',
                                            fontSize: '0.75rem',
                                            fontWeight: 600,
                                            backgroundColor: trade.result === 'Win' ? 'rgba(34, 197, 94, 0.1)' : 'rgba(239, 68, 68, 0.1)',
                                            color: trade.result === 'Win' ? '#4ade80' : '#f87171'
                                        }}>
                                            {trade.result.toUpperCase()}
                                        </span>
                                    </td>
                                </tr>
                            ))}
                            {trade_history.length === 0 && (
                                <tr>
                                    <td colSpan={8} style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-muted)' }}>
                                        No closed trades found for this session.
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>

                    {/* Pagination Footer */}
                    <div className="stats-pagination">
                        <span className="stats-pagination-info">
                            {trade_history.length > 0 ? `Showing ${trade_history.length} trades` : 'No trades to display'}
                        </span>
                        <div className="stats-pagination-controls">
                            <button className="stats-page-btn" disabled>Previous</button>
                            <button className="stats-page-btn">Next</button>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}
