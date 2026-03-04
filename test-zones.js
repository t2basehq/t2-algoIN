const fs = require('fs');
const https = require('https');

try {
    const env = fs.readFileSync('.env', 'utf8').replace(/\r/g, '');
    const urlLine = env.split('\n').find(l => l.startsWith('SUPABASE_URL='));
    const keyLine = env.split('\n').find(l => l.startsWith('SUPABASE_SERVICE_ROLE_KEY='));

    if (!urlLine || !keyLine) {
        console.error("Could not find SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env");
        process.exit(1);
    }

    const url = urlLine.split('=')[1].trim();
    const key = keyLine.split('=')[1].trim();

    const parsedUrl = new URL(url + '/rest/v1/zones?select=created_at,zone_type,trading_session_id,zone_group_id,symbol_id&order=created_at.desc&limit=10');

    const options = {
        hostname: parsedUrl.hostname,
        path: parsedUrl.pathname + parsedUrl.search,
        port: 443,
        method: 'GET',
        headers: {
            'apikey': key,
            'Authorization': 'Bearer ' + key
        }
    };

    const req = https.request(options, res => {
        let data = '';
        res.on('data', d => data += d);
        res.on('end', () => {
            console.log(JSON.stringify(JSON.parse(data), null, 2));
        });
    });

    req.on('error', e => console.error(e));
    req.end();
} catch (err) {
    console.error(err);
}