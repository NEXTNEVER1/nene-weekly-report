
const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
const motionAllowed = () => !motionPreference.matches && !document.body.classList.contains('idle-paused');
const get = id => document.getElementById(id);

function animate(element, frames, duration) {
  if (motionAllowed()) element.animate(frames, { duration, easing: 'ease-out' });
}

function readPreference(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}

function savePreference(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // The controls still work for this page when storage is unavailable.
  }
}

const palettes = ['magenta', 'cyan', 'amber', 'violet', 'emerald', 'crimson', 'cobalt', 'ice'];

function setupPalette() {
  const button = get('neon-theme');
  const savedPalette = readPreference('nene-palette', 'magenta');
  let paletteIndex = Math.max(0, palettes.indexOf(savedPalette));

  function applyPalette() {
    document.body.dataset.palette = palettes[paletteIndex];
    const position = (paletteIndex + 1) + ' / ' + palettes.length;
    button.setAttribute('aria-label', '配色を切り替え / Change theme (' + position + ')');
  }

  applyPalette();
  button.hidden = false;
  button.addEventListener('click', () => {
    paletteIndex = (paletteIndex + 1) % palettes.length;
    applyPalette();
    savePreference('nene-palette', palettes[paletteIndex]);
    if (motionAllowed()) {
      const sweep = document.createElement('div');
      sweep.className = 'palette-sweep';
      sweep.setAttribute('aria-hidden', 'true');
      document.body.append(sweep);
      sweep.animate([{transform:'translateX(-110%)'}, {transform:'translateX(110%)'}],
        {duration:580, easing:'ease-out'}).finished.then(() => sweep.remove());
    }
  });
}

function setupLogoEffects() {
  const logos = document.querySelectorAll('.home-logo, .hero-logo');
  let taps = 0;
  let previousTap = 0;
  let restore;
  function tapLogo(event) {
    animate(event.currentTarget, [
      { filter: 'brightness(1.6) drop-shadow(0 0 .2em var(--hot))' },
      { filter: 'none' }
    ], 420);
    const now = performance.now();
    taps = now - previousTap < 750 ? taps + 1 : 1;
    previousTap = now;
    if (taps !== 3) return;
    taps = 0;
    clearTimeout(restore);
    document.body.classList.add('gold-mode');
    restore = setTimeout(() => document.body.classList.remove('gold-mode'), 1200);
  }
  for (const logo of logos) {
    logo.addEventListener('selectstart', event => event.preventDefault());
    logo.addEventListener('contextmenu', event => event.preventDefault());
    logo.addEventListener('click', tapLogo);
  }
}

function setupDraw(entries) {
  if (!entries.length) return;
  const machine = get('gacha-machine');
  const first = get('random-post');
  const again = get('draw-again');
  const read = get('draw-read');
  const panel = get('draw-result');
  const title = get('draw-title');
  const titleJa = title.querySelector('[lang="ja"]');
  const titleEn = title.querySelector('[lang="en"]');
  const dispatchLink = get('draw-dispatch');
  const featured = document.querySelector('.featured-copy a');
  const picks = document.createElement('span');
  picks.className = 'draw-preview';
  picks.setAttribute('aria-hidden', 'true');
  title.before(picks);
  let previous = -1;
  let drawCount = 0;
  let drawing = false;
  const wait = delay => new Promise(resolve => setTimeout(resolve, delay));

  async function draw() {
    if (drawing) return;
    drawing = true;
    machine.classList.remove('has-prize');
    machine.classList.add('is-drawing');
    panel.hidden = false;
    panel.classList.remove('draw-hit');
    read.hidden = true;
    dispatchLink.hidden = true;
    first.setAttribute('aria-disabled', 'true');
    again.setAttribute('aria-disabled', 'true');
    const available = entries.map((_, index) => index).filter(index => entries.length === 1 || index !== previous);
    const pick = available[Math.floor(Math.random() * available.length)];
    titleJa.textContent = '';
    titleEn.textContent = '';
    if (motionAllowed() && entries.length > 1) {
      titleJa.textContent = '抽選中';
      title.classList.add('draw-status');
      picks.hidden = false;
      for (let frame = 0; frame < 5 && motionAllowed(); frame += 1) {
        picks.textContent = entries[(pick + frame + 1) % entries.length].ja;
        await wait(65 + frame * 23);
      }
    }
    picks.hidden = true;
    title.classList.remove('draw-status');
    const entry = entries[pick];
    titleJa.textContent = entry.ja;
    titleEn.textContent = entry.en || '';
    titleEn.hidden = !entry.en;
    read.href = entry.url;
    read.hidden = false;
    again.hidden = false;
    drawCount += 1;
    if (featured && drawCount % 3 === 0) {
      dispatchLink.href = featured.href;
      dispatchLink.hidden = false;
      animate(dispatchLink, [{opacity:0, transform:'translateX(12px)'}, {opacity:1, transform:'translateX(0)'}], 340);
    }
    previous = pick;
    panel.classList.add('draw-hit');
    machine.classList.remove('is-drawing');
    machine.classList.add('has-prize');
    gachaBurst(machine);
    first.removeAttribute('aria-disabled');
    again.removeAttribute('aria-disabled');
    drawing = false;
    animate(title, [{opacity:.5, transform:'scale(.96)'}, {opacity:1, transform:'scale(1)'}], 280);
  }

  machine.hidden = false;
  first.addEventListener('click', draw);
  again.addEventListener('click', draw);
}

function setupPortrait() {
  const button = document.querySelector('.portrait-interact');
  const portrait = button.parentElement;
  const message = portrait.querySelector('.portrait-message');
  const messages = [
    [
      "弟のこと、気になったかな？",
      "Curious about my brother?",
      "对我弟有点好奇了？"
    ],
    [
      "投稿の続きが気になったら、私の分析にも目を通してみて。",
      "If a post leaves you curious, you can take a look at my analysis too.",
      "要是看完帖子还觉得好奇，也可以看看我的分析。"
    ],
    [
      "こういうところまで気になるんだね。そういうこだわり、嫌いじゃないよ。",
      "You notice the little things, huh? I like that.",
      "连这种细节你也会留意啊。我倒挺喜欢这种讲究的。"
    ],
    [
      "弟の投稿を追ってると、何をじっくり見比べる人なのか、だんだんわかってくるよ。",
      "Follow my brother’s posts for a while and you’ll start to see what he likes to compare closely.",
      "多看几篇我弟的帖子，你就会慢慢发现他喜欢仔细比较哪些东西。"
    ],
    [
      "次は何を読もうか。ソフビの比較も、動画づくりの話もあるよ。",
      "What shall we read next? There are soft vinyl figure comparisons and posts about making videos.",
      "接下来看什么呢？有软胶玩偶的对比，也有聊视频制作的帖子。"
    ],
    [
      "今週は話題がいろいろあるから、気になった記事を一つ開いてみるのもいいね。",
      "There’s a mix of topics this week. You could start with whichever article catches your eye.",
      "这周的话题挺多，可以先点开一篇你感兴趣的。"
    ]
  ];
  const languages = ['ja', 'en', 'zh-Hans'];
  const variants = messages.flatMap(dialogue => dialogue.map((text, index) => ({
    text, language: languages[index]
  })));
  let previous = -1;
  let dismiss;
  button.hidden = false;

  function ripple(event) {
    if (!motionAllowed()) return;
    const bounds = portrait.getBoundingClientRect();
    const point = document.createElement('span');
    point.className = 'portrait-effect ripple';
    point.setAttribute('aria-hidden', 'true');
    point.style.left = (event.detail === 0 ? bounds.width / 2 : event.clientX - bounds.left) + 'px';
    point.style.top = (event.detail === 0 ? bounds.height / 2 : event.clientY - bounds.top) + 'px';
    portrait.append(point);
    point.animate([
      {opacity:.8, transform:'translate(-50%,-50%) scale(.4)'},
      {opacity:0, transform:'translate(-50%,-50%) scale(4)'}
    ], {duration:570, easing:'ease-out'}).finished.then(() => point.remove());
  }

  button.addEventListener('click', event => {
    ripple(event);
    let pick = Math.floor(Math.random() * (variants.length - Number(previous >= 0)));
    if (previous >= 0 && pick >= previous) pick += 1;
    previous = pick;
    const { text, language } = variants[pick];
    message.lang = language;
    message.textContent = text;
    message.hidden = false;
    if (motionAllowed()) {
      message.getAnimations().forEach(animation => animation.cancel());
      message.animate([{opacity:0,transform:"translateY(8px) scale(.97)",clipPath:"inset(0 100% 0 0)"},{opacity:1,transform:"translateY(0) scale(1)",clipPath:"inset(0 0 0 0)"}],{duration:280,easing:"cubic-bezier(.2,.8,.2,1)"});
      const timer = message.getAnimations({subtree:true}).find(animation => animation.animationName === "portrait-signal-life");
      if (timer) timer.currentTime = 0;
    }
    clearTimeout(dismiss);
    dismiss = setTimeout(() => { message.hidden = true; }, 6500);
  });
}

function setupReel(issues) {
  if (issues.length < 2) return;
  const controls = get('reel-controls');
  const frame = get('reel-frame');
  const label = get('reel-label');
  const link = get('reel-issue');
  const date = link.querySelector('time');
  const summary = get('reel-summary');
  const summaryEn = get('reel-summary-en');
  const position = get('reel-position');
  const newer = get('reel-newer');
  const older = get('reel-older');
  let index = 0;
  let start;
  let suppressClickUntil = 0;
  controls.hidden = false;

  function render(direction) {
    const issue = issues[index];
    link.href = './reports/' + issue.date + '.html';
    date.dateTime = date.textContent = issue.date;
    summary.textContent = issue.summary;
    summaryEn.textContent = issue.summaryEn;
    summaryEn.hidden = !issue.summaryEn;
    label.querySelector('[lang="ja"]').textContent = index ? '過去号' : '最新号';
    label.querySelector('[lang="en"]').textContent = index ? 'Past Issue' : 'Latest Issue';
    position.textContent = (index + 1) + ' / ' + issues.length;
    newer.disabled = index === 0;
    older.disabled = index === issues.length - 1;
    if (direction) {
      animate(frame, [{opacity:.3,transform:'translateX(' + (direction * 26) + 'px)'}, {opacity:1,transform:'translateX(0)'}], 260);
    }
  }

  function move(direction) {
    const next = index + direction;
    if (next < 0 || next >= issues.length) return;
    index = next;
    render(direction);
  }

  render(0);
  newer.addEventListener('click', () => move(-1));
  older.addEventListener('click', () => move(1));
  frame.addEventListener('pointerdown', event => {
    start = event.pointerType === 'touch' ? {x:event.clientX,y:event.clientY} : null;
  });
  frame.addEventListener('pointercancel', () => { start = null; });
  frame.addEventListener('pointerup', event => {
    if (!start) return;
    const x = event.clientX - start.x;
    const y = event.clientY - start.y;
    start = null;
    if (Math.abs(x) < 38 || Math.abs(x) < Math.abs(y)) return;
    suppressClickUntil = performance.now() + 350;
    move(x < 0 ? 1 : -1);
  });
  link.addEventListener('click', event => {
    if (suppressClickUntil && performance.now() < suppressClickUntil) event.preventDefault();
  });
}

function setupSectionLanguage(id, render) {
  const toggle = get(id);
  if (!toggle) return;
  let language = 'ja';
  toggle.hidden = false;
  toggle.addEventListener('click', () => {
    language = language === 'ja' ? 'en' : 'ja';
    toggle.setAttribute('aria-pressed', String(language === 'en'));
    render(language);
  });
}

function setupFeaturedPick() {
  const data = get('featured-pick-data');
  if (!data) return;
  const picks = JSON.parse(data.textContent);
  const key = 'nene-previous-pick:' + data.dataset.scope;
  const link = document.querySelector('.featured-copy a');
  const summary = document.querySelector('.featured-copy p');
  let language = 'ja';
  let selected;

  function render() {
    link.href = selected.url;
    link.lang = summary.lang = language;
    link.textContent = language === 'en' ? selected.titleEn || selected.title : selected.title;
    summary.textContent = language === 'en' ? selected.summaryEn || selected.summary : selected.summary;
  }

  function pick() {
    const previous = readPreference(key, selected?.url);
    const available = picks.length > 1 ? picks.filter(entry => entry.url !== previous) : picks;
    selected = available[Math.floor(Math.random() * available.length)];
    savePreference(key, selected.url);
    render();
  }

  pick();
  setupSectionLanguage('pick-language', nextLanguage => {
    language = nextLanguage;
    render();
  });
  window.addEventListener('pageshow', event => {
    if (event.persisted) pick();
  });
}

const reportRadarPatterns = [
    [{ja:'ソフビ', en:'Soft Vinyl'}, /怪獣|ソフビ|マグラー|タッコング/],
    [{ja:'カード', en:'Cards'}, /カード|光辉共斗/],
    [{ja:'映像', en:'Film & Video'}, /映像|映画|劇場|レビュー|視聴|bilibili/i],
    [{ja:'ホビー', en:'Hobbies'}, /ぬいぐるみ|フィギュア|プラモデル|BLOKEES|ソファ|Nado/i]
  ];

function setupRadar(entries, patterns) {
  if (!entries.length) return;
  const groups = patterns.map(([label, pattern]) => [label, entries.filter(entry => pattern.test(entry.ja))]);
  const categories = [[{ja:'すべて', en:'All'}, entries], ...groups.filter(([, matches]) => matches.length)];
  const options = get('radar-controls');
  const results = get('radar-results');
  let selected = 0;
  let language = 'ja';

  function render() {
    for (const [index, button] of buttons.entries()) {
      button.textContent = categories[index][0][language];
      button.lang = language;
      button.setAttribute('aria-pressed', String(index === selected));
    }
    const scroll = results.scrollTop;
    results.lang = language;
    results.replaceChildren(...categories[selected][1].map(entry => {
      const item = document.createElement('li');
      const link = document.createElement('a');
      link.href = entry.url;
      link.textContent = entry[language] || entry.ja;
      item.append(link);
      return item;
    }));
    results.scrollTop = scroll;
    animate(results, [{opacity:.4}, {opacity:1}], 300);
  }

  const buttons = categories.map((_, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.addEventListener('click', () => {
      selected = index;
      results.scrollTop = 0;
      render();
    });
    options.append(button);
    return button;
  });
  render();
  setupSectionLanguage('radar-language', nextLanguage => {
    language = nextLanguage;
    render();
  });
  get('topic-radar').hidden = false;
}


function mergeCollectionBackup(backup, issues, reportURL) {
  if (backup?.format !== 'nene-starred-collection' || backup.version !== 1
      || !Array.isArray(backup.items)
      || backup.items.some(item => !item || typeof item.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(item.date)
        || !Number.isSafeInteger(item.post) || item.post < 1)) {
    throw new Error('Invalid collection backup');
  }
  const counts = new Map(issues.map(issue => [issue.date, issue.titles.length]));
  const grouped = new Map();
  let unavailable = 0;
  for (const {date, post} of backup.items) {
    if (!counts.has(date) || post > counts.get(date)) {
      unavailable += 1;
      continue;
    }
    if (!grouped.has(date)) grouped.set(date, new Set());
    grouped.get(date).add('post-' + post);
  }
  let added = 0;
  let failed = 0;
  for (const [date, ids] of grouped) {
    const key = 'nene-stars:' + reportURL(date).pathname;
    const saved = readPreference(key, []);
    const merged = new Set(Array.isArray(saved) ? saved : []);
    const previousCount = merged.size;
    for (const id of ids) merged.add(id);
    const changes = merged.size - previousCount;
    if (!changes) continue;
    try {
      localStorage.setItem(key, JSON.stringify([...merged]));
      added += changes;
    } catch {
      failed += changes;
    }
  }
  return {added, unavailable, failed};
}

const videoStarsKey = 'nene-youtube-stars';

function readVideoStars() {
  const ids = readPreference(videoStarsKey, []);
  return new Set(Array.isArray(ids) ? ids.filter(id => typeof id === 'string' && /^[A-Za-z0-9_-]{11}$/.test(id)) : []);
}

function setupCollection(issues, videos = {}) {
  const shelf = get('collection-shelf');
  const scroller = get('collection-scroll');
  const list = get('collection-posts');
  const empty = get('collection-empty');
  const count = get('collection-count');
  const copy = get('collection-copy');
  const status = get('collection-status');
  const backupButton = get('collection-export');
  const importButton = get('collection-import');
  const backupFile = get('collection-backup-file');
  const reportURL = date => new URL('./reports/' + date + '.html', location.href);
  let language = 'ja';
  let entries = [];

  function render() {
    const scroll = scroller.scrollTop;
    entries = [];
    for (const issue of issues) {
      const url = reportURL(issue.date);
      const saved = readPreference('nene-stars:' + url.pathname, []);
      if (!Array.isArray(saved)) continue;
      for (const [index, [ja, en]] of issue.titles.entries()) {
        const id = 'post-' + (index + 1);
        if (saved.includes(id)) entries.push({ja, en, date:issue.date, post:index + 1, url:url.href + '#' + id});
      }
    }
    for (const videoId of readVideoStars()) {
      if (!Object.hasOwn(videos, videoId)) continue;
      const title = videos[videoId];
      const [ja, en] = Array.isArray(title) ? title : [title, title];
      const url = new URL('./youtube/' + videoId + '.html', location.href);
      entries.push({ja, en, videoId, url:url.href});
    }
    count.textContent = entries.length ? String(entries.length) : '';
    empty.hidden = entries.length > 0;
    scroller.hidden = entries.length === 0;
    copy.disabled = entries.length === 0;
    backupButton.disabled = entries.length === 0;
    list.lang = language;
    list.replaceChildren(...entries.map(entry => {
      const item = document.createElement('li');
      const link = document.createElement('a');
      link.href = entry.url;
      const date = document.createElement(entry.date ? 'time' : 'span');
      if (entry.date) date.dateTime = entry.date;
      date.textContent = entry.date || 'YouTube';
      const title = document.createElement('span');
      title.textContent = entry[language];
      link.append(date, title);
      item.append(link);
      return item;
    }));
    scroller.scrollTop = scroll;
  }
  copy.addEventListener('click', async () => {
    if (!entries.length) return;
    const text = entries.map(entry => entry[language] + '\n' + entry.url).join('\n\n');
    try {
      await navigator.clipboard.writeText(text);
      status.textContent = language === 'en' ? 'Copied all links' : 'すべてコピーしました';
    } catch {
      window.prompt(language === 'en' ? 'Copy the titles and links below' : 'タイトルとURLをコピーしてください', text);
    }
  });
  backupButton.addEventListener('click', () => {
    if (!entries.length) return;
    const backup = {
      format:'nene-starred-collection', version:1,
      items:entries.filter(entry => entry.date).map(({date, post}) => ({date, post})),
      videoIds:entries.filter(entry => entry.videoId).map(entry => entry.videoId)
    };
    const url = URL.createObjectURL(new Blob([JSON.stringify(backup, null, 2)], {type:'application/json'}));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'nene-collection-backup.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  importButton.addEventListener('click', () => backupFile.click());
  backupFile.addEventListener('change', async () => {
    const file = backupFile.files[0];
    if (!file) return;
    importButton.disabled = true;
    try {
      const backup = JSON.parse(await file.text());
      const videoIds = backup?.videoIds ?? [];
      if (!Array.isArray(videoIds) || videoIds.some(id => typeof id !== 'string' || !/^[A-Za-z0-9_-]{11}$/.test(id))) {
        throw new Error('Invalid video bookmarks');
      }
      let {added, unavailable, failed} = mergeCollectionBackup(backup, issues, reportURL);
      const stars = readVideoStars();
      const previousCount = stars.size;
      for (const id of new Set(videoIds)) {
        if (Object.hasOwn(videos, id)) stars.add(id);
        else unavailable += 1;
      }
      if (stars.size > previousCount) {
        try {
          localStorage.setItem(videoStarsKey, JSON.stringify([...stars]));
          added += stars.size - previousCount;
        } catch {
          failed += stars.size - previousCount;
        }
      }
      render();
      const extra = language === 'en'
        ? [unavailable && unavailable + ' unavailable', failed && failed + ' could not be saved']
        : [unavailable && '未掲載 ' + unavailable + '件', failed && '保存できなかった記事 ' + failed + '件'];
      const message = language === 'en' ? 'Imported ' + added + ' new stars' : 'スターを ' + added + '件追加しました';
      status.textContent = [message, ...extra.filter(Boolean)].join(' · ');
    } catch {
      status.textContent = language === 'en' ? 'Invalid collection backup file' : 'コレクション棚のバックアップを読み込めませんでした';
    } finally {
      backupFile.value = '';
      importButton.disabled = false;
    }
  });
  setupSectionLanguage('collection-language', nextLanguage => {
    language = nextLanguage;
    backupButton.lang = importButton.lang = language;
    backupButton.textContent = language === 'en' ? 'Export' : 'バックアップ';
    importButton.textContent = language === 'en' ? 'Import' : '読み込み';
    status.textContent = '';
    render();
  });
  render();
  shelf.hidden = false;
  addEventListener('pageshow', render);
  addEventListener('storage', event => {
    if (!event.key || event.key === videoStarsKey || event.key.startsWith('nene-stars:')) render();
  });
}

function quoteCandidates(paragraphs, language) {
  const segmenter = typeof Intl.Segmenter === 'function'
    ? new Intl.Segmenter(language, {granularity:'sentence'}) : null;
  const result = [];
  for (const paragraph of paragraphs) {
    const plain = paragraph.textContent.replace(/\s+/g, ' ').trim();
    const sentences = segmenter
      ? Array.from(segmenter.segment(plain), item => item.segment.trim())
      : plain.split(language === 'ja' ? /(?<=[。！？])/ : /(?<=[.!?])\s+/);
    for (const sentence of sentences) {
      if (sentence && sentence.length <= 220 && !result.includes(sentence)) result.push(sentence);
    }
  }
  return result;
}

function wrapQuote(context, text, width, language) {
  const words = language === 'ja' ? Array.from(text) : text.split(/\s+/);
  const separator = language === 'ja' ? '' : ' ';
  const lines = [];
  let line = '';
  for (const word of words) {
    const next = line ? line + separator + word : word;
    if (line && context.measureText(next).width > width) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function drawQuoteCard(context, screenshot, qr, quote, language, title, issueDate, sourceLabel) {
  const {width, height} = context.canvas;
  const margin = 38;
  const gap = 24;
  const qrSize = 182;
  const imageWidth = Math.round(width * .46);
  const imageHeight = height - margin * 2;
  const panelX = margin + imageWidth + gap;
  const panelWidth = width - margin - panelX;
  const textX = panelX + 34;
  const footerTop = height - margin - qrSize - 20;
  const qrX = width - margin - 22 - qrSize;
  const qrY = height - margin - 22 - qrSize;

  const backdrop = context.createLinearGradient(0, height, width, 0);
  backdrop.addColorStop(0, '#12b8da');
  backdrop.addColorStop(.42, '#6325af');
  backdrop.addColorStop(1, '#ee279e');
  context.fillStyle = backdrop;
  context.fillRect(0, 0, width, height);
  const pictureFrame = context.createLinearGradient(margin, margin, margin + imageWidth, height - margin);
  pictureFrame.addColorStop(0, '#225ac5');
  pictureFrame.addColorStop(.52, '#5725a6');
  pictureFrame.addColorStop(1, '#ab267f');
  context.fillStyle = pictureFrame;
  context.fillRect(margin, margin, imageWidth, imageHeight);
  context.strokeStyle = '#66fce8';
  context.lineWidth = 3;
  context.strokeRect(margin, margin, imageWidth, imageHeight);
  if (screenshot) {
    const scale = Math.min(imageWidth / screenshot.width, imageHeight / screenshot.height);
    const w = screenshot.width * scale;
    const h = screenshot.height * scale;
    context.drawImage(screenshot, margin + (imageWidth - w) / 2, margin + (imageHeight - h) / 2, w, h);
  } else {
    context.fillStyle = '#c8b5d9';
    context.font = '32px system-ui, sans-serif';
    const placeholder = issueDate === 'YouTube'
      ? (language === 'ja' ? 'YouTubeサムネイル' : 'YouTube thumbnail')
      : (language === 'ja' ? '元投稿のスクリーンショット' : 'Original post screenshot');
    context.fillText(placeholder, margin + 30, height / 2, imageWidth - 60);
  }

  const gradient = context.createLinearGradient(panelX, margin, width, height);
  gradient.addColorStop(0, '#34154d');
  gradient.addColorStop(1, '#19102d');
  context.fillStyle = gradient;
  context.fillRect(panelX, margin, panelWidth, imageHeight);
  context.strokeStyle = '#ff75d2';
  context.lineWidth = 3;
  context.strokeRect(panelX, margin, panelWidth, imageHeight);
  context.fillStyle = '#d8ff78';
  context.font = '800 41px system-ui, sans-serif';
  context.fillText(language === 'ja' ? 'NENEのひと言' : 'NENE’S QUOTE', textX, margin + 65, panelWidth - 68);
  context.fillStyle = '#d7c3f1';
  context.font = '600 22px monospace';
  context.fillText('NENE WEEKLY REPORT  /  ' + issueDate, textX, margin + 102, panelWidth - 68);

  const font = language === 'ja'
    ? '"Noto Serif CJK JP", "Yu Mincho", "Hiragino Mincho ProN", serif' : 'Georgia, "Times New Roman", serif';
  const quoteY = margin + 163;
  const quoteWidth = panelWidth - 68;
  let size = language === 'ja' ? 50 : 54;
  let lines;
  let lineHeight;
  do {
    context.font = '700 ' + size + 'px ' + font;
    lines = wrapQuote(context, quote, quoteWidth, language);
    lineHeight = Math.ceil(size * 1.28);
    if (quoteY + (lines.length - 1) * lineHeight <= footerTop - 15 || size <= 24) break;
    size -= 2;
  } while (true);
  context.fillStyle = '#fff8ed';
  for (const [index, line] of lines.entries()) {
    context.fillText(line, textX, quoteY + index * lineHeight, quoteWidth);
  }

  context.fillStyle = '#9af9ed';
  context.font = '600 25px system-ui, sans-serif';
  const footerWidth = qrX - textX - 24;
  const titleLanguage = /[\u3040-\u30ff\u3400-\u9fff]/.test(title) ? 'ja' : language;
  const titleLines = wrapQuote(context, title, footerWidth, titleLanguage);
  for (const [index, line] of titleLines.slice(0, 3).entries()) {
    context.fillText(line, textX, qrY + 35 + index * 32, footerWidth);
  }
  context.font = '500 23px system-ui, sans-serif';
  context.fillText(sourceLabel, textX, qrY + 145, footerWidth);
  if (qr) {
    context.fillStyle = '#fff';
    context.fillRect(qrX, qrY, qrSize, qrSize);
    context.drawImage(qr, qrX, qrY, qrSize, qrSize);
  }
}

let xSourceIndex;
async function loadXPostSource(url) {
  const id = url.match(/\/status\/(\d+)/)?.[1];
  if (!id) return null;
  xSourceIndex ??= fetch('../x-sources.json?v=article-videos-1')
    .then(response => {
      if (!response.ok) throw new Error('X source index unavailable');
      return response.json();
    })
    .catch(() => {
      xSourceIndex = undefined;
      return {};
    });
  return (await xSourceIndex)[id] ?? null;
}

async function addArticleVideos(post) {
  const analysis = post.querySelector('.signature');
  const postUrl = post.querySelector('.post-head a')?.href;
  if (!analysis || !postUrl) return;

  const source = await loadXPostSource(postUrl);
  const links = document.createElement('div');
  links.className = 'article-videos';
  if (/^[A-Za-z0-9_-]{11}$/.test(source?.youtube ?? '')) {
    const videoId = source.youtube;
    const play = document.createElement('button');
    play.type = 'button';
    play.textContent = 'YouTubeで再生 / Play on YouTube';
    play.addEventListener('click', () => {
      const frame = document.createElement('iframe');
      frame.src = 'https://www.youtube.com/embed/' + videoId + '?autoplay=1&playsinline=1';
      frame.title = 'YouTube';
      frame.allow = 'autoplay; encrypted-media; picture-in-picture';
      frame.allowFullscreen = true;
      frame.referrerPolicy = 'strict-origin-when-cross-origin';
      play.replaceWith(frame);
      frame.focus();
    }, {once:true});

    const link = document.createElement('a');
    link.href = 'https://www.youtube.com/watch?v=' + videoId;
    link.target = '_blank';
    link.rel = 'noopener';
    link.textContent = 'YouTubeで開く / Open on YouTube';
    links.append(play, link);
  }
  for (const bvid of source?.bilibili ?? []) {
    if (!/^BV[A-Za-z0-9]{10}$/.test(bvid)) continue;
    const link = document.createElement('a');
    link.href = 'https://www.bilibili.com/video/' + bvid + '/';
    link.className = 'article-bilibili-link';
    link.target = '_blank';
    link.rel = 'noopener';
    link.textContent = 'bilibiliで開く / Open on bilibili';
    links.append(link);
  }
  if (links.childElementCount) analysis.before(links);
}

function setupQuoteCards() {
  const dialog = get('quote-dialog');
  const preview = get('quote-preview');
  const context = preview.getContext('2d');
  const language = get('quote-language');
  const excerpt = get('quote-excerpt');
  const screenshotStatus = get('quote-screenshot-status');
  const status = get('quote-status');
  const save = get('quote-download');
  const issueDate = document.querySelector('.issue-hero time')?.dateTime || 'YouTube';
  let selectedPost;
  let screenshot;
  let qr;
  let cardRequest = 0;

  function titleForLanguage() {
    return selectedPost.querySelector('.post-title [lang="' + language.value + '"]')?.textContent
      || selectedPost.querySelector('.post-title, .video-title').textContent;
  }

  function render() {
    drawQuoteCard(context, screenshot, qr, excerpt.value, language.value, titleForLanguage(), issueDate,
      selectedPost.dataset.youtubeThumbnail ? 'YouTube / @nextnever' : 'X / @NEXTNEVER1');
    save.disabled = !screenshot || !qr || !excerpt.value;
  }

  function updateExcerpts() {
    const paragraphs = selectedPost.querySelectorAll(selectedPost.dataset.youtubeThumbnail
      ? 'section[lang="' + language.value + '"] > p'
      : language.value === 'ja' ? ':scope > p' : 'details p');
    const candidates = quoteCandidates(paragraphs, language.value);
    excerpt.replaceChildren(...candidates.map(text => {
      const option = document.createElement('option');
      option.value = option.textContent = text;
      return option;
    }));
    excerpt.disabled = candidates.length === 0;
    render();
  }

  language.addEventListener('change', updateExcerpts);
  excerpt.addEventListener('change', render);
  async function loadQuoteImage(post, request) {
    const thumbnail = post.dataset.youtubeThumbnail;
    const source = thumbnail || (await loadXPostSource(post.querySelector('.post-head a').href))?.screenshot;
    if (request !== cardRequest) return;
    if (!source) {
      screenshotStatus.textContent = '元投稿のスクリーンショットがありません / Original post screenshot unavailable';
      return;
    }
    try {
      const candidate = new Image();
      if (thumbnail) candidate.crossOrigin = 'anonymous';
      candidate.src = thumbnail || '../' + source;
      await candidate.decode();
      if (request !== cardRequest) return;
      screenshot = candidate;
      screenshotStatus.textContent = '';
      render();
    } catch {
      if (request === cardRequest) {
        screenshotStatus.textContent = thumbnail
          ? 'サムネイルを読み込めませんでした / Could not load the thumbnail'
          : '元投稿のスクリーンショットを読み込めませんでした / Could not load the original post screenshot';
      }
    }
  }

  save.addEventListener('click', () => {
    if (save.disabled) return;
    const filename = 'nene-' + issueDate + '-' + selectedPost.id + '-' + language.value + '.png';
    preview.toBlob(blob => {
      if (!blob) {
        status.textContent = 'PNGを保存できませんでした / Could not save the PNG.';
        return;
      }
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.download = filename;
      link.href = url;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }, 'image/png');
  });
  dialog.addEventListener('close', () => {
    cardRequest += 1;
  });
  return async post => {
    const request = ++cardRequest;
    selectedPost = post;
    screenshot = undefined;
    qr = undefined;
    const thumbnail = post.dataset.youtubeThumbnail;
    language.value = 'ja';
    status.textContent = '';
    updateExcerpts();
    screenshotStatus.textContent = thumbnail
      ? 'サムネイルを読み込み中 / Loading the thumbnail'
      : '元投稿のスクリーンショットを読み込み中 / Loading the original post screenshot';
    dialog.showModal();
    loadQuoteImage(post, request);
    const asset = new Image();
    asset.src = './qr/' + (thumbnail ? post.id : issueDate + '-' + post.id) + '.svg';
    try {
      await asset.decode();
      if (request !== cardRequest) return;
      qr = asset;
      render();
    } catch {
      if (request === cardRequest) status.textContent = '記事のQRコードを読み込めませんでした / Could not load the article QR code.';
    }
  };
}

function setupHome() {
  const dispatches = [
    ['同じ怪獣のソフビでも、再販で色や質感が変わることがあるよ。並べてみると、写真を一枚ずつ見たときには気づかなかった違いもあるんだよね。', 'A soft vinyl figure of the same kaiju can have different colors or textures in a reissue. Put them side by side and you’ll spot things you might miss looking at the photos one at a time.'],
    ['弟が面白がったところと、私が気になったところが違うこともあるよ。元の投稿と分析を読み比べると、その違いも面白いと思う。', 'My brother and I don’t always find the same things interesting. Read the original post alongside my analysis and you might enjoy seeing where our interests differ.'],
    ['今週も来てくれたんだね。弟がどこに目をつけたか、見ていこうか。', 'Good to see you again. Let’s see what caught my brother’s eye this week.']
  ];
  const dispatchButton = document.getElementById('next-dispatch');
  const japanese = document.getElementById('dispatch-ja');
  const english = document.getElementById('dispatch-en');
  const dispatchText = japanese.parentElement;
  let dispatchAnimation;
  let nextDispatch = 0;
  dispatchButton.addEventListener('click', () => {
    const [ja, en] = dispatches[nextDispatch];
    japanese.textContent = ja;
    english.textContent = en;
    dispatchAnimation?.cancel();
    if (motionAllowed()) {
      dispatchAnimation = dispatchText.animate(
        [{ opacity: 0.45, transform: 'translateY(4px)' }, { opacity: 1, transform: 'translateY(0)' }],
        { duration: 240, easing: 'ease-out' }
      );
    }
    nextDispatch = (nextDispatch + 1) % dispatches.length;
  });
  dispatchButton.hidden = false;

  setupPortrait();
  const data = JSON.parse(get('home-data').textContent);
  const entries = data.issues.flatMap(issue =>
    issue.titles.map(([ja, en], index) => ({
      ja,
      en,
      url: './reports/' + issue.date + '.html#post-' + (index + 1)
    }))
  );
  setupDraw(entries);
  setupRadar(entries, reportRadarPatterns);
  setupReel(data.issues);
  setupCollection(data.issues, data.videos);
}



function setupVideoDiscovery(data) {
  const entries = JSON.parse(data.textContent);
  const patterns = [
    [{ja:'ソフビ', en:'Soft Vinyl'}, /ソフビ|ウルトラ怪獣シリーズ|ウルトラヒーローシリーズ|soft vinyl|sofvi|ultra (?:monster|hero) series/i],
    [{ja:'カード', en:'Cards'}, /カード|card|TCG/i],
    [{ja:'イベント・現地レポート', en:'Events & Field Reports'}, /イベント|現場|展示|記念展|発表会|旅行|フェスティバル|EXPO|海昌|toy show|event|convention/i],
    [{ja:'フィギュア・玩具', en:'Figures & Toys'}, /フィギュア|玩具|ブロック|figuarts|blokees|keeppley|\bDX\b|一番くじ/i]
  ];
  setupDraw(entries);
  setupRadar(entries, patterns);
}

function setupLanguageSuggestions(input, suggestions) {
  const codes = (
    'ja en ko zh-Hans zh-Hant zh-HK zh-TW es fr de pt pt-BR it ar hi id vi th ru uk ' +
    'sq eu bn bg my km ca hr cs da nl et fi gl el he hu kk lo lv lt mk mn nb pl ro sr sk sl sv tr ur uz ' +
    'af am hy az bs ka gu is ga kn ky ml mr ms ne fa pa si sw ta te fil zu'
  ).split(' ');
  const aliases = {
    'zh-Hans': '简体中文 简体 中文 中国語 中国语 Chinese Mandarin',
    'zh-Hant': '繁體中文 繁体 中文 中国語 中國語 Traditional Chinese',
    'zh-HK': '繁體中文 廣東話 粤语 香港 中国語 Cantonese',
    'zh-TW': '繁體中文 台灣 臺灣 中国語 Taiwan',
    ko: '한국어 조선말 韓国語 朝鮮語 Korean',
    es: 'Español スペイン語 Spanish',
    pt: 'Português ポルトガル語 Portuguese',
    'pt-BR': 'Português Brasil ブラジル Portuguese',
    ja: '日本語 にほんご Japanese',
    en: 'English 英語 えいご',
    nb: 'Norsk ノルウェー語 Norwegian',
    fil: 'Tagalog タガログ語 Filipino',
  };
  const normalize = value => value.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().trim();
  try {
    const english = new Intl.DisplayNames('en', {type: 'language'});
    const japanese = new Intl.DisplayNames('ja', {type: 'language'});
    const options = codes.map(code => {
      const native = new Intl.DisplayNames(code, {type: 'language'}).of(code);
      const translated = english.of(code);
      const label = native === translated ? native : native + ' · ' + translated;
      const names = [native, translated, japanese.of(code), code, ...(aliases[code] || '').split(' ')];
      return {code, native, label, names: names.filter(Boolean).map(normalize)};
    });

    function hide() {
      suggestions.hidden = true;
      input.setAttribute('aria-expanded', 'false');
    }

    function show(query) {
      const search = normalize(query);
      const matching = options.filter(option => option.names.some(name => name.includes(search)));
      matching.sort((a, b) => Number(b.names.some(name => name.startsWith(search)))
        - Number(a.names.some(name => name.startsWith(search))));
      const buttons = matching.map(option => {
        const button = document.createElement('button');
        button.type = 'button';
        button.dir = 'auto';
        button.textContent = option.label;
        button.addEventListener('click', () => {
          input.value = option.native;
          input.focus();
          hide();
        });
        return button;
      });
      suggestions.replaceChildren(...buttons);
      suggestions.hidden = !buttons.length;
      input.setAttribute('aria-expanded', String(Boolean(buttons.length)));
    }

    input.addEventListener('input', () => show(input.value));
    input.addEventListener('focus', () => show(input.value === input.defaultValue ? '' : input.value));
    input.addEventListener('keydown', event => {
      if (event.isComposing) return;
      if (event.key === 'ArrowDown') {
        if (suggestions.hidden) show(input.value === input.defaultValue ? '' : input.value);
        const first = suggestions.querySelector('button');
        if (first) {
          event.preventDefault();
          first.focus();
        }
      } else if (event.key === 'Escape' && !suggestions.hidden) {
        event.preventDefault();
        event.stopPropagation();
        hide();
      }
    });
    suggestions.addEventListener('keydown', event => {
      const button = event.target;
      const next = event.key === 'ArrowDown' ? button.nextElementSibling
        : event.key === 'ArrowUp' ? button.previousElementSibling || input : null;
      if (next) {
        event.preventDefault();
        next.focus();
      } else if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        input.focus();
        hide();
      }
    });
    input.closest('.ai-language-field').addEventListener('focusout', event => {
      if (!event.currentTarget.contains(event.relatedTarget)) hide();
    });
    return hide;
  } catch {
    return () => {};
  }
}

function setupAiArticleMenu() {
  const dialog = get('ai-article-dialog');
  const language = get('ai-answer-language');
  const hideLanguages = setupLanguageSuggestions(language, get('ai-language-suggestions'));
  const status = get('ai-article-status');
  const manual = get('ai-article-manual');
  const fallback = get('ai-article-fallback');
  const choices = [...dialog.querySelectorAll('[data-ai-destination]')];
  let current;

  function analysisText(nodes) {
    return [...nodes]
      .map(node => node.textContent.trim())
      .filter(text => text && !text.startsWith('出典 ·') && !text.startsWith('Source ·'))
      .join('\n\n');
  }

  function payload({post, url, source, english}) {
    const thumbnail = post.dataset.youtubeThumbnail;
    if (thumbnail) {
      const analysis = analysisText(post.querySelectorAll('section[lang="' + (english ? 'en' : 'ja') + '"] > :is(p,h3)'));
      const bilibili = [...post.querySelectorAll('.video-links a[href^="https://www.bilibili.com/video/"]')];
      return [
        '動画タイトルとNENEの解説を参考に、題材のキャラクター・商品・イベントについてあなた自身の見解を聞かせてください。注目した点と理由を短く説明し、確認できない内容は推測しないでください。',
        '回答言語 / Answer language: ' + (language.value.trim() || language.defaultValue),
        '動画タイトル / Video title\n' + post.querySelector('.video-title').textContent,
        '元のYouTube動画 / Original YouTube video\n' + url,
        'サムネイル / Thumbnail\n' + thumbnail,
        ...bilibili.map(link => 'bilibili\n' + link.href),
        'NENEの解説全文 / Full commentary\n' + analysis,
      ].join('\n\n');
    }
    const analysis = english
      ? analysisText(post.querySelectorAll(':scope > details > :is(p,h4)'))
      : analysisText(post.querySelectorAll(':scope > :is(p,h4)'));
    return [
      'Xの投稿とNENEの分析を資料として読み、この投稿についてあなた自身の見解を聞かせてください。注目した点と、その理由を短く説明してください。画像や動画を確認できた場合は、注目した箇所を具体的に挙げてください。確認できない資料については推測しないでください。',
      '回答言語 / Answer language: ' + (language.value.trim() || language.defaultValue),
      '元のX投稿 / Original X post\n' + url,
      'X投稿の原文 / Original post text\n' + (source?.text || '元投稿を参照 / See the original post'),
      '画像URL / Image URLs\n' + (source?.images?.join('\n') || '元投稿を参照 / See the original post'),
      '動画URL / Video URLs\n' + (source?.videos?.join('\n') || '元投稿を参照 / See the original post'),
      'NENEの分析全文 / Full analysis\n' + analysis,
    ].join('\n\n');
  }

  const agent = navigator.userAgent;
  const android = /Android/i.test(agent);
  const mobile = android || /iPhone|iPod|iPad/i.test(agent) || navigator.userAgentData?.mobile
    || (/Macintosh/i.test(agent) && navigator.maxTouchPoints > 1);
  // Browsers that support Android intent links handle the fallback URL themselves.
  const androidIntents = android && /Chrome\/|SamsungBrowser\//i.test(agent)
    && !/; wv\)|Version\/4\.0/i.test(agent);

  let cancelAppFallback;
  dialog.addEventListener('close', () => cancelAppFallback?.());

  function fallbackIfAppStaysClosed(destination) {
    let timer;

    function stop() {
      clearTimeout(timer);
      window.removeEventListener('focus', schedule);
      window.removeEventListener('pagehide', stop);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      cancelAppFallback = undefined;
    }

    function schedule() {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (document.visibilityState !== 'visible' || !document.hasFocus()) return;
        stop();
        window.location.assign(destination);
      }, 1600);
    }

    function onVisibilityChange() {
      if (document.visibilityState === 'hidden') stop();
    }

    cancelAppFallback = stop;
    window.addEventListener('focus', schedule);
    window.addEventListener('pagehide', stop);
    document.addEventListener('visibilitychange', onVisibilityChange);
    schedule();
  }

  for (const choice of choices) {
    const destination = choice.dataset.aiDestination;
    if (destination && mobile) {
      const url = new URL(destination);
      choice.target = '_self';
      if (androidIntents) {
        choice.href = 'intent://' + url.host + url.pathname
          + '#Intent;scheme=https;package=' + choice.dataset.androidPackage
          + ';S.browser_fallback_url=' + encodeURIComponent(destination) + ';end';
      }
    }

    choice.addEventListener('click', async event => {
      if (!current || choice.getAttribute('aria-disabled') === 'true') {
        event.preventDefault();
        return;
      }
      const selection = current;
      const text = payload(selection);
      cancelAppFallback?.();
      if (!navigator.clipboard?.writeText) {
        event.preventDefault();
      } else if (destination && mobile && !event.defaultPrevented
          && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
        fallbackIfAppStaysClosed(destination);
      }
      try {
        // Start copying in the same tap that follows the app link.
        if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
        await navigator.clipboard.writeText(text);
        if (current !== selection || !dialog.open) return;
        manual.hidden = true;
        status.textContent = selection.post.dataset.youtubeThumbnail || selection.source?.text
          ? '資料をコピーしました / Materials copied'
          : '取得できた資料と元投稿リンクをコピーしました / Available materials and original post link copied';
      } catch {
        if (current !== selection || !dialog.open) return;
        status.textContent = '下の欄からコピーしてください / Copy from the field below';
        manual.hidden = false;
        const field = manual.querySelector('textarea');
        field.value = text;
        field.focus();
        field.select();
      }
      fallback.hidden = !destination;
      if (destination) fallback.href = destination;
    });
  }

  return async post => {
    const video = Boolean(post.dataset.youtubeThumbnail);
    const url = video ? post.querySelector('.video-links a[href^="https://www.youtube.com/"]').href
      : post.querySelector('.post-head a').href;
    const english = Boolean(post.querySelector(video ? '#english[open]' : ':scope > details[open]'));
    const selection = {post, url, english, source: null};
    current = selection;
    language.defaultValue = english ? 'English' : '日本語';
    language.value = language.defaultValue;
    hideLanguages();
    manual.hidden = true;
    fallback.hidden = true;
    if (video) {
      choices.forEach(choice => choice.removeAttribute('aria-disabled'));
      status.textContent = '';
      dialog.showModal();
      return;
    }
    choices.forEach(choice => choice.setAttribute('aria-disabled', 'true'));
    status.textContent = 'X投稿の資料を読み込み中 / Loading X post materials';
    dialog.showModal();

    const source = await loadXPostSource(url);
    if (current !== selection || !dialog.open) return;
    selection.source = source;
    status.textContent = source?.text ? '' : '取得できないX資料は元投稿リンクを添えます / The original post link is included for unavailable material';
    choices.forEach(choice => choice.removeAttribute('aria-disabled'));
  };
}

function articleAction(label, symbol) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'post-action';
  button.setAttribute('aria-label', label);
  button.title = label;
  button.textContent = symbol;
  return button;
}

function setupVideoArticle() {
  const post = document.querySelector('article[data-youtube-thumbnail]');
  const actions = post.querySelector('.video-actions');
  const status = post.querySelector('.video-action-status');
  const star = articleAction('ブックマーク / Bookmark', '☆');
  const copy = articleAction('記事URLをコピー / Copy article URL', '⧉');
  const quote = articleAction('NENEのひと言カードを作る / Create NENE’s quote card', 'NENE');
  const ai = articleAction('自分のAIに別の見方を聞く / Ask your AI for another perspective', 'AI');

  function syncStar() {
    const selected = readVideoStars().has(post.id);
    star.textContent = selected ? '★' : '☆';
    star.setAttribute('aria-pressed', String(selected));
  }
  star.addEventListener('click', () => {
    const stars = readVideoStars();
    const wasSaved = stars.delete(post.id);
    if (!wasSaved) stars.add(post.id);
    try {
      localStorage.setItem(videoStarsKey, JSON.stringify([...stars]));
      syncStar();
      status.textContent = wasSaved ? 'ブックマークを解除しました / Bookmark removed'
        : 'コレクション棚に保存しました / Saved to your collection';
    } catch {
      status.textContent = 'ブックマークを保存できませんでした / Could not save bookmark';
    }
  });
  syncStar();
  window.addEventListener('storage', event => {
    if (event.key === videoStarsKey) syncStar();
  });
  window.addEventListener('pageshow', syncStar);
  copy.addEventListener('click', async () => {
    const url = document.querySelector('link[rel="canonical"]').href;
    try {
      await navigator.clipboard.writeText(url);
      status.textContent = 'URLをコピーしました / Copied article URL';
    } catch {
      window.prompt('記事URLをコピーしてください / Copy the article URL', url);
    }
  });
  const openQuote = setupQuoteCards();
  const openAi = setupAiArticleMenu();
  quote.classList.add('quote-card-action');
  ai.classList.add('quote-card-action');
  quote.addEventListener('click', () => openQuote(post));
  ai.addEventListener('click', () => openAi(post));
  actions.append(star, copy, quote, ai);
}

function setupReport() {
  const contents = get('contents');
  const meter = get('reading-meter');
  const position = get('reading-position');
  const list = document.querySelector('.post-list');
  const posts = [...list.querySelectorAll('article.post')];
  const links = [...contents.querySelectorAll('.post-jump a')];
  if (new URLSearchParams(location.search).get('analysis') === 'en') {
    const post = posts.find(item => '#' + item.id === location.hash) || (posts.length === 1 ? posts[0] : undefined);
    const translation = post?.querySelector('details');
    if (translation) translation.open = true;
  }
  const starKey = 'nene-stars:' + (document.body.dataset.issueDate ? new URL(document.body.dataset.issueDate + '.html', location.href).pathname : location.pathname);
  const saved = readPreference(starKey, []);
  const stars = new Set(Array.isArray(saved) ? saved : []);
  posts.forEach(addArticleVideos);
  const openQuoteCard = setupQuoteCards();
  const openAiMenu = setupAiArticleMenu();
  let hideStatus;
  const status = document.createElement('p');
  status.className = 'reader-status';
  status.setAttribute('role', 'status');
  list.before(status);

  function showContents(event) {
    event.preventDefault();
    contents.open = true;
    contents.scrollIntoView({behavior: motionAllowed() ? 'smooth' : 'instant'});
    contents.querySelector('summary').focus({preventScroll:true});
  }
  meter.addEventListener('click', showContents);
  document.querySelector('.contents-link').addEventListener('click', showContents);
  meter.hidden = false;

  function flash(element, className) {
    if (!motionAllowed()) return;
    element.classList.remove(className);
    requestAnimationFrame(() => {
      element.classList.add(className);
      setTimeout(() => element.classList.remove(className), 700);
    });
  }

  for (const [index, post] of posts.entries()) {
    const heading = post.querySelector('.post-title');
    const actions = document.createElement('div');
    actions.className = 'post-actions';
    const star = articleAction('この投稿にスター', '☆');
    const copy = articleAction('この投稿のリンクをコピー', '⧉');
    const indicator = document.createElement('span');
    indicator.className = 'star-indicator';
    indicator.setAttribute('role', 'img');
    indicator.setAttribute('aria-label', 'スター付き');
    indicator.textContent = '★';
    links[index].append(indicator);

    function syncStar() {
      const selected = stars.has(post.id);
      star.textContent = selected ? '★' : '☆';
      star.setAttribute('aria-pressed', String(selected));
      links[index].classList.toggle('has-star', selected);
      indicator.hidden = !selected;
    }
    star.addEventListener('click', () => {
      if (stars.has(post.id)) stars.delete(post.id);
      else {
        stars.add(post.id);
        flash(star, 'star-flash');
      }
      syncStar();
      savePreference(starKey, [...stars]);
    });
    syncStar();

    let resetCopy;
    copy.addEventListener('click', async () => {
      const url = post.querySelector('.contents-link-individual')?.href
        || (document.body.dataset.issueDate ? document.querySelector('link[rel=canonical]').href
          : new URL(location.pathname + '#' + post.id, location.origin).href);
      try {
        await navigator.clipboard.writeText(url);
        status.textContent = 'コピー済み';
        status.classList.add('is-visible');
        clearTimeout(hideStatus);
        hideStatus = setTimeout(() => status.classList.remove('is-visible'), 1600);
        copy.textContent = '✓';
        flash(copy, 'copy-spark');
        clearTimeout(resetCopy);
        resetCopy = setTimeout(() => { copy.textContent = '⧉'; }, 1600);
      } catch {
        window.prompt('投稿リンクをコピーしてください', url);
      }
    });
    const quote = articleAction('NENEのひと言カードを作る / Create NENE’s quote card', 'NENE');
    quote.classList.add('quote-card-action');
    quote.addEventListener('click', () => openQuoteCard(post));
    const askAi = articleAction('自分のAIに別の見方を聞く / Ask your AI for another perspective', 'AI');
    askAi.classList.add('quote-card-action');
    askAi.addEventListener('click', () => openAiMenu(post));
    actions.append(star, copy, quote, askAi);
    const individual = post.querySelector('.contents-link-individual');
    if (individual) actions.append(individual);
    const row = document.createElement('div');
    row.className = 'post-title-row';
    heading.before(row);
    row.append(heading, actions);

    const english = post.querySelector('details');
    english?.addEventListener('toggle', () => {
      if (english.open) flash(english, 'english-scan');
    });
  }

  const finish = get('report-end');
  const headings = document.querySelectorAll('.issue-hero h1, .post-title, .post-list h4');
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        observer.unobserve(entry.target);
        if (entry.target === finish) {
          const message = finish.querySelector('.report-finale');
          message.hidden = false;
          flash(message, 'heading-scan');
        } else {
          flash(entry.target, 'heading-scan');
        }
      }
    }, {rootMargin:'0px 0px -12% 0px'});
    for (const heading of headings) {
      if (!heading.matches('h4') || heading.textContent.trimStart().startsWith('◆')) observer.observe(heading);
    }
    observer.observe(finish);
  } else {
    finish.querySelector('.report-finale').hidden = false;
  }

  let current = -1;
  let scheduled = false;
  function updateMeter() {
    scheduled = false;
    const bounds = list.getBoundingClientRect();
    const readingLine = Math.min(450, window.innerHeight / 2);
    const fraction = Math.min(1, Math.max(0, (readingLine - bounds.top) / Math.max(1, bounds.height - window.innerHeight + readingLine)));
    meter.style.setProperty('--read-progress', String(fraction));
    let index = 0;
    for (let i = 0; i < posts.length; i += 1) {
      if (posts[i].getBoundingClientRect().top > readingLine) break;
      index = i;
    }
    if (index === current) return;
    if (current >= 0) links[current].removeAttribute('aria-current');
    current = index;
    links[current].setAttribute('aria-current', 'location');
    position.textContent = String(index + 1).padStart(2, '0') + ' / ' + posts.length;
    animate(position, [{color:'var(--volt)'}, {color:'var(--paper)'}], 350);
  }
  function queueMeter() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(updateMeter);
  }
  addEventListener('scroll', queueMeter, {passive:true});
  addEventListener('resize', queueMeter);
  addEventListener('hashchange', queueMeter);
  if ('ResizeObserver' in window) new ResizeObserver(queueMeter).observe(list);
  updateMeter();
}


function gachaBurst(machine) {
  if (!motionAllowed()) return;
  const layer = machine.querySelector('.gacha-effects');
  layer.replaceChildren();
  for (let i = 0; i < 12; i += 1) {
    const spark = document.createElement('i');
    const angle = i * Math.PI / 6;
    const distance = 40 + (i % 3) * 13;
    spark.style.setProperty('--spark-x', Math.round(Math.cos(angle) * distance) + 'px');
    spark.style.setProperty('--spark-y', Math.round(Math.sin(angle) * distance) + 'px');
    layer.append(spark);
    spark.addEventListener('animationend', () => spark.remove(), {once:true});
  }
}

function setupPageTrail() {
  const layer = document.createElement('div');
  layer.className = 'page-trail';
  layer.setAttribute('aria-hidden', 'true');
  document.body.append(layer);
  const samples = [];
  let previous;
  let frame = 0;
  let hue = 0;

  function dot(x, y) {
    if (layer.childElementCount >= 96) layer.firstElementChild.remove();
    const point = document.createElement('i');
    point.style.left = x + 'px';
    point.style.top = y + 'px';
    point.dataset.color = String(hue);
    hue = (hue + 1) % 3;
    layer.append(point);
    point.addEventListener('animationend', () => point.remove(), {once:true});
  }

  function render() {
    frame = 0;
    if (!motionAllowed()) {
      samples.length = 0;
      previous = undefined;
      return;
    }
    for (const sample of samples.splice(0)) {
      if (sample.start || !previous || sample.time - previous.time > 100) {
        dot(sample.x, sample.y);
        previous = sample;
        continue;
      }
      const dx = sample.x - previous.x;
      const dy = sample.y - previous.y;
      const distance = Math.hypot(dx, dy);
      if (distance < 5) continue;
      const steps = Math.min(12, Math.ceil(distance / 8));
      for (let step = 1; step <= steps; step += 1) {
        dot(previous.x + dx * step / steps, previous.y + dy * step / steps);
      }
      previous = sample;
    }
  }

  function queue(point, start = false) {
    if (!motionAllowed()) return;
    if (start) samples.length = 0;
    if (samples.length >= 8) samples.splice(1, 1);
    samples.push({x:point.clientX, y:point.clientY, time:performance.now(), start});
    if (!frame) frame = requestAnimationFrame(render);
  }

  document.addEventListener('pointermove', event => {
    if (event.pointerType !== 'touch') queue(event);
  }, {passive:true});
  for (const type of ['touchstart', 'touchmove']) {
    document.addEventListener(type, event => {
      const touch = event.touches[0];
      if (touch) queue(touch, type === 'touchstart');
    }, {passive:true});
  }
}

setupPalette();
setupLogoEffects();
setupFeaturedPick();
if (document.body.classList.contains('home-page')) setupHome();
if (document.body.classList.contains('issue-page')) setupReport();
const videoDiscovery = get('video-discovery-data');
if (videoDiscovery) setupVideoDiscovery(videoDiscovery);
if (document.querySelector('article[data-youtube-thumbnail]')) setupVideoArticle();
setupMeteorField();
setupPageTrail();

function setupMeteorField() {
  const idleMotionButton = document.getElementById('idle-motion');
  idleMotionButton.addEventListener('click', () => {
    const paused = document.body.classList.toggle('idle-paused');
    idleMotionButton.setAttribute('aria-pressed', String(paused));
    const japanese = paused ? '常時演出を再開' : '常時演出を停止';
    const english = idleMotionButton.querySelector('[lang="en"]');
    if (english) {
      idleMotionButton.querySelector('[lang="ja"]').textContent = japanese;
      english.textContent = paused ? 'Resume animations' : 'Pause animations';
    } else {
      idleMotionButton.textContent = japanese;
    }
  });
  idleMotionButton.hidden = false;
}

