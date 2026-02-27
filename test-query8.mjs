import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || '',
  process.env.SUPABASE_SERVICE_ROLE_KEY || ''
);

async function test() {
  const { data, error } = await supabase
    .from('strategy_symbols')
    .select(`
      *,
      strategy:strategy_id(*),
      symbol:symbol_id(id, symbol)
    `)
    .limit(1);
    
  console.log(error || "SUCCESS:", JSON.stringify(data, null, 2));
}

test();
