import { createClient } from '@supabase/supabase-js';
import * as dotenv from 'dotenv';
dotenv.config();

const supabaseUrl = process.env.SUPABASE_URL || '';
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY || '';

const supabase = createClient(supabaseUrl, supabaseKey);

async function check() {
    console.log('Fetching active trading sessions...');
    const { data: sessions, error: sessionError } = await supabase
        .from('trading_sessions')
        .select('*')
        .eq('status', 'ACTIVE')
        .order('started_at', { ascending: false })
        .limit(1);

    if (sessionError) {
        console.error('Session Error:', sessionError);
        return;
    }

    if (!sessions || sessions.length === 0) {
        console.log('No active trading sessions found.');
        return;
    }

    const session = sessions[0];
    console.log('Latest Active Session:', session);

    console.log('\nFetching symbol data for session...');
    const { data: symbols, error: symbolError } = await supabase
        .from('symbols')
        .select('*').eq('id', session.symbol_id);

    let symbol = null;
    if (symbols && symbols.length > 0) {
        symbol = symbols[0];
        console.log('Symbol:', symbol.symbol_name);
    }

    console.log(`\nFetching candles for symbol_id: ${session.symbol_id}...`);
    const { data: candles, error: candleError } = await supabase
        .from('candles')
        .select('*')
        .eq('symbol_id', session.symbol_id)
        .order('timestamp', { ascending: false })
        .limit(10);

    if (candleError) {
        console.error('Candle Error:', candleError);
        return;
    }

    console.log('Recent 10 Candles:');
    const chronologicalCandles = [...candles].reverse();
    chronologicalCandles.forEach(c => {
        const isOpenGreen = c.close > c.open;
        console.log(`${c.timestamp} | O: ${c.open}, H: ${c.high}, L: ${c.low}, C: ${c.close} | ${isOpenGreen ? 'GREEN' : 'RED'} | Size: ${c.high - c.low}`);
    });

    console.log('\nFetching zones for session...');
    const { data: zones, error: zoneError } = await supabase
        .from('zones')
        .select('*')
        .eq('trading_session_id', session.id);

    if (zoneError) {
        console.error('Zone Error:', zoneError);
        return;
    }
    console.log('Zones:', zones);

    // Let's test the alignment logic
    const started_at = session.started_at;
    const sessionStartDate = new Date(started_at);
    const minutes = sessionStartDate.getMinutes();
    const remainder = minutes % 5;
    if (remainder !== 0 || sessionStartDate.getSeconds() > 0 || sessionStartDate.getMilliseconds() > 0) {
        sessionStartDate.setMinutes(minutes + (5 - remainder), 0, 0);
    }
    const alignedStartTimeMs = sessionStartDate.getTime();
    console.log(`\nOriginal start time: ${started_at}`);
    console.log(`Aligned start time: ${new Date(alignedStartTimeMs).toISOString()}`);

    console.log('\n--- Simulating Zone Calculation ---');
    const sessionCandles = chronologicalCandles.filter(c => new Date(c.timestamp).getTime() >= alignedStartTimeMs);
    console.log(`Filtered ${sessionCandles.length} candles after aligned time: ${new Date(alignedStartTimeMs).toISOString()}`);

    if (sessionCandles.length < 2) {
        console.warn('Not enough candles.');
        return;
    }

    let found = false;
    for (let i = 1; i < sessionCandles.length; i++) {
        const prev = sessionCandles[i - 1];
        const curr = sessionCandles[i];

        const prevColor = prev.close > prev.open ? 'GREEN' : 'RED';
        const currColor = curr.close > curr.open ? 'GREEN' : 'RED';

        console.log(`Checking pair: ${prev.timestamp} (${prevColor}) -> ${curr.timestamp} (${currColor})`);

        if (prev.close === prev.open || curr.close === curr.open) continue;

        if (prevColor !== currColor) {
            const highestHigh = Math.max(prev.high, curr.high);
            const lowestLow = Math.min(prev.low, curr.low);
            const range = highestHigh - lowestLow;

            console.log(`Color flip found! Range: ${range}`);
            if (range <= 40) {
                console.log(`VALID ZONE PAIR FOUND!`);
                found = true;
                break;
            } else {
                console.log(`Range > 40, skipping.`);
            }
        }
        // Let's test the database insertion directly
        if (found) {
            console.log('\n--- Testing Database Insertion Directly ---');
            try {
                const groupId = 'test-group-' + Date.now();
                const prev = sessionCandles[0];
                const curr = sessionCandles[1];

                const highestHigh = Math.max(prev.high, curr.high);
                const lowestLow = Math.min(prev.low, curr.low);

                const zonesToStore = [];
                zonesToStore.push({
                    trading_session_id: session.id,
                    symbol_id: session.symbol_id,
                    zone_group_id: groupId,
                    timeframe: prev.interval,
                    zone_type: 'HIGH',
                    high: highestHigh,
                    low: null,
                    start_time: prev.timestamp,
                    end_time: curr.timestamp,
                    status: 'ACTIVE'
                });

                zonesToStore.push({
                    trading_session_id: session.id,
                    symbol_id: session.symbol_id,
                    zone_group_id: groupId,
                    timeframe: prev.interval,
                    zone_type: 'LOW',
                    high: null,
                    low: lowestLow,
                    start_time: prev.timestamp,
                    end_time: curr.timestamp,
                    status: 'ACTIVE'
                });

                console.log('Attempting to insert zones:', JSON.stringify(zonesToStore, null, 2));
                const { data, error } = await supabase.from('zones').insert(zonesToStore).select();
                if (error) {
                    console.error('INSERT ERROR:', error);
                } else {
                    console.log('INSERT SUCCESS:', data);

                    // cleanup
                    console.log('Cleaning up test data...');
                    await supabase.from('zones').delete().eq('zone_group_id', groupId);
                }
            } catch (e) {
                console.error('Exception during insert:', e);
            }
        }
    }

    check();
