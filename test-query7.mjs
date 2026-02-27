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
    .select('capital_allocated')
    .limit(1);
    
  console.log(error || "SUCCESS:", data);
}

test();
