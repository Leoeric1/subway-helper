// Pages advanced mode. A device receives only a random, HttpOnly session cookie.
// D1 holds hashes of the session and the single-use invitation, never their plaintext.
const cookie = '__Host-subway';
const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const limits = {22:20,6:36,1:35,5:23,10:45,14:35};
const random = n => Array.from(crypto.getRandomValues(new Uint8Array(n)),b=>alphabet[b%32]).join('');
async function digest(value) {
  const bytes = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
}
function response(body,status=200,token) {
  const headers = {'Content-Type':'application/json','Cache-Control':'private, no-store'};
  if (token !== undefined) headers['Set-Cookie'] =
    `${cookie}=${token}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${token ? 31536000 : 0}`;
  return new Response(JSON.stringify(body),{status,headers});
}
function valid(items) {
  return Array.isArray(items) && items.length<=194 && new Set(items).size===items.length &&
    items.every(k => {
      if (typeof k!=='string' || !/^(22|6|1|5|10|14):(0|[1-9]\d?)$/.test(k)) return false;
      const [line,index] = k.split(':');
      return Number(index)<limits[line];
    });
}
const schema = [
  'CREATE TABLE IF NOT EXISTS lists (id TEXT PRIMARY KEY, revision INTEGER NOT NULL, items TEXT NOT NULL, invite TEXT UNIQUE, expires INTEGER)',
  'CREATE TABLE IF NOT EXISTS devices (hash TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES lists(id) ON DELETE CASCADE)',
  'CREATE INDEX IF NOT EXISTS by_owner ON devices(owner)',
  'CREATE TABLE IF NOT EXISTS attempts (bucket TEXT PRIMARY KEY, ends INTEGER NOT NULL, hits INTEGER NOT NULL)'
];
let ready;
async function sync(request,db) {
  const origin = new URL(request.url).origin;
  if (request.method !== 'POST' || request.headers.get('Origin') !== origin ||
      request.headers.get('Content-Type') !== 'application/json') return response({},403);
  if (Number(request.headers.get('Content-Length') || Infinity)>4096) return response({},413);
  const body = await request.json().catch(()=>null);
  if (!body || !db) return response({},db?400:503);
  const {action,items,revision} = body;
  if (!['invite','join','read','write','leave','revoke'].includes(action)) return response({},400);
  if ((action==='invite' || action==='write') && !valid(items)) return response({},400);
  const q = (sql,...params) => params.length ? db.prepare(sql).bind(...params) : db.prepare(sql);
  if (!ready) {
    await db.batch(schema.map(sql=>q(sql)));
    ready = true;
  }
  const now = Date.now();
  const token = request.headers.get('Cookie')?.match(/(?:^|;\s*)__Host-subway=([A-Z2-9]{52})(?:;|$)/)?.[1];
  const key = token && await digest(token);
  const read = hash => q(`SELECT l.id,l.items,l.revision,
    (SELECT COUNT(*) FROM devices WHERE owner=l.id) AS count
    FROM devices d JOIN lists l ON d.owner=l.id WHERE d.hash=?`,hash);
  let group = key && await read(key).first();
  let fresh;
  const output = (extra={},status=200) => response({
    items:JSON.parse(group.items),revision:group.revision,count:group.count,...extra
  },status,fresh);
  if (action==='join' || (action==='invite' && !group)) {
    // 短期限制匿名创建和配对尝试，不记录原始 IP。
    const slot = Math.floor(now/600000);
    const bucket = await digest(slot+':'+(request.headers.get('CF-Connecting-IP')||'local'));
    const [,limit] = await db.batch([
      q('DELETE FROM attempts WHERE ends < ?',now),
      q('INSERT INTO attempts VALUES(?,?,1) ON CONFLICT(bucket) DO UPDATE SET hits=hits+1 RETURNING hits',bucket,(slot+1)*600000)
    ]);
    if (limit.results[0].hits>25) return response({},429);
    if (group) return response({},409);
    fresh = random(52);
    const hash = await digest(fresh);
    if (action==='join') {
      if (typeof body.code!=='string'||!/^[A-Z2-9]{16}$/.test(body.code)) return response({},400);
      const invite = await digest(body.code);
      const result = await db.batch([
        q('INSERT INTO devices SELECT ?,id FROM lists WHERE invite=? AND expires>?',hash,invite,now),
        q('UPDATE lists SET invite=NULL, expires=NULL WHERE invite=?',invite),
        read(hash)
      ]);
      group = result[2].results[0];
      return group ? output() : response({},410);
    }
    const id = random(32);
    await db.batch([
      q('INSERT INTO lists(id,revision,items) VALUES(?,1,?)',id,JSON.stringify(items)),
      q('INSERT INTO devices VALUES(?,?)',hash,id)
    ]);
    group = {id,revision:1,items:JSON.stringify(items),count:1};
  }
  if (!group) return response({},401,'');
  if (action==='invite') {
    const code = random(16);
    await q('UPDATE lists SET invite=?,expires=? WHERE id=?',await digest(code),now+600000,group.id).run();
    return output({code});
  }
  if (action==='leave' || action==='revoke') {
    const leave = action==='leave';
    await db.batch([
      q('UPDATE lists SET invite=NULL,expires=NULL WHERE id=?',group.id),
      q('DELETE FROM devices WHERE owner=? AND hash'+(leave?'=':'<>')+'?',group.id,key),
      q('DELETE FROM lists WHERE id=? AND NOT EXISTS(SELECT 1 FROM devices WHERE owner=?)',group.id,group.id)
    ]);
    if (leave) return response({},200,'');
    group.count=1;
  }
  if (action==='write') {
    if (!Number.isSafeInteger(revision)) return response({},400);
    const [written,latest] = await db.batch([
      q(`UPDATE lists SET items=?,revision=revision+1 WHERE id=? AND revision=?
        AND EXISTS(SELECT 1 FROM devices WHERE hash=? AND owner=?)`,
        JSON.stringify(items),group.id,revision,key,group.id),
      read(key)
    ]);
    group=latest.results[0];
    if (!group) return response({},401,'');
    if (!written.meta.changes) return output({},409);
  }
  return output();
}

export default {
  async fetch(request,env) {
    const url = new URL(request.url);
    if (url.pathname==='/api/favorites') {
      if (url.hostname!=='subway.leoeric.cc' && url.hostname!=='localhost') return response({},403);
      try { return await sync(request,env.DB); }
      catch { return response({},503); }
    }
    // 只发布应用所需资源，项目交接和原话不通过公共域名提供。
    if (!/^\/(?:index\.html|app\.js|scene\.js|favorites\.js|style\.css|manifest\.json|data\/(?:lines-index|line-(?:22|6|1|5|10|14))\.json)?$/.test(url.pathname))
      return new Response('Not found',{status:404});
    return env.ASSETS.fetch(request);
  }
};
