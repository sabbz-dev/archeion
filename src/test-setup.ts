// Every test starts in one workspace: a repo at /repo whose Archeion folder is
// docs/, so the registry is docs/rules/ and the ADRs docs/adr/.
import { beforeEach } from 'vitest';
import { parseConfig, useWorkspace } from './config.ts';

beforeEach(() => {
  useWorkspace({
    repoRoot: '/repo',
    home: '/repo/docs',
    config: parseConfig({
      title: 'Test rules',
      rulesLinesFrom: '0026',
      github: { owner: 'acme', repo: 'repo' },
    }),
  });
});
