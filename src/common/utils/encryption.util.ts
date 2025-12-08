/**
 * Encryption Utility
 * Handles encryption and decryption of sensitive data like DhanHQ tokens
 * Uses Node.js built-in crypto module (AES-256-GCM)
 */

import { createCipheriv, createDecipheriv, randomBytes, scrypt } from 'crypto';
import { promisify } from 'util';

const scryptAsync = promisify(scrypt);
const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 16;
const SALT_LENGTH = 64;
const TAG_LENGTH = 16;

/**
 * Get encryption key from environment variable or generate a default
 * In production, use a strong key stored in environment variables
 */
function getEncryptionKey(): string {
    const key =
        process.env.ENCRYPTION_KEY ||
        'default-encryption-key-change-in-production';

    if (key === 'default-encryption-key-change-in-production') {
        console.warn(
            '⚠️  Using default encryption key. Set ENCRYPTION_KEY environment variable for production!',
        );
    }

    return key;
}

/**
 * Encrypt sensitive data (like DhanHQ tokens)
 * @param text - Plain text to encrypt
 * @returns Encrypted string (format: salt:iv:tag:encryptedData)
 */
export async function encrypt(text: string): Promise<string> {
    if (!text) {
        return '';
    }

    try {
        const key = getEncryptionKey();
        const salt = randomBytes(SALT_LENGTH);
        const iv = randomBytes(IV_LENGTH);

        // Derive key from password using scrypt
        const derivedKey = (await scryptAsync(key, salt, 32)) as Buffer;

        const cipher = createCipheriv(ALGORITHM, derivedKey, iv);

        let encrypted = cipher.update(text, 'utf8', 'hex');
        encrypted += cipher.final('hex');

        const tag = cipher.getAuthTag();

        // Return format: salt:iv:tag:encryptedData (all in hex)
        return `${salt.toString('hex')}:${iv.toString('hex')}:${tag.toString('hex')}:${encrypted}`;
    } catch (error) {
        console.error('Encryption error:', error);
        throw new Error('Failed to encrypt data');
    }
}

/**
 * Decrypt sensitive data
 * @param encryptedText - Encrypted string (format: salt:iv:tag:encryptedData)
 * @returns Decrypted plain text
 */
export async function decrypt(encryptedText: string): Promise<string> {
    if (!encryptedText) {
        return '';
    }

    try {
        const key = getEncryptionKey();
        const parts = encryptedText.split(':');

        if (parts.length !== 4) {
            throw new Error('Invalid encrypted data format');
        }

        const [saltHex, ivHex, tagHex, encrypted] = parts;

        const salt = Buffer.from(saltHex, 'hex');
        const iv = Buffer.from(ivHex, 'hex');
        const tag = Buffer.from(tagHex, 'hex');

        // Derive key from password using scrypt
        const derivedKey = (await scryptAsync(key, salt, 32)) as Buffer;

        const decipher = createDecipheriv(ALGORITHM, derivedKey, iv);
        decipher.setAuthTag(tag);

        let decrypted = decipher.update(encrypted, 'hex', 'utf8');
        decrypted += decipher.final('utf8');

        return decrypted;
    } catch (error) {
        console.error('Decryption error:', error);
        throw new Error('Failed to decrypt data');
    }
}





