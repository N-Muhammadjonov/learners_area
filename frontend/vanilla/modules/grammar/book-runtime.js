import {completedExercise} from '../../js/exercise-completion.js';
/* Original book exercise engine scoped to a single unit and ShadowRoot. */
export function renderInteractiveBook(root, units, signal, storageKey, level, onStageComplete = null) {
const U=units;const CON=[["i'm","i am"],["you're","you are"],["he's","he is"],["she's","she is"],["it's","it is"],["we're","we are"],["they're","they are"],["there's","there is"],["that's","that is"],["what's","what is"],["where's","where is"],["who's","who is"],["isn't","is not"],["aren't","are not"],["don't","do not"],["doesn't","does not"],["can't","can not"],["won't","will not"],["didn't","did not"],["wasn't","was not"],["weren't","were not"],["i've","i have"],["let's","let us"]];
function norm(s,strict){s=String(s).replace(/[’‘`]/g,"'").replace(/\s+/g,' ').trim();if(strict)return s;s=s.toLowerCase();CON.forEach(([a,b])=>{s=s.split(a).join(b)});return s.replace(/[.,!?;:"]/g,'').replace(/\s+/g,' ').trim()}
function ok(inp,alts,strict){const n=norm(inp,strict);return alts.some(a=>norm(a,strict)===n)}
const $=(t,c,h)=>{const e=document.createElement(t);if(c)e.className=c;if(h!=null)e.innerHTML=h;return e};
const esc=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;');
const md=s=>esc(s).replace(/\*\*(.+?)\*\*/g,'<b>$1</b>');
let S={};try{S=JSON.parse(localStorage.getItem(storageKey)||'{}')}catch(e){}
const stageAnswers=new Map();
const captureCleanup=new Map();
const disposeCards=()=>{for(const dispose of captureCleanup.values())dispose(true);};
signal?.addEventListener('abort',disposeCards,{once:true});
const optionButton=(className,label)=>{const b=$('button',className,esc(label));b.type='button';return b;};
const save=()=>{try{localStorage.setItem(storageKey,JSON.stringify(S))}catch(e){}};
function stat(u){return S[u.id]=S[u.id]||{}}
function pct(u,si){const st=stat(u)[si]||{};let c=0,t=0;u.stages[si].ex.forEach((e,ei)=>{const n=e.kind==='write'?1:e.items.length;t+=n;c+=(st[ei]||0)});return t?Math.round(100*c/t):0}
function done(u,si){const st=stat(u)[si]||{};return u.stages[si].ex.every((e,ei)=>st[ei]!==undefined)}
function setScore(u,si,ei,v){const s=stat(u);s[si]=s[si]||{};s[si][ei]=v;save();refresh(u,true)}
function clearScore(u,si,ei){const st=S[u.id]?.[si];if(!st||!Object.prototype.hasOwnProperty.call(st,ei))return;delete st[ei];if(!Object.keys(st).length)delete S[u.id][si];save();refresh(u,false)}
function cls(p){return p>=80?'hi':p>=50?'mid':'lo'}
function refresh(u,auto){const allDone=u.stages.every((s,i)=>done(u,i));const rtb=root.getElementById('rt-'+u.id);if(rtb){rtb.style.display=allDone?'':'none';if(!allDone)delete rtb.dataset.opened}if(rtb&&allDone){rtb.style.display='';const sc=root.getElementById('u-'+u.id);if(auto&&sc&&sc._sel&&!rtb.dataset.opened){rtb.dataset.opened=1;sc._sel(4)}}const tabs=root.querySelectorAll('#tabs-'+u.id+' .tab');u.stages.forEach((s,i)=>{const em=tabs[i].querySelector('em');if(done(u,i)){const p=pct(u,i);em.textContent=p+'%';em.className=cls(p)}else{em.textContent='';em.className=''}});const side=root.getElementById('pc-'+u.id);const ps=u.stages.map((s,i)=>pct(u,i));const a=Math.round(ps.reduce((x,y)=>x+y,0)/4);side.textContent=a?a+'%':''}
function exCard(u,si,ei,e){
  const card=$('div','exc');card.dataset.grammarExercise=si+':'+ei;const h=$('div','exh');h.append($('div','exl',e.letter));h.append($('div','ins','<b>'+esc(e.instr.split('. ')[0]+(e.instr.includes('. ')?'.':''))+'</b> '+esc(e.instr.includes('. ')?e.instr.split('. ').slice(1).join('. '):'')+(e.note?'<div class="note">'+esc(e.note)+'</div>':'')));card.append(h);
  const body=$('div');card.append(body);const kind=e.kind;let correct=0;const marks=[];
  const retry=$('button','btn ghost grammar-exercise-retry','Qayta ishlash');
  retry.type='button';retry.dataset.grammarExerciseRetry=si+':'+ei;
  retry.hidden=!Object.prototype.hasOwnProperty.call(stat(u)[si]||{},ei);
  retry.onclick=()=>{
    captureCleanup.get(card)?.(true);
    stageAnswers.get(u.id+':'+si)?.delete(ei);
    clearScore(u,si,ei);
    const replacement=exCard(u,si,ei,e);
    card.replaceWith(replacement);
    replacement.querySelector('button:not([hidden]),input,select,textarea')?.focus();
  };
  const proofStatus=$('span','grammar-exercise-proof');
  proofStatus.setAttribute('role','status');proofStatus.hidden=true;
  async function submitEvidence(submitted){
    proofStatus.hidden=false;proofStatus.textContent='Natija serverda tekshirilmoqda…';
    try{
      const response=await fetch('/api/coins/grammar-book/complete',{
        method:'POST',credentials:'same-origin',
        headers:{Accept:'application/json','Content-Type':'application/json'},
        keepalive:true,body:JSON.stringify({level,unitId:u.id,stage:si,exercise:ei,answers:submitted})
      });
      if(!response.ok)throw Error('grammar_evidence_http_error');
      const result=await response.json();
      if(!result?.ok||result.reason==='incomplete'||result.reason==='audio_not_verified')
        throw Error('grammar_evidence_rejected');
      if(!signal?.aborted)completedExercise('grammar/'+u.id+'/'+si+'/'+ei);
      proofStatus.textContent='Serverda tasdiqlandi';
    }catch{
      if(!signal?.aborted)proofStatus.textContent='Serverda saqlanmadi. Ushbu blokni qayta ishlang.';
    }
  }
  function collect(){
    if(kind==='mcq'||kind==='judge')return [...body.querySelectorAll('.item')].map(row=>{const picked=row.querySelector('button.opt[data-user-choice="true"]')?.textContent||'';return kind==='judge'&&!level?(picked==="To'g'ri"?'To‘g‘ri':picked==="Noto'g'ri"?'Xato':''):picked;});
    if(kind==='match')return [...body.querySelectorAll('select')].map(select=>select.value||'');
    if(kind==='bank')return [...body.querySelectorAll('.blank')].map(blank=>blank.dataset.v||'');
    if(kind==='order')return [...body.querySelectorAll('.line')].map(line=>[...line.children].map(node=>node.textContent).join(' '));
    return [...body.querySelectorAll('input.t,textarea.t')].map(field=>field.value||'');
  }
  const finish=()=>{
    const submitted=collect();
    setScore(u,si,ei,correct);retry.hidden=false;
    if(typeof onStageComplete==='function'&&si===0){
      const key=u.id+':'+si,blocks=stageAnswers.get(key)||new Map();
      blocks.set(ei,submitted);
      stageAnswers.set(key,blocks);
      if(u.stages[si].ex.length===3&&[0,1,2].every(index=>blocks.has(index))){
        onStageComplete({unitId:u.id,stage:si,answers:[0,1,2].map(index=>blocks.get(index))});
      }
    }
    if(level&&kind!=='speak')void submitEvidence(submitted);
  };
  if(kind==='mcq'||kind==='judge'){
    const rows=[],check=$('button','btn','Tekshirish');
    check.type='button';check.disabled=true;
    e.items.forEach((it,i)=>{
      const row=$('div','item');row.append($('div','num',i+1));
      const main=$('div','main');main.append($('div','q',esc(it.q)));
      const box=$('div'),feedback=$('div','fb');
      const options=kind==='mcq'?it.opts:["To'g'ri","Noto'g'ri"];
      options.forEach(option=>{
        const button=$('button','opt',esc(option));button.type='button';
        button.setAttribute('aria-pressed','false');
        button.onclick=()=>{
          if(box.dataset.d)return;
          for(const choice of box.querySelectorAll('button.opt')){
            choice.dataset.userChoice='false';
            choice.setAttribute('aria-pressed','false');
            choice.classList.remove('selected');
          }
          button.dataset.userChoice='true';button.setAttribute('aria-pressed','true');
          button.classList.add('selected');
          check.disabled=!rows.every(entry=>entry.box.querySelector('button.opt[data-user-choice="true"]'));
        };
        box.append(button);
      });
      main.append(box,feedback);row.append(main);body.append(row);
      rows.push({box,feedback,it});
    });
    check.onclick=()=>{
      if(check.disabled||check.dataset.d)return;
      check.dataset.d='1';check.disabled=true;
      for(const {box,feedback,it} of rows){
        box.dataset.d='1';
        const selected=box.querySelector('button.opt[data-user-choice="true"]');
        const good=kind==='mcq'?selected.textContent===it.a:
          ((selected.textContent==="To'g'ri")===it.t);
        selected.classList.add(good?'ok':'no');
        if(good)correct++;
        else{
          for(const choice of box.querySelectorAll('button.opt')){
            if(kind==='mcq'?choice.textContent===it.a:
              ((choice.textContent==="To'g'ri")===it.t))choice.classList.add('ok');
          }
          if(kind==='judge'&&it.fix){
            feedback.innerHTML='<b>To\'g\'ri:</b> '+esc(it.fix);
            feedback.className='fb no';
          }
        }
      }
      finish();
    };
    body.append(check);
  }
  else if(kind==='match'){
    const sels=[];
    e.items.forEach((item,index)=>{
      const row=$('div','item'),main=$('div','main'),select=$('select','s'),feedback=$('span','fb');
      // Shadow-root styles load asynchronously. Cap native choices from their first paint.
      select.style.maxWidth='100%';
      select.append(new Option('— tanlang —',''));
      for(const right of e.rights)select.append(new Option(right,right));
      main.append($('span','',esc(item.l)+'  →  '),select,feedback);
      row.append($('div','num',index+1),main);
      body.append(row);
      sels.push([select,item,feedback]);
    });
    const b=$('button','btn','Tekshirish');b.onclick=()=>{if(b.dataset.d||sels.some(([select])=>!select.value))return;b.dataset.d=1;sels.forEach(([s,it,fb])=>{const g=s.value===it.r;if(g)correct++;s.style.borderColor=g?'#2f7d5b':'#c0394b';fb.className='fb '+(g?'ok':'no');fb.innerHTML=g?' ✓':' ✗ <b>'+esc(it.r)+'</b>'});finish()};body.append(b)}
  else if(kind==='bank'){
    const chips=$('div','chips'),blanks=[],words=[];let active=null;
    const check=optionButton('btn','Tekshirish');check.disabled=true;
    function select(blank){
      active=blank;
      for(const item of blanks){item.classList.toggle('act',item===blank);item.setAttribute('aria-pressed',String(item===blank));}
    }
    function labelBlank(blank){
      const value=blank.dataset.v;
      blank.textContent=value||'\u00a0';
      blank.setAttribute('aria-label',blank.dataset.label+(value?' · '+value+' · Qaytarish':' · Bo‘sh'));
    }
    for(const word of e.bank){
      const chip=optionButton('chip',word);
      chip.onclick=()=>{
        const blank=active||blanks.find(item=>!item.dataset.v);
        if(!blank||check.dataset.d||chip.disabled)return;
        blank.dataset.v=word;blank._chip=chip;labelBlank(blank);
        chip.classList.add('used');chip.disabled=true;select(null);
        check.disabled=blanks.some(item=>!item.dataset.v);
        (blanks.find(item=>!item.dataset.v)||check).focus();
      };
      words.push(chip);chips.append(chip);
    }
    body.append(chips);
    const items=e.items.map((it,i)=>{
      const row=$('div','item'),main=$('div','main'),fields=[];
      it.q.split('___').forEach((part,j,parts)=>{
        main.append(document.createTextNode(part));if(j===parts.length-1)return;
        const blank=optionButton('blank','');blank.dataset.label=`Gap ${i+1}, bo‘sh joy ${j+1}`;labelBlank(blank);
        blank.onclick=()=>{
          if(check.dataset.d)return;
          if(blank._chip){blank._chip.disabled=false;blank._chip.classList.remove('used');blank._chip=null;delete blank.dataset.v;labelBlank(blank);check.disabled=true;}
          select(blank);words.find(word=>!word.disabled)?.focus();
        };
        blank.setAttribute('aria-pressed','false');fields.push(blank);blanks.push(blank);main.append(blank);
      });
      const feedback=$('div','fb');feedback.setAttribute('role','status');
      main.append(feedback);row.append($('div','num',i+1),main);body.append(row);
      return {fields,it,feedback};
    });
    check.onclick=()=>{
      if(check.disabled||check.dataset.d)return;
      check.dataset.d='1';check.disabled=true;select(null);
      for(const word of words)word.disabled=true;
      for(const {fields,it,feedback} of items){
        let correctRow=true;
        fields.forEach((blank,k)=>{
          const good=norm(blank.dataset.v,false)===norm(it.a[k],false);
          if(!good)correctRow=false;
          blank.classList.add(good?'ok':'no');blank.disabled=true;
        });
        if(correctRow){correct++;feedback.textContent='To‘g‘ri';feedback.className='fb ok';}
        else{feedback.className='fb no';feedback.textContent='To‘g‘ri javob: '+it.a.join(' / ');}
      }
      finish();if(!retry.hidden)retry.focus();
    };
    body.append(check);
  }
  else if(kind==='order'){
    const items=[];
    const check=optionButton('btn','Tekshirish');check.disabled=true;
    for(const [i,it] of e.items.entries()){
      const row=$('div','item'),main=$('div','main'),pool=$('div','words'),line=$('div','line'),feedback=$('div','fb');
      pool.setAttribute('role','group');pool.setAttribute('aria-label',`Gap ${i+1}, so‘zlar`);
      line.setAttribute('role','group');line.setAttribute('aria-label',`Gap ${i+1}, javob`);
      feedback.setAttribute('role','status');
      for(const word of it.words){
        const chip=optionButton('wchip',word);
        chip.setAttribute('aria-pressed','false');
        chip.onclick=()=>{
          if(check.dataset.d)return;
          const selected=chip.parentNode===pool;
          (selected?line:pool).append(chip);chip.setAttribute('aria-pressed',String(selected));chip.focus();
          check.disabled=items.some(({line,it})=>line.children.length!==it.words.length);
        };
        pool.append(chip);
      }
      main.append(pool,line,feedback);row.append($('div','num',i+1),main);body.append(row);items.push({line,it,feedback});
    }
    check.onclick=()=>{
      if(check.disabled||check.dataset.d)return;
      check.dataset.d='1';check.disabled=true;
      for(const {line,it,feedback} of items){
        const words=[...line.children];
        words.forEach(chip=>{chip.disabled=true;});
        const good=ok(words.map(chip=>chip.textContent).join(' '),it.a,false);
        if(good)correct++;
        feedback.className=good?'fb ok':'fb no';feedback.textContent=good?'To‘g‘ri':'To‘g‘ri javob: '+it.a[0];
      }
      finish();if(!retry.hidden)retry.focus();
    };
    body.append(check);
  }
  else if(kind==='speak'){
    let completed=0;
    const disposeRows=[];
    captureCleanup.set(card, permanent=>{
      disposeRows.forEach(dispose=>dispose(permanent));
      if(permanent)captureCleanup.delete(card);
    });
    const canRec=!!(window.MediaRecorder&&navigator.mediaDevices&&navigator.mediaDevices.getUserMedia);
    e.items.forEach((it,i)=>{
      const row=$('div','item');row.append($('div','num',i+1));
      const main=$('div','main');main.append($('div','prompt',esc(it.q)));
      const feedback=$('div','fb'),player=$('div','aud');
      const record=$('button','btn',canRec?'● Yozish':'Aytdim ✓');
      const remove=$('button','btn ghost aud-delete','🗑 O‘chirish');
      remove.hidden=true;remove.type='button';remove.setAttribute('aria-label','Ovozli xabarni o‘chirish');
      const sample=$('button','btn ghost','Namunani ko‘rish');
      sample.style.display='none';sample.style.marginLeft='8px';
      let recorder=null,stream=null,audioUrl=null,marked=false,starting=false,disposed=false,permissionGeneration=0;
      function stopTracks(){stream?.getTracks().forEach(track=>track.stop());stream=null}
      function clearAudio(){
        for(const audio of player.querySelectorAll('audio')){audio.pause();audio.removeAttribute('src');audio.load()}
        player.replaceChildren();
        if(audioUrl){URL.revokeObjectURL(audioUrl);audioUrl=null}
        remove.hidden=true;
      }
      function mark(){
        if(marked)return;
        marked=true;correct++;completed++;sample.style.display='';
        if(completed===e.items.length)finish();
      }
      function unmark(){
        if(!marked)return;
        marked=false;correct=Math.max(0,correct-1);completed=Math.max(0,completed-1);
        sample.style.display='none';clearScore(u,si,ei);
      }
      disposeRows.push(permanent=>{
        disposed=permanent;permissionGeneration++;
        const active=recorder;recorder=null;
        if(active){
          active.onstop=active.ondataavailable=active.onerror=null;
          if(active.state!=='inactive')try{active.stop()}catch{}
        }
        stopTracks();clearAudio();starting=false;
        if(!permanent&&canRec){record.textContent='● Yozish';record.classList.remove('live');record.disabled=false;remove.disabled=false;}
      });
      sample.onclick=()=>{feedback.className='fb';feedback.innerHTML='<b>Namuna:</b> '+esc(it.a[0]);sample.style.display='none'};
      remove.onclick=()=>{
        if(disposed||starting||recorder?.state==='recording')return;
        clearAudio();unmark();feedback.textContent='';
        record.textContent='● Yozish';record.classList.remove('live');record.disabled=false;
      };
      if(!canRec){
        record.onclick=()=>{record.disabled=true;mark()};
        feedback.className='fb no';
        feedback.textContent='Brauzeringiz ovoz yozishni qo‘llamaydi. Gapni ovoz chiqarib ayting va "Aytdim" ni bosing.';
      }else{
        record.onclick=async()=>{
          if(disposed||starting)return;
          if(recorder?.state==='recording'){
            record.disabled=true;
            try{recorder.stop()}catch{record.disabled=false}
            return;
          }
          const generation=++permissionGeneration;
          starting=true;record.disabled=true;remove.disabled=true;
          try{
            const requested=await navigator.mediaDevices.getUserMedia({audio:true});
            if(disposed||signal?.aborted||generation!==permissionGeneration){requested.getTracks().forEach(t=>t.stop());return}
            stream=requested;
            const chunks=[],active=new MediaRecorder(requested);
            let failed=false;
            recorder=active;
            active.ondataavailable=ev=>{if(ev.data?.size)chunks.push(ev.data)};
            active.onerror=()=>{failed=true};
            active.onstop=()=>{
              if(disposed||signal?.aborted||generation!==permissionGeneration)return;
              stopTracks();recorder=null;
              record.disabled=false;remove.disabled=false;record.classList.remove('live');
              if(failed||!chunks.length){
                feedback.className='fb no';feedback.textContent='Ovoz yozilmadi. Qayta urinib ko‘ring.';
                record.textContent=audioUrl?'● Qayta yozish':'● Yozish';
                return;
              }
              const blob=new Blob(chunks,{type:active.mimeType||'audio/webm'});
              const url=URL.createObjectURL(blob);
              clearAudio();audioUrl=url;
              const playerElement=document.createElement('audio');
              playerElement.controls=true;playerElement.preload='metadata';playerElement.src=url;
              player.append(playerElement);
              remove.hidden=false;
              record.textContent='● Qayta yozish';
              feedback.className='fb';feedback.textContent='';
              mark();
            };
            active.start();
            record.textContent='■ To‘xtatish';record.classList.add('live');record.disabled=false;
          }catch{
            if(disposed||generation!==permissionGeneration)return;
            stopTracks();recorder=null;
            if(!disposed){
              feedback.className='fb no';
              feedback.textContent='Mikrofon ishlamadi. Brauzerda mikrofonga ruxsat bering.';
              record.textContent=audioUrl?'● Qayta yozish':'● Yozish';
            }
          }finally{
            if(!disposed&&generation===permissionGeneration){
              starting=false;
              if(recorder?.state!=='recording')record.disabled=false;
              remove.disabled=false;
            }
          }
        };
      }
      main.append(record,remove,sample,feedback,player);row.append(main);body.append(row);
    });
  }
  else if(kind==='write'){const ta=$('textarea','t');ta.placeholder=e.placeholder;const cnt=$('div','note','0 ta so\'z · kamida '+e.min);ta.oninput=()=>{const n=(ta.value.trim().match(/\S+/g)||[]).length;cnt.textContent=n+' ta so\'z · kamida '+e.min};const b=$('button','btn','Yakunlash →');const mod=$('div','fb');b.onclick=()=>{const n=(ta.value.trim().match(/\S+/g)||[]).length;if(n<e.min){cnt.style.color='#c0394b';return}mod.className='fb';mod.innerHTML='<b>Namuna:</b> '+esc(e.model);correct=1;b.disabled=true;finish();};body.append(ta,cnt,b,mod)}
  else{const items=[];e.items.forEach((it,i)=>{const row=$('div','item');row.append($('div','num',i+1));const m=$('div','main');const isTr=kind==='tr';
    if(isTr||kind==='transform'||kind==='fix'||kind==='typed'){m.append($('div',isTr?'prompt':'',esc(it.q)))}
    const inp=$('input','t');inp.placeholder=isTr?'':'';const fb=$('div','fb');m.append(inp,fb);inp.onkeydown=ev=>{if(ev.key==='Enter'){const n=inp.closest('.exc').querySelector('.btn');n&&n.click()}};items.push([inp,it,fb]);row.append(m);body.append(row)});
    const b=$('button','btn','Tekshirish');b.onclick=()=>{if(b.dataset.d||items.some(([inp])=>!inp.value.trim()))return;b.dataset.d=1;items.forEach(([inp,it,fb])=>{const g=ok(inp.value,it.a,e.strict);inp.readOnly=true;inp.classList.add(g?'ok':'no');if(g)correct++;fb.className='fb '+(g?'ok':'no');fb.innerHTML=g?'✓':'<b>To\'g\'ri emas.</b> '+esc(it.a[0])+' ';if(!g){const o=$('button','opt','Mening javobim ham to\'g\'ri');o.onclick=()=>{o.remove();correct++;fb.className='fb ok';fb.innerHTML='✓ (qabul qilindi)';inp.classList.remove('no');inp.classList.add('ok');finish()};fb.append(o)}});finish()};body.append(b)}
  body.append(retry,proofStatus);
  return card}
function build(){const main=root.getElementById('units');const side=root.getElementById('nav');
  let lastC='';U.forEach((u,ui)=>{if(u.code!==lastC){lastC=u.code;side.append($('div','grp',u.code))}const a=$('a','',`<span>${u.id.split('-')[1]}. ${esc(u.title)}</span><span class="pc" id="pc-${u.id}"></span>`);a.href='#'+u.id;a.onclick=ev=>{ev.preventDefault();show(u.id)};side.append(a);
   const sec=$('section','unit');sec.id='u-'+u.id;
   sec.append($('div','',`<span class="pill">${u.code} · DARS ${u.lessons}</span><h2 class="utitle">${esc(u.title)}</h2>`));
   const tabs=$('div','tabs');tabs.id='tabs-'+u.id;const panels=[];
   u.stages.forEach((s,i)=>{const t=$('button','tab',`<b>${s.n}</b> ${esc(s.name)} <em></em>`);t.onclick=()=>sel(i);tabs.append(t)});const rt=$('button','tab','Natija');rt.id='rt-'+u.id;rt.style.display='none';rt.onclick=()=>sel(4);tabs.append(rt);sec.append(tabs);
   const rule=$('div','rule');const rh=$('header','',`<span class="pill">QOIDA</span><h3>${esc(u.rule.title)}</h3>`);const rb=$('div','body');
   rb.append($('div','',''));const tb=u.rule.table;rb.innerHTML='<table><thead><tr>'+tb[0].map(x=>'<th>'+esc(x)+'</th>').join('')+'</tr></thead><tbody>'+tb.slice(1).map(r=>'<tr>'+r.map(x=>'<td>'+esc(x)+'</td>').join('')+'</tr>').join('')+'</tbody></table>'+(u.img?'<img class="ruleimg" src="'+u.img+'" alt="">':'')+u.rule.points.map(p=>'<p>'+md(p)+'</p>').join('')+'<ul class="ex">'+u.rule.examples.map(x=>'<li><span class="en">'+esc(x[0])+'</span><span class="uz">'+esc(x[1])+'</span></li>').join('')+'</ul>';
   rh.onclick=()=>rb.classList.toggle('off');rule.append(rh,rb);
   u.stages.forEach((s,si)=>{const p=$('div','panel');p.style.display='none';p.append($('div','stagehead',`<span class="pill">${s.n} · ${esc(s.name.toUpperCase())}</span><h3>${esc(u.title)}</h3><p>${esc(s.sub)}</p>`));if(si===0)p.append(rule);s.ex.forEach((e,ei)=>p.append(exCard(u,si,ei,e)));panels.push(p);sec.append(p)});
   const rp=$('div','panel');rp.style.display='none';panels.push(rp);sec.append(rp);
   function sel(i){[...tabs.children].forEach((t,k)=>t.classList.toggle('on',k===i));panels.forEach((p,k)=>p.style.display=k===i?'block':'none');if(i===4)result(u,rp)}
   sec._sel=sel;main.append(sec);refresh(u);sel(0)});
  show(U[0].id)}
function result(u,rp){const ps=u.stages.map((s,i)=>pct(u,i));const worst=ps.indexOf(Math.min(...ps));const need=ps.some((p,i)=>done(u,i)&&p<70)||ps.some((p,i)=>!done(u,i));
  rp.innerHTML=`<div class="res"><h3>${need?'Mashq kerak':'Zo\'r natija!'}</h3><p class="sub">${esc(u.title)}</p><div class="rows">`+u.stages.map((s,i)=>`<div class="row"><div class="nn">${s.n}</div><div>${esc(s.name)}</div><div class="bar"><i style="width:${ps[i]}%;background:${ps[i]>=80?'#2f7d5b':ps[i]>=50?'#d08a2b':'#c0394b'}"></i></div><div class="pp" style="color:${ps[i]>=80?'#2f7d5b':ps[i]>=50?'#d08a2b':'#c0394b'}">${ps[i]}%</div></div>`).join('')+`</div><p class="sub">70% dan past bosqichni qaytadan bajaring. Qoidani qayta o'qing.</p></div>`;
  const b=$('button','btn ghost','Qaytadan');b.onclick=()=>{delete S[u.id];for(const key of stageAnswers.keys())if(key.startsWith(u.id+':'))stageAnswers.delete(key);save();disposeCards();root.getElementById('units').replaceChildren();root.getElementById('nav').replaceChildren();build()};rp.firstChild.append(b)}
function show(id){
  for(const [card,dispose] of captureCleanup){
    if(card.closest('.unit.on')&&card.closest('.unit').id!=='u-'+id)dispose(false);
  }
  root.querySelectorAll('.unit').forEach(s=>s.classList.toggle('on',s.id==='u-'+id));root.querySelectorAll('#nav a').forEach(a=>a.classList.toggle('on',a.getAttribute('href')==='#'+id));window.scrollTo(0,0)}
build();
}
