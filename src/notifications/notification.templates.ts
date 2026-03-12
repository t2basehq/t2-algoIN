export const NotificationTemplates: Record<string, (data: any) => { title: string; ui?: string; telegram: string }> = {
    // New templates from prompt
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
    SESSION_STARTED: (data: any) => ({
        title: "Session Started",
        ui: `Session Started for ${data.symbol} (${data.strategy})`,
        telegram: `📈 <b>Trading Session Started</b>\n\nSymbol: ${data.symbol}\nStrategy: ${data.strategy}`
    }),
    SESSION_STOPPED: (data: any) => ({
        title: "Session Stopped",
        ui: `Session Stopped for ${data.symbol}`,
        telegram: `🛑 <b>Trading Session Stopped</b>\n\nSymbol: ${data.symbol}`
    }),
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
    BREAKOUT_DETECTED: (data: any) => ({
        title: "Breakout Detected",
        ui: `Breakout (${data.side}) Detected for ${data.symbol} at ₹${data.price}`,
        telegram: `🔥 <b>Breakout Detected</b>\n\nSymbol: ${data.symbol}\nSide: ${data.side}\n\nPrice: ₹${data.price}`
    }),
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
    CRITICAL_ERROR: (data: any) => ({
        title: "System Error",
        ui: `Critical Error in ${data.module}: ${data.message}`,
        telegram: `🚨 <b>System Error</b>\n\nModule: ${data.module}\nError: ${data.message}`
    }),

    // Existing templates preserved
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
