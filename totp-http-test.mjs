import dotenv from 'dotenv';
dotenv.config();
import { config } from './dist/config/config.js';
import * as OTPAuth from 'otpauth';

async function testFetch() {
    console.log("Generating TOTP...");
    const totp = new OTPAuth.TOTP({
        issuer: "Dhan",
        label: "DhanHQ",
        algorithm: "SHA1",
        digits: 6,
        period: 30,
        secret: OTPAuth.Secret.fromBase32(config.dhan.auth.totpSecret)
    });
    
    const code = totp.generate();
    console.log("Code:", code);
    
    const clientId = config.dhan.auth.clientId;
    const pin = config.dhan.auth.pin;
    
    const authUrl = `https://auth.dhan.co/app/generateAccessToken?dhanClientId=${clientId}&pin=${pin}&totp=${code}`;
    
    console.log("Sending POST to:", authUrl);
    
    const response = await fetch(authUrl, {
        method: 'POST',
        headers: {
            'Accept': 'application/json',
        }
    });
    
    console.log("Status:", response.status);
    const text = await response.text();
    console.log("Body:", text);
}

testFetch();
