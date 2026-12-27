import {el, listen} from '../../js/dom.js';

// Free release. At launch, set this to the approved paid plans (Premium first).
// Every plan needs a name, features [{uz,en}] and monthly/yearly {uzs,href}.
// Use first-party checkout links. Eligibility, amount and billing belong to the server.
export const paidPlans = null;

export function pricingSection(locale, {plans = paidPlans, signedIn = false} = {}) {
  if (!Array.isArray(plans) || !plans.length) return null;
  const uz = locale === 'uz';
  const t = (uzbek, english) => uz ? uzbek : english;
  const periods = ['monthly', 'yearly'];
  const valid = plan => plan?.name && Array.isArray(plan.features) &&
    periods.every(period => {
      const price = plan[period];
      return Number.isSafeInteger(price?.uzs) && price.uzs > 0 &&
        /^\/[a-zA-Z0-9][^\\\s]*$/.test(price.href);
    });
  if (!plans.every(valid)) return null;
  const money = new Intl.NumberFormat(t('uz-UZ', 'en-US'));
  const list = el('div', {class:'la-tiers','aria-live':'polite'});
  const picker = el('div', {class:'la-period',role:'group','aria-label':t('To‘lov davri','Billing period')});
  const rows = features => el('ul', {}, features.map(item => el('li', {}, t(item.uz,item.en))));
  const free = el('article', {},
    el('h3', {}, t('Bepul','Free')),
    el('p', {}, '0 ', el('small', {}, t('so‘m','UZS'))),
    rows([{uz:'Daraja testi',en:'Placement test'}, {uz:'Kunlik reja',en:'Daily plan'}]),
    el('a', {class:'la-plan-button',href:signedIn ? '/app' : '/register'}, t('Bepul davom etish','Continue for free')));
  function select(period) {
    const yearly = period === 'yearly';
    for (const option of picker.children) option.setAttribute('aria-pressed',String(option.dataset.period === period));
    list.replaceChildren(free, ...plans.map((plan,index) => {
      const price = plan[period];
      const savings = yearly ? Math.floor(100 * (1 - price.uzs / (12 * plan.monthly.uzs))) : 0;
      return el('article', {class:index === 0 ? 'la-featured' : ''},
        el('h3', {}, plan.name, savings > 0 ? el('small', {}, '−' + savings + '%') : null),
        el('p', {}, money.format(price.uzs), ' ', el('small', {},
          t('so‘m / ' + (yearly ? 'yil' : 'oy'), 'UZS / ' + (yearly ? 'year' : 'month')))),
        rows(plan.features),
        el('a', {class:'la-plan-button',href:price.href,'data-native':'',
          'data-action-tone':index === 0 ? 'premium' : 'primary'},
          index === 0 ? t('Premiumga o‘tish','Upgrade to Premium') : t(plan.name + 'ni tanlash','Choose ' + plan.name), ' ↗'));
    }));
  }
  for (const period of periods) {
    const option = el('button', {type:'button','data-period':period},
      period === 'monthly' ? t('Oylik','Monthly') : t('Yillik','Yearly'));
    listen(option,'click',() => select(period));
    picker.append(option);
  }
  select('monthly');
  return el('section', {class:'la-pricing', 'aria-label':t('Tariflar','Plans')},
    el('header', {}, el('h2', {}, t('Tariflar','Plans')), picker), list);
}

export function upgradeItem({signal,locale}, closeMenu, trigger) {
  if (!paidPlans) return null;
  const item = el('button', {type:'button',role:'menuitem',class:'la-plan-button','data-action-tone':'premium'},
    locale === 'uz' ? 'Premiumga o‘tish' : 'Upgrade to Premium');
  listen(item, 'click', () => {
    const section = pricingSection(locale,{signedIn:true});
    if (!section) return;
    closeMenu();
    const close = el('button', {type:'button',class:'la-plans-close','aria-label':locale === 'uz' ? 'Yopish' : 'Close'}, '×');
    const dialog = el('dialog', {class:'la-plans-dialog','aria-label':section.getAttribute('aria-label')}, close, section);
    const cleanup = () => dialog.remove();
    signal?.addEventListener('abort',cleanup,{once:true});
    dialog.addEventListener('close',() => {
      signal?.removeEventListener('abort',cleanup);
      cleanup();
      if (trigger.isConnected) trigger.focus();
    }, {once:true});
    listen(close, 'click', () => dialog.close());
    document.body.append(dialog);
    dialog.showModal();
  }, signal);
  return item;
}
