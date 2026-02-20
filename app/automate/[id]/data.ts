export const INSTRUMENTS: Record<string, {
    id: string; abbr: string; name: string; exchange: string;
    price: string; change: string; changeType: 'up' | 'down' | 'neutral';
    status: string; statusType: string;
    vhZone: string; vlZone: string; vhPrice: string; vlPrice: string;
    position: number;
    currentPrice: number;
    distVH: string; distVL: string; clearedAt: string;
    entryPrice: number; slPrice: number; tgtPrice: number;
    lifecycle: 'signal' | 'order' | 'exit' | 'watching';
    trades: {
        time: string; signal: 'LONG' | 'SHORT' | 'PENDING';
        type: string; entry: string; exit: string;
        status: 'completed' | 'stopped' | 'pending';
        pnl: number;
    }[];
    realizedPnl: number; pnlPct: string; tradeCount: number; winRate: number;
    strategyParams: { qty: number; riskPerTrade: number; maxLossDay: number; trailingSL: string };
    alert?: string;
}> = {
    nifty50: {
        id: 'nifty50', abbr: 'NIF', name: 'NIFTY 50', exchange: 'NSE • INDEX',
        price: '19,456.85', change: '+0.8%', changeType: 'up',
        status: 'BOF Active', statusType: 'active',
        vhZone: '+0.2%', vlZone: '-0.5%', vhPrice: '19,500.00', vlPrice: '19,350.00', position: 85,
        currentPrice: 19456.85, distVH: '13.0 pts', distVL: '7.5 pts', clearedAt: '09:45 AM',
        entryPrice: 1142.5, slPrice: 1138.0, tgtPrice: 1151.0,
        lifecycle: 'signal',
        trades: [
            { time: '09:32:15', signal: 'LONG', type: 'Breakout', entry: '1,128.50', exit: '1,134.20', status: 'completed', pnl: 5700 },
            { time: '10:05:42', signal: 'SHORT', type: 'Reversal', entry: '1,136.00', exit: '1,137.50', status: 'stopped', pnl: -1500 },
            { time: '--:--:--', signal: 'PENDING', type: 'Breakout', entry: '--', exit: '--', status: 'pending', pnl: 0 },
        ],
        realizedPnl: 4200, pnlPct: '+0.85%', tradeCount: 2, winRate: 50,
        strategyParams: { qty: 1000, riskPerTrade: 2500, maxLossDay: -10000, trailingSL: '0.5%' },
        alert: 'Sector rotation detected. Pharma index showing weakness relative to Nifty 50.',
    },
    banknifty: {
        id: 'banknifty', abbr: 'BNF', name: 'BANKNIFTY', exchange: 'NSE • INDEX',
        price: '44,512.10', change: '-0.2%', changeType: 'down',
        status: 'Near Zone', statusType: 'near',
        vhZone: '+0.3%', vlZone: '-0.3%', vhPrice: '44,650.00', vlPrice: '44,380.00', position: 52,
        currentPrice: 44512.10, distVH: '22.0 pts', distVL: '18.5 pts', clearedAt: '10:02 AM',
        entryPrice: 44520.0, slPrice: 44380.0, tgtPrice: 44650.0,
        lifecycle: 'watching',
        trades: [
            { time: '09:15:00', signal: 'LONG', type: 'Breakout', entry: '44,200.00', exit: '44,400.00', status: 'completed', pnl: 4000 },
            { time: '--:--:--', signal: 'PENDING', type: 'Near Zone', entry: '--', exit: '--', status: 'pending', pnl: 0 },
        ],
        realizedPnl: 4000, pnlPct: '+0.45%', tradeCount: 1, winRate: 100,
        strategyParams: { qty: 500, riskPerTrade: 3000, maxLossDay: -15000, trailingSL: '0.3%' },
    },
    reliance: {
        id: 'reliance', abbr: 'REL', name: 'RELIANCE', exchange: 'NSE • EQ',
        price: '2,456.85', change: '+1.2%', changeType: 'up',
        status: 'BOF Active', statusType: 'active',
        vhZone: '+0.9%', vlZone: '-1.5%', vhPrice: '2,480.00', vlPrice: '2,420.00', position: 78,
        currentPrice: 2456.85, distVH: '5.0 pts', distVL: '9.0 pts', clearedAt: '09:30 AM',
        entryPrice: 2455.0, slPrice: 2440.0, tgtPrice: 2475.0,
        lifecycle: 'order',
        trades: [
            { time: '09:45:10', signal: 'LONG', type: 'Breakout', entry: '2,430.00', exit: '2,455.00', status: 'completed', pnl: 12500 },
            { time: '--:--:--', signal: 'PENDING', type: 'Fading', entry: '--', exit: '--', status: 'pending', pnl: 0 },
        ],
        realizedPnl: 12500, pnlPct: '+1.03%', tradeCount: 1, winRate: 100,
        strategyParams: { qty: 500, riskPerTrade: 7500, maxLossDay: -25000, trailingSL: '0.5%' },
    },
    infy: {
        id: 'infy', abbr: 'INF', name: 'INFY', exchange: 'NSE • EQ',
        price: '1,480.45', change: '0.0%', changeType: 'neutral',
        status: 'Idle', statusType: 'idle',
        vhZone: '+2.7%', vlZone: '-2.7%', vhPrice: '1,520.00', vlPrice: '1,440.00', position: 50,
        currentPrice: 1480.45, distVH: '39.55 pts', distVL: '40.45 pts', clearedAt: '--',
        entryPrice: 0, slPrice: 0, tgtPrice: 0,
        lifecycle: 'watching',
        trades: [],
        realizedPnl: 0, pnlPct: '0.00%', tradeCount: 0, winRate: 0,
        strategyParams: { qty: 750, riskPerTrade: 2000, maxLossDay: -8000, trailingSL: '0.4%' },
    },
    hdfcbank: {
        id: 'hdfcbank', abbr: 'HDF', name: 'HDFCBANK', exchange: 'NSE • EQ',
        price: '1,602.30', change: '+0.5%', changeType: 'up',
        status: 'Near Zone', statusType: 'near',
        vhZone: '+3.0%', vlZone: '-0.5%', vhPrice: '1,650.00', vlPrice: '1,595.00', position: 20,
        currentPrice: 1602.30, distVH: '47.70 pts', distVL: '7.30 pts', clearedAt: '09:55 AM',
        entryPrice: 1595.0, slPrice: 1585.0, tgtPrice: 1620.0,
        lifecycle: 'watching',
        trades: [
            { time: '10:10:05', signal: 'LONG', type: 'Near Zone', entry: '1,598.00', exit: '--', status: 'pending', pnl: 0 },
        ],
        realizedPnl: 0, pnlPct: '0.00%', tradeCount: 0, winRate: 0,
        strategyParams: { qty: 800, riskPerTrade: 4000, maxLossDay: -16000, trailingSL: '0.5%' },
        alert: 'Banking sector under pressure. FII selling observed in futures.',
    },
};
