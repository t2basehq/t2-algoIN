// Mock process.env
process.env.SUPABASE_URL = 'http://localhost';
process.env.SUPABASE_KEY = 'mock';

import { StrategiesService } from './dist/strategies/strategies.service.js';

class MockSupabaseService {
  getClient() {
    return {
      from: (table) => ({
        select: (cols) => ({
          eq: (k, v) => ({
            single: async () => {
              if (table === 'symbols') return { data: { id: v } };
              if (table === 'strategy_instances') return { error: { code: 'PGRST116', message: 'Not found' } };
              return { data: null };
            }
          })
        }),
        insert: (data) => ({
          select: () => ({
            single: async () => ({ data, error: null })
          })
        })
      })
    };
  }
}

async function test() {
  const service = new StrategiesService(new MockSupabaseService() as any);
  const lotsPerTrade = 2; // Simulated input
  
  const result = await service.activateStrategy('user1', 'strat1', 'sym1', lotsPerTrade);
  console.log('Result of insert:', JSON.stringify(result, null, 2));
}

test().catch(console.error);
