// Manual observations are tied to one built service-worker manifest. They are
// attestations, never inferred from automated browser checks.
import {readFileSync,existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
const file='Release observations.txt';
const build=createHash('sha256').update(readFileSync('dist/sw.js')).digest('hex');
const lines=existsSync(file)?readFileSync(file,'utf8').split(/\r?\n/):[];
const passed=['physicalTablet','liveSync','personalRestore'].filter(key=>lines.some(line=>line.startsWith(`${build} ${key} PASS `)&&line.trim().split(/\s+/).length>=4));
console.log(passed.length/3);
