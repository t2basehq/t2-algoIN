import { createClient } from '@supabase/supabase-js';
import * as dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || '',
  process.env.SUPABASE_SERVICE_ROLE_KEY || ''
);

async function test() {
  const { data, error } = await supabase.rpc('exec_sql', {
    sql_query: "ALTER TABLE strategy_instances ADD CONSTRAINT strategy_instances_symbol_id_fkey FOREIGN KEY (symbol_id) REFERENCES symbols(id);"
  });
    
  console.log('Result:', error || data);
}

test();
