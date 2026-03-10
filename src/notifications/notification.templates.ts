export const NotificationTemplates: Record<string, (data: any) => { title: string; ui: string; telegram: string }> = {
    ORDER_FILLED: (data: any) => ({
        title: 'Order Filled',
        ui: `Order ${data.orderId} filled for ${data.symbol || data.tradingSymbol} at ₹${data.price || data.averagePrice}`,
        telegram: `
✅ <b>Order Filled</b>

Symbol: ${data.symbol || data.tradingSymbol}
Order ID: ${data.orderId}
Price: ₹${data.price || data.averagePrice}
Quantity: ${data.quantity || data.filledQuantity}
Status: ${data.status || data.orderStatus}
`,
    }),

    TRADE_CREATED: (data: any) => ({
        title: 'Trade Created',
        ui: `Trade created for ${data.symbol || data.tradingSymbol}`,
        telegram: `
🚀 <b>Trade Created</b>

Symbol: ${data.symbol || data.tradingSymbol}
Entry: ₹${data.entry || data.price}
SL: ₹${data.sl || data.stopLoss}
Target: ₹${data.target || data.takeProfit}
`,
    }),

    TARGET_HIT: (data: any) => ({
        title: 'Target Hit',
        ui: `Target hit for ${data.symbol || data.tradingSymbol}`,
        telegram: `
🎯 <b>Target Hit</b>

Symbol: ${data.symbol || data.tradingSymbol}
Price: ₹${data.price || data.spotPrice}
Target Type: ${data.tpType || 'Target'}
`,
    }),

    SYSTEM_EVENT: (data: any) => ({
        title: data.title || 'System Notification',
        ui: data.message || `System event occurred`,
        telegram: `
ℹ️ <b>${data.title || 'System Notification'}</b>

${data.message}
`,
    }),

    TOKEN_EVENT: (data: any) => ({
        title: data.title || 'Token Event',
        ui: data.message || `Token event occurred`,
        telegram: `
🔑 <b>${data.title || 'Token Event'}</b>

${data.message}
`,
    }),

    SWING_TP_HIT: (data: any) => ({
        title: `Target ${data.tpLevel || 'Hit'}`,
        ui: `Target ${data.tpLevel || 'Hit'} for ${data.symbol || data.tradingSymbol} at ₹${data.price || data.swingValue}`,
        telegram: `
🎯 <b>Swing Target Hit - ${data.tpLevel}</b>

Symbol: ${data.symbol || data.tradingSymbol}
Spot Price: ₹${data.price || data.spotPrice}
Swing Value: ₹${data.swingValue}
Order Security Price: ${data.orderSecurityPrice ? '₹' + data.orderSecurityPrice : 'N/A'}
`,
    }),

    ERROR_EVENT: (data: any) => ({
        title: data.title || 'Error',
        ui: data.message || `Error occurred`,
        telegram: `
❌ <b>${data.title || 'Error'}</b>

${data.message}
${data.step ? `Step: ${data.step}` : ''}
${data.symbol ? `Symbol: ${data.symbol}` : ''}
`,
    }),

    WEBSOCKET_EVENT: (data: any) => ({
        title: data.title || 'WebSocket Event',
        ui: data.message || `WebSocket event occurred`,
        telegram: `
🔌 <b>WebSocket ${data.status || 'Event'}</b>

${data.message}
`,
    }),

    CUSTOM: (data: any) => ({
        title: data.title || 'Notification',
        ui: data.uiMessage || data.message || 'Custom Notification',
        telegram: data.telegramMessage || `
🔔 <b>${data.title || 'Notification'}</b>

${data.message}
`,
    }),
};
