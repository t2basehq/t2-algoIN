import dotenv from 'dotenv';
dotenv.config();
import { config } from './dist/config/config.js';
console.log("Client:", config.dhan.auth.clientId);
console.log("Pin:", config.dhan.auth.pin);
console.log("Secret length:", config.dhan.auth.totpSecret ? config.dhan.auth.totpSecret.length : 0);
console.log("Secret value:", config.dhan.auth.totpSecret);

import * as OTPAuth from 'otpauth';

const totp = new OTPAuth.TOTP({
    issuer: "Dhan",
    label: "DhanHQ",
    algorithm: "SHA1",
    digits: 6,
    period: 30,
    secret: OTPAuth.Secret.fromBase32(config.dhan.auth.totpSecret)
});
console.log("Generated:", totp.generate());
