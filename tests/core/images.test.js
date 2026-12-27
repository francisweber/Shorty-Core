const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
// Host QA and Docker both use the same locked runtime dependency directory.
process.env.NODE_PATH = path.resolve(__dirname, '../../docker/runtime/node_modules');
require('node:module').Module._initPaths();
const sharp = require('sharp');
const {loadProject} = require('../../src/core/project/project-loader');
const {buildProject} = require('../../src/core/site-builder');

async function fixture(t, options = {}) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'shorty-images-'));
    t.after(() => fs.rmSync(root, {recursive:true,force:true}));
    for (const dir of ['components','pages/home','assets/styles']) fs.mkdirSync(path.join(root,dir),{recursive:true});
    fs.writeFileSync(path.join(root,'shorty.config.json'),JSON.stringify({configVersion:1,project:{name:'images'},site:{url:'https://example.test'},images:{enabled:true,widths:[40,80,320],publishOriginals:false,...options}}));
    fs.mkdirSync(path.join(root,'data/pages/home'),{recursive:true});
    fs.writeFileSync(path.join(root,'data/pages/home/page.json'),'{}');
    const pixels = Buffer.alloc(160*80*4);
    for(let i=0;i<160*80;i++){pixels[i*4]=180;pixels[i*4+1]=60;pixels[i*4+2]=20;pixels[i*4+3]=i%160<53?0:i%160<106?128:255;}
    await sharp(pixels,{raw:{width:160,height:80,channels:4}}).png().toFile(path.join(root,'assets/photo.png'));
    const source = '{% set media=image("assets/photo.png", "(min-width:768px) 160px, 100vw") %}<img src="{{ media.src }}" srcset="{{ media.srcset }}" sizes="{{ media.sizes }}" width="{{ media.width }}" height="{{ media.height }}" alt="Test" loading="lazy">';
    const template=path.join(root,'pages/home/home.tpl');fs.writeFileSync(template,source);
    return {root,template,project:()=>loadProject({projectRoot:root}),html:()=>fs.readFileSync(path.join(root,'dist/home.html'),'utf8'),images:()=>fs.readdirSync(path.join(root,'dist/assets/shorty-images')).sort()};
}
function snapshot(root) {
    const result={};function walk(dir){for(const e of fs.readdirSync(dir,{withFileTypes:true})){const p=path.join(dir,e.name);if(e.isDirectory())walk(p);else result[path.relative(root,p)]=fs.readFileSync(p);}}walk(root);return result;
}
test('image variants cap widths, retain alpha, source bytes, alt and loading',async t=>{
    const f=await fixture(t);const original=fs.readFileSync(path.join(f.root,'assets/photo.png'));buildProject(f.project());
    assert.equal(f.images().length,3);assert.match(f.html(),/40w, .*80w, .*160w/);assert.match(f.html(),/sizes="\(min-width:768px\) 160px, 100vw"/);assert.match(f.html(),/alt="Test" loading="lazy"/);
    assert.ok(!fs.existsSync(path.join(f.root,'dist/assets/photo.png')));assert.deepEqual(fs.readFileSync(path.join(f.root,'assets/photo.png')),original);
    const out=path.join(f.root,'dist/assets/shorty-images',f.images().find(n=>n.endsWith('-160.webp')));const meta=await sharp(out).metadata();assert.equal(meta.width,160);assert.equal(meta.height,80);assert.equal(meta.hasAlpha,true);
    const {data,info}=await sharp(out).raw().toBuffer({resolveWithObject:true});assert.equal(data[3],0);assert.equal(data[80*info.channels+3],128);assert.equal(data[(159*info.channels)+3],255);
});
test("nested pages resolve image variants, srcset and SVG files from their public URL", async (t) => {
    const f = await fixture(t);
    fs.writeFileSync(path.join(f.root, "data/pages/home/page.json"), '{"publicPath":"/references/example/"}');
    fs.writeFileSync(path.join(f.root, "assets/logo.svg"), '<svg xmlns="http://www.w3.org/2000/svg"/>');
    fs.appendFileSync(f.template, '<img src="{{ image("/assets/logo.svg").src }}">');
    buildProject(f.project());
    const output = path.join(f.root, "dist");
    const html = fs.readFileSync(path.join(output, "references/example/index.html"), "utf8");
    assert.match(html, /src="\.\.\/\.\.\/assets\/shorty-images\//);
    const srcset = html.match(/srcset="([^"]+)"/)[1];
    for (const candidate of srcset.split(", ")) {
        const [url] = candidate.split(" ");
        assert.ok(url.startsWith("../../assets/shorty-images/"));
        assert.ok(fs.existsSync(path.resolve(output, "references/example", url)));
    }
    assert.match(html, /src="\.\.\/\.\.\/assets\/logo\.svg"/);
    assert.ok(fs.existsSync(path.join(output, "assets/logo.svg")));
});

test('original publication defaults to preserving ordinary asset output',async t=>{
    const f=await fixture(t,{publishOriginals:true});buildProject(f.project());assert.deepEqual(fs.readFileSync(path.join(f.root,'assets/photo.png')),fs.readFileSync(path.join(f.root,'dist/assets/photo.png')));
});
test('JPEG orientation becomes oriented pixels and correct intrinsic dimensions',async t=>{
    const f=await fixture(t);await sharp({create:{width:80,height:40,channels:3,background:'#c43320'}}).jpeg().withMetadata({orientation:6}).toFile(path.join(f.root,'assets/oriented.jpg'));
    fs.writeFileSync(f.template,'{% set m=image("assets/oriented.jpg","100vw") %}<img src="{{m.src}}" width="{{m.width}}" height="{{m.height}}">');buildProject(f.project());assert.match(f.html(),/width="40" height="80"/);
    const meta=await sharp(path.join(f.root,'dist/assets/shorty-images',f.images()[0])).metadata();assert.equal(meta.width,40);assert.equal(meta.height,80);assert.equal(meta.orientation,undefined);
});
test('static WebP input works and SVG source is copied without rasterisation',async t=>{
    const f=await fixture(t);await sharp(path.join(f.root,'assets/photo.png')).webp().toFile(path.join(f.root,'assets/input.webp'));const svg='<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>';
    fs.writeFileSync(path.join(f.root,'assets/logo.svg'),svg);fs.writeFileSync(f.template,'{% set m=image("assets/input.webp","100vw") %}<img src="{{m.src}}">{% set s=image("assets/logo.svg") %}<img src="{{s.src}}">');buildProject(f.project());assert.equal(f.images().length,3);assert.equal(fs.readFileSync(path.join(f.root,'dist/assets/logo.svg'),'utf8'),svg);assert.match(f.html(),/src="assets\/logo.svg"/);
});
test('identical source bytes deduplicate across paths and repeated builds are byte-identical',async t=>{
    const f=await fixture(t);fs.copyFileSync(path.join(f.root,'assets/photo.png'),path.join(f.root,'assets/copy.png'));fs.appendFileSync(f.template,'{% set other=image("assets/copy.png","50vw") %}<img src="{{other.src}}">');buildProject(f.project());assert.equal(f.images().length,3);const first=snapshot(path.join(f.root,'dist'));buildProject(f.project());assert.deepEqual(snapshot(path.join(f.root,'dist')),first);
});
test('helper requires opt-in and explicit sizes, rejects unsupported/malformed/external sources',async t=>{
    const f=await fixture(t);
    for(const source of ['{% set m=image("assets/photo.png") %}','{% set m=image("https://example.test/a.jpg","100vw") %}','{% set m=image("../assets/photo.png","100vw") %}']){fs.writeFileSync(f.template,source);assert.throws(()=>buildProject(f.project()),/Bild|sizes/);}
    fs.writeFileSync(path.join(f.root,'assets/broken.png'),'invalid');fs.writeFileSync(f.template,'{{image("assets/broken.png","100vw").src}}');assert.throws(()=>buildProject(f.project()),/nicht unterstützt/);
    fs.writeFileSync(path.join(f.root,'shorty.config.json'),JSON.stringify({configVersion:1,project:{name:'images'},site:{url:'https://example.test'}}));fs.writeFileSync(f.template,'{{image("assets/photo.png","100vw").src}}');assert.throws(()=>buildProject(f.project()),/images.enabled/);
});
test('raw references prevent source-only publication and preserve previously committed output',async t=>{
    const f=await fixture(t);buildProject(f.project());const before=snapshot(path.join(f.root,'dist'));fs.appendFileSync(f.template,'<img src="assets/photo.png">');assert.throws(()=>buildProject(f.project()),/direkt referenziert/);assert.deepEqual(snapshot(path.join(f.root,'dist')),before);
    fs.writeFileSync(f.template,'{% set m=image("assets/photo.png","100vw") %}<img src="{{m.src}}">');fs.writeFileSync(path.join(f.root,'assets/styles/bg.css'),'body{background:url(../photo.png)}');assert.throws(()=>buildProject(f.project()),/direkt referenziert/);assert.deepEqual(snapshot(path.join(f.root,'dist')),before);
});
test('reserved paths and symlink sources cannot overwrite or escape',async t=>{
    const f=await fixture(t);fs.mkdirSync(path.join(f.root,'assets/shorty-images'));assert.throws(()=>buildProject(f.project()),/reserviert/);fs.rmdirSync(path.join(f.root,'assets/shorty-images'));
    fs.symlinkSync(path.join(f.root,'assets/photo.png'),path.join(f.root,'assets/link.png'));assert.throws(()=>buildProject(f.project()),/Symbolische Links/);
    fs.unlinkSync(path.join(f.root,'assets/link.png'));if(process.platform!=='win32'){assert.equal(require('node:child_process').spawnSync('mkfifo',[path.join(f.root,'assets/pipe.png')]).status,0);assert.throws(()=>buildProject(f.project()),/reguläre Datei/);}
});
test('configuration rejects invalid quality, widths and additional image options',async t=>{
    const f=await fixture(t);const config=JSON.parse(fs.readFileSync(path.join(f.root,'shorty.config.json')));
    for(const images of [{enabled:'yes'},{enabled:true,quality:0},{widths:[80,80]},{widths:[]},{widths:[0]},{avif:true}]){fs.writeFileSync(path.join(f.root,'shorty.config.json'),JSON.stringify({...config,images}));assert.throws(()=>f.project(),/Konfigurationsvertrag/);}
});
test('registered component assets use the same derivatives without deleting unmanaged originals',async t=>{
    const f=await fixture(t);const dir=path.join(f.root,'components/picture');fs.mkdirSync(path.join(dir,'assets'),{recursive:true});fs.copyFileSync(path.join(f.root,'assets/photo.png'),path.join(dir,'assets/photo.png'));
    fs.writeFileSync(path.join(dir,'picture.json'),JSON.stringify({metadataVersion:1,name:'Picture',category:'content',description:'Image fixture',dataSchema:{$schema:'https://json-schema.org/draft/2020-12/schema',type:'object',properties:{},additionalProperties:false}}));fs.writeFileSync(path.join(dir,'picture.scss'),'.picture {display:block}');fs.writeFileSync(path.join(dir,'picture.tpl'),'{% set m=image("assets/components/picture/assets/photo.png","100vw") %}<img src="{{m.src}}">');fs.writeFileSync(f.template,"{{component('picture',{},'child')}}");
    buildProject(f.project());assert.equal(f.images().length,3);assert.ok(fs.existsSync(path.join(f.root,'assets/photo.png')));assert.ok(fs.existsSync(path.join(f.root,'dist/assets/photo.png')));assert.ok(!fs.existsSync(path.join(f.root,'dist/assets/components/picture/assets/photo.png')));
});
test('animated WebP is reported rather than silently flattened',async t=>{
    const f=await fixture(t);const frames=Buffer.alloc(10*20*4);for(let i=0;i<200;i++){frames[i*4]=i<100?255:0;frames[i*4+2]=i<100?0:255;frames[i*4+3]=255;}await sharp(frames,{raw:{width:10,height:20,pageHeight:10,channels:4}}).webp({loop:0,delay:[100,100]}).toFile(path.join(f.root,'assets/animated.webp'));
    const meta=await sharp(path.join(f.root,'assets/animated.webp')).metadata();assert.equal(meta.pages,2);fs.writeFileSync(f.template,'{{image("assets/animated.webp","100vw").src}}');assert.throws(()=>buildProject(f.project()),/statische/);
    const png=fs.readFileSync(path.join(f.root,'assets/photo.png'));const control=Buffer.alloc(20);control.writeUInt32BE(8,0);control.write('acTL',4);control.writeUInt32BE(2,8);control.writeUInt32BE(require('node:zlib').crc32(control.subarray(4,16)),16);fs.writeFileSync(path.join(f.root,'assets/animated.png'),Buffer.concat([png.subarray(0,33),control,png.subarray(33)]));fs.writeFileSync(f.template,'{{image("assets/animated.png","100vw").src}}');assert.throws(()=>buildProject(f.project()),/statische/);
});

test('404 image URLs use the deployment path in production and local root during serve', async t => {
    const f = await fixture(t);
    const config = path.join(f.root, 'shorty.config.json');
    const settings = JSON.parse(fs.readFileSync(config));
    settings.site = {url:'https://example.test/portfolio/', notFoundPage:'home'};
    fs.writeFileSync(config, JSON.stringify(settings));
    fs.writeFileSync(path.join(f.root, 'assets/logo.svg'), '<svg/>');
    fs.appendFileSync(f.template, '{{ image("assets/logo.svg").src }}');
    for (const development of [false, true]) {
        buildProject(f.project(), {development});
        const html = fs.readFileSync(path.join(f.root, 'dist/404.html'), 'utf8');
        const prefix = development ? '/' : '/portfolio/';
        assert.ok(html.includes(prefix + 'assets/logo.svg'));
        assert.ok(html.includes('src="' + prefix + 'assets/shorty-images/'));
        const candidates = html.match(/srcset="([^"]+)"/)[1].split(', ');
        assert.equal(candidates.length, 3);
        for (const candidate of candidates) {
            assert.ok(candidate.startsWith(prefix + 'assets/shorty-images/'));
            assert.ok(fs.existsSync(path.join(f.root, 'dist', candidate.split(' ')[0].slice(prefix.length))));
        }
    }
});
