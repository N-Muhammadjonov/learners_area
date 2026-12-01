export async function checkAssetRevision(signal, document) {
  const current = document.querySelector('meta[name="la-build"]')?.content;
  if (!current) return 'unknown';
  try {
    // Asset packaging rewrites literal /js/ paths to this tab's old revision.
    const response = await fetch('/js' + '/main.js', {
      method: 'HEAD', cache: 'no-store', credentials: 'same-origin',
      signal: AbortSignal.any([signal, AbortSignal.timeout(4000)]),
    });
    const available = response.headers.get('X-Learners-Asset-Version');
    if (!response.ok || !/^[a-f0-9]{20}$/.test(available ?? '')) return 'unknown';
    return current === available ? 'current' : 'updated';
  } catch {
    return 'unknown';
  }
}

/** Keep the active page available so learners can save or copy their work before refreshing. */
export function offerAssetRecovery({root, previous, destination, status, window, retry}) {
  const document = root.ownerDocument;
  const uz = previous.context.locale === 'uz';
  const current = previous.context.url;
  window.history.replaceState({...window.history.state, __laEntry: previous.context.historyKey}, '', current.href);
  root.querySelector('[data-asset-recovery]')?.remove();
  const notice = document.createElement('section');
  notice.className = 'card p-4';
  notice.setAttribute('data-asset-recovery', status);
  notice.setAttribute('role', 'alert');
  const detail = document.createElement('p');
  detail.textContent = status === 'updated'
    ? uz ? 'Sayt yangilandi. Davom etishdan oldin ochiq sahifadagi ishingizni saqlang yoki nusxa oling.'
      : 'The site was updated. Save or copy your work on this page before continuing.'
    : uz ? 'Sahifa yuklanmadi. Aloqani tekshirib, qayta urining.'
      : 'The page could not load. Check your connection and try again.';
  const action = document.createElement('button');
  action.type = 'button';
  action.className = 'btn-secondary';
  action.textContent = status === 'updated'
    ? uz ? 'Yangilangan sahifani ochish' : 'Open updated page'
    : uz ? 'Qayta urinish' : 'Try again';
  action.addEventListener('click', () => {
    notice.remove();
    if (status === 'updated') window.location.assign(destination.href);
    else retry();
  });
  notice.append(detail, action);
  root.prepend(notice);
  action.focus();
}
