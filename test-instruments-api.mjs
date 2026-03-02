import dotenv from 'dotenv';
dotenv.config();

const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const API_URL = 'http://localhost:3000/api/v1/system/instruments';

async function testEndpoint(name, path) {
    console.log(`\n\n=== 🚀 Testing [${name}] ===`);
    try {
        const response = await fetch(`${API_URL}/${path}`, {
            headers: {
                'Authorization': `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`
            }
        });

        console.log(`Status: ${response.status} ${response.statusText}`);
        const data = await response.json();
        console.log(JSON.stringify(data, null, 2));
    } catch(err) {
        console.error('Error:', err.message);
    }
}

async function run() {
    await testEndpoint('Status API', 'status');
    await testEndpoint('Summary API', 'summary');
    await testEndpoint('Expiries API', 'expiries');
    await testEndpoint('History API', 'history?limit=3');
}

run();
