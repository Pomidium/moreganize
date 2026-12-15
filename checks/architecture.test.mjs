// Keep the navigation guide executable without maintaining a second routing table.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync,readdirSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {parseSync} from 'vite';

const read = path => readFileSync(path, 'utf8');
const guide = read('ARCHITECTURE.md');
const files = readdirSync('src', {recursive:true})
  .filter(path => /(?<!\.test)\.tsx?$/.test(path)).map(path=>'src/'+path);

function source(path) {
  const result=parseSync(path,read(path));
  assert.equal(result.errors.length,0,`Cannot parse ${path}`);
  return result.program.body;
}

test('the change map links to real exports and runnable checks', () => {
  for (const doc of [guide,read('AGENTS.md')]) {
    for(const [,path] of doc.matchAll(/\]\(([^)]+)\)/g))assert.ok(existsSync(path),`Missing ${path}`);
  }
  const list=execFileSync(process.execPath,['checks/verify.mjs','--list'],{encoding:'utf8'});
  const names=new Set(list.trim().split('\n').flatMap(line=>line.split(': ')[1].split(', ')));
  const rows=guide.split('\n').filter(line=>line.startsWith('| ')).slice(2);
  assert.ok(rows.length>0,'Missing change map');
  for(const row of rows){
    const [,,owner,check]=row.split('|').map(cell=>cell.trim());
    const [,symbol,path]=owner.match(/^\[(\w+)\]\(([^)]+)\)$/)??[];
    assert.ok(path,`Missing owner: ${row}`);
    const found=source(path).some(node=>{
      if(node.type!=='ExportNamedDeclaration')return false;
      const decl=node.declaration;
      return decl?.type==='VariableDeclaration' ? decl.declarations.some(d=>d.id.name===symbol) : decl?.id?.name===symbol;
    });
    assert.ok(found,`${symbol} not exported by ${path}`);
    if(check.startsWith('`')){
      const name=check.slice(1,-1);
      assert.ok(names.has(name) && existsSync(`checks/${name}-steps.mjs`),`Missing browser check ${name}`);
    }else assert.match(check,/\((?:src|kernel|checks)\/(?:test|.+\.test)\.(?:ts|mjs)\)$/);
  }
});

test('local persistence keys and provider defaults each have one owner',()=>{
  const owners={
    'mg.wal':'src/saveQueue.ts', 'mg.setup.seen':'src/useSetupGuide.ts', 'mg.settings':'src/preferences.ts',
    'mg.key.check':'src/providerAccess.ts', 'mg.fast.check':'src/providerAccess.ts',
    'https://radius.pi.dev/v1':'src/providers.ts',
  };
  const src=files.map(file=>[file,read(file)]);
  for(const [key,owner] of Object.entries(owners)){
    assert.deepEqual(src.filter(([,text])=>text.includes(`'${key}'`)||text.includes(`"${key}"`)).map(([path])=>path),[owner],key);
  }
});

test('save and provider internals do not import UI or the store; screens do not import one another',()=>{
  for(const name of ['saveQueue','preferences','providerAccess','providers','setup','connectionState','useConnections','Settings','Onboarding','SetupChoices']){
    const screen=['Settings','Onboarding','SetupChoices'].includes(name);
    const file=`src/${name}.${screen?'tsx':'ts'}`;
    for(const node of source(file)){
      const dep=node.source?.value;
      if(!dep)continue;
      if(!screen && name!=='useConnections')assert.doesNotMatch(dep, /(?:\.tsx$|\/store\.ts$|^react$)/,`${file} depends on ${dep}`);
      else assert.doesNotMatch(dep,/\/(Settings|Onboarding|Panels)\.tsx$/,`${file} depends on ${dep}`);
    }
  }
});
