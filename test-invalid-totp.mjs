import dotenv from 'dotenv';
dotenv.config();
import { config } from './dist/config/config.js';

async function testFetch() {
    const clientId = config.dhan.auth.clientId;
    const pin = config.dhan.auth.pin;
    
    // Intentionally wrong totp
    const code = "000000";
    
    const authUrl = `https://auth.dhan.co/app/generateAccessToken?dhanClientId=${clientId}&pin=${pin}&totp=${code}`;
    
    console.log("Sending POST to:", authUrl);
    
    const response = await fetch(authUrl, {
        method: 'POST',
        headers: {
            'Accept': 'application/json',
        }
    });
    
    console.log("Status:", response.status);
    console.log("Response OK:", response.ok);
    const text = await response.text();
    console.log("Body:", text);
}

testFetch();
