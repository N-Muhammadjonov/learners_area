// In the authored papers unordered choices share one retry card. Annotate each
// verdict with the actual option and quote, including when one answer is locked.
document.addEventListener('DOMContentLoaded', () => {
  const host = document.getElementById('retryHost');
  if (!host || !DATA.practice?.multi?.length) return;
  const observer = new MutationObserver(changes => {
    for (const change of changes) {
      if (change.target.id !== 'retryFeedback') continue;
      const ids = change.target.closest('.practice-card')?.querySelector('[data-question-clip]')?.dataset.questionClip.split(',');
      if (!ids || ids.length < 2) continue;
      for (const box of change.addedNodes) {
        if (!box.matches?.('.feedback')) continue;
        const [answer, quote] = box.querySelectorAll('p');
        const code = answer?.textContent.match(/^Correct: ([A-Z])$/)?.[1];
        const id = ids.find(n => (DATA.questions[n].practiceKey || DATA.answers[n]) === code);
        if (!id || !quote) continue;
        const material = DATA.questions[id];
        const option = (material.reviewOptions || material.options || []).find(o => o.code === code);
        if (option) answer.textContent += '. ' + option.text;
        quote.textContent = material.reviewExcerpt || material.evidence;
      }
    }
  });
  observer.observe(host, {childList:true, subtree:true});
});
