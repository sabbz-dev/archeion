// The Timeline tab: a placeholder in the redesign's frame. The redesign's Timeline
// view replaces this file in its own PR.
Rules.view({
  id: 'timeline',
  label: 'Timeline',
  key: '5',
  order: 50, // literal-ok: tab order
  allowEmpty: true,
  head: () => ({ sub: 'Coming in the redesign' }),
  render: () =>
    AR.html`<div class="ar-shell-empty">${AR.EmptyState({
      text: 'The Timeline tab is coming in the redesign. The Board shows every rule meanwhile.',
    })}</div>`,
});
