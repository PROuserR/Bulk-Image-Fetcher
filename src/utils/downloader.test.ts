import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildZipFilename,
  buildArchiveFilename,
  buildContentDispositionHeader,
  normalizeArchiveFormat,
  getArchiveContentType,
  DEFAULT_ARCHIVE_FORMAT,
} from './downloader.ts';

test('DEFAULT_ARCHIVE_FORMAT defaults to zip and normalizeArchiveFormat standardizes to zip', () => {
  assert.equal(DEFAULT_ARCHIVE_FORMAT, 'zip');
  assert.equal(normalizeArchiveFormat(undefined), 'zip');
  assert.equal(normalizeArchiveFormat('ZIP'), 'zip');
  assert.equal(normalizeArchiveFormat('zip'), 'zip');
  assert.equal(normalizeArchiveFormat('7z'), 'zip');
  assert.equal(getArchiveContentType('zip'), 'application/zip');
});

test('buildArchiveFilename defaults to .zip using webpage header', () => {
  assert.equal(
    buildArchiveFilename('Yosemite Valley & Alpine Wildlife Photography 2026', 'https://archive.example/hub'),
    'Yosemite Valley & Alpine Wildlife Photography 2026.zip'
  );
  assert.equal(
    buildArchiveFilename('Gallery Archive.zip', undefined, 'zip'),
    'Gallery Archive.zip'
  );
  assert.equal(buildArchiveFilename('', ''), 'scraped_images.zip');
});

test('buildZipFilename formats clean ZIP filename from webpage header without random timestamps', () => {
  assert.equal(
    buildZipFilename('Editorial Multi-Gallery Contact Sheet Archive', 'https://archive.example/hub'),
    'Editorial Multi-Gallery Contact Sheet Archive.zip'
  );

  assert.equal(
    buildZipFilename('  Studio / Set: "2026" | Master*   Photos?  ', 'https://archive.example/1'),
    'Studio Set 2026 Master Photos.zip'
  );

  assert.equal(
    buildZipFilename('Gallery Archive.zip'),
    'Gallery Archive.zip'
  );
});

test('buildZipFilename falls back cleanly to URL slug/host or default when pageTitle is missing or a bare URL', () => {
  assert.equal(
    buildZipFilename('', 'https://archive.example/albums/30560/studio-session-one/'),
    'studio session one.zip'
  );
  assert.equal(
    buildZipFilename('https://archive.example/albums/30560/morning-terrace-light/', ''),
    'morning terrace light.zip'
  );
  assert.equal(buildZipFilename('', ''), 'scraped_images.zip');
});

test('buildContentDispositionHeader escapes non-ASCII headers safely while preserving UTF-8 filename*', () => {
  assert.equal(
    buildContentDispositionHeader('National Gallery.zip'),
    'attachment; filename="National Gallery.zip"'
  );

  const unicodeHeader = buildContentDispositionHeader('Hazel — 2026 Studio.zip');
  assert.ok(unicodeHeader.startsWith('attachment; filename="Hazel - 2026 Studio.zip"; filename*=UTF-8\'\''));
  assert.ok(unicodeHeader.includes(encodeURIComponent('Hazel — 2026 Studio.zip')));
});
