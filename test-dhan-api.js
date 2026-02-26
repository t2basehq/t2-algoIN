import fetch from 'node-fetch';
import { createClient } from '@supabase/supabase-js';

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
const client = createClient(url, key);

async function run() {
    const { data: profiles } = await client
      .from('profiles')
      .select('dhan_access_token')
      .not('dhan_access_token', 'is', null)
      .limit(1);

    let token = profiles[0].dhan_access_token;
    // We mock the token manually if decrypt fails. Actually I can just pull the token directly from profile for testing or use DHAN_ACCESS_TOKEN from env if it's there
    token = process.env.DHAN_ACCESS_TOKEN || "";
    if(!token) {
        console.log("NO DHAN TOKEN IN ENV");
        return;
    }

    const payload = {
        securityId: "1333", // HDFC Bank EQ
        exchangeSegment: "NSE_EQ",
        instrument: "EQUITY",
        interval: "15",
        oi: false,
        fromDate: "2024-02-25 09:15:00",
        toDate: "2024-02-25 15:30:00"
    };

    const response = await fetch(`https://api.dhan.co/v2/charts/intraday`, {
        method: 'POST',
        headers: {
            'access-token': token,
            'Content-Type': 'application/json'
        },
        body: JSON.stringify(payload)
    });

    const text = await response.text();
    console.log("RESPONSE BODY:", text);
}

run();
