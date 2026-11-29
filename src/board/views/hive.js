// The Hive tab: a placeholder in the redesign's frame. The redesign's Hive
// view replaces this file in its own PR.
Rules.view({
  id: 'hive',
  label: 'Hive',
  key: '3',
  order: 30, // literal-ok: tab order
  allowEmpty: true,
  head: () => ({ sub: 'Coming in the redesign' }),
  render: () =>
    AR.html`<div class="ar-shell-empty">${AR.EmptyState({
      text: 'The Hive tab is coming in the redesign. The Board shows every rule meanwhile.',
    })}</div>`,
});
