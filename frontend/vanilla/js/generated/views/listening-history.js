import {examHistory} from '../../../modules/shared/learning-history.js';
// Source: src/app/app/(shell)/listening/history/page.tsx :: ListeningHistoryPage
// Native DOM presentation; server data via documented adapter, never bundled.
import {h,fragment,Link,InstantLink} from '../../native.js';
import {Card,StatCard,EmptyState,ProgressBar} from '../ui.js';
import {BackLink,Button,RegionFailureNotice as FailureNotice} from '../../../modules/shared/presentation.js';
import {microphoneTest} from '../../../modules/speaking/microphone.js';
import {notificationRead} from '../../../modules/shared/notification-read.js';
import {} from '../icons.js';
export function render(scope) {
    const { context, dict, user, locale, library, page = 1, cards, total, hasMore, days, rows, sets, counts, inventory, writingOther } = scope;
    const isStaff = role => ['teacher', 'admin', 'owner'].includes(role), isAdministrator = role => ['admin', 'owner'].includes(role);
    const MicrophoneTest = p => microphoneTest({ ...context, ...p }), NotificationRead = p => notificationRead({ ...context, ...p }), RegionFailureNotice = p => FailureNotice({ ...p, refresh: context.refresh });
    const kindLabel = (dict, type) => dict.admin[({ lesson: 'materialsKindLesson', reading: 'materialsKindReading', listening: 'materialsKindListening', writing: 'materialsKindWriting', speaking: 'materialsKindSpeaking', grammar: 'materialsKindGrammar', assignment: 'materialsKindAssignment', live_class: 'materialsKindLiveClass' })[type]];
    return (h("div", { className: "mx-auto flex w-full min-w-0 max-w-6xl flex-col gap-4" },
        h(BackLink, { fallbackHref: "/app/listening", label: dict.common.back }),
        h("h1", { className: "font-display text-2xl text-ink-900" }, dict.listening.historyTitle),
        rows.length === 0 && (h(EmptyState, { icon: "\uD83C\uDFA7", title: dict.dashboard.noAttemptsYet, action: h(Link, { href: "/app/listening", className: "btn-primary" }, dict.listening.pickTest) })),
        examHistory(context,rows,'listening')));
}
