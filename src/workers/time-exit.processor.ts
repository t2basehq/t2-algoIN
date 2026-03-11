import { Worker } from 'bullmq';
import { redisConnection } from '../redis/redis.config.js';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module.js';
import { TradeExitService } from '../services/trade-exit.service.js';
import { SupabaseService } from '../services/supabase.service.js';

async function bootstrap() {
    console.log("Starting Time Exit Worker...");
    const app = await NestFactory.createApplicationContext(AppModule);
    
    // We intentionally let it throw if services are missing to fail fast
    const tradeExitService = app.get(TradeExitService);
    const supabaseService = app.get(SupabaseService);

    new Worker(
        'trade-time-exit',
        async (job) => {
            const { tradeId } = job.data;
            console.log(`Processing time-exit job for trade: ${tradeId}`);
            
            const client = supabaseService.getAdminClient();
            if (!client) {
                console.error("No database client available in worker.");
                return;
            }

            const { data: trade, error } = await client
                .from('trades')
                .select('*')
                .eq('id', tradeId)
                .single();

            if (error || !trade) {
                console.error(`Trade ${tradeId} not found. Skipping time exit.`);
                return;
            }

            if (trade.status !== "ACTIVE") {
                console.log(`Trade ${tradeId} is not ACTIVE (status: ${trade.status}). Skipping time exit.`);
                return;
            }

            await tradeExitService.executeExit(trade, "TIME_EXIT");
            console.log(`Successfully completed time exit for trade: ${tradeId}`);
        },
        { connection: redisConnection as any }
    );
}

bootstrap().catch(err => {
    console.error("Failed to start Time Exit Worker", err);
    process.exit(1);
});
