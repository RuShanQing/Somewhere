/* global document, window, Path2D, ResizeObserver */

const letters = {
  elise: {
    title: '威尼斯来信',
    sender: '艾琳',
    city: '威尼斯',
    delivered: '11 月 23 日',
    body: '今天雾散得很迟。等我绕过桥头，阳光才落到运河上，把石阶照成浅金色。\n\n花店的老板娘剪下一枝紫罗兰。我把它夹进书里，留给下一次见面。',
  },
  nora: {
    title: '里昂来信',
    sender: '诺拉',
    city: '里昂',
    delivered: '11 月 21 日',
    body: '雨停的时候，我沿着河走了一段。桥下有两个人在练小提琴，拉的是你从前哼过的那一首。\n\n回去的路上我多买了一个栗子面包。下回我们一起去。',
  },
};

const routes = {
  paris: { city: '巴黎', roman: 'Paris', language: 'fr', arrival: '2026-11-26' },
  prague: { city: '布拉格', roman: 'Praha', language: 'cs', arrival: '2026-11-24' },
};

const drafts = [
  {
    id: 1,
    recipient: '露西',
    body: '窗边的第一场雪\n清晨推开窗，街对面的屋檐全白了。楼下的面包房还像往常一样，六点半准时开门。',
    updated: '2026-11-22',
  },
  {
    id: 2,
    recipient: '米拉',
    body: '把秋天写在末尾\n那家旧书店把门刷成了墨绿。我在柜台边找到一本你的诗集。',
    updated: '2026-11-20',
  },
];

const get = (id) => document.getElementById(id);
const buttons = document.querySelectorAll('[data-letter]');
const reader = get('reader');
const opened = new Set();
let readingSequence = 0;

for (const button of buttons) {
  button.addEventListener('click', async () => {
    const key = button.dataset.letter;
    const letter = letters[key];
    const firstOpen = !opened.has(key);
    const reading = ++readingSequence;
    reader.classList.toggle('reveal', firstOpen);
    get('reader-meta').textContent = `${letter.city} · ${letter.delivered}送达`;
    get('reader-title').textContent = letter.title;
    get('reader-body').textContent = letter.body;
    get('reader-signature').textContent = `—— ${letter.sender}`;
    reader.showModal();

    if (!firstOpen) return;
    const animations = reader.querySelector('.reader-paper').getAnimations();
    await Promise.allSettled(animations.map((animation) => animation.finished));
    if (!reader.open || reading !== readingSequence) return;

    opened.add(key);
    button.classList.add('is-opened');
    const remaining = buttons.length - opened.size;
    get('inbox-count').textContent = remaining ? `${remaining} 封未拆封` : '全部已拆封';
    if (key === 'elise') {
      get('featured-action').textContent = '重读来信';
      button.setAttribute('aria-label', '重读来信');
    } else {
      get('second-letter-status').textContent = '已拆封';
      get('second-letter-action').textContent = '重读';
      button.setAttribute('aria-label', '重读来自里昂的来信');
    }
  });
}
reader.querySelector('[data-close]').addEventListener('click', () => reader.close());

const canvas = get('route-illustration');
const routeButtons = document.querySelectorAll('[data-route]');
let activeRoute = 'paris';

function monthDay(isoDate) {
  const [, month, day] = isoDate.split('-');
  return `${Number(month)} 月 ${Number(day)} 日`;
}

function drawRoute() {
  const width = canvas.clientWidth;
  if (!width) return;
  const height = canvas.clientHeight;
  const scale = window.devicePixelRatio || 1;
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const ctx = canvas.getContext('2d');
  ctx.scale(canvas.width / 500, canvas.height / 175);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  function sketch(commands, ink = '#8a704e', weight = 1, fill) {
    const path = new Path2D(commands);
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill(path);
    }
    ctx.lineWidth = weight;
    ctx.strokeStyle = ink;
    ctx.stroke(path);
  }

  // Sepia linework and hatching on the two sides of the post road.
  sketch('M3 117 Q22 104 48 109 T105 110 M1 124 Q28 119 46 123 M403 135 Q445 125 499 133 M443 141 Q474 137 495 141', '#a98d6580');
  sketch('M64 78 L91 66 107 69 144 39 162 56 181 30 218 61 237 50 269 72 289 63 312 76 330 70 356 83', '#a68a6488');
  sketch('M105 80 L143 44 150 53 146 58 161 63 M162 63 L181 36 195 53 188 50 188 58 200 65 M211 68 L237 54 253 68 M274 77 L289 67 306 78', '#a68a6477');
  sketch('M125 62 l-6 10 M132 59 l-6 9 M139 55 l-5 8 M177 47 l-8 16 M183 49 l-6 14 M207 58 l-4 9 M226 62 l-6 7 M242 59 l-5 8 M283 70 l-3 7', '#a68a6466');
  sketch('M27 28 Q44 23 59 28 Q77 26 83 29 M291 34 Q311 27 326 32 Q344 28 357 35 M347 40 q17 -4 30 0', '#b69c757d');
  sketch('M24 132 q12 -5 25 -1 M155 145 q19 -5 32 0 M287 125 q22 -4 42 0 M452 118 q22 -5 38 0', '#aa8b5f91');

  // Vienna's silhouette, with the endpoint below it.
  sketch('M31 112 H116 V91 H103 L93 77 84 93 H72 V86 L65 82 59 86 V72 L54 67 50 53 46 67 42 72 V88 H31 Z', '#846b4e', 1.15, '#dcc49d66');
  sketch('M39 111 V95 H43 V111 M50 111 V96 H54 V111 M61 111 V95 H65 V111 M73 111 V98 H77 V111 M87 108 V98 H91 V108 M99 109 V98 H103 V109 M50 54 V48 M47 77 H55 M86 92 L93 78 99 92', '#8a704e', .8);

  if (activeRoute === 'paris') {
    sketch('M421 114 C433 100 439 84 442 62 L444 46 447 46 C448 74 453 98 470 114 L460 114 Q446 92 431 114 Z', '#7b6245', 1.2, '#d0ab7d80');
    sketch('M441 60 H450 M438 76 H453 M433 94 H459 M445 46 V39 M444 63 L449 75 440 86 454 95 M449 65 L441 75 452 87 437 95 M444 47 L445 95', '#856746', .9);
    sketch('M407 114 l-2 -6 3 -7 2 5 3 -3 3 11 M479 114 l-2 -9 4 -6 4 6 -1 9 M402 117 H487', '#a68a64', 1);
  } else {
    sketch('M405 114 V94 L412 86 V74 L415 69 418 74 V86 L425 95 H435 V80 L440 73 444 49 448 73 452 80 V97 H459 V82 L464 72 470 83 V99 H478 V114 Z', '#7b6245', 1.1, '#d0ab7d80');
    sketch('M443 48 V43 M413 95 V99 M416 101 V108 M427 100 V110 M442 86 V93 M446 86 V93 M442 100 V110 M446 100 V110 M462 91 V96 M471 102 V110 M402 117 H486', '#856746', .9);
  }

  const routeLine = 'M63 130 C126 135 161 84 221 100 C301 122 352 146 441 130';
  ctx.setLineDash([3.1, 5.6]);
  sketch(routeLine, '#785631', 1.6);
  ctx.setLineDash([]);
  for (const x of [63, 441]) {
    ctx.beginPath();
    ctx.arc(x, 130, 4.7, 0, 2 * Math.PI);
    ctx.fillStyle = '#fff3d9';
    ctx.fill();
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = '#715637';
    ctx.stroke();
  }

  // The steam engine is an illustration beside the route, separate from its endpoints.
  ctx.save();
  ctx.translate(340, 103);
  ctx.scale(-1, 1);
  sketch('M-28 5 q24 2 56 0 M-19 9 h37', '#aa8b5fa0', .8);
  sketch('M-24 0 H19 L28 3 M-21 -5 H-14 V-22 H-9 V-13 H7 V-23 H20 V-3 H-21 Z M-16 -23 H-7 M5 -23 H22', '#4b4b3a', 1.35, '#82917a');
  sketch('M11 -19 H17 V-12 H11 Z M-13 -6 H6 M-6 -14 V-6 M-22 -8 L-28 -3 H-22', '#4b4b3a', 1, '#efd4a9');
  sketch('M-9 -27 q-10 -2 -8 -6 q1 -4 -7 -5 M-17 -29 q-12 2 -17 -5', '#85735680', 1.15);
  for (const x of [-14, -3, 12]) {
    ctx.beginPath();
    ctx.arc(x, -2, x === 12 ? 5 : 3.5, 0, 2 * Math.PI);
    ctx.fillStyle = '#535749';
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = '#e9cf9d';
    ctx.stroke();
  }
  ctx.restore();

  ctx.save();
  ctx.translate(463, 39);
  sketch('M0 -17 L3 -3 14 0 3 3 0 17 -3 3 -14 0 -3 -3 Z M0 -17 V17 M-14 0 H14', '#8b6d49', .85, '#dcb67d81');
  ctx.beginPath();
  ctx.arc(0, 0, 11, 0, 2 * Math.PI);
  ctx.strokeStyle = '#8b6d495d';
  ctx.stroke();
  ctx.restore();
}

for (const button of routeButtons) {
  button.addEventListener('click', () => {
    activeRoute = button.dataset.route;
    for (const candidate of routeButtons) {
      candidate.setAttribute('aria-pressed', String(candidate === button));
    }
    const route = routes[activeRoute];
    get('destination').textContent = route.city;
    get('destination-roman').textContent = route.roman;
    get('destination-roman').lang = route.language;
    get('arrival').dateTime = route.arrival;
    get('arrival').textContent = monthDay(route.arrival);
    drawRoute();
  });
}
new ResizeObserver(drawRoute).observe(canvas);
drawRoute();

const draftList = get('draft-list');
const composer = get('composer');
const recipient = get('recipient');
const draftBody = get('draft-body');
const draftError = get('draft-error');
const discardPrompt = get('discard-prompt');
const toast = get('toast');
let nextDraftId = 3;
let originalDraft = null;
let toastTimer;

function renderDrafts() {
  draftList.replaceChildren();
  get('draft-count').textContent = `${drafts.length} 份草稿`;
  for (const draft of drafts) {
    const card = get('draft-template').content.cloneNode(true);
    const [title, ...rest] = draft.body.split('\n').map((line) => line.trim()).filter(Boolean);
    const titleLabel = title.length > 26 ? `${title.slice(0, 26)}…` : title;
    card.querySelector('h3').textContent = titleLabel;
    card.querySelector('.draft-preview').textContent = rest.join(' ');
    card.querySelector('.draft-recipient').textContent = draft.recipient ? `致 ${draft.recipient}` : '未选收件人';
    const updated = card.querySelector('time');
    updated.dateTime = draft.updated;
    updated.textContent = `${monthDay(draft.updated)}编辑`;
    const button = card.querySelector('.draft-open');
    button.dataset.draftId = String(draft.id);
    button.setAttribute('aria-label', `续写：${titleLabel}`);
    button.addEventListener('click', () => editDraft(draft));
    draftList.append(card);
  }
}

function updateLength() {
  get('draft-length').textContent = `${draftBody.value.length} / 2000`;
}

function editDraft(draft = null) {
  originalDraft = draft;
  get('composer-title').textContent = draft ? '继续写信' : '写明信片';
  recipient.value = draft?.recipient ?? '';
  draftBody.value = draft?.body ?? '';
  draftError.hidden = true;
  draftBody.removeAttribute('aria-invalid');
  discardPrompt.hidden = true;
  updateLength();
  composer.showModal();
  draftBody.focus();
}

function requestCloseComposer() {
  if (recipient.value === (originalDraft?.recipient ?? '') && draftBody.value === (originalDraft?.body ?? '')) {
    composer.close();
    return;
  }
  discardPrompt.hidden = false;
  get('keep-editing').focus();
}

draftBody.addEventListener('input', () => {
  draftError.hidden = true;
  draftBody.removeAttribute('aria-invalid');
  updateLength();
});
composer.querySelector('[data-close]').addEventListener('click', requestCloseComposer);
composer.addEventListener('cancel', (event) => {
  event.preventDefault();
  requestCloseComposer();
});
get('keep-editing').addEventListener('click', () => {
  discardPrompt.hidden = true;
  draftBody.focus();
});
get('discard').addEventListener('click', () => composer.close());

get('draft-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const body = draftBody.value.trim();
  if (!body) {
    draftError.hidden = false;
    draftBody.setAttribute('aria-invalid', 'true');
    draftBody.focus();
    return;
  }
  const id = originalDraft?.id ?? nextDraftId++;
  const updated = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai', dateStyle: 'short' }).format(new Date());
  if (originalDraft) drafts.splice(drafts.indexOf(originalDraft), 1);
  drafts.unshift({ id, recipient: recipient.value, body, updated });
  composer.close();
  renderDrafts();
  const saved = draftList.querySelector(`[data-draft-id="${id}"]`);
  saved.focus({ preventScroll: true });
  saved.scrollIntoView({ block: 'nearest' });
  toast.textContent = '草稿已保存';
  toast.hidden = false;
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => { toast.hidden = true; }, 3500);
});

for (const button of document.querySelectorAll('[data-new-draft]')) {
  button.addEventListener('click', () => editDraft());
}
renderDrafts();
