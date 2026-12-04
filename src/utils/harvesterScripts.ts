/**
 * Self-contained browser DevTools console harvester scripts for extracting live
 * session-authenticated master images from open browser tabs.
 */

export const OPEN_TAB_HARVESTER_SCRIPT = `(async () => {
  const seen = new Set();
  const entries = [];
  const collectFromDoc = (doc, baseHref) => {
    const gettyScript = doc.querySelector('script[type="application/json"][data-component="AssetDetail"]');
    if (gettyScript) {
      try {
        const gd = JSON.parse(gettyScript.textContent || '{}');
        const asset = gd.asset || gd;
        const fullUrl = asset.highResCompUrl || asset.galleryHighResCompUrl || asset.largeMainImageURL;
        if (fullUrl) {
          const gid = String(asset.assetId || asset.id || '');
          const key = gid ? 'id:' + gid : fullUrl;
          if (!seen.has(key)) {
            seen.add(key);
            entries.push({
              id: gid,
              thumb: asset.compUrl || asset.thumbUrl || fullUrl,
              linkedPageUrl: baseHref,
              fullUrl: fullUrl.replace(/\\u0026/gi, '&').replace(/&amp;/g, '&'),
              altText: asset.seoCaption || asset.caption || asset.title || '',
            });
          }
        }
      } catch {}
    }
    doc.querySelectorAll('script[type="application/ld+json"]').forEach((sc) => {
      try {
        const parsed = JSON.parse(sc.textContent || '{}');
        const nodes = Array.isArray(parsed) ? parsed : [parsed];
        nodes.forEach((node) => {
          const items = [
            ...(Array.isArray(node?.hasPart) ? node.hasPart : []),
            ...(Array.isArray(node?.associatedMedia) ? node.associatedMedia : []),
            ...(node?.['@type'] === 'ImageObject' ? [node] : []),
          ];
          items.forEach((it) => {
            const rawContent = it?.contentUrl;
            if (!rawContent || /\/images\/profiles\//i.test(rawContent)) return;
            const fullUrl = new URL(rawContent, baseHref).href.replace(/(\\/uploads\\/.*\\/)[0-9]{2,4}px_([^/?#]+)$/i, '$1$2');
            const detailUrl = it?.url || it?.mainEntityOfPage ? new URL(it.url || it.mainEntityOfPage, baseHref).href : '';
            const pid = (detailUrl.match(/\\/([0-9]{1,10})(?:\\/?$)/) || [])[1] || '';
            const key = pid ? 'pz:' + pid : fullUrl;
            if (seen.has(key)) return;
            seen.add(key);
            entries.push({
              id: pid,
              thumb: it.thumbnailUrl ? new URL(it.thumbnailUrl, baseHref).href : fullUrl,
              linkedPageUrl: detailUrl || baseHref,
              fullUrl,
              width: typeof it.width === 'number' ? it.width : undefined,
              height: typeof it.height === 'number' ? it.height : undefined,
              isDirectMaster: true,
              altText: it.name || '',
            });
          });
        });
      } catch {}
    });
    doc.querySelectorAll('a[href*="/photo/"], a[href*="/detail/"], a[original], a[imageid], a[href*="/contents/albums/"], a[data-fancybox], a[href] img[src*="/uploads/"]').forEach((node) => {
      const a = node.tagName === 'IMG' ? node.closest('a') : node;
      if (!a) return;
      const img = node.tagName === 'IMG' ? node : a.querySelector('img');
      const thumb = img?.getAttribute('data-original') || img?.getAttribute('data-src') || img?.getAttribute('src') || '';
      if (/\\/images\\/profiles\\//i.test(thumb)) return;
      const rawHref = a.getAttribute('href') || a.getAttribute('data-src') || '';
      const href = rawHref ? new URL(rawHref, baseHref).href : '';
      const unshrunkUpload = thumb.includes('/uploads/') ? new URL(thumb, baseHref).href.replace(/(\\/uploads\\/.*\\/)[0-9]{2,4}px_([^/?#]+)$/i, '$1$2') : '';
      const orig = a.getAttribute('original') || a.getAttribute('data-full-url') || (/\\/contents\\/albums\\/.*\\.(?:jpg|jpeg|png|webp|avif)/i.test(href) ? href : '') || unshrunkUpload;
      const id = a.getAttribute('imageid') || (href.match(/\\/(?:photo|detail\\/.+)\\/(\\d+)/i) || [])[1] || (href.match(/picazor\\.com\\/(?:[a-z]{2}\\/)?[^/]+\\/(\\d{1,10})(?:\\/?$)/i) || [])[1] || (orig.match(/\\/(\\d{4,14})\\.(?:jpg|jpeg|png|webp|avif)/i) || [])[1] || '';
      const isPz = /picazor\\.com/i.test(href) && /\\/(?:[a-z]{2}\\/)?[^/]+\\/\\d{1,10}(?:\\/?$)/i.test(href);
      const key = id ? (isPz ? 'pz:' + id : 'id:' + id) : (href || orig);
      if ((!href && !orig) || seen.has(key)) return;
      seen.add(key);
      entries.push({
        id,
        thumb: thumb && !/blank\\.gif|z\\.gif|spacer\\.gif/i.test(thumb) ? new URL(thumb, baseHref).href : '',
        linkedPageUrl: orig && href === orig ? '' : href,
        fullUrl: orig ? new URL(orig, baseHref).href : '',
        isDirectMaster: Boolean(unshrunkUpload),
        altText: img?.alt || a.title || '',
      });
    });
  };
  collectFromDoc(document, location.href);
  const currentGid = (location.href.match(/[?&]gid=(\\d+)|\\/pictures\\/(\\d+)/i) || []).slice(1).find(Boolean);
  const pageQueue = new Map();
  if (/imagefap\\.com/i.test(location.hostname) && !location.search.includes('view=2') && /\\/(pictures|gallery)/i.test(location.pathname)) {
    const view2Url = new URL(location.href);
    view2Url.searchParams.set('view', '2');
    pageQueue.set(-1, view2Url.href);
  }
  const discoverPages = (doc, baseHref) => {
    doc.querySelectorAll('a[href*="page="], a[href*="/page/"]').forEach((a) => {
      const h = a.getAttribute('href') || '';
      if (!h || h.includes('/photo/')) return;
      try {
        const u = new URL(h, baseHref);
        const pathMatch = u.pathname.match(/\\/page\\/(\\d+)\\/?$/i);
        if (/picazor\\.com/i.test(u.hostname) && pathMatch) {
          const maxP = parseInt(pathMatch[1], 10);
          const basePrefix = u.pathname.replace(/\\/page\\/\\d+\\/?$/i, '');
          if (!isNaN(maxP) && maxP >= 2 && maxP <= 200) {
            for (let p = 2; p <= maxP; p++) {
              const pu = new URL(u.href);
              pu.pathname = basePrefix + '/page/' + p;
              if (pu.href !== location.href && !pageQueue.has(p)) pageQueue.set(p, pu.href);
            }
          }
          return;
        }
        const linkGid = (u.href.match(/[?&]gid=(\\d+)|\\/pictures\\/(\\d+)/i) || []).slice(1).find(Boolean);
        if (currentGid && linkGid && currentGid !== linkGid) return;
        const p = parseInt(u.searchParams.get('page') || '', 10);
        if (!isNaN(p) && p >= 0 && u.href !== location.href && !pageQueue.has(p)) {
          if (!u.searchParams.has('view')) u.searchParams.set('view', '2');
          pageQueue.set(p, u.href);
        }
      } catch {}
    });
  };
  discoverPages(document, location.href);
  for (const [, pUrl] of [...pageQueue.entries()].sort((a, b) => a[0] - b[0]).slice(0, 30)) {
    try {
      const pHtml = await (await fetch(pUrl, { credentials: 'include' })).text();
      const pDoc = new DOMParser().parseFromString(pHtml, 'text/html');
      collectFromDoc(pDoc, pUrl);
      discoverPages(pDoc, pUrl);
    } catch {}
  }
  const map = new Map();
  const applyMap = () => {
    for (const item of entries) {
      const id = item.id || (item.linkedPageUrl.match(/\\/photo\\/(\\d+)/) || [])[1];
      if (id && map.has(id)) {
        const m = map.get(id);
        if (!item.fullUrl || (m.fullUrl.includes('secure=') && !item.fullUrl.includes('secure='))) {
          Object.assign(item, m);
        }
      }
    }
  };
  const crawl = async (item) => {
    if (!item.linkedPageUrl || item.isDirectMaster || (item.fullUrl.includes('/images/full/') && item.fullUrl.includes('secure='))) return;
    try {
      const rawHtml = await (await fetch(item.linkedPageUrl, { credentials: 'include' })).text();
      const unescapedHtml = rawHtml.replace(/\\\\\\//g, '/').replace(/\\\\u0026/gi, '&').replace(/&amp;/g, '&');
      const doc = new DOMParser().parseFromString(rawHtml, 'text/html');
      doc.querySelectorAll('a[original], a[href*="/images/full/"], a[imageid], img#mainPhoto, img.exppic').forEach((el) => {
        const u = el.getAttribute('original') || el.getAttribute('data-full-url') || el.getAttribute('src') || el.getAttribute('href') || '';
        const id = el.getAttribute('imageid') || (u.match(/\\/(\\d{6,14})\\.(?:jpg|jpeg|png|webp|avif)/i) || [])[1];
        const dim = (el.getAttribute('dimension') || '').split('x');
        if (id && u.includes('/images/full/')) {
          map.set(id, { fullUrl: new URL(u, item.linkedPageUrl).href, width: +dim[0] || +el.getAttribute('width') || undefined, height: +dim[1] || +el.getAttribute('height') || undefined });
        }
      });
      doc.querySelectorAll('script[type="application/ld+json"]').forEach((s) => {
        try {
          const j = JSON.parse(s.textContent || '{}');
          const c = j.contentUrl || (typeof j.image === 'string' ? j.image : j.image?.url);
          const id = (c && (c.match(/\\/(\\d{6,14})\\./) || [])[1]) || (item.linkedPageUrl.match(/\\/photo\\/(\\d+)/) || [])[1];
          if (c && id && !map.has(id)) map.set(id, { fullUrl: new URL(c, item.linkedPageUrl).href, width: +j.width || undefined, height: +j.height || undefined });
        } catch {}
      });
      const assetDetailScript = doc.querySelector('script[type="application/json"][data-component="AssetDetail"]');
      if (assetDetailScript) {
        try {
          const ad = JSON.parse(assetDetailScript.textContent || '{}');
          const asset = ad.asset || ad;
          const hr = asset.highResCompUrl || asset.galleryHighResCompUrl || asset.largeMainImageURL;
          if (hr) {
            item.fullUrl = hr.replace(/\\u0026/gi, '&').replace(/&amp;/g, '&');
            item.isGettyMaster = true;
          }
        } catch {}
      }
      const cdnMatches = unescapedHtml.match(/https?:\\/\\/[^"'\\s<>\\\\]+\\/images\\/full\\/[0-9a-zA-Z\\/_-]+\\.(?:jpg|jpeg|png|webp|avif)(?:\\?[^"'\\s<>\\\\]*)?/gi) || [];
      for (const m of cdnMatches) {
        const mid = (m.match(/\\/(\\d{6,14})\\./) || [])[1];
        if (mid && (!map.has(mid) || (m.includes('secure=') && !map.get(mid).fullUrl.includes('secure=')))) {
          map.set(mid, { fullUrl: m });
        }
      }
      applyMap();
      if (!item.fullUrl && cdnMatches[0]) item.fullUrl = cdnMatches[0];
    } catch {}
  };
  for (let s = 0; s < entries.length; s += 20) {
    if (!entries[s].isDirectMaster && !(entries[s].fullUrl.includes('/images/full/') && entries[s].fullUrl.includes('secure=')) && !entries[s].isGettyMaster) {
      await crawl(entries[s]);
    }
  }
  const unresolved = entries.filter((e) => !e.isDirectMaster && !(e.fullUrl.includes('/images/full/') && e.fullUrl.includes('secure=')) && !e.isGettyMaster);
  for (let i = 0; i < unresolved.length; i += 4) {
    await Promise.all(unresolved.slice(i, i + 4).map((e) => crawl(e)));
  }
  const images = entries.map((e, idx) => ({
    id: 'img_' + (idx + 1),
    thumbnailUrl: e.thumb || e.fullUrl,
    fullUrl: e.fullUrl || e.thumb,
    linkedPageUrl: e.linkedPageUrl || undefined,
    width: e.width,
    height: e.height,
    altText: e.altText || undefined,
    isUnshrunk: Boolean(e.isGettyMaster || e.isDirectMaster || (e.fullUrl && (e.fullUrl.includes('/images/full/') || e.fullUrl.includes('2048x2048')))),
    unshrinkMethod: e.isGettyMaster ? 'Getty Images 2048px High-Res Master' : e.isDirectMaster ? 'Picazor Full-Res Master' : 'Open-Tab Live Harvester',
  }));
  const payload = JSON.stringify({ sourceUrl: location.href, pageTitle: document.title, images }, null, 2);
  window.__harvesterPayload = payload;
  if (typeof copy === 'function') copy(payload);
  try { await navigator.clipboard.writeText(payload); } catch {}
  console.log('Harvested ' + images.length + ' master links across all gallery pages. Paste from clipboard or inspect window.__harvesterPayload');
})();`;

export const INSTAGRAM_PROFILE_HARVESTER_SCRIPT = `(async () => {
  const pathParts = location.pathname.split('/').filter(Boolean);
  const username = pathParts[0] || '';
  if (!username) { console.error('Open an Instagram profile tab first (instagram.com/username/)'); return; }
  const csrfMatch = document.cookie.match(/(?:^|;\\s*)csrftoken=([^;]+)/);
  const headers = {
    'x-ig-app-id': '936619743392459',
    'x-requested-with': 'XMLHttpRequest',
    'x-asbd-id': '129477',
    ...(csrfMatch ? { 'x-csrftoken': decodeURIComponent(csrfMatch[1]) } : {}),
  };
  const pickBest = (cands) => {
    if (!Array.isArray(cands) || !cands.length) return null;
    return [...cands].sort((a, b) => (((b.width || b.config_width || 0) * (b.height || b.config_height || 0)) - ((a.width || a.config_width || 0) * (a.height || a.config_height || 0))))[0];
  };
  const safeJson = async (res) => {
    const t = (await res.text()).trim();
    if (!t || t.startsWith('<')) return null;
    try { return JSON.parse(t.startsWith('for (;;);') ? t.slice(9) : t); } catch { return null; }
  };
  const images = [];
  const seen = new Set();
  const add = (url, thumb, width, height, code, slide, alt) => {
    if (!url) return;
    const clean = url.replace(/&amp;/g, '&');
    let pathKey = clean;
    try { pathKey = new URL(clean).pathname; } catch {}
    if (seen.has(clean) || seen.has(pathKey)) return;
    seen.add(clean);
    seen.add(pathKey);
    images.push({
      id: 'ig_' + (images.length + 1),
      thumbnailUrl: thumb || clean,
      fullUrl: clean,
      linkedPageUrl: code ? 'https://www.instagram.com/p/' + code + '/' : location.href,
      width,
      height,
      altText: alt || (username + '_' + (code || images.length + 1)),
      filename: username + '_' + (code || images.length + 1) + (slide ? '_slide' + slide : '') + '.jpg',
      isUnshrunk: true,
      unshrinkMethod: slide ? 'Instagram Carousel Slide ' + slide + ' Master' : 'Instagram Profile Full-Res Master',
    });
  };
  let user = null;
  let userId = null;
  try {
    const profileRes = await fetch('/api/v1/users/web_profile_info/?username=' + encodeURIComponent(username), { headers, credentials: 'include' });
    const profileJson = await safeJson(profileRes);
    user = profileJson?.data?.user || null;
    userId = user?.id || null;
  } catch {}
  const parseNode = (raw) => {
    const n = raw?.shortcode_media || raw?.media || raw;
    if (!n || typeof n !== 'object') return;
    const code = n.shortcode || n.code;
    const cap = n.edge_media_to_caption?.edges?.[0]?.node?.text || n.caption?.text || '';
    if (Array.isArray(n.carousel_media) && n.carousel_media.length) {
      n.carousel_media.forEach((s, i) => {
        const b = pickBest(s.image_versions2?.candidates);
        if (b) add(b.url, s.image_versions2?.candidates?.slice(-1)[0]?.url, s.original_width || b.width, s.original_height || b.height, code, i + 1, cap);
      });
    } else if (n.edge_sidecar_to_children?.edges?.length) {
      n.edge_sidecar_to_children.edges.forEach((se, i) => {
        const sn = se.node;
        const best = pickBest(sn?.display_resources);
        const u = sn?.display_url || best?.url;
        if (u) add(u, sn.thumbnail_src || u, sn.dimensions?.width || best?.width, sn.dimensions?.height || best?.height, code, i + 1, cap);
      });
    } else if (n.image_versions2?.candidates) {
      const b = pickBest(n.image_versions2.candidates);
      if (b) add(b.url, n.image_versions2.candidates.slice(-1)[0]?.url, n.original_width || b.width, n.original_height || b.height, code, 0, cap);
    } else if (n.display_url || n.display_resources?.length) {
      const best = pickBest(n.display_resources);
      const u = n.display_url || best?.url;
      if (u) add(u, n.thumbnail_src || u, n.dimensions?.width || best?.width, n.dimensions?.height || best?.height, code, 0, cap);
    }
  };
  if (user?.profile_pic_url_hd || user?.hd_profile_pic_url_info?.url) {
    add(user.hd_profile_pic_url_info?.url || user.profile_pic_url_hd, user.profile_pic_url, 1080, 1080, null, 0, '@' + username + ' Avatar');
  }
  (user?.edge_owner_to_timeline_media?.edges || []).forEach((e) => e.node && parseNode(e.node));
  if (images.length === 0) {
    document.querySelectorAll('script[type="application/json"]').forEach((sc) => {
      const t = sc.textContent || '';
      if (!t.includes('image_versions2') && !t.includes('edge_owner_to_timeline_media') && !t.includes('xdt_api__v1__feed__user_timeline_graphql_connection')) return;
      try {
        const walk = (o) => {
          if (!o || typeof o !== 'object') return;
          if (!userId && o.user?.id && o.user?.username === username) userId = String(o.user.id);
          if (Array.isArray(o.edges)) o.edges.forEach((e) => e?.node && parseNode(e.node));
          if (Array.isArray(o.items)) o.items.forEach(parseNode);
          for (const k of Object.keys(o)) if (typeof o[k] === 'object') walk(o[k]);
        };
        walk(JSON.parse(t));
      } catch {}
    });
  }
  let maxId = '';
  let more = Boolean(userId);
  let pages = 0;
  while (more && pages < 25) {
    pages++;
    const feedRes = await fetch('/api/v1/feed/user/' + userId + '/?count=33' + (maxId ? '&max_id=' + encodeURIComponent(maxId) : ''), { headers, credentials: 'include' });
    if (!feedRes.ok) break;
    const feedJson = await safeJson(feedRes);
    if (!feedJson) break;
    (feedJson.items || []).forEach(parseNode);
    more = Boolean(feedJson.more_available && feedJson.next_max_id);
    maxId = feedJson.next_max_id || '';
  }
  if (images.length === 0) {
    document.querySelectorAll('main img[src*="cdninstagram"], main img[src*="fbcdn"]').forEach((img) => {
      if (img.src.includes('rsrc.php')) return;
      const href = img.closest('a')?.getAttribute('href') || '';
      const code = (href.match(/\\/(?:p|reel)\\/([A-Za-z0-9_-]+)/) || [])[1];
      add(img.src, img.src, img.naturalWidth || undefined, img.naturalHeight || undefined, code, 0, img.alt);
    });
  }
  const payload = JSON.stringify({ sourceUrl: location.href, pageTitle: '@' + username + ' — Instagram Full-Res Profile', images }, null, 2);
  window.__igHarvesterPayload = payload;
  if (typeof copy === 'function') copy(payload);
  try { await navigator.clipboard.writeText(payload); } catch {}
  console.log('Harvested ' + images.length + ' full-res Instagram photos for @' + username + '. Paste JSON into the app.');
})();`;
