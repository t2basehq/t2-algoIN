/**
 * Dhan Sync Tester Script
 * Run dynamically to test the last captured candle in the DB vs the Dhan API response manually.
 * 
 * Run with: npx ts-node src/scripts/test-dhan-sync.ts
 */

import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module.js';
import { DhanSyncService } from '../services/dhan-sync.service.js';
import { SupabaseService } from '../services/supabase.service.js';
import { Logger } from '@nestjs/common';

async function bootstrap() {
    const logger = new Logger('TestDhanSync');

    // 1. Initialize Nest App context standalone
    const app = await NestFactory.createApplicationContext(AppModule);
    const syncService = app.get(DhanSyncService);
    const supabaseService = app.get(SupabaseService);

    logger.log('--- STARTING MANUAL DHAN SYNC TEST ---');

    // 2. Fire the underlying fetch logic directly
    await syncService.fetchRecentCandles();

    // 3. Inspect the DB to find the most recent candle injected for validation
    logger.log('Checking database for the last inserted row...');

    const client = supabaseService.getServiceRoleClient();
    if (!client) {
        logger.error('No database client available.');
        await app.close();
        return;
    }

    const { data: latestCandles, error } = await client
        .from('candles')
        .select('*')
        .order('timestamp', { ascending: false })
        .limit(1);

    if (error) {
        logger.error('Failed to fetch the latest candle from DB', error);
    } else if (latestCandles && latestCandles.length > 0) {
        const last = latestCandles[0];
        logger.log(`✅ SUCCESS - Latest DB Candle Details:`);
        logger.log(`Symbol ID: ${last.symbol_id}`);
        logger.log(`Timestamp: ${last.timestamp}`);
        logger.log(`Close Price: ${last.close}`);
        logger.log(`High Price: ${last.high}`);
        logger.log(`Low Price: ${last.low}`);
        logger.log(`\n(Please verify these values against your live Dhan charts to confirm a perfect mirror mapping)`);
    } else {
        logger.log('No candles found in the database. Ensure a session is ACTIVE.');
    }

    logger.log('--- TEST COMPLETE ---');
    await app.close();
}

bootstrap();
