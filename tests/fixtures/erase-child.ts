// Child process for tests/privacy.test.ts: erases a number and dies without any clean-up just before one of the parts.
//   argv: <dataDir> <e164> <step>
import { erasePerson } from '../../src/privacy.ts';

const [dataDir = '', e164 = '', fatal = ''] = process.argv.slice(2);
erasePerson(dataDir, { e164, country: 'VN' }, {
  onStep: (step) => {
    if (step === fatal) process.kill(process.pid, 'SIGKILL');
  },
});
