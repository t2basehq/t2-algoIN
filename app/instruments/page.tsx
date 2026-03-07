'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import './instruments.css';
import toast from 'react-hot-toast';
import { useAuth } from '../contexts/AuthContext';
import { useRouter } from 'next/navigation';
import { useMarketData } from '../hooks/useMarketData';
import Header from '../components/Header';
import ConnectionBanner from '../components/ConnectionBanner';
import CustomLoader from '../components/CustomLoader';
import { apiFetch } from '../lib/apiClient';


interface SyncStatus {
    running: boolean;
    lastSync: string | null;
    currentSymbol: string | null;
    totalSymbols: number;
    processedSymbols: number;
    activeContractsCount: number;
    error?: string;
}

interface SummaryData {
    totalActiveContracts: number;
    inactiveContracts: number;
    symbols: string[];
    currentWeeklyExpiry: string | null;
    maxExpiryInDB: string | null;
    nextCronRun: string;
    expiries: ExpiryData[];
}

interface ExpiryData {
    symbol: string;
    expiry: string;
    ceCount: number;
    peCount: number;
    total: number;
    lotSize: number;
    status: string;
}

interface HistoryLog {
    started_at: string;
    completed_at: string;
    status: string;
    recordsFetched: number;
    recordsInserted: number;
    recordsUpdated: number;
    duration_ms: number;
    triggered_by: string;
    errorMessage: string | null;
}

const formatDate = (dateStr: string) => {
    if (!dateStr) return '--';
    const d = new Date(dateStr);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
};

export default function InstrumentsPage() {
    const [status, setStatus] = useState<SyncStatus | null>(null);
    const [summary, setSummary] = useState<SummaryData | null>(null);
    const [isLoadingSummary, setIsLoadingSummary] = useState(true);
    const [history, setHistory] = useState<HistoryLog[]>([]);
    const [symbolFilter, setSymbolFilter] = useState<string>('');
    const [isTriggering, setIsTriggering] = useState(false);
    const { session } = useAuth();
    const router = useRouter();
    const { connectionStatus } = useMarketData();

    const fetchWithToken = useCallback(async (url: string, options: RequestInit = {}) => {
        const headers = new Headers(options.headers || {});
        if (session?.access_token) {
            headers.set('Authorization', `Bearer ${session.access_token}`);
        }
        return apiFetch(url, { ...options, headers, cache: 'no-store' });
    }, [session?.access_token]);

    // Initial Load & Poller
    useEffect(() => {
        let pollInterval: NodeJS.Timeout;

        const fetchStatus = async () => {
            if (!session?.access_token) return;
            try {
                const res = await fetchWithToken('/api/v1/system/instruments/status');
                if (res.ok) {
                    const data = await res.json();
                    setStatus(data);
                    // If returning to non-running state, refresh summary tables (could optimize to only trigger once on transition)
                }
            } catch (error) {
                console.error('Failed to fetch status:', error);
            }
        };

        fetchStatus();
        pollInterval = setInterval(fetchStatus, 3000);

        return () => {
            if (pollInterval) clearInterval(pollInterval);
        };
    }, [session?.access_token, fetchWithToken]);

    // Data Loaders
    useEffect(() => {
        const fetchSummary = async () => {
            if (!session?.access_token) return;
            try {
                const res = await fetchWithToken('/api/v1/system/instruments/summary');
                if (res.ok) {
                    setSummary(await res.json());
                }
            } catch (err) { } finally {
                setIsLoadingSummary(false);
            }
        };
        const fetchHistory = async () => {
            if (!session?.access_token) return;
            try {
                const res = await fetchWithToken('/api/v1/system/instruments/history?limit=20');
                if (res.ok) setHistory(await res.json());
            } catch (err) { }
        };

        // Don't hammer the DB while sync is running, fetch on load and upon completion
        if (!status?.running) {
            fetchSummary();
            fetchHistory();
        }
    }, [status?.running, fetchWithToken]);

    const handleTriggerSync = async () => {
        if (!session?.access_token) {
            toast.error('Authentication required');
            return;
        }
        setIsTriggering(true);
        try {
            const res = await fetchWithToken('/api/v1/system/instruments/sync-all', {
                method: 'POST'
            });
            if (res.ok) {
                toast.success('Sync successfully triggered.');
                // Optimistically mark running
                setStatus(prev => prev ? { ...prev, running: true, currentSymbol: 'INITIALIZING' } : null);
            } else {
                toast.error('Failed to trigger sync.');
            }
        } catch (error) {
            toast.error('Network Error triggering sync.');
        } finally {
            setIsTriggering(false);
        }
    };

    // Extract API percentage exactly without local assumptions
    const progressPercent = status && status.totalSymbols > 0 ? (status.processedSymbols / status.totalSymbols) * 100 : 0;

    // Filter memory expiries
    const displayedExpiries = summary?.expiries?.filter(e => symbolFilter ? e.symbol === symbolFilter : true) || [];

    return (
        <>
            <ConnectionBanner />
            <Header connectionStatus={connectionStatus} />
            <div className="instruments-page-wrapper">
                <div className="inst-root">
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                        <button
                            onClick={() => router.back()}
                            style={{ display: 'flex', alignItems: 'center', gap: '8px', background: 'transparent', border: 'none', color: '#8b949e', cursor: 'pointer', fontSize: '14px', padding: 0, width: 'fit-content' }}
                            className="hover:text-white transition-colors"
                        >
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                <line x1="19" y1="12" x2="5" y2="12"></line>
                                <polyline points="12 19 5 12 12 5"></polyline>
                            </svg>
                            Back
                        </button>

                        {/* 1. Header Row */}
                        <div className="inst-header-row">
                            <div>
                                <h1 className="inst-title">INSTRUMENT MANAGEMENT</h1>
                                <p className="inst-subtitle">Real-time symbol synchronization and derivatives lifecycle tracking</p>
                            </div>

                            <div className="inst-header-actions" style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
                                {!isLoadingSummary && summary?.nextCronRun && (
                                    <div style={{ fontSize: '13px', color: '#8b949e', textAlign: 'right' }}>
                                        Next Run: <br />
                                        <strong style={{ color: '#e2e8f0' }}>{summary.nextCronRun}</strong>
                                    </div>
                                )}
                                <button
                                    className="inst-sync-btn"
                                    disabled={status?.running || isTriggering}
                                    onClick={handleTriggerSync}
                                >
                                    {isTriggering || status?.running ? (
                                        <CustomLoader size="sm" color="var(--text-primary)" />
                                    ) : (
                                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                            <polyline points="23 4 23 10 17 10"></polyline>
                                            <polyline points="1 20 1 14 7 14"></polyline>
                                            <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"></path>
                                        </svg>
                                    )}
                                    {status?.running ? 'SYNCING...' : 'REFRESH INSTRUMENTS'}
                                </button>
                            </div>
                        </div>
                    </div>

                    {/* 2. Sync Status Panel */}
                    <div className="inst-status-panel">
                        <div className="inst-status-top">
                            <div className="inst-status-label">INSTRUMENT SYNC STATUS</div>
                            <div className="inst-system-active">
                                <span className="inst-dot"></span> SYSTEM ACTIVE
                            </div>
                        </div>

                        <div className="inst-status-body">
                            {/* Left Side */}
                            <div className="inst-status-left" style={{ justifyContent: 'center' }}>
                                <div className="inst-progress-row" style={{ marginBottom: '8px' }}>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                        <span className="inst-data-streams-label">OVERALL PROGRESS</span>
                                        {status?.running && <CustomLoader size="sm" color="var(--primary-color)" />}
                                    </div>
                                    <span className="inst-progress-percent">{Math.round(progressPercent)}%</span>
                                </div>

                                <div className="inst-progress-bar-bg">
                                    <div className={`inst-progress-fill ${status?.running ? 'syncing' : ''}`} style={{ width: `${progressPercent}%` }}></div>
                                </div>

                                <div className="inst-current-symbol">
                                    CURRENT SYMBOL: {status?.running
                                        ? status?.currentSymbol || 'INITIALIZING...'
                                        : 'IDLE'}
                                </div>
                            </div>

                            {/* Right Side */}
                            <div className="inst-status-right">
                                <div className="inst-stat-col">
                                    <span className="inst-stat-label">LAST SYNC TIME</span>
                                    <span className="inst-stat-value">
                                        {status?.lastSync ? (() => {
                                            const d = new Date(status.lastSync);
                                            return `${d.getHours().toString().padStart(2, '0')}:${d.getMinutes().toString().padStart(2, '0')}:${d.getSeconds().toString().padStart(2, '0')}.${d.getMilliseconds().toString().padStart(3, '0')}`;
                                        })() : '--:--:--.---'}
                                    </span>
                                </div>
                                <div className="inst-stat-col">
                                    <span className="inst-stat-label">STATUS BADGE</span>
                                    <div>
                                        {status?.running ? (
                                            <span className="inst-status-badge bg-running">RUNNING</span>
                                        ) : status?.lastSync ? (
                                            <span className="inst-status-badge bg-success">COMPLETED</span>
                                        ) : (
                                            <span className="inst-status-badge bg-idle">IDLE</span>
                                        )}
                                    </div>
                                </div>
                                <div className="inst-stat-col">
                                    <span className="inst-stat-label">TRIGGERED BY</span>
                                    <span className="inst-stat-value" style={{ textTransform: 'uppercase' }}>
                                        {status?.running ? 'MANUAL' : (history.at(-1)?.triggered_by || '--')}
                                    </span>
                                </div>
                                <div className="inst-stat-col">
                                    <span className="inst-stat-label">TOTAL SYMBOLS</span>
                                    <span className="inst-stat-value">
                                        {status?.totalSymbols || '--'}
                                    </span>
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* 3. Summary Metrics Cards */}
                    <div className="inst-cards-grid">
                        <div className="inst-card">
                            <span className="inst-card-title">TOTAL ACTIVE CONTRACTS</span>
                            {isLoadingSummary ? <div className="skeleton skeleton-value"></div> : <span className="inst-card-value">{summary?.totalActiveContracts?.toLocaleString() || '--'}</span>}
                        </div>
                        <div className="inst-card">
                            <span className="inst-card-title">CURRENT WEEKLY EXPIRY</span>
                            {isLoadingSummary ? <div className="skeleton skeleton-value"></div> : <span className="inst-card-value val-blue">{summary?.currentWeeklyExpiry ? new Date(summary.currentWeeklyExpiry).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: '2-digit' }).toUpperCase().replace(/ /g, '-') : '--'}</span>}
                        </div>
                        <div className="inst-card">
                            <span className="inst-card-title">SYMBOLS SYNCED</span>
                            {isLoadingSummary ? <div className="skeleton skeleton-value"></div> : <span className="inst-card-value">{summary?.symbols?.length || 0}</span>}
                        </div>
                        <div className="inst-card">
                            <span className="inst-card-title">INACTIVE CONTRACTS</span>
                            {isLoadingSummary ? <div className="skeleton skeleton-value"></div> : <span className="inst-card-value">{summary?.inactiveContracts?.toLocaleString() || '--'}</span>}
                        </div>
                        <div className="inst-card">
                            <span className="inst-card-title">LAST SYNC DURATION</span>
                            {isLoadingSummary || history.length === 0 ? <div className="skeleton skeleton-value"></div> : <span className="inst-card-value">{history.at(-1)?.duration_ms ? `${Math.round(history.at(-1)?.duration_ms / 1000)}s` : '--'}</span>}
                        </div>
                    </div>


                    {/* 4. Active Expiries Table */}
                    <div className="inst-table-section">
                        <div className="inst-table-header">
                            <span className="inst-table-title">ACTIVE EXPIRIES</span>
                            <div className="inst-filter-wrap">
                                <span className="inst-filter-label">FILTER SYMBOL</span>
                                <select
                                    className="inst-filter-select"
                                    value={symbolFilter}
                                    onChange={(e) => setSymbolFilter(e.target.value)}
                                >
                                    <option value="">ALL SYMBOLS</option>
                                    {summary?.symbols?.map(sym => (
                                        <option key={sym} value={sym}>{sym}</option>
                                    ))}
                                </select>
                            </div>
                        </div>
                        <div className="inst-table-container">
                            <table className="inst-table">
                                <thead>
                                    <tr>
                                        <th>SYMBOL</th>
                                        <th>EXPIRY DATE</th>
                                        <th>LOT SIZE</th>
                                        <th>CE COUNT</th>
                                        <th>PE COUNT</th>
                                        <th>TOTAL CONTRACTS</th>
                                        <th>STATUS</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {displayedExpiries.length === 0 ? (
                                        <tr>
                                            <td colSpan={7} className="table-empty-state">No active expiries tracked.</td>
                                        </tr>
                                    ) : (
                                        displayedExpiries.map((item, idx) => (
                                            <tr key={idx}>
                                                <td style={{ fontWeight: 600 }}>{item.symbol}</td>
                                                <td>{item.expiry}</td>
                                                <td style={{ color: '#8b949e' }}>{item.lotSize || '--'}</td>
                                                <td>{item.ceCount}</td>
                                                <td>{item.peCount}</td>
                                                <td className="td-blue">{item.total}</td>
                                                <td>
                                                    <span className={`status-active-badge ${item.status === 'ACTIVE' ? 'bg-success' : 'bg-idle'}`}>{item.status}</span>
                                                </td>
                                            </tr>
                                        ))
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </div>

                    {/* 5. Sync History Table */}
                    <div className="inst-table-section">
                        <div className="inst-table-header">
                            <span className="inst-table-title">SYNC HISTORY</span>
                            <div className="inst-filter-wrap">
                                <span className="inst-action-link" style={{ color: '#388bfd', fontSize: '11px', fontWeight: 600, cursor: 'pointer', letterSpacing: '0.05em', textTransform: 'uppercase' }}>VIEW ALL LOGS</span>
                            </div>
                        </div>
                        <div className="inst-table-container">
                            <table className="inst-table">
                                <thead>
                                    <tr>
                                        <th>STARTED AT</th>
                                        <th>COMPLETED AT</th>
                                        <th>STATUS</th>
                                        <th style={{ textAlign: 'right' }}>FETCHED</th>
                                        <th style={{ textAlign: 'right' }}>INSERTED</th>
                                        <th style={{ textAlign: 'right' }}>UPDATED</th>
                                        <th style={{ textAlign: 'right' }}>DURATION</th>
                                        <th>TRIGGER</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {history.length === 0 ? (
                                        <tr>
                                            <td colSpan={8} className="table-empty-state">No sync history available.</td>
                                        </tr>
                                    ) : (
                                        history.slice(0, 10).map((item, idx) => (
                                            <tr key={idx}>
                                                <td style={{ color: '#8b949e', fontFamily: 'monospace', fontSize: '13px' }}>{formatDate(item.started_at)}</td>
                                                <td style={{ color: '#8b949e', fontFamily: 'monospace', fontSize: '13px' }}>{formatDate(item.completed_at)}</td>
                                                <td>
                                                    <span className={`status-active-badge ${item.status === 'SUCCESS' || item.status === 'COMPLETED' ? 'bg-success' : 'bg-failed'}`}>{item.status}</span>
                                                </td>
                                                <td style={{ textAlign: 'right' }}>{item.recordsFetched?.toLocaleString() || '0'}</td>
                                                <td style={{ textAlign: 'right' }}>{item.recordsInserted?.toLocaleString() || '0'}</td>
                                                <td style={{ textAlign: 'right' }}>{item.recordsUpdated?.toLocaleString() || '0'}</td>
                                                <td style={{ textAlign: 'right' }}>{item.duration_ms ? `${(item.duration_ms / 1000).toFixed(1)}s` : '--'}</td>
                                                <td style={{ color: '#8b949e', textTransform: 'uppercase' }}>{item.triggered_by}</td>
                                            </tr>
                                        ))
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </div>

                </div>
            </div>
        </>
    );
}
