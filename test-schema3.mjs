import { createClient } from '@supabase/supabase-js';
import * as dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || '',
  process.env.SUPABASE_SERVICE_ROLE_KEY || ''
);

async function test() {
  const { data: instances, error } = await supabase
    .from('strategy_instances')
    .select(`
      id,
      status,
      mode,
      started_at,
      symbol_id,
      strategy:strategy_id(id, name, type, version, description)
    `)
    .limit(1);
    
  if (error) {
    console.error('Error fetching strategy instances:', error);
    return;
  }
  
  if (!instances || instances.length === 0) {
    console.log('No instances found.');
    return;
  }
  
  const symbolIds = [...new Set(instances.map(i => i.symbol_id).filter(Boolean))];
  let symbolMap = new Map();
  
  if (symbolIds.length > 0) {
    const { data: symbolsData, error: symError } = await supabase
      .from('symbols')
      .select('id, symbol')
      .in('id', symbolIds);
      
    if (symError) {
      console.error('Error fetching symbols:', symError);
      return;
    }
      
    if (symbolsData) {
      symbolsData.forEach(sym => symbolMap.set(sym.id, sym.symbol));
    }
  }

  const result = instances.map(inst => ({
    ...inst,
    symbol_name: symbolMap.get(inst.symbol_id) || 'Unknown',
  }));
  
  console.log('Successfully fetched and mapped:', JSON.stringify(result, null, 2));
}

test();
