import {api,firebase} from './reader-config.js?v=2'
const el=(tag,text='')=>Object.assign(document.createElement(tag),{textContent:text})
const end=document.querySelector('.journal-nav-end,.essay-nav') || document.querySelector('main footer')
const sheet=el('link')
sheet.rel='stylesheet'
sheet.href=new URL('readers.css',import.meta.url)
document.head.append(sheet)
let user=null
async function call(action,data={}){
  const headers={'Content-Type':'application/json'}
  if(user)headers.Authorization='Bearer '+await user.getIdToken()
  const res=await fetch(api,{method:'POST',headers,body:JSON.stringify({action,...data}),signal:AbortSignal.timeout(12000)})
  if(!res.ok)throw Error(res.status===429?'Please wait a minute before trying again.':'Could not connect. Please try again.')
  return res.json()
}
async function counts(){
  const list=await call('counts')
  function paint(){
    for(const a of document.querySelectorAll('.post[data-path] .read')){
      const post=a.closest('.post').dataset.path.split('/')[0]
      const rows=list.filter(r=>r.post===post)
      const total=k=>rows.reduce((n,r)=>n+r[k],0)
      const value=total('claps')+' claps · '+total('comments')+' comments'
      if(a.textContent!==value)a.textContent=value
    }
  }
  paint()
  new MutationObserver(paint).observe(document.body,{subtree:true,childList:true})
}
if(document.querySelector('.post[data-path]')){
  if(api)counts().catch(()=>{})
}else if(end||document.querySelector('article,main')) journal()
function journal(){
  const post=decodeURIComponent(location.pathname.replace(/(index\.html)?$/,'').split('/').filter(Boolean).pop())
  const key='journal:'+post
  function read(k,fallback){try{return JSON.parse(localStorage.getItem(k))??fallback}catch{return fallback}}
  const guest=read('journal-id',crypto.randomUUID())
  try{localStorage.setItem('journal-id',JSON.stringify(guest))}catch{}
  const request=(a,d)=>call(a,{post,guest,...d})
  const root=el('div'),tools=el('div'),local=el('div'),status=el('div'),panel=el('div'),bar=el('div')
  root.className='journal-reader'
  bar.className='journal-reader jr-popup'
  bar.hidden=true
  status.setAttribute('role','status')
  tools.className='jr-tools'
  root.append(tools,status,local,panel)
  if(end)end.before(root)
  else document.querySelector('article,main').append(root)
  document.body.append(bar)
  const tell=t=>status.textContent=t
  function button(label,fn){
    const b=el('button',label)
    b.type='button'
    b.onclick=async()=>{b.disabled=true;try{await fn()}catch(e){tell(e.message)}finally{b.disabled=false}}
    return b
  }
  const article=document.querySelector('main,article,.wrap')||document.body
  const passages=[...article.querySelectorAll('p,blockquote,li,h2,h3')].filter(p=>!p.closest('nav,footer,.journal-reader,button')&&!p.querySelector('p,li'))
  function find(q){
    for(const p of passages){
      const pos=p.textContent.indexOf(q)
      if(pos<0)continue
      const walker=document.createTreeWalker(p,NodeFilter.SHOW_TEXT),r=new Range()
      let offset=0,node,started=false
      while((node=walker.nextNode())){
        const next=offset+node.length
        if(!started&&next>pos){r.setStart(node,pos-offset);started=true}
        if(next>=pos+q.length){r.setEnd(node,pos+q.length-offset);return r}
        offset=next
      }
    }
  }
  let saved=read(key,[]),data,parent=null,attached='',auth,login,logout,epoch=0
  const mine=()=>user?(data?.marks||[]).filter(m=>m.mine).map(m=>m.quote):saved
  function markList(){
    local.replaceChildren()
    const quotes=mine(),ranges=quotes.map(find).filter(Boolean)
    if(CSS.highlights)CSS.highlights.set('journal',new Highlight(...ranges))
    const popular=(data?.marks||[]).filter(m=>find(m.quote))
    if(CSS.highlights)CSS.highlights.set('community',new Highlight(...popular.filter(m=>!quotes.includes(m.quote)).map(m=>find(m.quote))))
    for(const [title,items] of [['Your highlights',quotes],['Reader highlights',popular.map(m=>m.quote)]]){
      if(!items.length)continue
      const group=el('details')
      group.append(el('summary',title+' ('+items.length+')'))
      for(const q of items){
        const row=el('div')
        row.append(el('blockquote',q))
        if(find(q))row.append(button('Show passage',()=>find(q).startContainer.parentElement.scrollIntoView({block:'center'})))
        if(items===quotes)row.append(button('Remove',()=>mark(q,false)))
        else row.append(el('small',popular.find(m=>m.quote===q).n+' × highlighted'))
        group.append(row)
      }
      local.append(group)
    }
  }
  async function mark(q,on){
    if(!user){
      saved=on?[...new Set([...saved,q])]:saved.filter(v=>v!==q)
      try{localStorage.setItem(key,JSON.stringify(saved))}catch{tell('Highlights are available only in this tab.')}
      markList()
    }
    if(api){await request('mark',{quote:q,on});await refresh()}
  }
  function close(){bar.hidden=true;getSelection().removeAllRanges()}
  bar.addEventListener('mousedown',e=>e.preventDefault())
  document.addEventListener('keydown',e=>{if(e.key==='Escape')close()})
  document.addEventListener('selectionchange',()=>{
    const s=getSelection(),q=s.toString().trim()
    bar.hidden=true
    if(!q||q.length>500||!s.rangeCount||!passages.some(p=>p.contains(s.anchorNode)&&p.contains(s.focusNode)))return
    const rect=s.getRangeAt(0).getBoundingClientRect()
    const on=!mine().includes(q)
    bar.replaceChildren(button(on?'Highlight':'Remove',()=>{close();return mark(q,on)}),button('Share',async()=>{
      const url=location.href.split('#')[0],text='“'+q+'”'
      if(navigator.share)await navigator.share({text,url})
      else{await navigator.clipboard.writeText(text+' '+url);window.alert('Quote and link copied.')}
      close()
    }))
    if(data&&login)bar.append(button('Comment',()=>{close();compose(q)}))
    bar.hidden=false
    bar.style.left=Math.max(6,Math.min(innerWidth-bar.offsetWidth-6,rect.left))+'px'
    bar.style.top=scrollY+(rect.top>100?rect.top-bar.offsetHeight-10:rect.bottom+10)+'px'
  })
  const hint=el('small','Select text in a paragraph to highlight or share it.')
  tools.append(hint)
  markList()
  if(!api)return
  const input=el('textarea')
  input.maxLength=2000
  input.placeholder='What stayed with you?'
  input.setAttribute('aria-label','Your comment')
  function compose(q='',id=null){
    attached=q;parent=id;render()
    root.scrollIntoView({block:'start'})
    if(user)input.focus()
  }
  async function refresh(){
    const seq=++epoch
    const result=await request('read')
    if(seq!==epoch)return
    data=result;render()
  }
  async function change(action,fields){
    await request(action,fields)
    if(action==='write'){input.value='';parent=null;attached=''}
    await refresh()
    tell(action==='write'?'Posted.':'')
  }
  function render(){
    hint.textContent='Select text to highlight, share or comment. Highlights are public without your name.'
    markList()
    panel.replaceChildren()
    const {stats,comments,admin}=data
    const clap=button('👏 '+stats.total+' claps',()=>change('clap',{n:1}))
    clap.disabled=stats.mine>=50
    clap.title=stats.mine+' of 50 claps given'
    tools.replaceChildren(clap,hint)
    panel.append(el('strong','Responses ('+comments.filter(c=>c.state==='public').length+')'))
    if(attached||parent)panel.append(el('blockquote',attached||'Reply to '+comments.find(c=>c.id===parent)?.name),button('Cancel',()=>compose()))
    if(user){
      panel.append(el('div',user.displayName||'Reader'),button('Sign out',()=>logout(auth)),input,
        button('Post response',()=>input.value.trim()?change('write',{body:input.value,quote:attached,parent}):input.focus()))
      if(admin)panel.append(el('strong','Moderation'))
    }else if(login)panel.append(button('Sign in with Google to respond',login),el('small',' Your Google display name will be public.'))
    for(const c of comments){
      const row=el('div')
      row.className='jr-comment'
      row.append(el('b',c.name))
      if(c.state!=='public')row.append(el('small',' · '+c.state))
      const reply=comments.find(r=>r.id===c.parent)
      if(reply)row.append(el('small',' · replying to '+reply.name))
      if(c.quote)row.append(el('blockquote',c.quote))
      row.append(el('div',c.body))
      const act=(label,action)=>button(label,()=>change(action,{id:c.id}))
      if(c.state==='public')row.append(button('Reply',()=>compose('',c.id)))
      if(c.mine)row.append(button('Edit',()=>{const body=prompt('Edit response',c.body);if(body?.trim())return change('edit',{id:c.id,body})}))
      if(c.mine||admin)row.append(button('Delete',()=>{if(confirm('Delete this response?'))return change('delete',{id:c.id})}))
      if(admin){
        if(c.state!=='public')row.append(act('Restore','approve'))
        if(c.state!=='hidden')row.append(act('Hide','hide'))
        if(!c.mine)row.append(c.banned?act('Unblock','unblock'):act('Block','block'))
      }
      panel.append(row)
    }
  }
  const error=()=>tell('Responses are unavailable right now. Please try again later.')
  refresh().catch(error)
  async function account(){
    const base='https://www.gstatic.com/firebasejs/11.10.0/'
    const [app,f]=await Promise.all([import(base+'firebase-app.js'),import(base+'firebase-auth.js')])
    auth=f.getAuth(app.initializeApp(firebase))
    login=()=>f.signInWithPopup(auth,new f.GoogleAuthProvider())
    logout=f.signOut
    f.onAuthStateChanged(auth,u=>{
      user=u;data=null;panel.replaceChildren();tools.replaceChildren(hint);input.value='';markList()
      refresh().catch(error)
    })
  }
  if(firebase)account().catch(()=>tell('Google sign-in is unavailable.'))
}
