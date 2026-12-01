import assert from 'node:assert/strict';
import test from 'node:test';
import {validateSession} from '../../js/adapters/frontend.js';
import {validateDirectory} from '../../js/adapters/staff-final30/people.js';
import {BRANCH_HOME} from '../../js/roles.js';
import {dockItems} from '../../modules/shell/dock.js';

const id = '11111111-1111-4111-8111-111111111111';
const base = {
 id, name: 'QA person', email: null, role: 'branch_admin', accountStatus: 'active',
 statusReason: null, createdAt: '2026-11-30T12:00:00Z', telegramLinked: false,
};
const directory = (people, actorRole) => ({
 people, filters: {role: 'branch_admin'}, actorId: id, actorRole,
 grantableRoles: ['teacher', 'student'], total: people.length, page: 1, pageSize: 25, totalPages: 1,
});

test('People accepts redacted admin presence and keeps owner boolean snapshots', () => {
 const owner = validateDirectory(directory([{...base, online: true}, {...base, online: false}], 'owner'));
 assert.deepEqual(owner.people.map(row => row.online), [true, false]);
 assert.equal(validateDirectory(directory([{...base, online: null}], 'admin')).people[0].online, null);
 assert.equal(validateDirectory(directory([], 'admin')).people.length, 0);
 assert.throws(() => validateDirectory(directory([{...base, online: 'false'}], 'admin')), /invalid_staff_adapter/);
});

test('branch role is valid for session display with a single scoped navigation target', () => {
 const session = {
  user: {...base, photoPresent: false}, expiresAt: 1900000000, accessEventsEnabled: true,
 };
 assert.equal(validateSession({version: 1, session}).user.role, 'branch_admin');
 assert.deepEqual(dockItems({nav: {}, branch: {title: 'My branch'}}, 'branch_admin', true).map(item => item.href), [BRANCH_HOME]);
 assert.throws(() => validateSession({version: 1, session: {...session, user: {...base, role: 'regional_admin', photoPresent: false}}}), /invalid_session_adapter/);
});
