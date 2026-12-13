
const form = document.getElementById('archive-search');
const input = document.getElementById('archive-query');
const status = document.getElementById('search-status');
const list = document.getElementById('search-results');
const more = document.getElementById('search-more');
const scrollBox = document.getElementById('search-scroll');
const scriptUrl = new URL(document.currentScript.src);
const root = new URL('.', scriptUrl);
const indexUrl = new URL('report-search.json', root);
indexUrl.searchParams.set('v', scriptUrl.searchParams.get('v') || 'current');
const pageSize = 10;
let indexPromise;
let searchSequence = 0;
let matches = [];
let shown = 0;

function normalize(text) {
  return text.normalize('NFKC').toLowerCase();
}

function makeIndex(entries) {
  return entries.map(entry => ({
    ...entry,
    titles: [
      {lang:'ja',text:entry.titleJa},
      {lang:'en',text:entry.titleEn},
      ...(entry.titlesZh || []).map(text => ({lang:'zh-Hans',text}))
    ].filter(title => title.text),
    paragraphs: ['ja', 'en'].flatMap(lang =>
      entry[lang].map(text => ({lang,text,normalized:normalize(text)}))
    ),
    normalizedTitles: normalize([entry.titleJa, entry.titleEn, ...(entry.titlesZh || [])].join(' '))
  }));
}

function getIndex() {
  if (!indexPromise) {
    indexPromise = fetch(indexUrl, { cache: 'no-cache' })
      .then(response => {
        if (!response.ok) throw new Error('Search index unavailable');
        return response.json();
      })
      .then(makeIndex)
      .catch(error => { indexPromise = undefined; throw error; });
  }
  return indexPromise;
}

function search(entries, query) {
  const terms = [...new Set(normalize(query).split(/\s+/).filter(Boolean))];
  if (!terms.length) return [];
  const results = [];
  for (const entry of entries) {
    const titleMatches = terms.filter(term => entry.normalizedTitles.includes(term));
    const found = new Set(titleMatches);
    let snippet;
    let best = 0;
    for (const paragraph of entry.paragraphs) {
      const hits = terms.filter(term => paragraph.normalized.includes(term));
      if (!hits.length) continue;
      for (const term of hits) found.add(term);
      if (hits.length > best) {
        snippet = paragraph;
        best = hits.length;
      }
    }
    if (found.size !== terms.length) continue;
    const title = entry.titles.reduce((preferred, candidate) => {
      const occurrences = item => terms.filter(term => normalize(item.text).includes(term)).length;
      return occurrences(candidate) > occurrences(preferred) ? candidate : preferred;
    });
    const language = best ? snippet.lang : title.lang;
    results.push({entry, snippet, language, terms, score:titleMatches.length * 3 + best});
  }
  return results.sort((a,b) =>
    b.score - a.score || b.entry.date.localeCompare(a.entry.date) || a.entry.post - b.entry.post
  );
}

function appendSnippet(container, snippet, terms) {
  const {text, normalized} = snippet;
  const positions = terms.map(term => normalized.indexOf(term)).filter(position => position >= 0);
  const first = positions.length ? Math.min(...positions) : 0;
  const start = Math.max(0, first - 36);
  const end = Math.min(text.length, start + 150);
  container.lang = snippet.lang;
  if (text.length !== normalized.length) {
    container.textContent = text.slice(start, end) + (end < text.length ? '…' : '');
    return;
  }
  if (start) container.append('…');
  let cursor = start;
  while (cursor < end) {
    let next = end;
    let match = '';
    for (const term of terms) {
      const position = normalized.indexOf(term, cursor);
      if (position >= 0 && position + term.length <= end && (position < next || (position === next && term.length > match.length))) {
        next = position;
        match = term;
      }
    }
    container.append(text.slice(cursor, next));
    if (!match) break;
    const mark = document.createElement('mark');
    mark.textContent = text.slice(next, next + match.length);
    container.append(mark);
    cursor = next + match.length;
  }
  if (end < text.length) container.append('…');
}

function appendResults() {
  const batch = matches.slice(shown, shown + pageSize);
  for (const {entry, snippet, language, terms} of batch) {
    const item = document.createElement('li');
    const link = document.createElement('a');
    const url = new URL(entry.url || 'reports/' + entry.date + '.html', root);
    if (!entry.url) url.hash = 'post-' + entry.post;
    if (language === 'en') url.searchParams.set('analysis', 'en');
    link.href = url.href;
    const date = document.createElement('time');
    date.dateTime = date.textContent = entry.date;
    for (const title of entry.titles) {
      const label = document.createElement('span');
      label.lang = title.lang;
      label.textContent = title.text;
      link.append(label);
    }
    if (entry.date) item.append(date);
    else if (entry.url) {
      const source = document.createElement('span');
      source.textContent = 'YouTube';
      item.append(source);
    }
    item.append(link);
    if (snippet) {
      const preview = document.createElement('p');
      appendSnippet(preview, snippet, terms);
      item.append(preview);
    }
    list.append(item);
  }
  shown += batch.length;
  more.hidden = shown >= matches.length;
}

async function run(query) {
  const request = ++searchSequence;
  list.replaceChildren();
  scrollBox.hidden = true;
  scrollBox.scrollTop = 0;
  more.hidden = true;
  status.hidden = false;
  status.textContent = '検索中 / Searching…';
  try {
    const index = await getIndex();
    if (request !== searchSequence) return;
    matches = search(index, query);
    shown = 0;
    status.textContent = matches.length
      ? matches.length + '件 / ' + matches.length + ' results'
      : '一致する記事はありません / No results';
    scrollBox.hidden = matches.length === 0;
    appendResults();
  } catch {
    if (request === searchSequence) status.textContent = '検索を読み込めませんでした / Could not load search';
  }
}

form.addEventListener('submit', event => {
  event.preventDefault();
  const query = input.value.trim();
  if (!query) return;
  const url = new URL(location.href);
  url.searchParams.set('q', query);
  url.hash = 'site-search';
  history.replaceState(null, '', url.href);
  run(query);
});
more.addEventListener('click', appendResults);
const initial = new URL(location.href).searchParams.get('q')?.trim().slice(0,120);
if (initial) {
  input.value = initial;
  run(initial);
}
