// The Map tab: a placeholder in the redesign's frame. The redesign's Map
// view replaces this file in its own PR.
Rules.view({
  id: 'map',
  label: 'Map',
  key: '4',
  order: 40, // literal-ok: tab order
  allowEmpty: true,
  head: () => ({ sub: 'Coming in the redesign' }),
  render: () =>
    AR.html`<div class="ar-shell-empty">${AR.EmptyState({
      text: 'The Map tab is coming in the redesign. The Board shows every rule meanwhile.',
    })}</div>`,
});
