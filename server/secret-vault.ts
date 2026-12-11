import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

type VaultRecord = Record<string, string>;
interface EncryptedVault {
  version: 1;
  iv: string;
  authTag: string;
  ciphertext: string;
}

function vaultDirectory(): string {
  return process.env.VFX_DATA_DIR?.trim() || path.join(os.homedir(), '.vfx-studio');
}

function encryptionKey(): Buffer {
  const configuredKey = process.env.VFX_SECRET_VAULT_KEY?.trim();
  if (configuredKey) {
    return crypto.createHash('sha256').update(configuredKey, 'utf8').digest();
  }

  const directory = vaultDirectory();
  fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
  const keyPath = path.join(directory, 'secret-vault.key');

  try {
    const existing = fs.readFileSync(keyPath);
    if (existing.length !== 32) throw new Error('The local API secret vault key file is invalid.');
    return existing;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }

  const generated = crypto.randomBytes(32);
  try {
    fs.writeFileSync(keyPath, generated, { flag: 'wx', mode: 0o600 });
    return generated;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    const existing = fs.readFileSync(keyPath);
    if (existing.length !== 32) throw new Error('The local API secret vault key file is invalid.');
    return existing;
  }
}

function vaultFilePath(): string {
  return path.join(vaultDirectory(), 'api-secrets.enc.json');
}

function readVault(): VaultRecord {
  const filePath = vaultFilePath();
  if (!fs.existsSync(filePath)) return {};

  const payload = JSON.parse(fs.readFileSync(filePath, 'utf8')) as EncryptedVault;
  if (payload.version !== 1 || !payload.iv || !payload.authTag || !payload.ciphertext) {
    throw new Error('The API secret vault file has an unsupported format.');
  }

  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    encryptionKey(),
    Buffer.from(payload.iv, 'base64'),
  );
  decipher.setAuthTag(Buffer.from(payload.authTag, 'base64'));
  const plaintext = Buffer.concat([
    decipher.update(Buffer.from(payload.ciphertext, 'base64')),
    decipher.final(),
  ]).toString('utf8');
  const parsed = JSON.parse(plaintext) as unknown;

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('The API secret vault contents are invalid.');
  }

  return Object.fromEntries(
    Object.entries(parsed as Record<string, unknown>)
      .filter((entry): entry is [string, string] => typeof entry[1] === 'string'),
  );
}

function writeVault(records: VaultRecord): void {
  const directory = vaultDirectory();
  fs.mkdirSync(directory, { recursive: true, mode: 0o700 });

  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', encryptionKey(), iv);
  const ciphertext = Buffer.concat([
    cipher.update(JSON.stringify(records), 'utf8'),
    cipher.final(),
  ]);
  const payload: EncryptedVault = {
    version: 1,
    iv: iv.toString('base64'),
    authTag: cipher.getAuthTag().toString('base64'),
    ciphertext: ciphertext.toString('base64'),
  };

  const destination = vaultFilePath();
  const temporary = destination + '.' + crypto.randomBytes(6).toString('hex') + '.tmp';
  fs.writeFileSync(temporary, JSON.stringify(payload), { mode: 0o600 });
  fs.renameSync(temporary, destination);
}

function validateSecretId(id: string): string {
  if (!/^[a-zA-Z0-9._:-]{1,120}$/.test(id)) {
    throw new Error('Invalid API credential identifier.');
  }
  return id;
}

export function getStoredSecret(id: string): string | undefined {
  return readVault()[validateSecretId(id)];
}

export function hasStoredSecret(id: string): boolean {
  return Boolean(getStoredSecret(id));
}

export function setStoredSecret(id: string, value: string): void {
  const safeId = validateSecretId(id);
  const secret = value.trim();
  if (!secret || secret.length > 4096) {
    throw new Error('API key must contain between 1 and 4096 characters.');
  }
  const records = readVault();
  records[safeId] = secret;
  writeVault(records);
}

export function deleteStoredSecret(id: string): void {
  const safeId = validateSecretId(id);
  const records = readVault();
  if (!(safeId in records)) return;
  delete records[safeId];
  if (Object.keys(records).length === 0) {
    const filePath = vaultFilePath();
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    return;
  }
  writeVault(records);
}
