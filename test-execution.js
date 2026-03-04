import { createClient } from '@supabase/supabase-js';

const supabase = createClient(
  'https://ygovzonoatfzsyfwpdvd.supabase.co',
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inlnb3Z6b25vYXRmenN5ZndwZHZkIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc1NzU3Mzc0MywiZXhwIjoyMDczMTQ5NzQzfQ.pJThKH_0ER0fm93cdrUiZJcc84NH2jWFVZ2OKBaV-wA'
);

async function test() {
    // 1. Check if ANY zones exist
    const { data: zones } = await supabase.from('zones').select('zone_group_id').not('zone_group_id', 'is', null).limit(1);
    
    if (!zones || zones.length === 0) {
        console.log("No zones exist in db. You must run the live trader or sync option instruments to generate data. Generating fake data locally...");
        const mockZoneId = 'e3c544bd-41b6-4584-838d-ada4bc6601b2';
        await executeTest(mockZoneId);
        return;
    }
    
    console.log("Testing against Zone Group:", zones[0].zone_group_id);
    await executeTest(zones[0].zone_group_id);
}

async function executeTest(zoneGroupId) {
    try {
        console.log("\nTesting POST /api/v1/execution/precompute/:id");
        const res = await fetch(`http://localhost:3000/api/v1/execution/precompute/${zoneGroupId}`, { method: 'POST' });
        const respData = await res.json();
        console.log("Precompute Response:", JSON.stringify(respData, null, 2));
        
        console.log("\nTesting GET /api/v1/execution/plan/:id");
        const getRes = await fetch(`http://localhost:3000/api/v1/execution/plan/${zoneGroupId}`);
        const getPlan = await getRes.json();
        console.log("Fetched Plan from Redis:", JSON.stringify(getPlan, null, 2));
    } catch (e) {
        console.error("Test failed:", e.message);
    }
}

test();
