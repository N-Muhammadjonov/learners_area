import {h} from '../../js/native.js';
import {beginTask} from '../shared/task-button.js';
import {goldCoin} from '../shared/coin-reward.js';
import {api} from '../../js/api-client.js';
import {button, card, detail, heading, text} from './view.js';

const formatNumber = value => Number(value || 0).toLocaleString('en-US');
const localized = (ctx, uz, en) => text(ctx, uz, en);
const loading = ctx => h('p', {role: 'status'}, ctx.dict.common.loading);
const errorNotice = (ctx, message) => h('p', {role: 'alert', class: 'coin-market-error'}, message || ctx.dict.errors.unknown);
const titleFor = (ctx, item) => ctx.locale === 'uz' ? item.titleUz : item.titleEn;
const descriptionFor = (ctx, item) => ctx.locale === 'uz' ? item.descriptionUz : item.descriptionEn;

// The Telegram start token is the attribution source. Only share the public
// preview if it carries that same token (including during rolling deploys).
export function inviteActions(ctx, {url, shareUrl}) {
  const code = /^https:\/\/t\.me\/[a-zA-Z][a-zA-Z0-9_]{4,31}\?start=r_([a-zA-Z0-9_-]{24})$/.exec(url)?.[1];
  const preview = code && typeof shareUrl === 'string' &&
    /^https?:\/\/[^/]+\/invite\/[a-zA-Z0-9_-]{24}$/.test(shareUrl) && shareUrl.endsWith('/' + code);
  const link = preview ? shareUrl : url;
  const t = (uz, en) => localized(ctx, uz, en);
  const status = h('p', {role: 'status', class: 'coin-market-notice'});
  const field = h('input', {type: 'text', readOnly: true, value: link, dir: 'ltr',
    'aria-label': t('Taklif havolasi', 'Invitation link'), onClick: event => event.currentTarget.select()});
  const copy = button(t('Nusxalash', 'Copy link'), async event => {
    const control = event.currentTarget;
    if (control.getAttribute('aria-busy') === 'true') return;
    const task = beginTask(control, ctx, 'copy');
    try {
      await navigator.clipboard.writeText(link);
      task.done();
      status.textContent = t('Havola nusxalandi.', 'Invite link copied.');
    } catch {
      task.reset();
      field.focus();
      field.select();
      status.textContent = t('Belgilangan havolani nusxalang.', 'Copy the selected link.');
    }
  }, {class: 'btn-secondary', 'data-coin-invite-copy': ''});
  const share = 'https://t.me/share/url?url=' + encodeURIComponent(link) + '&text=' +
    encodeURIComponent(t('Learners Area’da birga IELTSga tayyorlanamiz!', 'Let’s practise IELTS together on Learners Area!'));
  const qr = preview ? '/invite/' + code + '/qr.png' : null;
  return h('div', {class: 'coin-market-invite-actions'},
    field,
    h('div', {class: 'invite-buttons'},
      h('a', {class: 'btn-primary', href: share, target: '_blank', rel: 'noopener noreferrer'},
        t('Telegramda ulashish', 'Share on Telegram'), ' ↗'),
      copy),
    status,
    qr && h('figure', {class: 'invite-code'},
      h('div', {class: 'invite-scan'},
        h('img', {src: qr, width: 192, height: 192, alt: t('Taklif QR-kodi', 'Invite QR code'),
          onLoad: event => event.currentTarget.parentElement?.classList.add('invite-loaded'),
          onError: event => {
            event.currentTarget.closest('figure').hidden = true;
            status.textContent = t('QR-kod yuklanmadi. Havoladan foydalaning.', 'QR code unavailable. Use the link instead.');
          }})),
      h('figcaption', {}, t('Telefon kamerasi bilan skanerlang', 'Scan with your phone camera'),
        h('a', {href: qr, download: 'Learners-Area-QR.png', 'data-native': ''},
          t('QR-kodni yuklash', 'Download QR code'), ' ↓'))),
    h('a', {class: 'invite-bot', href: url, target: '_blank', rel: 'noopener noreferrer'},
      t('Telegram orqali ochish', 'Open in Telegram'), ' ↗'));
}

function balanceCards(ctx, wallet, stars = 0) {
  return h('div', {class: 'coin-market-balances', 'data-coin-balances': ''},
    h('div', {class: 'coin-market-balance'},
      h('span', {}, '⭐ ' + formatNumber(stars) + ' ' + localized(ctx, 'yulduz', 'stars')),
      detail(localized(ctx, 'Mashqdagi natijalar asosida. Reytingdagi o‘rningizni belgilang.',
        'Earned through study — determines your ranking position.'))),
    h('div', {class: 'coin-market-balance'},
      h('span', {class: 'inline-flex items-center gap-2'}, goldCoin(), ' ' + formatNumber(wallet?.balance) + ' ' + localized(ctx, 'tanga', 'coins')),
      detail(localized(ctx, 'Kunlik kirish, mashqlar va do‘stlar uchun. Sovg‘alarga ishlating.',
        'From daily logins, tasks and friends — spend on gifts.'))));
}

function streakCard(ctx, data, claim, claiming, message) {
  const claimed = Boolean(data.claimed);
  const stage = Number(data.streak || 0);
  const label = claimed ?
    localized(ctx, 'Bugungi tanga olindi. Ertaga qayting.', 'Claimed today — come back tomorrow.') :
    localized(ctx, 'Bugun +' + data.nextCoins + ' tanga oling.', 'Claim +' + data.nextCoins + ' coins today.');
  return card(
    heading(localized(ctx, 'Kunlik mukofot · 7 kun', 'Daily reward · 7 days')),
    detail(label),
    h('div', {class: 'coin-streak-days', 'data-coin-streak': String(stage)},
      Array.from({length: 7}, (_, index) => h('div', {
        class: 'coin-streak-day' + ((claimed && index < stage) || (!claimed && index < stage) ? ' coin-streak-day--claimed' : ''),
        'data-streak-day': String(index + 1),
      }, '+' + (index + 1)))),
    claimed ? h('p', {class: 'coin-market-ok'}, localized(ctx,
      'Bugun +' + data.todayCoins + ' tanga qo‘shildi.', 'Earned +' + data.todayCoins + ' today.')) :
      button(claiming ? localized(ctx, 'Tekshirilmoqda…', 'Claiming…') :
        localized(ctx, 'Bugungi tangani olish', 'Claim today’s coins'), claim,
      {class: 'btn-primary', disabled: claiming, 'data-coin-daily-claim': ''}),
    message ? detail(message) : null);
}

function earnCards(ctx) {
  return h('div', {class: 'coin-market-grid'},
    h('section', {class: 'coin-market-action'},
      h('span', {'aria-hidden': 'true'}, '📅'),
      h('strong', {class: 'inline-flex items-center gap-1'}, '+1–7', goldCoin()),
      h('b', {}, localized(ctx, 'Har kuni', 'Every day')),
      detail(localized(ctx, 'Saytga kirish uchun', 'For checking in'))),
    h('section', {class: 'coin-market-action'},
      h('span', {'aria-hidden': 'true'}, '✅'),
      h('strong', {class: 'inline-flex items-center gap-1'}, '+1', goldCoin()),
      h('b', {}, localized(ctx, 'Mashqlar', 'Tasks')),
      detail(localized(ctx, 'Har bir yangi tugallangan topshiriq', 'For each new completed task'))),
    h('section', {class: 'coin-market-action coin-market-action--friend'},
      h('span', {'aria-hidden': 'true'}, '👥'),
      h('strong', {class: 'inline-flex items-center gap-1'}, '+10', goldCoin()),
      h('b', {}, localized(ctx, 'Do‘stlar', 'Friends')),
      detail(localized(ctx, 'Har bir yangi tasdiqlangan do‘st', 'Each verified new friend'))));
}

const historyLabels = {
  daily: ['Kunlik mukofot', 'Daily reward'],
  referral: ['Do‘st taklifi', 'Friend referral'],
  ted: ['TED Talk', 'TED Talk'],
  podcast: ['Podkast', 'Podcast'],
  listening: ['Tinglab tushunish', 'Listening'],
  reading: ['O‘qish', 'Reading'],
  articles: ['Maqola', 'Article'],
  grammar: ['Grammatika', 'Grammar'],
  vocabulary: ['Lug‘at', 'Vocabulary'],
  writing: ['Yozish', 'Writing'],
  speaking: ['Gapirish', 'Speaking'],
  purchase: ['Sovg‘a xaridi', 'Gift purchase'],
  refund: ['Qaytarilgan tanga', 'Coin refund'],
};

function coinHistory(ctx, result, retry) {
  const title = heading(localized(ctx, 'Tanga tarixi', 'Coin history'));
  const section = h('section', {class: 'coin-market-summary', 'data-coin-history': ''}, title);
  if (!result) {
    section.append(loading(ctx));
  } else if (result.status !== 'fulfilled') {
    section.append(errorNotice(ctx, localized(ctx, 'Tanga tarixini yuklab bo‘lmadi.', 'Could not load coin history.')),
      button(localized(ctx, 'Qayta urinish', 'Retry'), retry, {class: 'btn-secondary'}));
  } else if (!result.value.entries?.length) {
    section.append(detail(localized(ctx, 'Hozircha tanga harakati yo‘q.', 'No coin activity yet.')));
  } else {
    const date = new Intl.DateTimeFormat(ctx.locale === 'uz' ? 'uz-UZ' : 'en-GB', {
      dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Tashkent',
    });
    section.append(h('ul', {class: 'coin-history-list'}, result.value.entries.map(entry => {
      const label = historyLabels[entry.module] ?? ['O‘quv faoliyati', 'Study activity'];
      return h('li', {class: 'coin-history-entry'},
        h('span', {class: 'coin-history-source'}, localized(ctx, ...label),
          h('time', {datetime: entry.at}, date.format(new Date(entry.at)))),
        h('strong', {class: 'coin-history-amount'}, (entry.delta > 0 ? '+' : '') + formatNumber(entry.delta), goldCoin()));
    })));
  }
  return section;
}

async function earnPanel(ctx, host, options) {
  host.replaceChildren(loading(ctx));
  const results = await Promise.allSettled([
    api.request('/api/coins/wallet', {signal: ctx.signal}),
    api.request('/api/coins/daily', {signal:ctx.signal}),
    api.request('/api/coins/referral-link', {method: 'POST', signal: ctx.signal}),
    api.request('/api/study-plan/rewards', {signal: ctx.signal}),
    api.request('/api/coins/wallet?view=history', {signal: ctx.signal}),
  ]);
  if (ctx.signal.aborted) return;
  const [walletResult, dailyResult, referralResult, pointsResult, initialHistory] = results;
  if (walletResult.status !== 'fulfilled' || dailyResult.status !== 'fulfilled') {
    host.replaceChildren(errorNotice(ctx)); return;
  }
  let wallet = dailyResult.value.wallet || walletResult.value;
  let daily = dailyResult.value;
  const referral = referralResult.status === 'fulfilled' ? referralResult.value : null;
  const referrals = referralResult.status === 'fulfilled' ? referralResult.value?.count ?? 0 : 0;
  const stars = pointsResult.status === 'fulfilled' ? pointsResult.value?.totalEarned ?? 0 : options.stars;
  const status = h('p', {role: 'status', class: 'coin-market-notice'});
  let claiming = false;
  let history = initialHistory;
  async function reloadHistory() {
    history = null;
    render();
    const [result] = await Promise.allSettled([api.request('/api/coins/wallet?view=history', {signal: ctx.signal})]);
    if (ctx.signal.aborted) return;
    history = result;
    render();
  }
  async function claim() {
    if (claiming || daily.claimed) return;
    claiming = true;
    render();
    try {
      const result = await api.request('/api/coins/daily/claim', {method: 'POST', signal: ctx.signal});
      if (ctx.signal.aborted) return;
      daily = result;
      wallet = result.wallet || wallet;
      status.textContent = localized(ctx, 'Mukofot balansga qo‘shildi.', 'The reward was added to your balance.');
      claiming = false;
      void reloadHistory();
    } catch {
      if (ctx.signal.aborted) return;
      claiming = false;
      status.textContent = localized(ctx, 'Mukofotni olish amalga oshmadi.', 'Unable to claim the reward.');
      render();
    }
  }
  function render() {
    const invite = h('section', {class: 'coin-market-invite'},
      h('div', {},
        heading(localized(ctx, 'Do‘st taklif qiling — +10 tanga', 'Invite friends — get +10 coins')),
        detail(localized(ctx, 'Faqat bot orqali taklif qilingan va yangi faol hisob yaratgan do‘stlar uchun.',
          'Rewards are paid only for new, activated student accounts invited through the bot.')),
        detail(localized(ctx, 'Tasdiqlangan do‘stlar: ', 'Verified friends: ') + formatNumber(referrals))),
      referral?.url ? inviteActions(ctx, referral) :
        detail(localized(ctx, 'Telegram taklif havolasi hozircha ishlamayapti.',
          'Telegram invite link is currently unavailable.')));
    host.replaceChildren(
      balanceCards(ctx, wallet, stars),
      h('section', {class: 'coin-market-summary'},
        heading(localized(ctx, 'Tanga yig‘ing — sovg‘alarni oling', 'Collect coins — get gifts')),
        detail(localized(ctx, 'Uch xil usul bilan yig‘ish mumkin. Do‘stlar eng katta mukofotni beradi.',
          'Three ways to earn. Friends bring the highest reward.')),
        earnCards(ctx)),
      streakCard(ctx, daily, () => void claim(), claiming, null),
      invite, status, coinHistory(ctx, history, () => void reloadHistory()));
  }
  render();
}

function giftArtwork(ctx, gift, className, fallback = null) {
  const source = gift.imageData;
  const match = typeof source === 'string' && source.length <= 230000
    && /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(source);
  if (!match) return fallback;
  let bytes;
  try { bytes = atob(match[2]); } catch { return fallback; }
  if (!bytes.length || bytes.length > 160000) return fallback;
  const signature = {'image/png': '\x89PNG\r\n\x1a\n', 'image/jpeg': '\xff\xd8\xff', 'image/webp': 'RIFF'}[match[1]];
  if (!bytes.startsWith(signature) || (match[1] === 'image/webp' && bytes.slice(8, 12) !== 'WEBP')) return fallback;
  const image = h('img', {class: className, alt: titleFor(ctx, gift), loading: 'lazy', decoding: 'async'});
  image.addEventListener('error', () => fallback ? image.replaceWith(fallback) : image.remove(), {once:true});
  image.src = source;
  return image;
}

function purchaseIdentity(ctx, giftId) {
  const key = 'la-gift-pending:' + ctx.session?.user?.id + ':' + giftId;
  const requests = ctx.state ? (ctx.state.giftPurchaseRequests ??= new Map()) : new Map();
  const read = () => {
    if (requests.has(key)) return requests.get(key);
    try { return sessionStorage.getItem(key); } catch { return null; }
  };
  return {
    get() {
      const id = read() || crypto.randomUUID();
      requests.set(key, id);
      try { sessionStorage.setItem(key, id); } catch { /* Memory remains available. */ }
      return id;
    },
    clear() {
      requests.delete(key);
      try { sessionStorage.removeItem(key); } catch { /* Storage is unavailable. */ }
    },
  };
}

async function giftsPanel(ctx, host, successMessage = "") {
  host.replaceChildren(loading(ctx));
  const data = await Promise.all([
    api.request('/api/coins/gifts', {signal: ctx.signal}),
    api.request('/api/coins/purchases', {signal: ctx.signal}),
    api.request('/api/coins/wallet', {signal: ctx.signal}),
  ]);
  if (ctx.signal.aborted) return;
  const [catalogue, history, wallet] = data;
  const owned = new Set((history.purchases || []).filter(x => x.status !== 'rejected').map(x => x.giftId));
  const feedback = h('p', {role: 'status', class: 'coin-market-notice'}, successMessage);
  const entries = (catalogue.gifts || []).map(gift => {
    const isOwned = owned.has(gift.id);
    const identity = purchaseIdentity(ctx, gift.id);
    if (isOwned) identity.clear();
    const unavailable = gift.stock === 0 || gift.coins > wallet.balance;
    const action = button(isOwned ? localized(ctx, 'Olingan', 'Owned') :
      gift.stock === 0 ? localized(ctx, 'Tugagan', 'Out of stock') :
      unavailable ? localized(ctx, 'Tanga yetarli emas', 'Not enough coins') :
      localized(ctx, 'Sotib olish', 'Buy gift'), async event => {
        const buyButton = event.currentTarget;
        const dialog = h('dialog', {class: 'coin-purchase-dialog', 'data-coin-purchase-dialog': gift.id},
          h('h3', {}, titleFor(ctx, gift)),
          detail(localized(ctx,
            'Ushbu sovg‘ani ' + gift.coins + ' tilla tangaga sotib olishga rozimisiz?',
            'Do you agree to buy this gift for ' + gift.coins + ' gold coins?')),
          h('div', {class: 'coin-order-actions'},
            button(localized(ctx, 'Yo‘q', 'No'), () => dialog.close(), {class: 'btn-secondary'}),
            button(localized(ctx, 'Ha', 'Yes'), async confirmEvent => {
              const confirmButton = confirmEvent.currentTarget;
              if (confirmButton.disabled || ctx.signal.aborted) return;
              confirmButton.disabled = buyButton.disabled = true;
              let receiptId = null, rejected = false;
              try {
                const receipt = await api.request('/api/coins/gifts/' + encodeURIComponent(gift.id) + '/purchase', {
                  method: 'POST', signal: ctx.signal, body: {requestId: identity.get()},
                });
                receiptId = receipt.receiptId;
                rejected = receipt.status === 'rejected';
              } catch (error) {
                if (ctx.signal.aborted) return;
                if (error.status >= 400 && error.status < 500 && error.status !== 408 && error.code !== 'already_owned') {
                  identity.clear();
                  feedback.textContent = error.code === 'insufficient_coins'
                    ? localized(ctx, 'Tanga yetarli emas.', 'Not enough coins.')
                    : localized(ctx, 'Xarid amalga oshmadi.', 'Purchase failed.');
                } else {
                  const current = await api.request('/api/coins/purchases', {signal:ctx.signal, fresh:true}).catch(() => null);
                  if (ctx.signal.aborted) return;
                  receiptId = current?.purchases?.find(row => row.giftId === gift.id && row.status !== 'rejected')?.id;
                  if (!receiptId) feedback.textContent = localized(ctx,
                    'Xarid holati hali tasdiqlanmadi. Shu sovg‘ani tanlab qayta tekshiring.',
                    'The purchase status is unconfirmed. Choose the same gift to retry.');
                }
              } finally {
                if (dialog.open) dialog.close();
                confirmButton.disabled = buyButton.disabled = false;
              }
              if (!receiptId || ctx.signal.aborted) return;
              identity.clear();
              try {
                await giftsPanel(ctx, host, (rejected
                  ? localized(ctx, 'Bu xarid rad etilgan. Chek: ', 'This purchase was rejected. Receipt: ')
                  : localized(ctx, 'Xaridingiz uchun rahmat. Tez orada administrator siz bilan bog‘lanadi. Chek: ',
                    'Thank you for your purchase. An administrator will contact you soon. Receipt: ')) + receiptId);
              } catch {
                if (!ctx.signal.aborted) host.replaceChildren(errorNotice(ctx,
                  localized(ctx, 'Xarid qabul qilindi. Chek: ', 'Purchase accepted. Receipt: ') + receiptId));
              }
            }, {class: 'btn-primary', 'data-coin-purchase-confirm': gift.id})));
        dialog.addEventListener('close', () => dialog.remove(), {once: true});
        ctx.signal.addEventListener('abort', () => {
          if (dialog.open) dialog.close();
          dialog.remove();
        }, {once: true});
        document.body.append(dialog);
        dialog.showModal();
      }, {'data-coin-buy': gift.id, class: 'btn-primary', disabled: isOwned || unavailable});
    return h('article', {class: 'coin-gift-card', 'data-gift': gift.key},
      giftArtwork(ctx, gift, 'coin-gift-image', h('span', {class: 'coin-gift-symbol', 'aria-hidden': 'true'},
          {badge: '🏅', frame: '🖼️', theme: '🎨', study_tool: '📘'}[gift.category] || '🎁')),
      h('strong', {}, titleFor(ctx, gift)),
      detail(descriptionFor(ctx, gift)),
      h('div', {class: 'coin-gift-price inline-flex items-center gap-1'}, formatNumber(gift.coins), goldCoin()),
      gift.stock !== null ? detail(localized(ctx, 'Qoldi: ', 'In stock: ') + gift.stock) : null,
      action);
  });
  host.replaceChildren(balanceCards(ctx, wallet),
    heading(localized(ctx, 'Sovg‘alar do‘koni', 'Gift marketplace')),
    entries.length ? h('div', {class: 'coin-gift-grid'}, entries) :
      card(detail(localized(ctx, 'Sovg‘alar hozircha qo‘shilmagan. Yangi sovg‘alar shu yerda chiqadi.',
        'No gifts are available yet. New gifts will appear here.'))),
    feedback);
}

async function purchasesPanel(ctx, host) {
  host.replaceChildren(loading(ctx));
  const [history, wallet] = await Promise.all([
    api.request('/api/coins/purchases', {signal: ctx.signal}),
    api.request('/api/coins/wallet', {signal: ctx.signal}),
  ]);
  if (ctx.signal.aborted) return;
  const completed = (history.purchases || []).filter(item => item.status === 'fulfilled');
  const processing = (history.purchases || []).filter(item => item.status === 'pending');
  const rejected = (history.purchases || []).filter(item => item.status === 'rejected');
  const purchaseCard = item => h('article', {class: 'coin-market-purchase',
    'data-coin-purchase-status': item.status},
    h('strong', {}, titleFor(ctx, item)),
    detail(new Date(item.purchasedAt).toLocaleDateString(ctx.locale === 'uz' ? 'uz-UZ' : 'en-US')),
    detail(({pending: localized(ctx, 'Ko‘rib chiqilmoqda', 'Awaiting fulfillment'),
      fulfilled: localized(ctx, 'Bajarilgan', 'Fulfilled'),
      rejected: localized(ctx, 'Rad etildi — tangalar qaytarildi', 'Rejected — coins refunded')})[item.status]),
    h('strong', {class: 'inline-flex items-center gap-1'}, (item.status === 'rejected' ? '+' : '−') + formatNumber(item.coins), goldCoin()));
  host.replaceChildren(balanceCards(ctx, wallet),
    processing.length ? h('section', {class: 'coin-purchase-section', 'data-coin-pending-orders': ''},
      heading(localized(ctx, 'Jarayondagi buyurtmalar', 'Pending orders')),
      h('div', {class: 'coin-market-purchase-list'}, processing.map(purchaseCard))) : null,
    heading(localized(ctx, 'Xaridlarim', 'My purchases')),
    completed.length ? h('div', {class: 'coin-market-purchase-list', 'data-coin-completed-orders': ''},
      completed.map(purchaseCard)) :
      card(detail(localized(ctx, 'Hali bajarilgan xaridingiz yo‘q.',
        'You do not have fulfilled purchases yet.'))),
    rejected.length ? h('section', {class: 'coin-purchase-section', 'data-coin-rejected-orders': ''},
      heading(localized(ctx, 'Rad etilgan buyurtmalar', 'Rejected orders')),
      h('div', {class: 'coin-market-purchase-list'}, rejected.map(purchaseCard))) : null);
}

async function imageDataFromFile(file) {
  if (!(file instanceof File) || !['image/png', 'image/jpeg', 'image/webp'].includes(file.type) ||
      file.size < 1 || file.size > 160000) throw new Error('invalid_image');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const valid = file.type === 'image/png' && bytes[0] === 137 && bytes[1] === 80 &&
    bytes[2] === 78 && bytes[3] === 71 ||
    file.type === 'image/jpeg' && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255 ||
    file.type === 'image/webp' && String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF' &&
      String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP';
  if (!valid) throw new Error('invalid_image');
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192)
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return 'data:' + file.type + ';base64,' + btoa(binary);
}

async function ownerGiftsPanel(ctx, host) {
  host.replaceChildren(loading(ctx));
  const [catalogue, orders] = await Promise.all([
    api.request('/api/coins/admin/gifts', {signal: ctx.signal}),
    api.request('/api/coins/admin/purchases', {signal: ctx.signal}),
  ]);
  if (ctx.signal.aborted) return;
  const notice = h('p', {role: 'status', class: 'coin-market-notice', 'aria-live': 'polite'});
  const fields = [
    ['key', 'Gift key', 'text'],
    ['titleUz', 'O‘zbekcha nomi', 'text'],
    ['titleEn', 'English title', 'text'],
    ['descriptionUz', 'O‘zbekcha tavsif', 'text'],
    ['descriptionEn', 'English description', 'text'],
    ['coins', 'Coin price', 'number'],
    ['stock', 'Stock (blank = unlimited)', 'number'],
  ];
  const form = h('form', {class: 'coin-gift-admin-form'},
    fields.map(([name, label, type]) => h('label', {}, label,
      h('input', {name, type, min: type === 'number' ? (name === 'coins' ? 1 : 0) : null,
        max: type === 'number' ? 1000000 : null,
        required: !['stock', 'descriptionUz', 'descriptionEn'].includes(name),
        'data-coin-gift-input': name}))),
    h('label', {}, localized(ctx, 'Sovg‘a rasmi (PNG, JPG, WebP · 160 KB)', 'Gift image (PNG, JPG, WebP · 160 KB)'),
      h('input', {name: 'image', type: 'file', accept: 'image/png,image/jpeg,image/webp'})),
    h('label', {}, localized(ctx, 'Turi', 'Category'),
      h('select', {name: 'category'}, ['badge', 'frame', 'theme', 'study_tool'].map(name =>
        h('option', {value: name}, name)))),
    h('button', {class: 'btn-primary', type: 'submit'},
      localized(ctx, 'Sovg‘ani qo‘shish', 'Add gift')));
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const data = new FormData(form);
    const submit = form.querySelector('[type=submit]');
    submit.disabled = true;
    try {
      const payload = {
        key: String(data.get('key') || '').trim(),
        titleUz: String(data.get('titleUz') || '').trim(),
        titleEn: String(data.get('titleEn') || '').trim(),
        descriptionUz: String(data.get('descriptionUz') || '').trim(),
        descriptionEn: String(data.get('descriptionEn') || '').trim(),
        coins: Number(data.get('coins')),
        category: String(data.get('category')),
        stock: data.get('stock') === '' ? null : Number(data.get('stock')),
        active: true,
      };
      const imageFile = data.get('image');
      if (imageFile?.size) payload.imageData = await imageDataFromFile(imageFile);
      await api.request('/api/coins/admin/gifts', {method: 'POST', body: payload, signal: ctx.signal});
      if (!ctx.signal.aborted) await ownerGiftsPanel(ctx, host);
    } catch (error) {
      notice.textContent = error.message === 'invalid_image' ?
        localized(ctx, 'Faqat haqiqiy PNG/JPG/WebP, 160 KB gacha.', 'Use a real PNG/JPG/WebP image up to 160 KB.') :
        localized(ctx, 'Sovg‘ani saqlab bo‘lmadi. Kalit noyob bo‘lishi kerak.',
          'Unable to save gift. The gift key must be unique.');
      submit.disabled = false;
    }
  }, {signal: ctx.signal});

  const cards = (catalogue.gifts || []).map(gift => {
    const fileInput = h('input', {type: 'file', accept: 'image/png,image/jpeg,image/webp',
      'aria-label': localized(ctx, 'Sovg‘a rasmini almashtirish', 'Replace gift image'),
      'data-gift-image-upload': gift.id});
    fileInput.addEventListener('change', async () => {
      if (!fileInput.files?.[0]) return;
      fileInput.disabled = true;
      try {
        const imageData = await imageDataFromFile(fileInput.files[0]);
        await api.request('/api/coins/admin/gifts/' + encodeURIComponent(gift.id), {
          method: 'PATCH', body: {imageData}, signal: ctx.signal,
        });
        if (!ctx.signal.aborted) await ownerGiftsPanel(ctx, host);
      } catch {
        notice.textContent = localized(ctx, 'Rasm yuklanmadi (160 KB chegarasi).',
          'Unable to upload image (160 KB limit).');
        fileInput.disabled = false;
      }
    }, {signal: ctx.signal});
    return h('article', {class: 'coin-market-purchase'},
      giftArtwork(ctx, gift, 'coin-gift-admin-thumbnail'),
      h('strong', {}, titleFor(ctx, gift) + ' · ' + gift.coins, goldCoin()),
      detail(gift.active ? localized(ctx, 'Faol', 'Active') : localized(ctx, 'Yashirilgan', 'Hidden')),
      fileInput,
      button(gift.active ? localized(ctx, 'Yashirish', 'Hide') : localized(ctx, 'Faollashtirish', 'Activate'),
        async event => {
          const control = event.currentTarget;
          control.disabled = true;
          try {
            await api.request('/api/coins/admin/gifts/' + encodeURIComponent(gift.id), {
              method: 'PATCH', body: {active: !gift.active}, signal: ctx.signal,
            });
            if (!ctx.signal.aborted) await ownerGiftsPanel(ctx, host);
          } catch {
            notice.textContent = localized(ctx, 'Holatni o‘zgartirib bo‘lmadi.', 'Unable to update gift.');
            control.disabled = false;
          }
        }, {class: 'btn-secondary'}));
  });
  const purchaseCards = (orders.purchases || []).map(order => h('article', {
    class: 'coin-market-purchase', 'data-purchase-id': order.id,
  },
    h('div', {}, h('strong', {}, order.buyerName),
      h('p', {class: 'inline-flex items-center gap-1 text-sm'}, titleFor(ctx, order) + ' · ' + formatNumber(order.coins), goldCoin()),
      detail(localized(ctx, 'Chek: ', 'Receipt: ') + order.id),
      detail(new Date(order.purchasedAt).toLocaleString(ctx.locale === 'uz' ? 'uz-UZ' : 'en-US')),
      order.telegramUrl ? h('a', {href: order.telegramUrl, class: 'btn-secondary', target: '_blank',
        rel: 'noopener noreferrer', 'data-coin-telegram-contact': order.id},
        localized(ctx, 'Telegram orqali bog‘lanish', 'Contact on Telegram')) :
        detail(localized(ctx, 'Telegram akkaunti topilmadi', 'Telegram account unavailable'))),
    h('span', {}, ({pending: localized(ctx, 'Kutilmoqda', 'Pending'),
      fulfilled: localized(ctx, 'Bajarilgan', 'Fulfilled'),
      rejected: localized(ctx, 'Rad etilgan', 'Rejected')})[order.status] || order.status),
    order.status === 'pending' ? h('div', {class: 'coin-order-actions'},
      ...[['fulfilled', 'Bajarildi', 'Fulfilled'], ['rejected', 'Rad etish', 'Reject']].map(
        ([status, uz, en]) => button(localized(ctx, uz, en), async event => {
          if (!window.confirm(localized(ctx,
            status === 'rejected' ? 'Xaridni rad etib, tangalarni qaytarasizmi?' : 'Sovg‘a yetkazildimi?',
            status === 'rejected' ? 'Reject and refund the coins?' : 'Was the gift delivered?'))) return;
          const control = event.currentTarget;
          control.disabled = true;
          try {
            await api.request('/api/coins/admin/purchases/' + encodeURIComponent(order.id), {
              method: 'PATCH', body: {status}, signal: ctx.signal,
            });
            if (!ctx.signal.aborted) await ownerGiftsPanel(ctx, host);
          } catch {
            notice.textContent = localized(ctx, 'Xarid holati yangilanmadi.',
              'Unable to update the order status.');
            control.disabled = false;
          }
        }, {class: status === 'fulfilled' ? 'btn-primary' : 'btn-secondary'}))) : null));
  host.replaceChildren(
    heading(localized(ctx, 'Sovg‘alar va xaridlarni boshqarish', 'Manage gifts and purchases')),
    detail(localized(ctx, 'Har bir xarid owner tomonidan ko‘riladi. Rad etilganda tanga qaytariladi.',
      'Each purchase is reviewed by the owner. Rejected orders are refunded.')),
    notice, form, h('div', {class: 'coin-market-purchase-list'}, cards),
    heading(localized(ctx, 'Xarid cheklari', 'Purchase receipts')),
    purchaseCards.length ? h('div', {class: 'coin-market-purchase-list'}, purchaseCards) :
      detail(localized(ctx, 'Hali xarid yo‘q.', 'No purchases yet.')));
}

export async function showCoinFeature(ctx, mode, host, options = {}) {
  try {
    if (mode === 'earn') {
      await earnPanel(ctx, host, options);
    } else if (mode === 'gifts') {
      await giftsPanel(ctx, host);
    } else if (mode === 'purchases') {
      await purchasesPanel(ctx, host);
    } else if (mode === 'manage' && ctx.session?.user?.role === 'owner') {
      await ownerGiftsPanel(ctx, host);
    }
  } catch {
    if (!ctx.signal.aborted) host.replaceChildren(errorNotice(ctx));
  }
}
