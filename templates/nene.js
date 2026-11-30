const dispatches = [
  ['同じ怪獣でも、再販で色や質感が変わるの。細部まで見比べるから面白いんじゃない。', 'Even the same kaiju can look and feel different in a reissue. Comparing the details is part of the fun.'],
  ['弟が何を見つけたかは投稿で、私がどこに注目したかは分析で確かめなさい。', 'Read the posts to see what my brother found, then read my analysis to see what caught my attention.'],
  ['よく来たわね。弟が今週どこに目をつけたか、一緒に見ていきましょう。', 'Welcome. Let’s see what caught my brother’s eye this week.']
];
const dispatchButton = document.getElementById('next-dispatch');
const japanese = document.getElementById('dispatch-ja');
const english = document.getElementById('dispatch-en');
const dispatchText = japanese.parentElement;
const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
let dispatchAnimation;
let nextDispatch = 0;
dispatchButton.addEventListener('click', () => {
  const [ja, en] = dispatches[nextDispatch];
  japanese.textContent = ja;
  english.textContent = en;
  dispatchAnimation?.cancel();
  if (!motionPreference.matches) {
    dispatchAnimation = dispatchText.animate(
      [{ opacity: 0.45, transform: 'translateY(4px)' }, { opacity: 1, transform: 'translateY(0)' }],
      { duration: 240, easing: 'ease-out' }
    );
  }
  nextDispatch = (nextDispatch + 1) % dispatches.length;
});
dispatchButton.hidden = false;

const randomButton = document.getElementById('random-post');
randomButton.addEventListener('click', () => {
  const post = Math.floor(Math.random() * Number(randomButton.dataset.count)) + 1;
  window.location.assign(randomButton.dataset.issue + '#post-' + post);
});
randomButton.hidden = false;

const idleMotionButton = document.getElementById('idle-motion');
idleMotionButton.addEventListener('click', () => {
  const paused = document.body.classList.toggle('idle-paused');
  idleMotionButton.setAttribute('aria-pressed', String(paused));
  idleMotionButton.textContent = paused ? '常時演出を再開' : '常時演出を停止';
});
idleMotionButton.hidden = false;
