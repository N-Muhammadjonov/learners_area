import test from 'node:test';
import {existsSync} from 'node:fs';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
const executablePath=[process.env.CHROMIUM_EXECUTABLE,'/usr/bin/google-chrome','/usr/bin/chromium']
 .find(bin=>bin&&existsSync(bin)&&(!bin.endsWith('/chromium')||existsSync('/usr/lib/chromium/chromium')));
test('all six actual history routes show scoped data in Chromium at phone and desktop widths',
 {skip:!executablePath,timeout:180000},async()=>{
 await promisify(execFile)(process.execPath,[fileURLToPath(new URL('./browser-module-history.mjs',import.meta.url))],
  {env:{...process.env,CHROMIUM_EXECUTABLE:executablePath},timeout:170000});
});
