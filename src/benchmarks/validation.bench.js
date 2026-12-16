/*
 * copyright 2019-2026 dstrn
 * licensed under the apache license, version 2.0
 * https://www.apache.org/licenses/LICENSE-2.0
 */

import { printHeader, createMicroStreamer, bench, fwImport } from '../lib/utils.js';

export default async function run() {
  printHeader('validation');
  const streamer = createMicroStreamer();

  const { validate } = await fwImport('core/support/Helpers.js');

  const simpleRules = {
    email: 'required|email',
    name: 'required|string',
    age: 'required|number'
  };

  const complexRules = {
    email: 'required|email',
    name: 'required|string|min:3|max:50',
    password: 'required|string|min:8|max:128',
    age: 'required|number|min:18|max:120',
    role: 'required|in:admin,editor,viewer',
    bio: 'nullable|string|max:500',
    website: 'nullable|string',
    phone: 'nullable|string|min:7|max:20',
    city: 'required|string|min:2|max:100',
    zip: 'required|string|min:3|max:10'
  };

  const validData = {
    email: 'tarou@dstrn.xyz',
    name: 'Yamada Tarou',
    password: 'securepassword123',
    age: 30,
    role: 'admin',
    bio: 'a developer who likes js',
    website: 'https://dstrn.xyz',
    phone: '1234567890',
    city: 'tokyo',
    zip: '100-0001'
  };

  const invalidData = {
    email: 'not-an-email',
    name: '',
    password: 'short',
    age: 10,
    role: 'superadmin',
    bio: 'x'.repeat(600),
    website: null,
    phone: '12',
    city: 'a',
    zip: ''
  };

  const simple3Pass = bench('simple 3 rules (pass)', () => {
    validate(validData, simpleRules);
  });
  streamer.addRow(simple3Pass);

  const simple3Fail = bench('simple 3 rules (fail)', () => {
    validate(invalidData, simpleRules);
  });
  streamer.addRow(simple3Fail);

  const complex10Pass = bench('complex 10 rules (pass)', () => {
    validate(validData, complexRules);
  });
  streamer.addRow(complex10Pass);

  const complex10Fail = bench('complex 10 rules (fail)', () => {
    validate(invalidData, complexRules);
  });
  streamer.addRow(complex10Fail);
}