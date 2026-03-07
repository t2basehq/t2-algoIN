import fs from 'fs';
import path from 'path';

// Directories to search
const SEARCH_DIRS = [
    'app/hooks',
    'app/components',
    'app/automate',
    'app/instruments',
    'app/trade',
    'app/contexts',
    'app/notifications'
];

// Replaces ' fetch(' with ' apiFetch(', 'await fetch(' with 'await apiFetch(', '=> fetch(' with '=> apiFetch('
function processFile(filePath) {
    // Don't modify apiClient.ts or backendReady.ts
    if (filePath.includes('apiClient.ts') || filePath.includes('backendReady.ts')) return;
    
    let content = fs.readFileSync(filePath, 'utf8');
    
    // Check if file has fetch calls
    if (!content.includes('fetch(')) return;
    
    // Simple regex replacements for common fetch patterns
    const updatedContent = content
        .replace(/\bawait fetch\(/g, 'await apiFetch(')
        .replace(/\breturn fetch\(/g, 'return apiFetch(')
        .replace(/=> fetch\(/g, '=> apiFetch(')
        .replace(/   fetch\(/g, '   apiFetch(')
        .replace(/  fetch\(/g, '  apiFetch(');
        
    if (content !== updatedContent) {
        // We need to add the import if it's missing
        let importPath = '';
        
        // Calculate relative path to lib/apiClient.ts based on file depth
        const depth = filePath.split('/').length - 2; // -2 because of 'app/' and file itself
        
        if (depth === 0) {
            importPath = './lib/apiClient';
        } else if (depth === 1) {
            importPath = '../lib/apiClient';
        } else if (depth === 2) {
            importPath = '../../lib/apiClient';
        } else if (depth === 3) {
            importPath = '../../../lib/apiClient';
        }

        const importStatement = `import { apiFetch } from '${importPath}';\n`;
        
        // Find exactly where to insert the import (after the last import or at the top)
        let finalContent = updatedContent;
        if (!finalContent.includes(importStatement)) {
            const lines = finalContent.split('\n');
            let lastImportIndex = -1;
            
            for (let i = 0; i < lines.length; i++) {
                if (lines[i].trim().startsWith('import ')) {
                    lastImportIndex = i;
                }
            }
            
            if (lastImportIndex !== -1) {
                lines.splice(lastImportIndex + 1, 0, importStatement);
                finalContent = lines.join('\n');
            } else {
                // If it's a 'use client'; file, put it after that
                if (finalContent.includes("'use client';")) {
                    finalContent = finalContent.replace("'use client';", "'use client';\n" + importStatement);
                } else {
                    finalContent = importStatement + finalContent;
                }
            }
        }
        
        fs.writeFileSync(filePath, finalContent, 'utf8');
        console.log(`Updated: ${filePath}`);
    }
}

function walkDir(dir) {
    if (!fs.existsSync(dir)) return;
    
    const files = fs.readdirSync(dir);
    for (const file of files) {
        const fullPath = path.join(dir, file);
        const stat = fs.statSync(fullPath);
        
        if (stat.isDirectory()) {
            walkDir(fullPath);
        } else if (stat.isFile() && (fullPath.endsWith('.ts') || fullPath.endsWith('.tsx'))) {
            processFile(fullPath);
        }
    }
}

// Run the script
for (const dir of SEARCH_DIRS) {
    walkDir(path.join(process.cwd(), dir));
}

console.log('Codemod completed.');
