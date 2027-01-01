import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildEmojiMap,
  filterAllowedClasses,
  getSafeEmojiUrl,
  isValidEmojiShortcode,
  splitTextByEmojis,
} from '../src/utils/htmlSafety.ts';

test('filterAllowedClasses keeps only Mastodon microformat classes', () => {
  assert.equal(filterAllowedClasses('mention hashtag'), 'mention hashtag');
  assert.equal(filterAllowedClasses('u-url mention'), 'u-url mention');
  assert.equal(filterAllowedClasses('  invisible   ellipsis '), 'invisible ellipsis');
  assert.equal(filterAllowedClasses('hashtag hashtag'), 'hashtag');
  // The app's own UI classes must not be borrowable by remote content
  assert.equal(filterAllowedClasses('modal-overlay compose-modal'), '');
  assert.equal(filterAllowedClasses('mention modal-overlay'), 'mention');
  assert.equal(filterAllowedClasses('custom-emoji'), '');
  assert.equal(filterAllowedClasses('HASHTAG'), '');
  assert.equal(filterAllowedClasses(''), '');
  assert.equal(filterAllowedClasses(null), '');
  assert.equal(filterAllowedClasses(undefined), '');
});

test('getSafeEmojiUrl allows https, loopback http and safe offline blob URLs', () => {
  assert.equal(
    getSafeEmojiUrl('https://files.example.org/emoji/blobcat.png'),
    'https://files.example.org/emoji/blobcat.png',
  );
  assert.equal(getSafeEmojiUrl('  https://a.example/x.png  '), 'https://a.example/x.png');
  assert.equal(getSafeEmojiUrl('http://localhost:8080/e.png'), 'http://localhost:8080/e.png');
  assert.equal(getSafeEmojiUrl('http://127.0.0.1/e.png'), 'http://127.0.0.1/e.png');
  assert.equal(
    getSafeEmojiUrl('blob:https://frondes.example/8f43fe4d-52f4-4f36-9c48-c28f37f62c38'),
    'blob:https://frondes.example/8f43fe4d-52f4-4f36-9c48-c28f37f62c38',
  );

  assert.equal(getSafeEmojiUrl('blob:javascript:alert(1)'), null);
  assert.equal(getSafeEmojiUrl('blob:data:image/svg+xml,<svg onload=alert(1)>'), null);
  assert.equal(getSafeEmojiUrl('http://tracker.example/e.png'), null);
  assert.equal(getSafeEmojiUrl('javascript:alert(1)'), null);
  assert.equal(getSafeEmojiUrl('data:image/svg+xml,<svg onload=alert(1)>'), null);
  assert.equal(getSafeEmojiUrl('/relative/e.png'), null);
  assert.equal(getSafeEmojiUrl(''), null);
  assert.equal(getSafeEmojiUrl(undefined), null);
  assert.equal(getSafeEmojiUrl(42), null);
});

test('getSafeEmojiUrl normalizes attribute-breaking characters', () => {
  const result = getSafeEmojiUrl('https://evil.example/x.png" onerror="alert(1)');
  assert.ok(result);
  assert.ok(!result.includes('"'), 'quotes must be percent-encoded');
  assert.ok(!result.includes(' '), 'spaces must be percent-encoded');
});

test('isValidEmojiShortcode rejects markup and separators', () => {
  assert.equal(isValidEmojiShortcode('blobcat_heart2'), true);
  assert.equal(isValidEmojiShortcode('a" onerror="x'), false);
  assert.equal(isValidEmojiShortcode('<img>'), false);
  assert.equal(isValidEmojiShortcode('with-dash'), false);
  assert.equal(isValidEmojiShortcode(''), false);
  assert.equal(isValidEmojiShortcode(undefined), false);
});

test('buildEmojiMap drops unsafe entries', () => {
  const map = buildEmojiMap([
    { shortcode: 'ok', url: 'https://cdn.example/ok.png' },
    { shortcode: 'js', url: 'javascript:alert(1)' },
    { shortcode: 'bad"code', url: 'https://cdn.example/bad.png' },
    { shortcode: 'plain', url: 'http://cdn.example/plain.png' },
  ]);
  assert.deepEqual([...map.entries()], [['ok', 'https://cdn.example/ok.png']]);
  assert.equal(buildEmojiMap(undefined).size, 0);
});

test('splitTextByEmojis splits known shortcodes and leaves the rest as text', () => {
  const map = new Map([
    ['a', 'https://cdn.example/a.png'],
    ['b', 'https://cdn.example/b.png'],
  ]);

  assert.deepEqual(splitTextByEmojis('Hallo :a: Welt', map), [
    { type: 'text', value: 'Hallo ' },
    { type: 'emoji', shortcode: 'a', url: 'https://cdn.example/a.png' },
    { type: 'text', value: ' Welt' },
  ]);

  assert.deepEqual(splitTextByEmojis(':a::b:', map), [
    { type: 'emoji', shortcode: 'a', url: 'https://cdn.example/a.png' },
    { type: 'emoji', shortcode: 'b', url: 'https://cdn.example/b.png' },
  ]);

  // unknown shortcode followed by a known one sharing the colon
  assert.deepEqual(splitTextByEmojis(':x:a:', map), [
    { type: 'text', value: ':x' },
    { type: 'emoji', shortcode: 'a', url: 'https://cdn.example/a.png' },
  ]);

  assert.deepEqual(splitTextByEmojis('Uhrzeit 12:30:00', map), [
    { type: 'text', value: 'Uhrzeit 12:30:00' },
  ]);
  assert.deepEqual(splitTextByEmojis('no emojis', new Map()), [
    { type: 'text', value: 'no emojis' },
  ]);
});
