/** Convert an assignment's same-site examiner link for a single question. */
export function assignedSpeakingPracticeHref(href, origin) {
  let url;
  try {
    url = new URL(href, origin);
  } catch {
    return href;
  }
  if (url.origin !== origin || url.pathname !== '/app/speaking/ai') return href;

  const part = url.searchParams.get('part');
  const promptId = url.searchParams.get('promptId');
  if (!promptId || !['part1', 'part2', 'part3'].includes(part)) return href;

  const params = new URLSearchParams({part, promptId});
  if (url.searchParams.get('fromPlan') === '1') params.set('fromPlan', '1');
  return '/app/speaking/practice?' + params;
}
