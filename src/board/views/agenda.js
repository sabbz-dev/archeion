// The Agenda tab: a placeholder in the redesign's frame. The redesign's Agenda
// view replaces this file in its own PR.
Rules.view({
  id: 'agenda',
  label: 'Agenda',
  key: '2',
  order: 20, // literal-ok: tab order
  allowEmpty: true,
  head: () => ({ sub: 'Coming in the redesign' }),
  render: () =>
    AR.html`<div class="ar-shell-empty">${AR.EmptyState({
      text: 'The Agenda tab is coming in the redesign. The Board shows every rule meanwhile.',
    })}</div>`,
});
