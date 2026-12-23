const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const {spawnSync} = require('node:child_process');
const {createProjectScaffold} = require('../../bin/shorty');
const root = path.resolve(__dirname, '../..');
function temporary(t) {const dir=fs.mkdtempSync(path.join(os.tmpdir(),'shorty-guidance-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));return dir;}
function run(cmd,args,cwd) {const r=spawnSync(cmd,args,{cwd,encoding:'utf8',timeout:60000});assert.equal(r.status,0,r.stderr||String(r.error));return r.stdout;}
test('init supplies a thin entry and preserves existing custom instructions and symlinks', t=>{
 const dir=temporary(t);
 const fresh=path.join(dir,'fresh');assert.equal(createProjectScaffold(fresh,()=>{},()=>{}).code,0);
 const entry=fs.readFileSync(path.join(fresh,'AGENTS.md'),'utf8');assert.match(entry,/node_modules\/shorty-cli\/CONVENTIONS.md/);
 for(const kind of ['file','symlink','dangling','directory']) {
  const target=path.join(dir,kind);fs.mkdirSync(target);const agent=path.join(target,'AGENTS.md');
  const external=path.join(dir,kind+'-original');
  if(kind==='file')fs.writeFileSync(agent,'custom instructions');
  else if(kind==='directory')fs.mkdirSync(agent);
  else {if(kind==='symlink')fs.writeFileSync(external,'external instructions');fs.symlinkSync(external,agent);}
  const before=fs.lstatSync(agent);const messages=[];
  assert.equal(createProjectScaffold(target,m=>messages.push(m),()=>{}).code,0);
  assert.equal(fs.lstatSync(agent).ino,before.ino);assert.ok(messages.some(m=>m.includes('AGENTS.md bleibt unverändert')));
  if(kind==='file')assert.equal(fs.readFileSync(agent,'utf8'),'custom instructions');
  if(kind==='symlink')assert.equal(fs.readFileSync(external,'utf8'),'external instructions');
 }
});
test('packed Core restores its guide and contracts after a fresh project clone and npm ci', t=>{
 const dir=temporary(t),pack=path.join(dir,'pack');fs.mkdirSync(pack);
 const packed=JSON.parse(run('npm',['pack','--json','--ignore-scripts','--pack-destination',pack],root));
 const result=Array.isArray(packed)?packed[0]:packed['shorty-cli'];
 const paths=new Set(result.files.map(f=>f.path));
 for(const name of ['CONVENTIONS.md','THIRD-PARTY-NOTICES.md','docs/assets/shorty-core-workflow.svg','src/core/render/seo-metadata.php','docs/03-component-system.md','docs/04-data-and-rendering.md','docs/07-project-configuration.md','docs/decisions/ADR-0013-external-ai-agent-compatibility.md','docs/decisions/ADR-0015-figma-to-shorty-agent-independent-design-integration.md']) assert.ok(paths.has(name),name);
 assert.ok(!paths.has('AGENTS.md'));assert.ok(![...paths].some(p=>p.startsWith('tests/')||p.startsWith('projects/')));
 const project=path.join(dir,'project');assert.equal(createProjectScaffold(project,()=>{},()=>{}).code,0);
 fs.writeFileSync(path.join(project,'package.json'),JSON.stringify({name:'guidance-check',private:true,dependencies:{'shorty-cli':'file:'+path.join(pack,result.filename)}}));
 run('npm',['install','--ignore-scripts','--no-audit','--no-fund'],project);
 run('git',['init','-q'],project);run('git',['add','.'],project);
 run('git',['-c','user.name=Shorty Test','-c','user.email=test@example.test','commit','-qm','fixture'],project);
 const clone=path.join(dir,'clone');run('git',['clone','-q',project,clone],dir);
 assert.ok(!fs.existsSync(path.join(clone,'node_modules')));
 run('npm',['ci','--ignore-scripts','--no-audit','--no-fund','--offline'],clone);
 const installed=path.join(clone,'node_modules/shorty-cli');
 assert.equal(fs.readFileSync(path.join(installed,'CONVENTIONS.md'),'utf8'),fs.readFileSync(path.join(root,'CONVENTIONS.md'),'utf8'));
 assert.ok(fs.existsSync(path.join(installed,'docs/decisions/ADR-0015-figma-to-shorty-agent-independent-design-integration.md')));
 assert.equal(run('git',['status','--porcelain'],clone),'');
});
