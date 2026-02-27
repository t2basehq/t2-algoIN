import { createClient } from '@supabase/supabase-js';
import * as dotenv from 'dotenv';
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
        strategy_instance:strategy_instances (
            id,
            strategy_id,
            symbol_id,
            status,
            mode,
            symbol:symbols (
                symbol
            ),
            strategy:strategies (
                name,
                type
            )
        )
    `)
    .limit(1);
    
  console.log(error || data);
}

test();
