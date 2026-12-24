import {h} from '../../js/native.js';

/** Only show rewards that the server-side coin policy can verify. */
const RULES = Object.freeze({
  listeningTest: {coins: 5, uz: 'har bir yangi to‘liq bajarilgan Listening testi uchun', en: 'per newly completed Listening test'},
  academicReading: {coins: 3, uz: '3 ta matnli Academic Reading testini to‘liq bajarganda', en: 'per completed three-passage Academic Reading test'},
  listening: {coins: 1, uz: 'har bir yangi tugallangan mashq', en: 'per newly completed exercise'},
  reading: {coins: 1, uz: 'har bir yangi tugallangan mashq', en: 'per newly completed exercise'},
  grammar: {coins: 1, uz: 'har bir tasdiqlangan mashq bloki', en: 'per verified exercise block'},
  writing: {coins: 1, uz: 'har bir qabul qilingan yakuniy ish', en: 'per accepted final submission'},
  articles: {coins: 1, uz: 'barcha savollar bajarilganda', en: 'after all article questions'},
  vocabulary: {coins: 1, uz: 'har 5 ta yangi o‘zlashtirilgan so‘z', en: 'per 5 newly mastered words'},
  ted: {coins: 1, uz: 'har 5 daqiqa faol ko‘rish', en: 'per 5 min active watching'},
  podcast: {coins: 1, uz: 'har 5 daqiqa faol tinglash', en: 'per 5 min active listening'},
});

export function goldCoin() {
  return h('span', {class: 'la-gold-coin', 'aria-hidden': 'true'}, 'C');
}

export function rewardBadge(ctx, kind) {
  const rule = RULES[kind];
  if (!rule) return null;
  return h('span', {class: 'la-coin-reward', 'data-coin-reward-for': kind,
    'aria-label': (ctx.locale === 'uz' ? 'Tanga mukofoti: ' : 'Coin reward: ') +
      '+' + rule.coins + ' ' + (ctx.locale === 'uz' ? rule.uz : rule.en)},
  goldCoin(),
  h('span', {}, '+' + rule.coins + ' ' + (ctx.locale === 'uz' ? rule.uz : rule.en)));
}
