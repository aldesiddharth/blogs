export async function handle(req,env,verify) {
  if (req.headers.get('Origin')!==env.ORIGIN) return new Response(null,{status:403})
  const headers={'Access-Control-Allow-Origin':env.ORIGIN,'Access-Control-Allow-Headers':'Authorization,Content-Type','Access-Control-Allow-Methods':'POST','Cache-Control':'no-store'}
  const send=(data,status=200)=>Response.json(data,{status,headers})
  const fail=(status=400)=>send({},status)
  if(req.method==='OPTIONS') return new Response(null,{headers})
  if(req.method!=='POST'||req.headers.get('Content-Type')!=='application/json'||Number(req.headers.get('Content-Length'))>16000) return fail()
  const b=await req.json().catch(()=>null)
  if(!b || typeof b!=='object') return fail()
  const {action,post,guest,id,parent=null,quote='',body}=b
  const sql=(s,...a)=>env.DB.prepare(s).bind(...a)
  const rows=async(...a)=>(await sql(...a).all()).results
  let user
  if(req.headers.has('Authorization')){
    try{user=await verify(req.headers.get('Authorization').replace(/^Bearer /,''),env.PROJECT)}
    catch{return fail(401)}
  }
  const admin=!!user && user.sub===env.ADMIN
  const actor=user?'u:'+user.sub:'g:'+guest
  if(action==='counts') return send(await rows("SELECT post,sum(n) claps,0 comments FROM applause GROUP BY post UNION ALL SELECT post,0,count(*) FROM responses WHERE state='public' GROUP BY post"))
  if(typeof post!=='string'||!post.trim()||post.length>200||(!user&&!/^[a-f0-9-]{36}$/.test(guest))) return fail()
  if(action==='read'){
    const comments=await rows(`SELECT id,name,body,quote,parent,state,actor=? mine,
      EXISTS(SELECT 1 FROM blocked WHERE actor=responses.actor) banned
      FROM responses WHERE post=? AND (state='public' OR actor=? OR ?=1) ORDER BY id`,actor,post,actor,+admin)
    const stats=await sql('SELECT coalesce(sum(n),0) total,coalesce(max(CASE WHEN actor=? THEN n END),0) mine FROM applause WHERE post=?',actor,post).first()
    const marks=await rows('SELECT quote,count(*) n,max(actor=?) mine FROM marks WHERE post=? GROUP BY quote ORDER BY n DESC',actor,post)
    return send({comments,admin,stats,marks})
  }
  if(!['clap','mark','write','edit','delete','approve','hide','block','unblock'].includes(action)) return fail()
  if(!user&&!['clap','mark'].includes(action))return fail(401)
  const minute=Math.floor(Date.now()/60000)
  const k=req.headers.get('CF-Connecting-IP')||'local'
  const limit=await sql('INSERT INTO limits VALUES(?,?,1) ON CONFLICT(k) DO UPDATE SET n=CASE WHEN minute=excluded.minute THEN n+1 ELSE 1 END,minute=excluded.minute RETURNING n',k,minute).first()
  if(limit.n>60)return fail(429)
  if(limit.n===1)await sql('DELETE FROM limits WHERE minute<?',minute-60).run()
  if(await sql('SELECT 1 FROM blocked WHERE actor=?',actor).first())return fail(403)
  if(typeof quote!=='string'||quote.length>500)return fail()
  if(action==='clap'){
    if(!Number.isInteger(b.n)||b.n<1||b.n>50)return fail()
    await sql('INSERT INTO applause VALUES(?,?,?) ON CONFLICT(post,actor) DO UPDATE SET n=min(50,n+excluded.n)',post,actor,b.n).run()
  }else if(action==='mark'){
    if(!quote.trim()||typeof b.on!=='boolean')return fail()
    await sql(b.on?'INSERT OR IGNORE INTO marks VALUES(?,?,?)':'DELETE FROM marks WHERE post=? AND actor=? AND quote=?',post,actor,quote).run()
  }else{
    if(['write','edit'].includes(action)&&(typeof body!=='string'||!body.trim()||body.length>2000))return fail()
    const state='public'
    if(action==='write'){
      if(parent!==null&&(!Number.isSafeInteger(parent)||!await sql("SELECT 1 FROM responses WHERE id=? AND post=? AND state='public'",parent,post).first()))return fail()
      await sql('INSERT INTO responses(post,actor,name,body,quote,parent,state) VALUES(?,?,?,?,?,?,?)',post,actor,String(user.name||'Reader').slice(0,80),body.trim(),quote,parent,state).run()
    }else{
      if(!Number.isSafeInteger(id))return fail()
      const target=await sql('SELECT actor FROM responses WHERE post=? AND id=?',post,id).first()
      if(!target||(!admin&&target.actor!==actor))return fail(403)
      if(action==='delete')await sql('DELETE FROM responses WHERE id=?',id).run()
      else if(action==='edit'&&actor===target.actor)await sql('UPDATE responses SET body=? WHERE id=?',body.trim(),id).run()
      else if(!admin)return fail(403)
      else if(['approve','hide'].includes(action))await sql('UPDATE responses SET state=? WHERE id=?',action==='approve'?'public':'hidden',id).run()
      else if(['block','unblock'].includes(action)&&target.actor!==actor)await sql(action==='block'?'INSERT OR IGNORE INTO blocked VALUES(?)':'DELETE FROM blocked WHERE actor=?',target.actor).run()
      else return fail()
    }
  }
  return send({ok:true})
}
