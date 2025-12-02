/**
 * Basic DhanHQ WebSocket Connection Example
 * Reference: https://dhanhq.co/docs/v2/live-market-feed/
 *
 * This is a standalone example showing step-by-step WebSocket connection
 * All values are in this file for easy testing
 *
 * INSTALLATION:
 *   npm install ws
 *   npm install --save-dev @types/ws
 *
 * USAGE (Choose one method):
 *
 * Method 1 - Using tsx (Recommended for ES modules):
 *   npm install -g tsx
 *   tsx basic-dhan-websocket.ts
 *   OR
 *   npx tsx basic-dhan-websocket.ts
 *
 * Method 2 - Using ts-node with ESM loader:
 *   node --loader ts-node/esm basic-dhan-websocket.ts
 *   OR
 *   NODE_OPTIONS="--loader ts-node/esm" npx ts-node basic-dhan-websocket.ts
 *
 * Method 3 - Using npm script (after adding to package.json):
 *   npm run websocket:test
 *
 * Make sure to set your ACCESS_TOKEN and CLIENT_ID in the CONFIG section below!
 */

import WebSocket from 'ws';

// ============================================================================
// STEP 1: Configuration - Set your credentials here
// ============================================================================
const CONFIG = {
    // WebSocket URL
    url: 'wss://api-feed.dhan.co',

    // Required parameters
    version: '2', // Version 2 for DhanHQ v2
    authType: '2', // Default auth type

    // Your credentials (replace with your actual values)
    // Get these from: https://dhanhq.co/docs/v2/authentication/
    accessToken:
        'eyJ0eXAiOiJKV1QiLCJhbGciOiJIUzUxMiJ9.eyJpc3MiOiJkaGFuIiwicGFydG5lcklkIjoiIiwiZXhwIjoxNzY0NzMyNDUwLCJpYXQiOjE3NjQ2NDYwNTAsInRva2VuQ29uc3VtZXJUeXBlIjoiU0VMRiIsIndlYmhvb2tVcmwiOiIiLCJkaGFuQ2xpZW50SWQiOiIxMTA4NjgxMzE0In0.F6NWk7fq1mMxX_pcndBhddNsoaRJViQ81WbSfjfW18pembXnniCIykIbDYgQe5aWwTQfssBUPcKG0b1NcAahyg', // Replace with your access token
    clientId: '1108681314', // Replace with your client ID
};

// ============================================================================
// STEP 2: Build WebSocket URL with query parameters
// ============================================================================
function buildWebSocketUrl(): string {
    const wsUrl = `${CONFIG.url}?version=${CONFIG.version}&token=${CONFIG.accessToken}&clientId=${CONFIG.clientId}&authType=${CONFIG.authType}`;
    console.log(
        '📡 WebSocket URL:',
        wsUrl.replace(CONFIG.accessToken, '***TOKEN***'),
    );
    return wsUrl;
}

// ============================================================================
// STEP 3: Parse Response Header (8 bytes)
// ============================================================================
function parseResponseHeader(buffer: Buffer, offset: number = 0) {
    const responseCode = buffer.readUInt8(offset); // Byte 0
    const messageLength = buffer.readUInt16LE(offset + 1); // Bytes 1-2 (Little Endian)
    const exchangeSegmentByte = buffer.readUInt8(offset + 3); // Byte 3
    const securityId = buffer.readUInt32LE(offset + 4); // Bytes 4-7 (Little Endian)

    // Map exchange segment codes to names
    const exchangeSegmentMap: Record<number, string> = {
        1: 'NSE_EQ',
        2: 'NSE_FNO',
        3: 'BSE_EQ',
        4: 'BSE_FNO',
        5: 'MCX_FO',
        6: 'NCDEX_FO',
    };

    const exchangeSegment =
        exchangeSegmentMap[exchangeSegmentByte] ||
        `UNKNOWN_${exchangeSegmentByte}`;

    return {
        responseCode,
        messageLength,
        exchangeSegment,
        securityId,
    };
}

// ============================================================================
// STEP 4: Parse Ticker Packet (Response Code: 2)
// ============================================================================
function parseTickerPacket(buffer: Buffer) {
    const header = parseResponseHeader(buffer, 0);

    // Header is 8 bytes (0-7), so data starts at offset 8
    // According to docs: Last Traded Price at bytes 9-12, Last Trade Time at bytes 13-16
    // But since header is 8 bytes, we adjust: LTP at 8-11, LTT at 12-15
    const lastTradedPrice = buffer.readFloatLE(8); // Bytes 8-11 (float32, Little Endian)
    const lastTradeTime = buffer.readUInt32LE(12); // Bytes 12-15 (int32, Little Endian)

    const tickerData = {
        type: 'TICKER',
        responseCode: header.responseCode,
        exchangeSegment: header.exchangeSegment,
        securityId: header.securityId,
        lastTradedPrice: parseFloat(lastTradedPrice.toFixed(2)), // Round to 2 decimals
        lastTradeTime,
        lastTradeTimeFormatted: new Date(lastTradeTime * 1000).toISOString(),
        timestamp: new Date().toISOString(),
    };

    // Pretty print for console
    console.log('\n' + '='.repeat(60));
    console.log('📊 TICKER DATA RECEIVED');
    console.log('='.repeat(60));
    console.log(`Security ID: ${tickerData.securityId}`);
    console.log(`Exchange: ${tickerData.exchangeSegment}`);
    console.log(`Last Traded Price: ₹${tickerData.lastTradedPrice}`);
    console.log(`Last Trade Time: ${tickerData.lastTradeTimeFormatted}`);
    console.log(`Received at: ${tickerData.timestamp}`);
    console.log('='.repeat(60) + '\n');

    return tickerData;
}

// ============================================================================
// STEP 5: Parse Quote Packet (Response Code: 4)
// ============================================================================
function parseQuotePacket(buffer: Buffer) {
    const header = parseResponseHeader(buffer, 0);
    const lastTradedPrice = buffer.readFloatLE(9); // Bytes 9-12
    const lastTradedQuantity = buffer.readUInt16LE(13); // Bytes 13-14
    const lastTradeTime = buffer.readUInt32LE(15); // Bytes 15-18
    const averageTradePrice = buffer.readFloatLE(19); // Bytes 19-22
    const volume = buffer.readUInt32LE(23); // Bytes 23-26
    const totalSellQuantity = buffer.readUInt32LE(27); // Bytes 27-30
    const totalBuyQuantity = buffer.readUInt32LE(31); // Bytes 31-34
    const dayOpen = buffer.readFloatLE(35); // Bytes 35-38
    const dayClose = buffer.readFloatLE(39); // Bytes 39-42
    const dayHigh = buffer.readFloatLE(43); // Bytes 43-46
    const dayLow = buffer.readFloatLE(47); // Bytes 47-50

    const quoteData = {
        type: 'QUOTE',
        responseCode: header.responseCode,
        exchangeSegment: header.exchangeSegment,
        securityId: header.securityId,
        lastTradedPrice: parseFloat(lastTradedPrice.toFixed(2)),
        lastTradedQuantity,
        lastTradeTime,
        lastTradeTimeFormatted: new Date(lastTradeTime * 1000).toISOString(),
        averageTradePrice: parseFloat(averageTradePrice.toFixed(2)),
        volume,
        totalSellQuantity,
        totalBuyQuantity,
        dayOpen: parseFloat(dayOpen.toFixed(2)),
        dayClose: parseFloat(dayClose.toFixed(2)),
        dayHigh: parseFloat(dayHigh.toFixed(2)),
        dayLow: parseFloat(dayLow.toFixed(2)),
        timestamp: new Date().toISOString(),
    };

    // Pretty print for console
    console.log('\n' + '='.repeat(60));
    console.log('📈 QUOTE DATA RECEIVED');
    console.log('='.repeat(60));
    console.log(
        `Security ID: ${quoteData.securityId} | Exchange: ${quoteData.exchangeSegment}`,
    );
    console.log(
        `Last Traded Price: ₹${quoteData.lastTradedPrice} | Qty: ${quoteData.lastTradedQuantity}`,
    );
    console.log(
        `Average Price: ₹${quoteData.averageTradePrice} | Volume: ${quoteData.volume.toLocaleString()}`,
    );
    console.log(
        `Buy Qty: ${quoteData.totalBuyQuantity.toLocaleString()} | Sell Qty: ${quoteData.totalSellQuantity.toLocaleString()}`,
    );
    console.log(
        `Day: Open ₹${quoteData.dayOpen} | High ₹${quoteData.dayHigh} | Low ₹${quoteData.dayLow} | Close ₹${quoteData.dayClose}`,
    );
    console.log(`Last Trade Time: ${quoteData.lastTradeTimeFormatted}`);
    console.log(`Received at: ${quoteData.timestamp}`);
    console.log('='.repeat(60) + '\n');

    return quoteData;
}

// ============================================================================
// STEP 6: Parse Previous Close Packet (Response Code: 6)
// ============================================================================
function parsePrevClosePacket(buffer: Buffer) {
    const header = parseResponseHeader(buffer, 0);
    const prevClose = buffer.readFloatLE(9); // Bytes 9-12
    const prevOI = buffer.readUInt32LE(13); // Bytes 13-16

    const prevCloseData = {
        type: 'PREV_CLOSE',
        responseCode: header.responseCode,
        exchangeSegment: header.exchangeSegment,
        securityId: header.securityId,
        prevClose: parseFloat(prevClose.toFixed(2)),
        prevOI,
        timestamp: new Date().toISOString(),
    };

    console.log('\n' + '='.repeat(60));
    console.log('📅 PREVIOUS CLOSE DATA');
    console.log('='.repeat(60));
    console.log(
        `Security ID: ${prevCloseData.securityId} | Exchange: ${prevCloseData.exchangeSegment}`,
    );
    console.log(`Previous Close: ₹${prevCloseData.prevClose}`);
    console.log(
        `Previous Open Interest: ${prevCloseData.prevOI.toLocaleString()}`,
    );
    console.log(`Received at: ${prevCloseData.timestamp}`);
    console.log('='.repeat(60) + '\n');

    return prevCloseData;
}

// ============================================================================
// STEP 7: Parse OI Data Packet (Response Code: 5)
// ============================================================================
function parseOIDataPacket(buffer: Buffer) {
    const header = parseResponseHeader(buffer, 0);
    const openInterest = buffer.readUInt32LE(9); // Bytes 9-12

    const oiData = {
        type: 'OI_DATA',
        responseCode: header.responseCode,
        exchangeSegment: header.exchangeSegment,
        securityId: header.securityId,
        openInterest,
        timestamp: new Date().toISOString(),
    };

    console.log('\n' + '='.repeat(60));
    console.log('📊 OPEN INTEREST DATA');
    console.log('='.repeat(60));
    console.log(
        `Security ID: ${oiData.securityId} | Exchange: ${oiData.exchangeSegment}`,
    );
    console.log(`Open Interest: ${oiData.openInterest.toLocaleString()}`);
    console.log(`Received at: ${oiData.timestamp}`);
    console.log('='.repeat(60) + '\n');

    return oiData;
}

// ============================================================================
// STEP 8: Parse Disconnect Packet (Response Code: 50)
// ============================================================================
function parseDisconnectPacket(buffer: Buffer) {
    const header = parseResponseHeader(buffer, 0);
    const disconnectCode = buffer.readUInt16LE(9); // Bytes 9-10

    const disconnectData = {
        type: 'DISCONNECT',
        responseCode: header.responseCode,
        disconnectCode,
    };

    console.log(
        '🔌 DISCONNECT PACKET:',
        JSON.stringify(disconnectData, null, 2),
    );
    return disconnectData;
}

// ============================================================================
// STEP 8.5: Parse Full Packet Basic Info (Response Code: 8)
// ============================================================================
function parseFullPacketBasic(buffer: Buffer) {
    const header = parseResponseHeader(buffer, 0);
    const lastTradedPrice = buffer.readFloatLE(9); // Bytes 9-12
    const lastTradedQuantity = buffer.readUInt16LE(13); // Bytes 13-14
    const lastTradeTime = buffer.readUInt32LE(15); // Bytes 15-18
    const averageTradePrice = buffer.readFloatLE(19); // Bytes 19-22
    const volume = buffer.readUInt32LE(23); // Bytes 23-26
    const totalSellQuantity = buffer.readUInt32LE(27); // Bytes 27-30
    const totalBuyQuantity = buffer.readUInt32LE(31); // Bytes 31-34
    const openInterest = buffer.readUInt32LE(35); // Bytes 35-38
    const dayOpen = buffer.readFloatLE(47); // Bytes 47-50
    const dayClose = buffer.readFloatLE(51); // Bytes 51-54
    const dayHigh = buffer.readFloatLE(55); // Bytes 55-58
    const dayLow = buffer.readFloatLE(59); // Bytes 59-62

    const fullData = {
        type: 'FULL',
        responseCode: header.responseCode,
        exchangeSegment: header.exchangeSegment,
        securityId: header.securityId,
        lastTradedPrice,
        lastTradedQuantity,
        lastTradeTime,
        lastTradeTimeFormatted: new Date(lastTradeTime * 1000).toISOString(),
        averageTradePrice,
        volume,
        totalSellQuantity,
        totalBuyQuantity,
        openInterest,
        dayOpen,
        dayClose,
        dayHigh,
        dayLow,
        note: 'Full packet includes market depth (5 levels) - showing basic quote data only',
    };

    console.log('📊 FULL PACKET DATA:', JSON.stringify(fullData, null, 2));
    return fullData;
}

// ============================================================================
// STEP 9: Handle incoming binary messages
// ============================================================================
function handleMessage(buffer: Buffer) {
    if (buffer.length < 8) {
        console.warn('⚠️  Message too short:', buffer.length, 'bytes');
        console.log('   Buffer content:', buffer.toString('hex'));
        return;
    }

    const responseCode = buffer.readUInt8(0);

    console.log(
        `📦 Processing message - Response Code: ${responseCode}, Size: ${buffer.length} bytes`,
    );

    try {
        switch (responseCode) {
            case 2: // Ticker Packet
                console.log('   → Parsing as TICKER packet');
                parseTickerPacket(buffer);
                break;
            case 4: // Quote Packet
                console.log('   → Parsing as QUOTE packet');
                parseQuotePacket(buffer);
                break;
            case 5: // OI Data Packet
                console.log('   → Parsing as OI DATA packet');
                parseOIDataPacket(buffer);
                break;
            case 6: // Previous Close Packet
                console.log('   → Parsing as PREVIOUS CLOSE packet');
                parsePrevClosePacket(buffer);
                break;
            case 8: // Full Packet (with market depth)
                console.log('   → FULL PACKET received (parsing basic info)');
                parseFullPacketBasic(buffer);
                break;
            case 50: // Disconnect Packet
                console.log('   → Parsing as DISCONNECT packet');
                parseDisconnectPacket(buffer);
                break;
            default:
                console.warn(`⚠️  Unknown response code: ${responseCode}`);
                console.log('   Raw buffer (hex):', buffer.toString('hex'));
                console.log(
                    '   Raw buffer (first 20 bytes):',
                    Array.from(buffer.slice(0, 20))
                        .map((b) => `0x${b.toString(16).padStart(2, '0')}`)
                        .join(' '),
                );
        }
    } catch (error: any) {
        console.error('❌ Error parsing message:', error.message);
        console.error('   Response Code:', responseCode);
        console.error('   Buffer length:', buffer.length);
        console.error('   Buffer (hex):', buffer.toString('hex'));
    }
}

// ============================================================================
// STEP 10: Subscribe to instruments
// ============================================================================
function subscribeToInstruments(ws: WebSocket) {
    // Example: Subscribe to NSE Equity (RELIANCE - Security ID: 1333)
    // You can find Security IDs at: https://dhanhq.co/docs/v2/instruments/

    const subscribeRequest = {
        RequestCode: 15, // 4 = Quote Data (see docs for other codes: 1=Ticker, 2=Quote, 3=Full)
        InstrumentCount: 1,
        InstrumentList: [
            {
                ExchangeSegment: 'IDX_I',
                SecurityId: '13', // RELIANCE
            },
        ],
    };

    console.log(
        '\n📤 Sending subscription request:',
        JSON.stringify(subscribeRequest, null, 2),
    );
    ws.send(JSON.stringify(subscribeRequest));
    console.log('✅ Subscription request sent!');
}

// ============================================================================
// STEP 11: Main connection function
// ============================================================================
function connectToDhanWebSocket() {
    console.log('🚀 Starting DhanHQ WebSocket Connection...\n');

    // Validate credentials
    if (
        !CONFIG.accessToken ||
        CONFIG.accessToken === 'YOUR_ACCESS_TOKEN_HERE'
    ) {
        console.error('❌ ERROR: Please set your ACCESS_TOKEN in CONFIG');
        return;
    }

    if (!CONFIG.clientId || CONFIG.clientId === 'YOUR_CLIENT_ID_HERE') {
        console.error('❌ ERROR: Please set your CLIENT_ID in CONFIG');
        return;
    }

    // Build WebSocket URL
    const wsUrl = buildWebSocketUrl();

    // Create WebSocket connection
    console.log('🔌 Creating WebSocket connection...');
    const ws = new WebSocket(wsUrl);

    // ========================================================================
    // STEP 12: Handle connection events
    // ========================================================================

    // Connection opened
    ws.on('open', () => {
        console.log('\n✅ WebSocket connected successfully!');
        console.log('⏳ Waiting for market data...\n');

        // Subscribe to instruments after connection is established
        setTimeout(() => {
            subscribeToInstruments(ws);
        }, 1000); // Wait 1 second after connection
    });

    // Receive messages (binary format)
    ws.on('message', (data: WebSocket.Data) => {
        if (!Buffer.isBuffer(data)) {
            console.warn('⚠️  Received non-binary message:', typeof data);
            console.log('Raw data:', data);
            return;
        }

        const buffer = data as Buffer;

        // Log every message received (for debugging)
        console.log(`\n📨 Message received: ${buffer.length} bytes`);

        // Show first few bytes for debugging
        if (buffer.length > 0) {
            const preview = Array.from(
                buffer.slice(0, Math.min(20, buffer.length)),
            )
                .map((b) => `0x${b.toString(16).padStart(2, '0')}`)
                .join(' ');
            console.log(
                `   First bytes: ${preview}${buffer.length > 20 ? '...' : ''}`,
            );
        }

        handleMessage(buffer);
    });

    // Handle errors
    ws.on('error', (error: Error) => {
        console.error('\n❌ WebSocket error:', error.message);
        console.error('Error details:', error);
    });

    // Handle connection close
    ws.on('close', (code: number, reason: Buffer) => {
        const reasonStr = reason.toString() || 'No reason provided';
        console.log(
            `\n🔌 WebSocket closed: Code ${code}, Reason: ${reasonStr}`,
        );

        if (code === 1006) {
            console.error(
                '❌ Abnormal closure - This usually indicates authentication failure.',
            );
            console.error(
                '   Please check your ACCESS_TOKEN and CLIENT_ID are correct.',
            );
        }
    });

    // Handle ping from server (keep connection alive)
    ws.on('ping', () => {
        console.log('🏓 Ping received from server');
        // WebSocket library automatically sends pong
    });

    ws.on('pong', () => {
        console.log('🏓 Pong sent to server');
    });

    // Return WebSocket instance for manual control
    return ws;
}

// ============================================================================
// STEP 13: Run the connection
// ============================================================================
// Run when executed directly
console.log('='.repeat(60));
console.log('  DhanHQ WebSocket Basic Connection Example');
console.log('='.repeat(60));
console.log('');

const ws = connectToDhanWebSocket();

// Graceful shutdown
process.on('SIGINT', () => {
    console.log('\n\n🛑 Shutting down...');
    if (ws) {
        // Send disconnect request
        const disconnectRequest = { RequestCode: 12 };
        if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify(disconnectRequest));
        }
        ws.close();
    }
    process.exit(0);
});

// Export for use in other files
export { connectToDhanWebSocket, CONFIG };
