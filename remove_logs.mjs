import fs from 'fs';

const file = 'c:/Users/luke1/OneDrive/Desktop/Trade-Automation-1/src/profile/profile.controller.ts';
try {
    let code = fs.readFileSync(file, 'utf8');

    // Remove this.logger.log(`[dhan-profile] STEP ...`); and this.logger.error(`[dhan-profile] STEP ...`);
    const regexLog = /this\.logger\.log\([^)]*\[dhan-profile\][^)]*\);/g;
    const regexError = /this\.logger\.error\([^)]*\[dhan-profile\][^)]*\);/g;
    const regexDebug = /this\.logger\.debug\([^)]*\[dhan-profile\][^)]*\);/g;

    let originalLength = code.length;
    code = code.replace(regexLog, '');
    code = code.replace(regexError, '');
    code = code.replace(regexDebug, '');

    fs.writeFileSync(file, code);
    console.log(`Successfully removed logs. Original size: ${originalLength}, New size: ${code.length}`);
} catch (e) {
    console.error('Error processing file:', e);
}
