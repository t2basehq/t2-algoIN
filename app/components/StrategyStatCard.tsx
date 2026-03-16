'use client';

import Link from 'next/link';

interface StrategyStatCardProps {
    strategyId: string;
    strategyName: string;
    totalTrades: number;
    winRate: number;
}

export default function StrategyStatCard({
    strategyId,
    strategyName,
    totalTrades,
    winRate,
}: StrategyStatCardProps) {
    const isTwin = strategyName.toUpperCase().includes('TWIN');
    const urlSafeName = encodeURIComponent(strategyName);
    const href = `/automate?strategy=${urlSafeName}${isTwin ? '&twin=true' : ''}`;
    return (
        <Link href={href} style={{ textDecoration: 'none' }}>
            <div className="strategy-stat-card-wrapper" style={{ padding: '1.5rem', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
                <div className="card-header" style={{ marginBottom: '1.5rem' }}>
                    <h2 style={{ fontSize: '1.25rem', margin: 0, background: 'var(--gradient-primary)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>{strategyName}</h2>
                </div>
                <div className="card-content">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div style={{ display: 'flex', flexDirection: 'column' }}>
                            <span style={{ fontSize: '0.875rem', color: 'var(--text-tertiary)', marginBottom: '0.25rem' }}>Total Trades</span>
                            <span style={{ fontSize: '1.5rem', fontWeight: 600, color: 'var(--text-primary)' }}>{totalTrades}</span>
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end' }}>
                            <span style={{ fontSize: '0.875rem', color: 'var(--text-tertiary)', marginBottom: '0.25rem' }}>Win Rate</span>
                            <span style={{ fontSize: '1.5rem', fontWeight: 600, color: winRate >= 50 ? 'var(--success-color)' : 'var(--danger-color)' }}>
                                {winRate}%
                            </span>
                        </div>
                    </div>
                </div>
            </div>
        </Link>
    );
}
