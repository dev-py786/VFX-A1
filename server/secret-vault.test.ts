import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { deleteStoredSecret, getStoredSecret, setStoredSecret } from './secret-vault.ts';

test('API credentials are encrypted at rest and can be replaced and deleted', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'vfx-secret-vault-'));
  const previousDirectory = process.env.VFX_DATA_DIR;
  process.env.VFX_DATA_DIR = directory;

  try {
    const key = 'vault-test-secret-123456789';
    setStoredSecret('gemini', key);

    assert.equal(getStoredSecret('gemini'), key);
    const encryptedFile = fs.readFileSync(path.join(directory, 'api-secrets.enc.json'), 'utf8');
    assert.equal(encryptedFile.includes(key), false);

    setStoredSecret('gemini', 'replacement-secret-987654321');
    assert.equal(getStoredSecret('gemini'), 'replacement-secret-987654321');

    deleteStoredSecret('gemini');
    assert.equal(getStoredSecret('gemini'), undefined);
    assert.equal(fs.existsSync(path.join(directory, 'api-secrets.enc.json')), false);
  } finally {
    if (previousDirectory === undefined) delete process.env.VFX_DATA_DIR;
    else process.env.VFX_DATA_DIR = previousDirectory;
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
