import { Pool } from 'pg';
import { z } from 'zod';
import { defineStep } from '@examgraph/agent';
import { runJob } from '../queue.js';
const pool = new Pool({ connectionString: process.env['EXAMGRAPH_TEST_URL'] });
const job = JSON.parse(process.argv[3]!);
function pause(): Promise<never> {
  process.stdout.write('PAUSE\n');
  return new Promise(() => {
    setInterval(() => {}, 1000);
  });
}
const steps = ['S1', 'S2', 'S3', 'S4', 'S7', 'S12'].map((key) => {
  const step = defineStep(z.number(), z.number(), {
    key,
    tier: 'fast',
    retry: { max: 0, backoffMs: [] },
    async run(x) {
      process.stdout.write(`run:${key}\n`);
      if (key === 'S4') return pause();
      return x + 1;
    },
    async degrade() {
      throw Error('unexpected');
    },
  });
  if (key === 'S4' && process.argv[2] === 'before') step.execute = pause;
  return step;
});
try {
  await runJob(pool, job, steps, 0);
} finally {
  await pool.end();
}
