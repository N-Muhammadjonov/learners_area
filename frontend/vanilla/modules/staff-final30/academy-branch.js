import {arr, bad, call, int, isObj, str, UUID} from '../../js/adapters/staff-final30/core.js';
import {el, heading, mountStaff} from './kit.js';

const API = '/api/staff/academy/branches';
const amount = value => {
 const raw = str(value, {max: 40});
 if (!/^-?\d+$/.test(raw)) throw bad();
 return BigInt(raw);
};

export async function loadBranch({signal}) {
 const response = await call('GET', API, undefined, signal);
 const branches = arr(response?.branches, 1);
 if (!branches.length) return null;

 const assigned = branches[0];
 if (!isObj(assigned) || !UUID.test(assigned.id)) throw bad();
 const result = await call('GET', `${API}/${assigned.id}/finance`, undefined, signal);
 const branch = result?.branch;
 if (!isObj(branch) || branch.id !== assigned.id || result.currency !== 'UZS') throw bad();
 return {
  name: str(branch.name, {max: 120}),
  students: int(branch.activeStudents),
  opening: amount(branch.openingReceivableMinor),
  movement: amount(branch.receivableMovementMinor),
  balance: amount(branch.receivableBalanceMinor),
 };
}

export const mount = mountStaff({
 name: 'academy-branch',
 roles: ['branch_admin'],
 load: loadBranch,
 render({dict, locale}, branch) {
  const labels = dict.branch;
  if (!branch) return el('section', {class: 'space-y-3'}, heading(labels.title), el('p', {}, labels.unassigned));
  const format = new Intl.NumberFormat(locale === 'uz' ? 'uz-UZ' : 'en-GB');
  const money = value => `${format.format(value)} UZS`;
  const metrics = [
   [labels.students, format.format(branch.students)],
   [labels.opening, money(branch.opening)],
   [labels.movement, money(branch.movement)],
   [labels.balance, money(branch.balance)],
  ];
  return el('section', {class: 'space-y-4'}, heading(branch.name, labels.title),
   el('dl', {class: 'grid gap-3 sm:grid-cols-2'}, metrics.map(([label, value]) =>
    el('div', {class: 'panel p-4'},
     el('dt', {class: 'text-sm text-ink-500'}, label),
     el('dd', {class: 'mt-1 text-lg font-medium text-ink-900'}, value)))));
 },
});
