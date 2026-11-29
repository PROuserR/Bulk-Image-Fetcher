import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isGettyImagesUrl,
  isGettyDetailUrl,
  extractGettyAssetId,
  buildGettyMirrorFallbackUrl,
  isGettyIncompleteShellHtml,
  computeGettyScaledDimensions,
  extractGettyDetailFromHtml,
  extractGettyPaginationUrls,
  extractGettyImagesFromHtml,
} from './gettyExtractor';
import { extractImagesFromHtml, extractBestImageFromDetailPage } from './htmlExtractor';
import { isLowResUrl } from './scraperLogic';
import { isHubOrSearchPageUrl } from './nestedGalleryLogic';

test('Getty URL helpers classify search, detail, and media URLs accurately', () => {
  const searchUrl =
    'https://www.gettyimages.ae/search/2/image?phrase=Zara%20Larsson%20is%20seen%20on%20the%20Lower%20East%20Side%20on%20September&sort=mostpopular&license=rf%2Crm';
  const detailUrl =
    'https://www.gettyimages.ae/detail/news-photo/zara-larsson-is-seen-on-the-lower-east-side-on-september-07-news-photo/2234197717';
  const mediaUrl =
    'https://media.gettyimages.com/id/2234197717/photo/celebrity-sightings-in-new-york-city-september-07-2025.jpg?s=2048x2048&w=gi&k=20&c=SAQr4ssp45gabge2tU_f3JRPzVOX0QsgWxItEtow-Uk=';

  assert.equal(isGettyImagesUrl(searchUrl), true);
  assert.equal(isGettyImagesUrl(detailUrl), true);
  assert.equal(isGettyImagesUrl(mediaUrl), true);
  assert.equal(isGettyImagesUrl('https://www.gettyimages.com/photos/zara-larsson'), true);
  assert.equal(isGettyImagesUrl('https://unsplash.com/photos/abc'), false);

  assert.equal(isGettyDetailUrl(detailUrl), true);
  assert.equal(isGettyDetailUrl(searchUrl), false);
  assert.equal(isHubOrSearchPageUrl(searchUrl), false);

  assert.equal(extractGettyAssetId(detailUrl), '2234197717');
  assert.equal(extractGettyAssetId(mediaUrl), '2234197717');
  assert.equal(extractGettyAssetId(searchUrl), null);

  assert.equal(
    buildGettyMirrorFallbackUrl('https://www.gettyimages.com/search/2/image?phrase=test'),
    'https://www.gettyimages.ae/search/2/image?phrase=test'
  );
  assert.equal(buildGettyMirrorFallbackUrl(searchUrl), null);
  assert.equal(buildGettyMirrorFallbackUrl(mediaUrl), null);
});

test('computeGettyScaledDimensions scales actualMaxDimensions cleanly inside s=2048x2048 bounding box', () => {
  const mediaUrl =
    'https://media.gettyimages.com/id/2234197717/photo/test.jpg?s=2048x2048&w=gi&k=20&c=sig';
  assert.deepEqual(computeGettyScaledDimensions(mediaUrl, { width: 2000, height: 3000 }), {
    width: 1365,
    height: 2048,
  });
  assert.deepEqual(
    computeGettyScaledDimensions(mediaUrl, ['2000 x 3000 px (16.93 x 25.40 cm)', '300 dpi']),
    { width: 1365, height: 2048 }
  );
  assert.deepEqual(computeGettyScaledDimensions(mediaUrl, { width: 4000, height: 3000 }), {
    width: 2048,
    height: 1536,
  });
  assert.deepEqual(computeGettyScaledDimensions(mediaUrl, { width: 1200, height: 800 }), {
    width: 1200,
    height: 800,
  });
});

test('extractGettyDetailFromHtml and extractBestImageFromDetailPage resolve 2048px highResCompUrl', () => {
  const detailUrl =
    'https://www.gettyimages.ae/detail/news-photo/zara-larsson-is-seen-on-the-lower-east-side-on-september-07-news-photo/2234197717';
  const expectedHighRes =
    'https://media.gettyimages.com/id/2234197717/photo/celebrity-sightings-in-new-york-city-september-07-2025.jpg?s=2048x2048&w=gi&k=20&c=SAQr4ssp45gabge2tU_f3JRPzVOX0QsgWxItEtow-Uk=';
  const html = `<!DOCTYPE html>
  <html>
    <head>
      <title>Zara Larsson News Photo - Getty Images</title>
      <meta property="og:image" content="https://media.gettyimages.com/id/2234197717/photo/celebrity-sightings-in-new-york-city-september-07-2025.jpg?s=594x594&w=0&k=20&c=thumb">
    </head>
    <body>
      <img src="/components/global-nav/static/GettyHeaderLogo.svg" alt="Getty">
      <script type="application/json" data-component="AssetDetail">
        ${JSON.stringify({
          asset: {
            id: '2234197717',
            assetId: '2234197717',
            title: 'Celebrity Sightings In New York City - September 07, 2025',
            seoCaption: 'Zara Larsson is seen on the Lower East Side on September 07, 2025.',
            compUrl:
              'https://media.gettyimages.com/id/2234197717/photo/celebrity-sightings-in-new-york-city-september-07-2025.jpg?s=594x594&w=0&k=20&c=comp',
            highResCompUrl:
              'https://media.gettyimages.com/id/2234197717/photo/celebrity-sightings-in-new-york-city-september-07-2025.jpg?s=2048x2048\\u0026w=gi\\u0026k=20\\u0026c=SAQr4ssp45gabge2tU_f3JRPzVOX0QsgWxItEtow-Uk=',
            actualMaxDimensions: { width: 2000, height: 3000 },
          },
        })}
      </script>
    </body>
  </html>`;

  const detail = extractGettyDetailFromHtml(html, detailUrl);
  assert.ok(detail !== null);
  assert.equal(detail.url, expectedHighRes);
  assert.equal(detail.width, 1365);
  assert.equal(detail.height, 2048);
  assert.equal(detail.filename, 'getty_2234197717_celebrity-sightings-in-new-york-city-september-07-2025.jpg');

  const best = extractBestImageFromDetailPage(html, detailUrl);
  assert.ok(best !== null);
  assert.equal(best.url, expectedHighRes);
  assert.equal(best.width, 1365);
  assert.equal(best.height, 2048);

  const directExtract = extractImagesFromHtml(html, detailUrl);
  assert.equal(directExtract.images.length, 1);
  assert.equal(directExtract.images[0].fullUrl, expectedHighRes);
  assert.equal(directExtract.images[0].isUnshrunk, true);
  assert.equal(directExtract.images[0].deepScraped, true);
  assert.equal(directExtract.images[0].resolutionTier, 'hd');
});

test('extractGettyImagesFromHtml parses Search JSON assets with detail linkedPageUrl and skips chrome SVGs', () => {
  const searchUrl =
    'https://www.gettyimages.ae/search/2/image?phrase=Zara%20Larsson&sort=mostpopular&license=rf%2Crm';
  const html = `<!DOCTYPE html>
  <html>
    <head><title>18 Zara Larsson Stock Photos - Getty Images</title></head>
    <body>
      <img src="/components/global-nav/static/GettyHeaderLogo.svg" alt="Getty Images">
      <script type="application/json" data-component="Search">
        ${JSON.stringify({
          search: {
            gallery: {
              page: 1,
              lastPage: 1,
              totalNumberOfResults: 2,
              assets: [
                {
                  id: '2296788457',
                  assetId: '2296788457',
                  thumbUrl:
                    'https://media.gettyimages.com/id/2296788457/photo/celebrity-sightings-in-new-york-city.jpg?s=612x612\\u0026w=0\\u0026k=20\\u0026c=sig1',
                  landingUrl:
                    '/detail/news-photo/zara-larsson-news-photo/2296788457',
                  altText: 'Zara Larsson photo 1',
                  maxDimensions: { width: 408, height: 612 },
                },
                {
                  id: '2234197717',
                  assetId: '2234197717',
                  thumbUrl:
                    'https://media.gettyimages.com/id/2234197717/photo/celebrity-sightings-in-new-york-city.jpg?s=612x612\\u0026w=0\\u0026k=20\\u0026c=sig2',
                  landingUrl:
                    '/detail/news-photo/zara-larsson-news-photo/2234197717',
                  altText: 'Zara Larsson photo 2',
                  maxDimensions: { width: 408, height: 612 },
                },
              ],
            },
          },
        })}
      </script>
    </body>
  </html>`;

  const extracted = extractGettyImagesFromHtml(html, searchUrl);
  assert.ok(extracted !== null);
  assert.equal(extracted.images.length, 2);
  assert.equal(
    extracted.images[0].linkedPageUrl,
    'https://www.gettyimages.ae/detail/news-photo/zara-larsson-news-photo/2296788457'
  );
  assert.equal(extracted.images[0].isUnshrunk, false);
  assert.equal(extracted.images[0].deepScraped, false);
  assert.notEqual(extracted.images[0].filename, extracted.images[1].filename);
  assert.equal(isLowResUrl(extracted.images[0].fullUrl), true);
  assert.equal(
    isLowResUrl(
      'https://media.gettyimages.com/id/2234197717/photo/celebrity-sightings-in-new-york-city.jpg?s=2048x2048&w=gi&k=20&c=sig'
    ),
    false
  );
});

test('extractGettyPaginationUrls caps multi-page searches cleanly and isGettyIncompleteShellHtml detects stripped shells', () => {
  const searchUrl = 'https://www.gettyimages.ae/search/2/image?phrase=zara+larsson';
  const multiPageHtml = `
    <script type="application/json" data-component="Search">
      ${JSON.stringify({ search: { gallery: { page: 1, lastPage: 100 } } })}
    </script>
  `;
  assert.deepEqual(extractGettyPaginationUrls(multiPageHtml, searchUrl), [
    'https://www.gettyimages.ae/search/2/image?phrase=zara+larsson&page=2',
  ]);
  assert.deepEqual(
    extractGettyPaginationUrls(multiPageHtml, `${searchUrl}&page=2`),
    []
  );

  const shellHtml = `<!DOCTYPE html><html><head><title>Getty Images</title></head><body><div id="root"></div></body></html>`;
  assert.equal(isGettyIncompleteShellHtml(shellHtml, searchUrl), true);
  assert.equal(isGettyIncompleteShellHtml(multiPageHtml, searchUrl), false);
});
