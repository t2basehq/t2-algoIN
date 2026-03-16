const { createClient } = require('@supabase/supabase-js');
require('dotenv').config({ path: '.env.local' });

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const supabase = createClient(supabaseUrl, supabaseKey);

async function check() {
  console.log('--- Strategies ---');
  let s = await supabase.from('strategies').select('id, name');
  console.log(s.data);

  console.log('\n--- Strategy Instances ---');
  let si = await supabase.from('strategy_instances').select('id, strategy_id, user_id');
  console.log(si.data);

  console.log('\n--- Trading Sessions ---');
  let ses = await supabase.from('trading_sessions').select('id, strategy_id, user_id').limit(5);
  console.log(ses.data);

  console.log('\n--- Trades ---');
  let t = await supabase.from('trades').select('id, strategy_instance_id, trading_session_id, is_win, pnl, breakout_side, entry_price, exit_price').limit(5);
  console.log(t.data);
}

check().catch(console.error);
