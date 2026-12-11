import {
  tabhoard,
  planner,
  projects,
  chat,
  collective,
  familyPhotos,
  resolutionLeague,
  custom,
} from './scenarios.mjs';

export default [
  {
    id: 'tabhoard',
    wire: tabhoard,
    native: [{ command: 'npm', args: ['test'] }],
  },
  {
    id: 'planner',
    wire: planner,
    native: [{ command: 'cargo', args: ['test', '--locked'] }],
  },
  {
    id: 'projects',
    wire: projects,
    native: [
      {
        command: 'cargo',
        args: ['test', '--locked', '--bin', 'crate-projects', 'projects'],
      },
      { command: 'node', args: ['--test', 'tests/projects-policy-worker.mjs'] },
    ],
  },
  {
    id: 'group-chat',
    wire: chat,
    native: [
      {
        command: 'node',
        args: [
          '--test',
          'test/member-policy.test.mjs',
          'test/transcript.test.mjs',
          'test/delivery.test.mjs',
        ],
      },
    ],
  },
  {
    id: 'collective',
    wire: collective,
    native: [{ command: 'npm', args: ['test'] }],
  },
  { id: 'family-photos', wire: familyPhotos },
  {
    id: 'resolution-league',
    wire: resolutionLeague,
    native: [
      {
        cwd: 'api',
        command: 'node',
        args: ['--import', 'tsx', 'scripts/records-test.ts'],
      },
      {
        cwd: 'api',
        command: 'node',
        args: ['--import', 'tsx', 'scripts/leagues-test.ts'],
      },
      {
        cwd: 'api',
        command: 'node',
        args: ['--import', 'tsx', 'scripts/goals-test.ts'],
      },
    ],
  },
  { id: 'custom', wire: custom },
];
