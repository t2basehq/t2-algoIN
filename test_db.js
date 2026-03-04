import { createClient } from '@supabase/supabase-js';

const supabase = createClient(
  'https://ygovzonoatfzsyfwpdvd.supabase.co',
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inlnb3Z6b25vYXRmenN5ZndwZHZkIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc1NzU3Mzc0MywiZXhwIjoyMDczMTQ5NzQzfQ.pJThKH_0ER0fm93cdrUiZJcc84NH2jWFVZ2OKBaV-wA'
);

async function check() {
  const { data, error } = await supabase
    .from('strategy_instances')
    .select('id, user_id, config, state, status, started_at')
    .order('started_at', { ascending: false })
    .limit(5);

  if (error) {
    console.error('Error:', error);
    return;
  }
  
  console.log('Latest instances from DB:');
  console.log(JSON.stringify(data, null, 2));
}

check();
