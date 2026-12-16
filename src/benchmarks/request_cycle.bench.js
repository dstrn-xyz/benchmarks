/*
 * copyright 2019-2026 dstrn
 * licensed under the apache license, version 2.0
 * https://www.apache.org/licenses/LICENSE-2.0
 */

import { printHeader, createHttpStreamer, forkHttpBench, getProfile } from '../lib/utils.js';

export default async function run() {
  printHeader('request cycle');

  const profile = getProfile();

  const scenarios = [
    { label: 'raw node', scenario: 'raw-node-json', path: '/' },
    { label: 'json', scenario: 'requestcycle-json', path: '/api/data' },
    { label: 'tracked (.track)', scenario: 'requestcycle-track', path: '/api/data' },
    { label: '3mw + json', scenario: 'requestcycle-3mw-json', path: '/api/users' },
    { label: '3mw plain + json (control)', scenario: 'fullstack-3mw-json', path: '/' },
    { label: 'session + json', scenario: 'fullstack-session-json', path: '/' },
    { label: 'async no session (control)', scenario: 'requestcycle-async-json', path: '/api/data' },
    { label: 'dynamic :id', scenario: 'requestcycle-dynamic-id', path: '/users/42' },
    { label: 'query parsing', scenario: 'requestcycle-query', path: '/search?q=test&page=1' },
    { label: 'compiled text', scenario: 'requestcycle-text', path: '/health' },
    { label: 'template (jit)', scenario: 'fullstack-template-jit', path: '/' },
    { label: '3mw + template (jit)', scenario: 'fullstack-3mw-template-jit', path: '/' },
    { label: 'template (aot)', scenario: 'fullstack-template-aot', path: '/' },
    { label: '3mw + template (aot)', scenario: 'fullstack-3mw-template-aot', path: '/' },
  ];

  const streamer = createHttpStreamer();
  for (const s of scenarios) {
    const res = await forkHttpBench(s.label, s.scenario, s.path, { profile });
    streamer.addRow(res);
  }
}