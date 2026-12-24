import { writeSync } from 'node:fs';
import { erasePerson } from '../../src/privacy.ts';

/** Presses Ctrl+C while the number is deleted, which must not stop it, and again when only the search is left. */
const [dataDir = '', e164 = ''] = process.argv.slice(2);
await erasePerson(dataDir, { e164, country: 'VN' }, {
  onStep: (step) => {
    if (step !== 'answers' && step !== 'search') return;
    writeSync(1, `${step} `);
    process.kill(process.pid, 'SIGINT');
  },
});
writeSync(1, 'done');
