const fs = require('fs');
const file = 'c:/Users/luke1/OneDrive/Desktop/Trade-Automation-1/src/services/dhanhq-websocket.service.ts';
const content = fs.readFileSync(file, 'utf8');
const isCrLf = content.includes('\r\n');
const lines = content.split(/\r?\n/);
lines.splice(187, 106,
    '                    throw new Error(',
    '                        `DhanHQ credentials not found in profile for user ${userId}. Missing: ${missing.join(\', \')}. ` +',
    '                        `Please set your credentials in the profile settings.`',
    '                    );',
    '                }',
    ''
);
fs.writeFileSync(file, lines.join(isCrLf ? '\r\n' : '\n'));
console.log('Fixed file');
