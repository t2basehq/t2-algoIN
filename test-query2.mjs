import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || '',
  process.env.SUPABASE_SERVICE_ROLE_KEY || ''
);

async function test() {
  const { data, error } = await supabase
    .from('trading_sessions')
    .select(`
        *,
        strategy_instances (
            id,
            strategy_id,
            symbol_id,
            status,
            mode,
            symbols ( symbol ),
            strategies ( name, type )
        )
    `)
    .limit(1);
    
  console.log(error || "SUCCESS:");
  if (data) console.log(JSON.stringify(data[0], null, 2));
}

test();
