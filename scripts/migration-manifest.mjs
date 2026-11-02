import {readFileSync,readdirSync,existsSync} from 'node:fs';
import assert from 'node:assert/strict';
const manifest=JSON.parse(readFileSync('db/migration-manifest.json','utf8'));
assert.equal(new Set(manifest.files).size,manifest.files.length);
for(const file of manifest.files) assert.ok(/^(baseline|migrations)\/[a-z0-9_]+\.sql$/.test(file)&&existsSync('db/'+file),`Invalid manifest entry: ${file}`);
assert.deepEqual(manifest.files.filter(f=>f.startsWith('migrations/')).map(f=>f.slice(11)).sort(),readdirSync('db/migrations').filter(f=>f.endsWith('.sql')).sort(),'Every migration must occur exactly once; numeric prefixes are not identities');
if(process.argv.includes('--paths'))console.log(manifest.files.map(f=>'db/'+f).join('\n'));
else console.log(`Migration manifest: ${manifest.files.length} files; both 023 migrations retained.`);
