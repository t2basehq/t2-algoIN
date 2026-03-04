import { createClient } from '@supabase/supabase-js';

const supabase = createClient(
  'https://ygovzonoatfzsyfwpdvd.supabase.co',
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inlnb3Z6b25vYXRmenN5ZndwZHZkIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc1NzU3Mzc0MywiZXhwIjoyMDczMTQ5NzQzfQ.pJThKH_0ER0fm93cdrUiZJcc84NH2jWFVZ2OKBaV-wA'
);

async function seed() {
    const userId = "8ea04dea-2d14-4111-a948-5967260cc762";
    
    // Seed zone group
    const { data: zoneGroup, error: zoneErr } = await supabase.from('zone_groups').insert({
        symbol_id: 'e8c6e7ff-31f5-437d-baec-24956f29085d',
        timeframe: '5min',
        start_time: '2026-03-04T09:00:00Z',
        end_time: '2026-03-04T10:00:00Z',
        high_price: 24000,
        low_price: 23900,
        status: 'ACTIVE'
    }).select().single();

    if (zoneErr) {
       console.log("Failed to create Zone Group:", JSON.stringify(zoneErr, null, 2));
       return;
    }

    // Seed Active Strategy
    const strategyId = "e3c544bd-41b6-4584-838d-ada4bc6601b2";
    await supabase.from('strategy_instances').insert({
        user_id: userId,
        strategy_id: strategyId,
        symbol_id: 'e8c6e7ff-31f5-437d-baec-24956f29085d',
        status: 'ACTIVE',
        mode: 'MOCK',
        state: 'RUNNING',
        lots_per_trade: 2,
        config: { lots_per_trade: 2 }
    });

    // Seed contracts
    const { data: highContract } = await supabase.from('option_contracts').insert({
        symbol_id: 'e8c6e7ff-31f5-437d-baec-24956f29085d',
        security_id: '12345',
        exchange_segment: 'NFO_OPT',
        option_type: 'CE',
        strike_price: 24000,
        expiry_date: '2026-03-05',
        trading_symbol: 'NIFTY26MAR24000CE',
        lot_size: 25,
        tick_size: 0.05
    }).select().single();

    const { data: lowContract } = await supabase.from('option_contracts').insert({
        symbol_id: 'e8c6e7ff-31f5-437d-baec-24956f29085d',
        security_id: '12346',
        exchange_segment: 'NFO_OPT',
        option_type: 'PE',
        strike_price: 23900,
        expiry_date: '2026-03-05',
        trading_symbol: 'NIFTY26MAR23900PE',
        lot_size: 25,
        tick_size: 0.05
    }).select().single();

    // Strike selection
    const { data: selection } = await supabase.from('strike_selections').insert({
        zone_group_id: zoneGroup.id,
        high_option_contract_id: highContract.id,
        low_option_contract_id: lowContract.id,
        high_option_price: 100,
        low_option_price: 150,
        high_sl_price: 80,
        low_sl_price: 120,
        status: 'COMPLETED'
    }).select().single();

    console.log("Mock data created. zone_group_id:", zoneGroup.id);
}

seed().catch(console.error);
