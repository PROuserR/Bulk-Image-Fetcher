import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isPicazorUrl,
  isPicazorDetailUrl,
  isPicazorGalleryUrl,
  extractPicazorPhotoId,
  isPicazorGeoBlockedHtml,
  unshrinkPicazorImageUrl,
  isPicazorPreviewUrl,
  buildPicazorPhotonFallbackUrl,
  extractPicazorDetailFromHtml,
  inferPicazorPageUrlFromHtml,
  extractPicazorPaginationUrls,
  extractPicazorImagesFromHtml,
} from './picazorExtractor.ts';
import { unshrinkImageUrl, isLowResUrl } from './scraperLogic.ts';
import {
  extractImagesFromHtml,
  extractBestImageFromDetailPage,
} from './htmlExtractor.ts';
import {
  mergeExtractedGalleryPages,
  resolveLinkedFullResGallery,
  isPhotoDetailPage,
} from '../server/scrapeRouteHelpers.ts';
import { discoverChildGalleryLinks } from './nestedGalleryLogic.ts';

test('Picazor URL classifiers distinguish galleries, albums, detail pages, and non-gallery routes', () => {
  assert.equal(isPicazorUrl('https://picazor.com/en/katy-jo-raelyn-3/images'), true);
  assert.equal(isPicazorUrl('https://picazor.com/en/katy-jo-raelyn-3/472'), true);
  assert.equal(isPicazorUrl('https://example.com/en/katy-jo-raelyn-3/472'), false);

  assert.equal(isPicazorDetailUrl('https://picazor.com/en/katy-jo-raelyn-3/472'), true);
  assert.equal(isPicazorDetailUrl('https://picazor.com/katy-jo-raelyn-3/472'), true);
  assert.equal(isPicazorDetailUrl('https://picazor.com/en/katy-jo-raelyn-3/images'), false);
  assert.equal(isPicazorDetailUrl('https://picazor.com/en/katy-jo-raelyn-3/albums/77'), false);
  assert.equal(isPhotoDetailPage('https://picazor.com/en/katy-jo-raelyn-3/472'), true);

  assert.equal(isPicazorGalleryUrl('https://picazor.com/en/katy-jo-raelyn-3/images'), true);
  assert.equal(isPicazorGalleryUrl('https://picazor.com/en/katy-jo-raelyn-3/albums/77'), true);
  assert.equal(isPicazorGalleryUrl('https://picazor.com/en/katy-jo-raelyn-3'), true);
  assert.equal(isPicazorGalleryUrl('https://picazor.com/en/katy-jo-raelyn-3/472'), false);
  assert.equal(isPicazorGalleryUrl('https://picazor.com/en/tags/brunette'), false);

  assert.equal(extractPicazorPhotoId('https://picazor.com/en/katy-jo-raelyn-3/472'), '472');
  assert.equal(extractPicazorPhotoId('https://picazor.com/en/katy-jo-raelyn-3/albums/77'), null);
});

test('isPicazorGeoBlockedHtml detects Picazor UK age-verification block page', () => {
  const ukBlockHtml = `
    <!DOCTYPE html>
    <html lang="en">
      <head><title>Picazor | Access Update</title></head>
      <body><h1>Access Disabled in the UK</h1><p>Due to new UK age verification laws...</p></body>
    </html>
  `;
  assert.equal(isPicazorGeoBlockedHtml(ukBlockHtml), true);
  assert.equal(isPicazorGeoBlockedHtml('<html><title>Picazor</title></html>'), false);
});

test('unshrinkPicazorImageUrl strips 300px_ / 800px_ preview prefixes safely without affecting profiles or Wikimedia', () => {
  const thumbUrl =
    'https://picazor.com/uploads/s2/n26/mo30/katy-jo-raelyn/onlyfans/4gbqyoj/300px_katy-jo-raelyn-onlyfans-7rkmj-2.jpg';
  const expectedFull =
    'https://picazor.com/uploads/s2/n26/mo30/katy-jo-raelyn/onlyfans/4gbqyoj/katy-jo-raelyn-onlyfans-7rkmj-2.jpg';

  assert.equal(isPicazorPreviewUrl(thumbUrl), true);
  assert.equal(isLowResUrl(thumbUrl), true);
  assert.equal(isLowResUrl(expectedFull), false);

  const res1 = unshrinkPicazorImageUrl(thumbUrl);
  assert.equal(res1.isUnshrunk, true);
  assert.equal(res1.fullUrl, expectedFull);

  const res2 = unshrinkImageUrl(
    'https://picazor.com/uploads/s2/n26/mo30/katy-jo-raelyn/onlyfans/4gbqyoj/800px_katy-jo-raelyn-onlyfans-7rkmj-2.jpg'
  );
  assert.equal(res2.isUnshrunk, true);
  assert.equal(res2.fullUrl, expectedFull);

  // Must not alter Wikimedia or non-upload avatar paths
  const wiki = unshrinkImageUrl(
    'https://upload.wikimedia.org/wikipedia/commons/thumb/a/b/Photo.jpg/300px-Photo.jpg'
  );
  assert.equal(wiki.fullUrl, 'https://upload.wikimedia.org/wikipedia/commons/a/b/Photo.jpg');
});

test('buildPicazorPhotonFallbackUrl only accepts picazor.com CDN upload/image paths', () => {
  assert.equal(
    buildPicazorPhotonFallbackUrl(
      'https://picazor.com/uploads/s2/n26/mo30/katy-jo-raelyn/onlyfans/4gbqyoj/katy-jo-raelyn-onlyfans-7rkmj-2.jpg'
    ),
    'https://i0.wp.com/picazor.com/uploads/s2/n26/mo30/katy-jo-raelyn/onlyfans/4gbqyoj/katy-jo-raelyn-onlyfans-7rkmj-2.jpg'
  );
  assert.equal(buildPicazorPhotonFallbackUrl('https://evil.example.com/uploads/test.jpg'), null);
  assert.equal(buildPicazorPhotonFallbackUrl('http://127.0.0.1/uploads/test.jpg'), null);
});

test('extractPicazorDetailFromHtml resolves full master from live Picazor detail structure and ignores sidebar More files', () => {
  const detailUrl = 'https://picazor.com/en/katy-jo-raelyn-3/472';
  const expectedFull =
    'https://picazor.com/uploads/s2/n26/mo30/katy-jo-raelyn/onlyfans/4gbqyoj/katy-jo-raelyn-onlyfans-7rkmj-2.jpg';

  const html = `
    <!DOCTYPE html>
    <html>
      <head>
        <title>Katy Jo Raelyn | katyjoraelyn Nude Leaked Onlyfans Photo #472 - Picazor EN</title>
        <meta property="og:image" content="${expectedFull}">
        <meta property="og:image:width" content="1365">
        <meta property="og:image:height" content="2048">
        <script type="application/ld+json">${JSON.stringify({
          '@context': 'https://schema.org',
          '@type': 'ImageObject',
          name: 'Katy Jo Raelyn photo #472',
          contentUrl: expectedFull,
          width: 1365,
          height: 2048,
          representativeOfPage: true,
          mainEntityOfPage: detailUrl,
        })}</script>
      </head>
      <body>
        <img src="/images/desktop-logo/logo-180.webp" width="180" height="60" alt="Picazor">
        <img src="/images/profiles/katy-jo-raelyn/p/200px_avatar.jpg" width="68" height="68" alt="">
        <button type="button" data-media-download="true" aria-label="Download">Download</button>
        <figure>
          <img src="/uploads/s2/n26/mo30/katy-jo-raelyn/onlyfans/4gbqyoj/800px_katy-jo-raelyn-onlyfans-7rkmj-2.jpg" width="1365" height="2048" alt="Katy Jo Raelyn Photo 472">
        </figure>
        <aside>
          <a href="/en/katy-jo-raelyn-3/473"><img src="/uploads/s2/n26/mo30/katy-jo-raelyn/onlyfans/4gbqyoj/300px_katy-jo-raelyn-onlyfans-cykom-1.jpg" width="300" height="400" alt="Katy Jo Raelyn #473"></a>
          <a href="/en/katy-jo-raelyn-3/471"><img src="/uploads/s2/n26/mo30/katy-jo-raelyn/onlyfans/4egnx7o/300px_katy-jo-raelyn-onlyfans-ecyh6-4.jpg" width="300" height="400" alt="Katy Jo Raelyn #471"></a>
        </aside>
      </body>
    </html>
  `;

  const detail = extractPicazorDetailFromHtml(html, detailUrl);
  assert.ok(detail);
  assert.equal(detail.url, expectedFull);
  assert.equal(detail.width, 1365);
  assert.equal(detail.height, 2048);

  const best = extractBestImageFromDetailPage(html, detailUrl);
  assert.ok(best);
  assert.equal(best.url, expectedFull);
  assert.equal(best.width, 1365);

  const pageResult = extractImagesFromHtml(html, detailUrl);
  assert.equal(pageResult.images.length, 1);
  assert.equal(pageResult.images[0].fullUrl, expectedFull);
  assert.equal(pageResult.images[0].isUnshrunk, true);
  assert.equal(pageResult.images[0].width, 1365);
  assert.equal(pageResult.images[0].height, 2048);
});

test('extractPicazorDetailFromHtml resolves explicit <a download> button link when present', () => {
  const detailUrl = 'https://picazor.com/en/katy-jo-raelyn-3/472';
  const explicitMaster =
    'https://picazor.com/uploads/s2/n26/mo30/katy-jo-raelyn/onlyfans/4gbqyoj/katy-jo-raelyn-onlyfans-7rkmj-2.jpg';

  const html = `
    <html>
      <head><title>Photo #472 - Picazor</title></head>
      <body>
        <a href="${explicitMaster}" download="photo_472.jpg">Download Original</a>
        <figure><img src="/uploads/s2/n26/mo30/katy-jo-raelyn/onlyfans/4gbqyoj/800px_katy-jo-raelyn-onlyfans-7rkmj-2.jpg"></figure>
      </body>
    </html>
  `;

  const detail = extractPicazorDetailFromHtml(html, detailUrl);
  assert.ok(detail);
  assert.equal(detail.url, explicitMaster);
  assert.match(detail.method, /Download Button Master/i);
});

test('extractPicazorImagesFromHtml + extractPicazorPaginationUrls extract gallery items and expand /page/2..N', () => {
  const galleryUrl = 'https://picazor.com/en/katy-jo-raelyn-3/images';
  const html = `
    <!DOCTYPE html>
    <html>
      <head>
        <title>Katy Jo Raelyn Photos - Picazor EN</title>
        <script type="application/ld+json">${JSON.stringify({
          '@context': 'https://schema.org',
          '@type': 'ProfilePage',
          url: galleryUrl,
          hasPart: [
            {
              '@type': 'ImageObject',
              name: 'Katy Jo Raelyn Photo #485',
              contentUrl:
                'https://picazor.com/uploads/s2/n26/mo30/katy-jo-raelyn/onlyfans/4gbqyoj/katy-jo-raelyn-onlyfans-jir0s-13.jpg',
              url: 'https://picazor.com/en/katy-jo-raelyn-3/485',
            },
            {
              '@type': 'ImageObject',
              name: 'Katy Jo Raelyn Photo #472',
              contentUrl:
                'https://picazor.com/uploads/s2/n26/mo30/katy-jo-raelyn/onlyfans/4gbqyoj/katy-jo-raelyn-onlyfans-7rkmj-2.jpg',
              url: 'https://picazor.com/en/katy-jo-raelyn-3/472',
            },
          ],
        })}</script>
      </head>
      <body>
        <header><img src="/images/desktop-logo/logo-180.webp" alt="Picazor"></header>
        <img src="/images/profiles/katy-jo-raelyn/p/200px_95623.jpg" alt="Profile">
        <a href="/en/katy-jo-raelyn-3/485">
          <img src="/uploads/s2/n26/mo30/katy-jo-raelyn/onlyfans/4gbqyoj/300px_katy-jo-raelyn-onlyfans-jir0s-13.jpg" width="392" height="550" alt="katy-jo-raelyn-3 photo #485">
        </a>
        <a href="/en/katy-jo-raelyn-3/472">
          <img src="/uploads/s2/n26/mo30/katy-jo-raelyn/onlyfans/4gbqyoj/300px_katy-jo-raelyn-onlyfans-7rkmj-2.jpg" width="392" height="550" alt="katy-jo-raelyn-3 photo #472">
        </a>
        <nav aria-label="Pagination">
          <a href="/en/katy-jo-raelyn-3/images/page/2">2</a>
          <a href="/en/katy-jo-raelyn-3/images/page/3">3</a>
          <a href="/en/katy-jo-raelyn-3/images/page/5">5</a>
          <a href="/en/katy-jo-raelyn-3/images/page/2">Next Page</a>
        </nav>
      </body>
    </html>
  `;

  const extracted = extractImagesFromHtml(html, galleryUrl);
  assert.equal(extracted.images.length, 2);
  assert.equal(
    extracted.images[0].fullUrl,
    'https://picazor.com/uploads/s2/n26/mo30/katy-jo-raelyn/onlyfans/4gbqyoj/katy-jo-raelyn-onlyfans-jir0s-13.jpg'
  );
  assert.equal(extracted.images[1].linkedPageUrl, 'https://picazor.com/en/katy-jo-raelyn-3/472');
  assert.equal(
    extracted.images[1].thumbnailUrl,
    'https://picazor.com/uploads/s2/n26/mo30/katy-jo-raelyn/onlyfans/4gbqyoj/300px_katy-jo-raelyn-onlyfans-7rkmj-2.jpg'
  );
  assert.equal(extracted.images[1].isUnshrunk, true);

  const pagination = extractPicazorPaginationUrls(html, galleryUrl);
  assert.deepEqual(pagination, [
    'https://picazor.com/en/katy-jo-raelyn-3/images/page/2',
    'https://picazor.com/en/katy-jo-raelyn-3/images/page/3',
    'https://picazor.com/en/katy-jo-raelyn-3/images/page/4',
    'https://picazor.com/en/katy-jo-raelyn-3/images/page/5',
  ]);
  assert.deepEqual(
    extractPicazorPaginationUrls(html, 'https://picazor.com/en/katy-jo-raelyn-3/images/page/2'),
    []
  );

  // Merge multi-page overlap by photo ID
  const page2Html = `
    <html><body>
      <a href="/en/katy-jo-raelyn-3/472"><img src="/uploads/s2/n26/mo30/katy-jo-raelyn/onlyfans/4gbqyoj/300px_katy-jo-raelyn-onlyfans-7rkmj-2.jpg"></a>
      <a href="/en/katy-jo-raelyn-3/471"><img src="/uploads/s2/n26/mo30/katy-jo-raelyn/onlyfans/4egnx7o/300px_katy-jo-raelyn-onlyfans-ecyh6-4.jpg"></a>
    </body></html>
  `;
  const page2 = extractImagesFromHtml(page2Html, 'https://picazor.com/en/katy-jo-raelyn-3/images/page/2');
  const merged = mergeExtractedGalleryPages(extracted, [page2]);
  assert.equal(merged.images.length, 3);
});

test('resolveLinkedFullResGallery crawls unconfirmed Picazor DOM cards to detail download masters', async () => {
  const galleryUrl = 'https://picazor.com/en/katy-jo-raelyn-3/images';
  const domOnlyHtml = `
    <html><body>
      <a href="/en/katy-jo-raelyn-3/472">
        <img src="/uploads/s2/n26/mo30/katy-jo-raelyn/onlyfans/4gbqyoj/300px_katy-jo-raelyn-onlyfans-7rkmj-2.jpg">
      </a>
    </body></html>
  `;

  const initial = extractPicazorImagesFromHtml(domOnlyHtml, galleryUrl);
  assert.ok(initial);
  assert.equal(initial.images[0].deepScraped, false);

  const resolved = await resolveLinkedFullResGallery({
    images: initial.images,
    pageUrl: galleryUrl,
    fetchDetailHtml: async (detailUrl) => ({
      ok: true,
      url: detailUrl,
      html: `
        <html>
          <head>
            <script type="application/ld+json">${JSON.stringify({
              '@type': 'ImageObject',
              contentUrl:
                'https://picazor.com/uploads/s2/n26/mo30/katy-jo-raelyn/onlyfans/4gbqyoj/katy-jo-raelyn-onlyfans-7rkmj-2.jpg',
              width: 1365,
              height: 2048,
              mainEntityOfPage: detailUrl,
            })}</script>
          </head>
          <body><button data-media-download="true">Download</button></body>
        </html>
      `,
    }),
  });

  assert.equal(resolved.images.length, 1);
  assert.equal(resolved.images[0].deepScraped, true);
  assert.equal(resolved.images[0].width, 1365);
  assert.equal(resolved.images[0].height, 2048);
  assert.equal(
    resolved.images[0].fullUrl,
    'https://picazor.com/uploads/s2/n26/mo30/katy-jo-raelyn/onlyfans/4gbqyoj/katy-jo-raelyn-onlyfans-7rkmj-2.jpg'
  );
});

test('discoverChildGalleryLinks discovers Picazor creator albums while skipping album sort tabs and photo detail links', () => {
  const html = `
    <html><body>
      <nav>
        <a href="/en/katy-jo-raelyn-3/albums/most-viewed">Most viewed</a>
        <a href="/en/katy-jo-raelyn-3/albums/oldest">Oldest</a>
      </nav>
      <a href="/en/katy-jo-raelyn-3/albums/77"><img src="/uploads/thumb77.jpg" alt="Album 77"><span>14 photos</span></a>
      <a href="/en/katy-jo-raelyn-3/albums/76"><img src="/uploads/thumb76.jpg" alt="Album 76"><span>6 photos</span></a>
      <a href="/en/katy-jo-raelyn-3/472"><img src="/uploads/p472.jpg" alt="Photo 472"></a>
    </body></html>
  `;

  const discovered = discoverChildGalleryLinks(html, 'https://picazor.com/en/katy-jo-raelyn-3/albums');
  assert.deepEqual(
    discovered.map((g) => g.url),
    [
      'https://picazor.com/en/katy-jo-raelyn-3/albums/77',
      'https://picazor.com/en/katy-jo-raelyn-3/albums/76',
    ]
  );
});

test('extractPicazorImagesFromHtml extracts full album items on /albums/<id> even with /site-art/ og:image and data-media-download present', () => {
  const albumUrl = 'https://picazor.com/en/katy-jo-raelyn-3/albums/77';
  const html = `
    <html>
      <head>
        <title>Katy Jo Raelyn Album #77 - Picazor EN</title>
        <meta property="og:image" content="https://picazor.com/uploads/s2/site-art/2026/10/31/banner.webp">
        <script type="application/ld+json">${JSON.stringify({
          '@type': 'ImageGallery',
          url: albumUrl,
          associatedMedia: [
            {
              '@type': 'ImageObject',
              contentUrl:
                'https://picazor.com/uploads/s2/n26/mo30/katy-jo-raelyn/onlyfans/4gbqyoj/katy-jo-raelyn-onlyfans-jir0s-13.jpg',
              url: 'https://picazor.com/en/katy-jo-raelyn-3/485',
            },
          ],
        })}</script>
      </head>
      <body>
        <script>self.__next_f.push([1,"data-media-download"])</script>
        <a href="/en/katy-jo-raelyn-3/485"><img src="/uploads/s2/n26/mo30/katy-jo-raelyn/onlyfans/4gbqyoj/300px_katy-jo-raelyn-onlyfans-jir0s-13.jpg"></a>
        <a href="/en/katy-jo-raelyn-3/472"><img src="/uploads/s2/n26/mo30/katy-jo-raelyn/onlyfans/4gbqyoj/300px_katy-jo-raelyn-onlyfans-7rkmj-2.jpg"></a>
      </body>
    </html>
  `;

  const res = extractPicazorImagesFromHtml(html, albumUrl);
  assert.ok(res);
  assert.equal(res.images.length, 2);
  assert.equal(
    res.images[0].fullUrl,
    'https://picazor.com/uploads/s2/n26/mo30/katy-jo-raelyn/onlyfans/4gbqyoj/katy-jo-raelyn-onlyfans-jir0s-13.jpg'
  );
  assert.equal(
    res.images[1].fullUrl,
    'https://picazor.com/uploads/s2/n26/mo30/katy-jo-raelyn/onlyfans/4gbqyoj/katy-jo-raelyn-onlyfans-7rkmj-2.jpg'
  );
  assert.ok(!res.images.some((i) => i.fullUrl.includes('site-art')));
});

test('inferPicazorPageUrlFromHtml reconstructs canonical Picazor URL from pasted HTML when URL box is blank', () => {
  const htmlWithCanonical = `
    <html>
      <head>
        <link rel="canonical" href="https://picazor.com/en/katy-jo-raelyn-3/images">
      </head>
      <body>
        <a href="/en/katy-jo-raelyn-3/485"><img src="/uploads/s2/n26/mo30/katy-jo-raelyn/onlyfans/4gbqyoj/300px_katy-jo-raelyn-onlyfans-jir0s-13.jpg"></a>
        <a href="/en/katy-jo-raelyn-3/images/page/2">2</a>
        <a href="/en/katy-jo-raelyn-3/images/page/3">3</a>
      </body>
    </html>
  `;
  const inferred1 = inferPicazorPageUrlFromHtml(htmlWithCanonical, 'https://custom-page.local');
  assert.equal(inferred1, 'https://picazor.com/en/katy-jo-raelyn-3/images');
  assert.deepEqual(extractPicazorPaginationUrls(htmlWithCanonical, inferred1!), [
    'https://picazor.com/en/katy-jo-raelyn-3/images/page/2',
    'https://picazor.com/en/katy-jo-raelyn-3/images/page/3',
  ]);

  const htmlPagerOnly = `
    <html><body>
      <a href="/en/katy-jo-raelyn-3/485"><img src="/uploads/s2/n26/300px_a.jpg"></a>
      <a href="/en/katy-jo-raelyn-3/images/page/2">Next</a>
    </body></html>
  `;
  assert.equal(
    inferPicazorPageUrlFromHtml(htmlPagerOnly, ''),
    'https://picazor.com/en/katy-jo-raelyn-3/images'
  );

  // Non-Picazor HTML and UK block page must return null
  assert.equal(inferPicazorPageUrlFromHtml('<html><body><p>Hello world</p></body></html>', ''), null);
  assert.equal(
    inferPicazorPageUrlFromHtml(
      '<html><head><title>Picazor | Access Update</title></head><h1>Access Disabled in the UK</h1></html>',
      ''
    ),
    null
  );
});


