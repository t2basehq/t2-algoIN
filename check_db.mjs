import { createClient } from '@supabase/supabase-js';
import * as dotenv from 'dotenv';
dotenv.config();

const client = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
async function run() {
  console.log("Checking DB for underlying_symbol_id:", 'e8c6e7ff-31f5-437d-baec-24956f29085d');
  
  const { data: first5, error: e1 } = await client.from('option_contracts').select('id, strike_price, expiry_date, option_type, is_active').eq('underlying_symbol_id', 'e8c6e7ff-31f5-437d-baec-24956f29085d').limit(5);
  console.log('Error 1:', e1);
  console.log('Sample Data:', first5);
  
  const { data: activeCountData, error: e2 } = await client.from('option_contracts').select('id', { count: 'exact' }).eq('underlying_symbol_id', 'e8c6e7ff-31f5-437d-baec-24956f29085d').eq('is_active', true);
  console.log('Error 2:', e2);
  console.log('Active count:', activeCountData?.length);
  
  const { data: futureExpiries, error: e3 } = await client.from('option_contracts').select('expiry_date').eq('underlying_symbol_id', 'e8c6e7ff-31f5-437d-baec-24956f29085d').gte('expiry_date', '2026-02-01').limit(10);
  console.log('Error 3:', e3);
  console.log('Some future expiries:', futureExpiries);
}
run();
