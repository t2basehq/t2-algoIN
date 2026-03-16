'use client';

import { useState, useEffect, useCallback } from 'react';

interface Session {
  id: string;
  trading_date?: string;
  started_at?: string;
  ended_at?: string;
  opening_balance?: number;
  closing_balance?: number;
  status?: string;
  state?: string;
}

interface Trade {
  id: string;
  trading_session_id?: string;
  zone_group_id?: string;
  entry_price?: number;
  exit_price?: number;
  realized_pnl?: number;
  pnl?: number;
  status?: string;
  exit_reason?: string;
  created_at?: string;
  closed_at?: string;
  updated_at?: string;
  direction?: string;
}

interface Props {
  instanceId: string;
  accessToken: string;
}

function fmt(n?: number) {
  if (n == null) return '—';
  return n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function fmtTime(iso?: string) {
  if (!iso) return '—';
  return new Date(iso).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function fmtDate(iso?: string) {
  if (!iso) return '—';
  const d = new Date(iso);
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

export default function ClosedInstanceData({ instanceId, accessToken }: Props) {
  const [sessions, setSessions] = useState<Session[]>([]);
  const [trades, setTrades] = useState<Trade[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchData = useCallback(async () => {
    if (!instanceId || !accessToken) return;
    setLoading(true);
    setError(null);

    try {
      const [sessRes, tradesRes] = await Promise.all([
        fetch(`/api/v1/strategy-instances/${instanceId}/sessions`, {
          headers: { Authorization: `Bearer ${accessToken}` },
        }),
        fetch(`/api/v1/strategy-instances/${instanceId}/trades`, {
          headers: { Authorization: `Bearer ${accessToken}` },
        }),
      ]);

      if (sessRes.ok) {
        const data = await sessRes.json();
        setSessions(data.sessions || []);
      } else {
        const e = await sessRes.json().catch(() => ({}));
        setError(e.message || 'Failed to fetch sessions');
      }

      if (tradesRes.ok) {
        const data = await tradesRes.json();
        setTrades(data.trades || []);
      }
    } catch (err: any) {
      setError(err.message || 'Network error');
    } finally {
      setLoading(false);
    }
  }, [instanceId, accessToken]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const totalPnl = trades.reduce((acc, t) => acc + (t.realized_pnl ?? t.pnl ?? 0), 0);
  const tpTrades = trades.filter(t => t.exit_reason === 'TARGET_HIT' || t.exit_reason === 'TP_HIT');
  const slTrades = trades.filter(t => t.exit_reason === 'SL_HIT');

  if (loading) {
    return (
      <div style={styles.container}>
        <div style={styles.loadingWrap}>
          <svg style={{ animation: 'spin 1s linear infinite' }} width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#58a6ff" strokeWidth="2.5">
            <path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.59-9.21" />
          </svg>
          <span style={{ color: '#8b949e', fontSize: '14px' }}>Loading session history…</span>
        </div>
        <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
      </div>
    );
  }

  if (error) {
    return (
      <div style={styles.container}>
        <div style={{ color: '#f87171', fontSize: '14px', padding: '16px', textAlign: 'center' }}>
          ⚠ {error}
        </div>
      </div>
    );
  }

  return (
    <div style={styles.container}>
      {/* ─── Header ─── */}
      <div style={styles.sectionHeader}>
        <div style={styles.sectionTitleRow}>
          <div style={styles.closedBadge}>
            <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
              <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
            </svg>
            CLOSED
          </div>
          <h2 style={styles.sectionTitle}>Instance History</h2>
        </div>
        <p style={styles.sectionSubtitle}>All sessions and trades recorded for this strategy instance.</p>
      </div>

      {/* ─── Summary Cards ─── */}
      <div style={styles.summaryRow}>
        <SummaryCard label="Total Sessions" value={String(sessions.length)} color="#58a6ff" />
        <SummaryCard label="Total Trades" value={String(trades.length)} color="#c9d1d9" />
        <SummaryCard label="TP Hits" value={String(tpTrades.length)} color="#10b981" />
        <SummaryCard label="SL Hits" value={String(slTrades.length)} color="#ef4444" />
        <SummaryCard
          label="Total P&L"
          value={`${totalPnl >= 0 ? '+' : ''}${fmt(totalPnl)}`}
          color={totalPnl >= 0 ? '#10b981' : '#ef4444'}
        />
      </div>

      {/* ─── Sessions Table ─── */}
      <div style={styles.tableCard}>
        <div style={styles.tableHeader}>
          <div style={styles.tableTitle}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#58a6ff" strokeWidth="2">
              <rect x="3" y="4" width="18" height="18" rx="2" ry="2" /><line x1="16" y1="2" x2="16" y2="6" /><line x1="8" y1="2" x2="8" y2="6" /><line x1="3" y1="10" x2="21" y2="10" />
            </svg>
            Trading Sessions
          </div>
          <span style={styles.countBadge}>{sessions.length}</span>
        </div>

        {sessions.length === 0 ? (
          <EmptyState message="No trading sessions found for this instance." />
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={styles.table}>
              <thead>
                <tr>
                  {['Trading Date', 'Started', 'Ended', 'Opening Balance', 'Closing Balance', 'Status'].map(col => (
                    <th key={col} style={styles.th}>{col}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sessions.map((s, i) => (
                  <tr key={s.id} style={i % 2 === 0 ? styles.trEven : styles.trOdd}>
                    <td style={styles.td}>{fmtDate(s.trading_date || s.started_at)}</td>
                    <td style={styles.td}>{fmtTime(s.started_at)}</td>
                    <td style={styles.td}>{fmtTime(s.ended_at)}</td>
                    <td style={{ ...styles.td, fontFamily: 'monospace' }}>₹ {fmt(s.opening_balance)}</td>
                    <td style={{ ...styles.td, fontFamily: 'monospace' }}>
                      <span style={{ color: (s.closing_balance ?? 0) >= (s.opening_balance ?? 0) ? '#10b981' : '#ef4444' }}>
                        ₹ {fmt(s.closing_balance)}
                      </span>
                    </td>
                    <td style={styles.td}>
                      <StatusBadge status={s.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ─── Trades Table ─── */}
      <div style={styles.tableCard}>
        <div style={styles.tableHeader}>
          <div style={styles.tableTitle}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#58a6ff" strokeWidth="2">
              <polyline points="22 7 13.5 15.5 8.5 10.5 2 17" /><polyline points="16 7 22 7 22 13" />
            </svg>
            Trades
          </div>
          <span style={styles.countBadge}>{trades.length}</span>
        </div>

        {trades.length === 0 ? (
          <EmptyState message="No trades executed for this instance." />
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={styles.table}>
              <thead>
                <tr>
                  {['#', 'Direction', 'Entry Price', 'Exit Price', 'P&L', 'Exit Reason', 'Entry Time', 'Exit Time'].map(col => (
                    <th key={col} style={styles.th}>{col}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {trades.map((t, i) => {
                  const pnl = t.realized_pnl ?? t.pnl ?? 0;
                  const exitReason = t.exit_reason || '—';
                  const isTP = exitReason === 'TARGET_HIT' || exitReason === 'TP_HIT';
                  const isSL = exitReason === 'SL_HIT';
                  return (
                    <tr key={t.id} style={i % 2 === 0 ? styles.trEven : styles.trOdd}>
                      <td style={{ ...styles.td, color: '#8b949e', fontFamily: 'monospace' }}>#{trades.length - i}</td>
                      <td style={styles.td}>
                        {t.direction ? (
                          <span style={{
                            fontSize: '11px', fontWeight: 700, padding: '2px 8px', borderRadius: '4px',
                            background: t.direction === 'CE' ? 'rgba(16,185,129,0.15)' : 'rgba(239,68,68,0.15)',
                            color: t.direction === 'CE' ? '#10b981' : '#ef4444',
                            border: `1px solid ${t.direction === 'CE' ? 'rgba(16,185,129,0.3)' : 'rgba(239,68,68,0.3)'}`,
                          }}>
                            {t.direction}
                          </span>
                        ) : '—'}
                      </td>
                      <td style={{ ...styles.td, fontFamily: 'monospace' }}>{fmt(t.entry_price)}</td>
                      <td style={{ ...styles.td, fontFamily: 'monospace' }}>{fmt(t.exit_price)}</td>
                      <td style={{ ...styles.td, fontFamily: 'monospace', color: pnl >= 0 ? '#10b981' : '#ef4444', fontWeight: 600 }}>
                        {pnl >= 0 ? '+' : ''}{fmt(pnl)}
                      </td>
                      <td style={styles.td}>
                        <span style={{
                          fontSize: '11px', fontWeight: 700, padding: '2px 8px', borderRadius: '4px',
                          background: isTP ? 'rgba(16,185,129,0.15)' : isSL ? 'rgba(239,68,68,0.15)' : 'rgba(255,255,255,0.05)',
                          color: isTP ? '#10b981' : isSL ? '#ef4444' : '#8b949e',
                          border: `1px solid ${isTP ? 'rgba(16,185,129,0.3)' : isSL ? 'rgba(239,68,68,0.3)' : 'rgba(255,255,255,0.1)'}`,
                        }}>
                          {exitReason.replace(/_/g, ' ')}
                        </span>
                      </td>
                      <td style={{ ...styles.td, color: '#8b949e', fontSize: '12px' }}>{fmtTime(t.created_at)}</td>
                      <td style={{ ...styles.td, color: '#8b949e', fontSize: '12px' }}>{fmtTime(t.closed_at || t.updated_at)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

// ── Sub-components ────────────────────────────────────────────────────────────

function SummaryCard({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <div style={{
      flex: 1, minWidth: '100px', background: '#0d1117', border: '1px solid #30363d',
      borderRadius: '8px', padding: '12px 16px', display: 'flex', flexDirection: 'column', gap: '4px',
    }}>
      <div style={{ fontSize: '11px', color: '#8b949e', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em' }}>{label}</div>
      <div style={{ fontSize: '20px', fontWeight: 700, color, fontFamily: 'monospace' }}>{value}</div>
    </div>
  );
}

function StatusBadge({ status }: { status?: string }) {
  if (!status) return <span style={{ color: '#8b949e' }}>—</span>;
  const isGreen = ['COMPLETED', 'CLOSED', 'ACTIVE'].includes(status.toUpperCase());
  return (
    <span style={{
      fontSize: '11px', fontWeight: 700, padding: '2px 8px', borderRadius: '4px',
      background: isGreen ? 'rgba(16,185,129,0.15)' : 'rgba(255,255,255,0.05)',
      color: isGreen ? '#10b981' : '#8b949e',
      border: `1px solid ${isGreen ? 'rgba(16,185,129,0.3)' : 'rgba(255,255,255,0.1)'}`,
    }}>
      {status}
    </span>
  );
}

function EmptyState({ message }: { message: string }) {
  return (
    <div style={{ padding: '32px', textAlign: 'center', color: '#8b949e', fontSize: '14px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '10px' }}>
      <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" style={{ opacity: 0.4 }}>
        <circle cx="12" cy="12" r="10" /><line x1="12" y1="8" x2="12" y2="12" /><line x1="12" y1="16" x2="12.01" y2="16" />
      </svg>
      {message}
    </div>
  );
}

// ── Styles ────────────────────────────────────────────────────────────────────
const styles: Record<string, React.CSSProperties> = {
  container: {
    marginTop: '32px',
    display: 'flex',
    flexDirection: 'column',
    gap: '16px',
    width: '100%',
  },
  loadingWrap: {
    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '12px',
    padding: '40px', background: '#0d1117', border: '1px solid #30363d', borderRadius: '8px',
  },
  sectionHeader: {
    display: 'flex', flexDirection: 'column', gap: '4px',
  },
  sectionTitleRow: {
    display: 'flex', alignItems: 'center', gap: '10px',
  },
  sectionTitle: {
    margin: 0, fontSize: '20px', fontWeight: 800, color: 'white', letterSpacing: '-0.02em',
  },
  sectionSubtitle: {
    margin: 0, fontSize: '13px', color: '#8b949e',
  },
  closedBadge: {
    display: 'inline-flex', alignItems: 'center', gap: '5px',
    fontSize: '11px', fontWeight: 800, letterSpacing: '0.06em',
    color: '#ef4444', background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.3)',
    padding: '3px 8px', borderRadius: '4px',
  },
  summaryRow: {
    display: 'flex', gap: '12px', flexWrap: 'wrap',
  },
  tableCard: {
    background: '#0d1117', border: '1px solid #30363d', borderRadius: '8px', overflow: 'hidden',
  },
  tableHeader: {
    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
    padding: '12px 16px', borderBottom: '1px solid #21262d', background: '#0d1117',
  },
  tableTitle: {
    display: 'flex', alignItems: 'center', gap: '8px',
    fontSize: '11px', fontWeight: 700, color: '#8b949e', letterSpacing: '0.05em', textTransform: 'uppercase',
  },
  countBadge: {
    fontSize: '11px', fontWeight: 700, color: '#58a6ff', background: 'rgba(88,166,255,0.1)',
    border: '1px solid rgba(88,166,255,0.2)', padding: '2px 8px', borderRadius: '10px',
  },
  table: {
    width: '100%', borderCollapse: 'collapse',
  },
  th: {
    padding: '10px 16px', textAlign: 'left', fontSize: '11px', fontWeight: 700,
    color: '#6e7681', letterSpacing: '0.04em', textTransform: 'uppercase',
    borderBottom: '1px solid #21262d', background: '#010409', whiteSpace: 'nowrap',
  },
  td: {
    padding: '11px 16px', fontSize: '13px', color: '#c9d1d9',
    borderBottom: '1px solid #161b22', whiteSpace: 'nowrap',
  },
  trEven: { background: 'transparent' },
  trOdd: { background: '#010409' },
};
