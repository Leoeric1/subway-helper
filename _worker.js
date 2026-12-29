// 网站共用一份常坐站。仅新表可公开访问，旧设备列表不参与读写。
const limits = {22:20,6:36,1:35,5:23,10:45,14:35};
function response(body,status=200) {
  return new Response(JSON.stringify(body),{
    status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}
  });
}
function valid(items) {
  return Array.isArray(items) && items.length<=194 && new Set(items).size===items.length &&
    items.every(k => {
      if (typeof k!=='string' || !/^(22|6|1|5|10|14):(0|[1-9]\d?)$/.test(k)) return false;
      const [line,index] = k.split(':');
      return Number(index)<limits[line];
    });
}

let ready;
async function sync(request,db) {
  if (request.method!=='GET' && request.method!=='PUT') return response({},405);
  if (!db) return response({},503);
  let data;
  if (request.method==='PUT') {
    if (request.headers.get('Origin')!==new URL(request.url).origin ||
        request.headers.get('Content-Type')?.split(';')[0]!=='application/json') return response({},403);
    if (Number(request.headers.get('Content-Length') || Infinity)>4096) return response({},413);
    data=await request.json().catch(()=>null);
    if (!data || !Number.isSafeInteger(data.revision) || data.revision<0 || !valid(data.items))
      return response({},400);
  }
  if (!ready) {
    await db.prepare(`CREATE TABLE IF NOT EXISTS shared_stations (
      id INTEGER PRIMARY KEY CHECK(id=1), revision INTEGER NOT NULL, items TEXT NOT NULL
    )`).run();
    ready=true;
  }
  if (data) {
    const encoded=JSON.stringify(data.items);
    const statement=data.revision===0
      ? db.prepare('INSERT INTO shared_stations VALUES(1,1,?) ON CONFLICT(id) DO NOTHING RETURNING revision').bind(encoded)
      : db.prepare('UPDATE shared_stations SET items=?,revision=revision+1 WHERE id=1 AND revision=? RETURNING revision')
          .bind(encoded,data.revision);
    const updated=await statement.first();
    if (updated) return response({items:data.items,revision:updated.revision});
  }
  const row=await db.prepare('SELECT revision,items FROM shared_stations WHERE id=1').first();
  return response(row ? {revision:row.revision,items:JSON.parse(row.items)} : {revision:0,items:[]},data?409:200);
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
