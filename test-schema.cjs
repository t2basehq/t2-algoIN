import { createClient } from '@supabase/supabase-js';
import * as dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || '',
  process.env.SUPABASE_SERVICE_ROLE_KEY || ''
);

async function test() {
  const { data, error } = await supabase
    .from('strategy_instances')
    .select(`
        id,
        strategy_id,
        symbol_id,
        status,
        mode,
        started_at,
        strategy:strategies(id, name, type, version, description),
        symbol:symbols(id, symbol)
    `)
    .limit(1);
    
  console.log(error || data);
}

test();
