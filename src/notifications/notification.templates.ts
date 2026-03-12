export const NotificationTemplates: Record<string, (data: any) => { title: string; ui?: string; telegram: string }> = {
    // ── SYSTEM ─────────────────────────────────────────────────────────────────
    SYSTEM_STARTED: (data: any) => ({
        title: "Trading Engine Started",
        ui: `Trading Engine Started (Env: ${data.env})`,
        telegram: `🟢 <b>Trading Engine Started</b>\n\nEnvironment: ${data.env}`
    }),
    SYSTEM_STOPPED: (data: any) => ({
        title: "System Stopped",
        ui: "Trading Engine Stopped",
        telegram: `🔴 <b>Trading Engine Stopped</b>`
    }),
    WEBSOCKET_CONNECTED: (data: any) => ({
        title: "Web Socket Connected",
        ui: `Web Socket Connected (${data.broker})`,
        telegram: `📡 <b>Web Socket Connected</b>\n\nBroker: ${data.broker}`
    }),
    WEBSOCKET_DISCONNECTED: (data: any) => ({
        title: "Web Socket Disconnected",
        ui: `Web Socket Disconnected (${data.broker})`,
        telegram: `⚠️ <b>Web Socket Disconnected</b>\n\nBroker: ${data.broker}`
    }),

    // ── SESSION ─────────────────────────────────────────────────────────────────
    SESSION_STARTED: (data: any) => ({
        title: "Trading Session Started",
        ui: `Session Started — ${data.symbol} (${data.strategy})`,
        telegram: `🚀 <b>Trading Session Started</b>\n\nStrategy: ${data.strategy || 'N/A'}\nSymbol: ${data.symbol || 'N/A'}\nStart Time: ${data.start_time || new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}\n\nEngine initialized and waiting for zones.`
    }),

    SESSION_STOPPED: (data: any) => ({
        title: "Trading Session Completed",
        ui: `Session Completed — Trades: ${data.total_trades || 0} | PnL: ₹${data.pnl ?? 0}`,
        telegram: `📉 <b>Trading Session Completed</b>\n\n📊 Trades: ${data.total_trades ?? 0}\n✅ Wins: ${data.wins ?? 0}\n❌ Losses: ${data.losses ?? 0}\n\n💰 Total PnL: ₹${data.pnl ?? 0}`
    }),

    // ── ZONE ────────────────────────────────────────────────────────────────────
    ZONE_CREATED: (data: any) => ({
        title: "New Zone",
        ui: `New Zone for ${data.symbol} (H: ${data.high}, L: ${data.low})`,
        telegram: `📊 <b>New Zone Identified</b>\n\nSymbol: ${data.symbol}\n\nHigh: ${data.high}\nLow: ${data.low}`
    }),

    ZONE_CONSUMED: (data: any) => ({
        title: "Zone Consumed",
        ui: `Zone Consumed for ${data.symbol}`,
        telegram: `👻 <b>Zone Consumed</b>\n\nSymbol: ${data.symbol}`
    }),

    ZONE_READY: (data: any) => ({
        title: "Zone Ready",
        ui: `Zone Ready — ${data.symbol} | HIGH ${data.ce_strike} CE | LOW ${data.pe_strike} PE`,
        telegram: [
            `📊 <b>Zone Ready</b>`,
            ``,
            `Symbol: ${data.symbol || 'N/A'}`,
            ``,
            `Zone High: ${data.zone_high ?? 'N/A'}`,
            `Zone Low: ${data.zone_low ?? 'N/A'}`,
            ``,
            `📌 <b>Prepared Trades</b>`,
            ``,
            `📈 HIGH Breakout`,
            `Strike: ${data.ce_strike ?? 'N/A'} CE`,
            `SL: ₹${data.ce_sl ?? 'N/A'}`,
            ``,
            `📉 LOW Breakout`,
            `Strike: ${data.pe_strike ?? 'N/A'} PE`,
            `SL: ₹${data.pe_sl ?? 'N/A'}`,
            ``,
            `⏳ Engine waiting for breakout.`
        ].join('\n')
    }),

    // ── BREAKOUT ─────────────────────────────────────────────────────────────────
    BREAKOUT_DETECTED: (data: any) => ({
        title: "Breakout Detected",
        ui: `Breakout (${data.side}) for ${data.symbol} @ ₹${data.spot_price ?? data.price}`,
        telegram: [
            `⚡ <b>Breakout Detected</b>`,
            ``,
            `Symbol: ${data.symbol || 'N/A'}`,
            `Side: ${data.side || 'N/A'}`,
            ``,
            `Spot Price: ₹${data.spot_price ?? data.price ?? 'N/A'}`,
            ``,
            `🔄 Executing trade...`
        ].join('\n')
    }),

    // ── TRADE ─────────────────────────────────────────────────────────────────────
    TRADE_CREATED: (data: any) => ({
        title: "Trade Created",
        ui: `Trade created for ${data.symbol}`,
        telegram: `🚀 <b>Trade Created</b>\n\nSymbol: ${data.symbol}\nEntry: ₹${data.entry || data.price}\n\nStop Loss: ₹${data.sl || data.stopLoss}\nQuantity: ${data.qty || data.quantity}`
    }),

    TRADE_EXECUTED: (data: any) => ({
        title: "Trade Executed",
        ui: `Trade executed for ${data.symbol} at ₹${data.price}`,
        telegram: `⚡ <b>Trade Executed</b>\n\nSymbol: ${data.symbol}\nPrice: ₹${data.price}\nQuantity: ${data.qty}`
    }),

    /**
     * TRADE_RESULT — unified TP / SL result.
     * data.reason: 'TARGET_HIT' | 'STOP_LOSS' | 'TIME_EXIT'
     */
    TRADE_RESULT: (data: any) => {
        const isTP = data.reason === 'TARGET_HIT' || data.reason === 'TARGET';
        const isSL = data.reason === 'STOP_LOSS' || data.reason === 'SL';
        const emoji = isTP ? '✅' : '❌';
        const label = isTP ? 'TARGET HIT' : isSL ? 'STOP LOSS' : (data.reason || 'CLOSED');

        return {
            title: `Trade Closed (${label})`,
            ui: `Trade ${label} — ${data.symbol} | PnL: ₹${data.pnl ?? 0}`,
            telegram: [
                `${emoji} <b>Trade Closed (${label})</b>`,
                ``,
                `Symbol: ${data.symbol || 'N/A'}`,
                `Side: ${data.side || 'N/A'}`,
                ``,
                `Entry: ₹${data.entry_price ?? 'N/A'}`,
                `Exit: ₹${data.exit_price ?? 'N/A'}`,
                ``,
                `${isTP ? '💰' : '💸'} PnL: ₹${data.pnl ?? 0}`
            ].join('\n')
        };
    },

    STOP_LOSS_HIT: (data: any) => ({
        title: "Stop Loss Hit",
        ui: `Stop Loss Hit for ${data.symbol}`,
        telegram: `🛑 <b>Stop Loss Hit</b>\n\nSymbol: ${data.symbol}\n\nEntry: ₹${data.entry}\nExit: ₹${data.exit}\n\nPnL: ₹${data.pnl}`
    }),

    TARGET_HIT: (data: any) => ({
        title: "Target Hit",
        ui: `Target hit for ${data.symbol}`,
        telegram: `🎯 <b>Target Hit</b>\n\nSymbol: ${data.symbol}\n\nEntry: ₹${data.entry}\nExit: ₹${data.exit}\n\nPnL: ₹${data.pnl}`
    }),

    TIME_EXIT: (data: any) => ({
        title: "Time Exit",
        ui: `Time Exit for ${data.symbol}`,
        telegram: `⏳ <b>Trade Closed (Time Exit)</b>\n\nSymbol: ${data.symbol}\n\nEntry: ₹${data.entry}\nExit: ₹${data.exit}\n\nPnL: ₹${data.pnl}`
    }),

    // ── ERRORS ────────────────────────────────────────────────────────────────────
    CRITICAL_ERROR: (data: any) => ({
        title: "Critical Engine Error",
        ui: `Critical Error at [${data.stage || data.module || 'UNKNOWN'}]: ${data.message}`,
        telegram: [
            `🚨 <b>CRITICAL ENGINE ERROR</b>`,
            ``,
            `Stage: ${data.stage || data.module || 'UNKNOWN'}`,
            ``,
            `❗ Error:`,
            `${data.message || 'Unknown error'}`,
            ``,
            `🛑 Engine halted for safety.`
        ].join('\n')
    }),

    INSTRUMENT_SYNC_FAILED: (data: any) => ({
        title: "Sync Failed",
        ui: `Instrument Sync Failed for ${data.symbol}`,
        telegram: `❌ <b>Instrument Sync Failed</b>\n\nSymbol: ${data.symbol}\nError: ${data.error}`
    }),

    INSTRUMENT_SYNC_SUCCESS: (data: any) => ({
        title: "Sync Success",
        ui: `Instrument Sync Successful for ${data.symbol}`,
        telegram: `✅ <b>Instrument Sync Success</b>\n\nSymbol: ${data.symbol}`
    }),

    // ── LEGACY / CUSTOM ────────────────────────────────────────────────────────────
    ORDER_FILLED: (data: any) => ({
        title: 'Order Filled',
        ui: `Order ${data.orderId} filled for ${data.symbol || data.tradingSymbol} at ₹${data.price || data.averagePrice}`,
        telegram: `✅ <b>Order Filled</b>\n\nSymbol: ${data.symbol || data.tradingSymbol}\nOrder ID: ${data.orderId}\nPrice: ₹${data.price || data.averagePrice}\nQuantity: ${data.quantity || data.filledQuantity}\nStatus: ${data.status || data.orderStatus}`
    }),
    SYSTEM_EVENT: (data: any) => ({
        title: data.title || 'System Notification',
        ui: data.message || `System event occurred`,
        telegram: `ℹ️ <b>${data.title || 'System Notification'}</b>\n\n${data.message}`
    }),
    TOKEN_EVENT: (data: any) => ({
        title: data.title || 'Token Event',
        ui: data.message || `Token event occurred`,
        telegram: `🔑 <b>${data.title || 'Token Event'}</b>\n\n${data.message}`
    }),
    SWING_TP_HIT: (data: any) => ({
        title: `Target ${data.tpLevel || 'Hit'}`,
        ui: `Target ${data.tpLevel || 'Hit'} for ${data.symbol || data.tradingSymbol} at ₹${data.price || data.swingValue}`,
        telegram: `🎯 <b>Swing Target Hit - ${data.tpLevel}</b>\n\nSymbol: ${data.symbol || data.tradingSymbol}\nSpot Price: ₹${data.price || data.spotPrice}\nSwing Value: ₹${data.swingValue}\nOrder Security Price: ${data.orderSecurityPrice ? '₹' + data.orderSecurityPrice : 'N/A'}`
    }),
    ERROR_EVENT: (data: any) => ({
        title: data.title || 'Error',
        ui: data.message || `Error occurred`,
        telegram: `❌ <b>${data.title || 'Error'}</b>\n\n${data.message}\n${data.step ? `Step: ${data.step}` : ''}\n${data.symbol ? `Symbol: ${data.symbol}` : ''}`
    }),
    WEBSOCKET_EVENT: (data: any) => ({
        title: data.title || 'WebSocket Event',
        ui: data.message || `WebSocket event occurred`,
        telegram: `🔌 <b>WebSocket ${data.status || 'Event'}</b>\n\n${data.message}`
    }),
    CUSTOM: (data: any) => ({
        title: data.title || 'Notification',
        ui: data.uiMessage || data.message || 'Custom Notification',
        telegram: data.telegramMessage || `🔔 <b>${data.title || 'Notification'}</b>\n\n${data.message}`
    }),
};
