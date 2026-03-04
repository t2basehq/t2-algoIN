import { createClient } from '@supabase/supabase-js';

const supabase = createClient(
  'https://ygovzonoatfzsyfwpdvd.supabase.co',
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inlnb3Z6b25vYXRmenN5ZndwZHZkIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc1NzU3Mzc0MywiZXhwIjoyMDczMTQ5NzQzfQ.pJThKH_0ER0fm93cdrUiZJcc84NH2jWFVZ2OKBaV-wA'
);

async function test() {
    console.log("Fetching zone_sl_levels...");
    const { data: slData, error: slErr } = await supabase.from('zone_sl_levels').select('*').limit(1);
    console.log('zone_sl_levels schema:', slData, slErr);
}
test();
