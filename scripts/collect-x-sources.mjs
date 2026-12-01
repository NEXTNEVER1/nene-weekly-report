import { mkdir, writeFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

async function request(url, parameters) {
  const endpoint = new URL(url);
  endpoint.search = new URLSearchParams(parameters);
  try {
    const response = await fetch(endpoint, { signal: AbortSignal.timeout(6000) });
    return response.ok ? await response.json() : null;
  } catch {
    return null;
  }
}

function mediaUrls(values, host) {
  return [...new Set(values.filter(value => {
    try {
      const url = new URL(value);
      return url.protocol === 'https:' && url.hostname === host;
    } catch {
      return false;
    }
  }))];
}

function embedText(html) {
  const paragraph = html?.match(/<blockquote\b[^>]*>\s*<p\b[^>]*>([\s\S]*?)<\/p>/i)?.[1];
  const named = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
  return paragraph?.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '')
    .replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (entity, name) => {
      if (!name.startsWith('#')) return Object.hasOwn(named, name) ? named[name] : entity;
      const value = name[1].toLowerCase() === 'x'
        ? Number.parseInt(name.slice(2), 16) : Number(name.slice(1));
      return value <= 0x10ffff ? String.fromCodePoint(value) : entity;
    }).trim() || '';
}

async function collect(id) {
  const token = ((Number(id) / 1e15) * Math.PI).toString(36).replace(/(0+|\.)/g, '');
  const response = await request('https://cdn.syndication.twimg.com/tweet-result',
    { id, token, lang: 'ja' });
  const post = response?.id_str === id ? response : null;
  const media = post?.mediaDetails ?? [];
  const images = mediaUrls([
    ...(post?.photos ?? []).map(photo => photo.url),
    ...media.filter(item => item.type === 'photo').map(item => item.media_url_https),
  ], 'pbs.twimg.com');
  const videos = mediaUrls([
    ...media.flatMap(item => (item.video_info?.variants ?? []).map(variant => variant.url)),
    ...(post?.video?.variants ?? []).map(variant => variant.src),
  ], 'video.twimg.com');
  let text = post?.note_tweet?.text || post?.text;
  if (!text) {
    const embed = await request('https://publish.twitter.com/oembed', {
      url: 'https://x.com/NEXTNEVER1/status/' + id, omit_script: 'true', lang: 'ja',
    });
    text = embedText(embed?.html);
  }
  return [id, { text: text || '', images, videos }];
}

const { ids, supplied, output } = JSON.parse(readFileSync(0, 'utf8'));
const results = {...supplied};
const imageDirectory = join(output, 'x-card-images');
await mkdir(imageDirectory, { recursive: true });

async function saveCardImage(id, index, url) {
  if (!/^\d+$/.test(id) || !mediaUrls([url], 'pbs.twimg.com').length) return null;
  try {
    const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(5000) });
    const extensions = {'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif'};
    const extension = extensions[response.headers.get('content-type')?.split(';')[0]];
    const limit = 8 * 1024 * 1024;
    if (!response.ok || !extension || Number(response.headers.get('content-length')) > limit) {
      await response.body?.cancel();
      return null;
    }
    const chunks = [];
    let size = 0;
    for await (const chunk of response.body) {
      size += chunk.length;
      if (size > limit) return null;
      chunks.push(chunk);
    }
    if (!size) return null;
    const filename = id + '-' + (index + 1) + '.' + extension;
    await writeFile(join(imageDirectory, filename), Buffer.concat(chunks, size));
    return 'x-card-images/' + filename;
  } catch {
    return null;
  }
}

for (let offset = 0; offset < ids.length; offset += 8) {
  const batch = await Promise.all(ids.slice(offset, offset + 8).map(collect));
  for (const [id, source] of batch) {
    if (source.text || source.images.length || source.videos.length) results[id] = source;
  }
}
const sources = Object.entries(results);
for (let offset = 0; offset < sources.length; offset += 8) {
  await Promise.all(sources.slice(offset, offset + 8).map(async ([id, source]) => {
    source.cardImages = await Promise.all((source.images ?? []).map((url, index) => saveCardImage(id, index, url)));
  }));
}
console.error('X post text found: ' + sources.filter(([, source]) => source.text).length);
console.log(JSON.stringify(results));
