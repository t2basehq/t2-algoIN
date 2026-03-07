const fs = require('fs');

const file = 'c:/Users/luke1/OneDrive/Desktop/Trade-Automation-1/src/profile/profile.controller.ts';
let code = fs.readFileSync(file, 'utf8');

// Replace standard this.logger.log(`[dhan-profile] STEP ... `)
code = code.replace(/this\.logger\.log\([\s\S]*?\[dhan-profile\] STEP[\s\S]*?\);/g, '');

fs.writeFileSync(file, code);
console.log('Removed logs from profile.controller.ts');
