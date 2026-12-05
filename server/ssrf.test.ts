import test from 'node:test';
import assert from 'node:assert/strict';
import { isPrivateOrBlockedIp, validateOutboundUrl, validateSecretEnvVarName } from './ssrf.ts';

test('validateOutboundUrl blocks localhost, loopback, link-local metadata, and private IPv4 ranges', () => {
  const blockedUrls = [
    'http://localhost:3000/test',
    'http://127.0.0.1:8080/admin',
    'http://169.254.169.254/latest/meta-data/',
    'http://10.0.0.5/internal',
    'http://172.16.4.2/internal',
    'http://192.168.1.1/router',
    'http://[::1]:8000/api',
    'file:///etc/passwd',
    'https://user:pass@example.com',
    'http://service.internal/v1',
  ];

  for (const url of blockedUrls) {
    const res = validateOutboundUrl(url);
    assert.equal(res.valid, false, `Expected URL to be blocked: ${url}`);
  }
});

test('validateOutboundUrl allows clean public https URLs', () => {
  const res = validateOutboundUrl('https://api.example.com/v1/models');
  assert.equal(res.valid, true);
  assert.equal(res.hostname, 'api.example.com');
});

test('isPrivateOrBlockedIp blocks reserved, documentation and benchmarking ranges', () => {
  for (const ip of ['192.0.2.10', '198.51.100.4', '203.0.113.8', '198.18.0.1', '192.0.0.9']) {
    assert.equal(isPrivateOrBlockedIp(ip), true, `Expected reserved IP to be blocked: ${ip}`);
  }
  assert.equal(isPrivateOrBlockedIp('1.1.1.1'), false);
});

test('isPrivateOrBlockedIp handles IPv4-mapped IPv6 addresses', () => {
  assert.equal(isPrivateOrBlockedIp('::ffff:127.0.0.1'), true);
  assert.equal(isPrivateOrBlockedIp('::ffff:169.254.169.254'), true);
  assert.equal(isPrivateOrBlockedIp('::ffff:7f00:1'), true);
  assert.equal(isPrivateOrBlockedIp('2001:db8::1'), true);
  assert.equal(isPrivateOrBlockedIp('8.8.8.8'), false);
});

test('validateSecretEnvVarName rejects reserved system environment variables and invalid names', () => {
  assert.equal(validateSecretEnvVarName('GEMINI_API_KEY'), true);
  assert.equal(validateSecretEnvVarName('CUSTOM_VIDEO_TOKEN'), true);
  assert.equal(validateSecretEnvVarName('PATH'), false);
  assert.equal(validateSecretEnvVarName('NODE_ENV'), false);
  assert.equal(validateSecretEnvVarName('bad-var-name'), false);
});
