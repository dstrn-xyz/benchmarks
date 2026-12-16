/*
 * copyright 2019-2026 dstrn
 * licensed under the apache license, version 2.0
 * https://www.apache.org/licenses/LICENSE-2.0
 */

import { printHeader, createMicroStreamer, bench, benchAsync, createBenchDb, fwImport } from '../lib/utils.js';

export default async function run() {
  printHeader('orm / querybuilder');
  const streamer = createMicroStreamer();

  const { default: makeQueryBuilder } = await fwImport('core/database/QueryBuilder.js');
  const { default: Model } = await fwImport('core/database/Model.js');

  const mockDb = createBenchDb([
    { id: 1, name: 'satou', email: 'satou@dstrn.xyz', role: 'admin', active: 1 }
  ]);

  const rows100 = Array.from({ length: 100 }, (_, i) => ({
    id: i + 1, name: `user_${i}`, email: `u${i}@dstrn.xyz`, role: 'user', active: 1
  }));

  const rows1000 = Array.from({ length: 1000 }, (_, i) => ({
    id: i + 1, name: `user_${i}`, email: `u${i}@dstrn.xyz`, role: 'user', active: 1
  }));

  class BenchUser extends Model {
    static table = 'users';
    static hidden = ['password'];
    static _db = mockDb;
    static db() { return mockDb; }
  }

  const hydrate1 = bench('hydrate 1 row', () => {
    new BenchUser({ id: 1, name: 'satou', email: 'satou@dstrn.xyz', role: 'admin' });
  });
  streamer.addRow(hydrate1);

  const hydrate100 = bench('hydrate 100 rows', () => {
    for (let i = 0; i < rows100.length; i++) new BenchUser(rows100[i]);
  });
  streamer.addRow(hydrate100);

  const hydrate1000 = bench('hydrate 1000 rows', () => {
    for (let i = 0; i < rows1000.length; i++) new BenchUser(rows1000[i]);
  });
  streamer.addRow(hydrate1000);

  const qbDb = createBenchDb(rows100);
  const qbChain = await benchAsync('qb chain .get() (builder only)', async () => {
    const qb = makeQueryBuilder(qbDb);
    await qb.table('users')
      .where('active', 1)
      .where('role', 'user')
      .orderBy('name', 'ASC')
      .limit(50)
      .get();
  });
  streamer.addRow(qbChain);

  const sqlGen = bench('sql generation', () => {
    const qb = makeQueryBuilder(qbDb);
    const tq = qb.table('users');
    tq.where('active', 1);
    tq.where('role', 'user');
    tq.orderBy('name', 'ASC');
    tq.limit(50);
    tq.toSql();
  });
  streamer.addRow(sqlGen);

  const sampleUser = new BenchUser({ id: 1, name: 'satou', email: 'satou@dstrn.xyz', password: 'secret', role: 'admin' });
  const toJson = bench('toJSON', () => {
    sampleUser.toJSON();
  });
  streamer.addRow(toJson);

  const userWithRels = new BenchUser({ id: 1, name: 'satou', email: 'satou@dstrn.xyz', role: 'admin' });
  userWithRels._relations = {
    posts: Array.from({ length: 10 }, (_, i) => new BenchUser({ id: i, name: `post_${i}` }))
  };
  const toJsonRels = bench('toJSON + relations', () => {
    userWithRels.toJSON();
  });
  streamer.addRow(toJsonRels);
}