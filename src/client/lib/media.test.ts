import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mediaSrc } from './media.ts';

const STORAGE_URL =
  'https://gqeavtismavgozppqxpi.supabase.co/storage/v1/object/public/chronicle-images/questions/foo.png';

test('mediaSrc keeps bundled paths and proxies bucket paths', () => {
  assert.equal(mediaSrc(''), '');
  assert.equal(mediaSrc('/domains/history.png'), '/domains/history.png');
  assert.equal(mediaSrc('questions/foo.png'), '/api/images?path=questions%2Ffoo.png');
  assert.equal(mediaSrc(STORAGE_URL), '/api/images?path=questions%2Ffoo.png');
});

test('mediaSrc leaves unsupported external and unknown-bucket URLs untouched', () => {
  assert.equal(mediaSrc('https://example.com/foo.png'), 'https://example.com/foo.png');
  assert.equal(
    mediaSrc(
      'https://gqeavtismavgozppqxpi.supabase.co/storage/v1/object/public/other/foo.png'
    ),
    'https://gqeavtismavgozppqxpi.supabase.co/storage/v1/object/public/other/foo.png'
  );
  assert.equal(
    mediaSrc(
      'https://gqeavtismavgozppqxpi.supabase.co/storage/v1/object/public/chronicle-images/'
    ),
    'https://gqeavtismavgozppqxpi.supabase.co/storage/v1/object/public/chronicle-images/'
  );
});
