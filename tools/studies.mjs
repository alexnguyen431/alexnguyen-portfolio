// Run from the site root. See README for the password and editing workflow.
import { readFileSync as read, writeFileSync as write, mkdirSync, realpathSync } from 'node:fs';
import { pbkdf2Sync, randomBytes, createCipheriv, createDecipheriv } from 'node:crypto';
import { resolve, sep } from 'node:path';
import assert from 'node:assert/strict';

const [, , action, dir] = process.argv;
assert(['pack', 'unpack'].includes(action) && dir, 'Expected pack or unpack and an external directory');
const folder = realpathSync(dir);
assert(!(folder + sep).startsWith(realpathSync('.') + sep), 'Keep plaintext outside the site');
let html = read('index.html', 'utf8');
const ids = [...html.matchAll(/<template id="study-([a-z0-9-]+)" data-protected/g)].map(m => m[1]);
assert.equal(ids.length, 6);
const oldSalt = html.match(/data-work-salt="([a-f0-9]+)"/)[1];
const salt = action === 'pack' ? randomBytes(16).toString('hex') : oldSalt;
const pass = read(0,'utf8').replace(/\r?\n$/, '');
assert(pass.length, 'Password required on stdin');
const key = pbkdf2Sync(pass, salt, 600000, 32, 'sha256');
const mediaPath = name => {
  assert(/^[a-z0-9-]+\.(png|jpg|mp4)$/.test(name));
  return resolve(folder, 'media', name);
};

function decrypt(id, bytes) {
  const cipher = createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12));
  cipher.setAAD(Buffer.from(id));
  cipher.setAuthTag(bytes.subarray(-16));
  return Buffer.concat([cipher.update(bytes.subarray(12,-16)), cipher.final()]);
}

const bundles = new Map();
for (const id of ids) {
  const file = 'assets/work/' + id + '.bin';
  const source = resolve(folder, id + '.html');
  if (action === 'unpack') {
    const data = JSON.parse(decrypt(id, read(file)));
    mkdirSync(resolve(folder,'media'), { recursive:true });
    write(source, data.html, {flag:'wx', mode:0o600});
    for (const [name, value] of Object.entries(data.media)) {
      write(mediaPath(name), Buffer.from(value, 'base64'), {flag:'wx', mode:0o600});
    }
    continue;
  }
  const body = read(source, 'utf8');
  // Only navigation labels are public. Keep all section content inside the bundle.
  const labels = [...body.matchAll(/<section[^>]* data-nav="([^"]+)"/g)].map(m => m[1]);
  assert(labels.length && labels.every(label => !label.includes('|')));
  const tag = '<template id="study-' + id + '" data-protected';
  html = html.replace(new RegExp(tag + '(?: data-sections="[^"]*")?'), () =>
    tag + ' data-sections="' + labels.join('|') + '"');
  const files = [...body.matchAll(/assets\/case-studies\/([\w.-]+)/g)].map(m => m[1])
    .filter(name => name !== 'trackside-flow.png'); // Already shown on the public F1 card.
  if (id === 'meta-commerce-shops-cart') files.push('platforms.png', 'cart-instagram.jpg');
  if (id === 'square-online-checkout') files.push('square-food-start.png');
  if (id === 'meta-commerce-complete-the-look') files.push('look-occasion.png');
  const media = Object.fromEntries([...new Set(files)].map(name => [name, read(mediaPath(name)).toString('base64')]));
  const plain = Buffer.from(JSON.stringify({html:body, media}));
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(id));
  const bytes = Buffer.concat([iv, cipher.update(plain), cipher.final(), cipher.getAuthTag()]);
  assert(decrypt(id,bytes).equals(plain));
  bundles.set(file, bytes);
}
if (action === 'pack') {
  mkdirSync('assets/work', {recursive:true});
  for (const [file,bytes] of bundles) write(file,bytes,{mode:0o644});
  write('index.html',html.replace('data-work-salt="' + oldSalt + '"','data-work-salt="' + salt + '"'));
}
