import {sets} from './practice-material.js';
// One dataset per skill. A passage has five different tasks. Only the lines
// needed to decide the active question are sent to the reading pane.
import {practiceLanguage} from './practice-language.js';
export const phases=practiceLanguage('uz').phases;
const mark=/\[([^\]]+)\]/g;
const bare=s=>s.replace(mark,(_,v)=>v.split('/')[0]);
const focus=(s,phrase)=>s.split(/(?<=[.!?])\s+/).find(line=>line.toLowerCase().split(/[^a-z0-9-]+/).includes(phrase.toLowerCase()))||s;
const abc=i=>'ABCDE'[i];
const split=s=>s.split(',');
const cap=s=>s[0].toUpperCase()+s.slice(1);
export const clean=s=>s.toLowerCase().trim().replace(/[.!?]$/,'').replace(/\s+/g,' ');
export function isCorrect(q,values){
 return values.length===q.right.length&&q.right.every(a=>values.map(clean).includes(clean(a)));
}
export function exercise(type,passage,level,locale='uz'){
 const copy=practiceLanguage(locale),{say}=copy;
 const instruction=copy.instruction(type,level);
 const t=type,n=passage,k=level,row=sets[t][n],first=row[0];
 let seed=3167+2131*t+7309*n+4789*k;
 const mix=list=>{
  const a=[...new Set(list)];
  for(let i=a.length-1;i>0;i--){
   seed=(Math.imul(seed,1664525)+1013904223)>>>0;
   const j=seed%(i+1);[a[i],a[j]]=[a[j],a[i]];
  }
  return a;
 };
 function task(text,prompt,answer,choices,why,proof,extras={}){
  return {text:Array.isArray(text)?text:[text],instruction,prompt,right:[answer].flat(),choices:choices?(extras.fixed?choices:mix(choices)):null,why,proof,...extras};
 }
 const values=Array.from(first.matchAll(mark),m=>m[1].split('/'));
 const lines=bare(first);
 if(t<2){
  const why=copy.reason(t,n);
  const [,yes,ng,,opposite]=row,judges=t?['YES','NO','NOT GIVEN']:['TRUE','FALSE','NOT GIVEN'];
  const unknown=say('Bu fikrni tasdiqlashga ham, rad etishga ham dalil yo‘q.','The text neither confirms nor rules out this claim.','В тексте нет ни подтверждения, ни опровержения этого утверждения.');
  const contradiction=say('Parcha aksini bildiradi','The extract says the opposite','В отрывке сказано обратное')+' — “'+yes+'”';
  const [[a,x],[b,y]]=values;
  const alter=i=>bare(first.split(/(?<=[.!?])\s+/).find(v=>v.includes('['+values[i].join('/')+']')).replace('['+values[i].join('/')+']',values[i][1]));
  if(!k)return task(lines,t?'Which view does the writer express?':'Which statement is supported?',yes,[yes,ng,opposite],why+' '+say('Bu gap asl ma’noni saqlagan.','This statement preserves the original meaning.','Здесь сохранён исходный смысл.'),b);
  if(k===1)return task(focus(lines,a),alter(0),a,null,say('“'+x+'” o‘rniga “'+a+'” yozing.','Replace “'+x+'” with “'+a+'”.','Замените «'+x+'» на «'+a+'».')+' '+why,a,{repair:x});
  if(k===2){
   const missing=n%3!==1;
   return task(lines,missing?ng:opposite,judges[missing?2:1],judges.slice(1),why+' '+(missing?unknown:contradiction),b,{fixed:true});
  }
  if(k===3)return task(lines,'Which TWO options copy a sentence with one detail changed?',[alter(0),alter(1)],[alter(0),alter(1),ng,yes],say('Asl so‘zlar','Original words','Исходные слова')+' — '+x+' → '+a+', '+y+' → '+b+'. '+why,a,{proofs:[a,b]});
  const idx=[1,0,2,2,0,1,0,1,2,0,1,2,1,2,0,2,0,1,1,0][t?19-n:n];
  return task(lines,[yes,opposite,ng][idx],judges[idx],judges,why+' '+[say('Bu gap asl ma’noni saqlagan.','The meaning is unchanged.','Смысл сохранён.'),contradiction,unknown][idx],idx===1?values[n%2][0]:b,{fixed:true});
 }
 if(t===2){
  const [a,b,c]=values.flat(),reason=row[1];
  const questions=['Which option was planned or used at first?','What took its place?','What prompted the change?','Which item plays a separate role in the account?','Which sequence shows the initial plan followed by the actual choice?'];
  const seq=(x,y)=>x+' → '+y;
  const answer=[a,b,reason,c,seq(a,b)][k];
  return task(lines,questions[k],answer,k===2?row.slice(1):k===4?[answer,seq(b,a),seq(c,b),seq(a,c)]:[a,b,c],
   [say('Dastlabki reja','Original plan','Первоначальный план')+' — '+a+'.',
    b+' '+say('avvalgi tanlov o‘rniga kelgan.','replaced the original choice.','заменяет первый вариант.'),
    say('O‘zgarish sababi','Reason for the change','Причина изменения')+' — '+reason+'.',
    say('Boshqa vazifada tilga olingan variant','The option with a different role','Вариант с другой ролью')+' — '+c+'.',
    a+' → '+b+'. '+say('Sabab','Reason','Причина')+' — '+reason+'.'][k],k===2||k===4?b:answer);
 }
 if(t===3){
  const [name,free,paid,own]=row,F=split(free),P=split(paid),O=split(own),list=x=>x.slice(0,-1).join(', ')+' and '+x.at(-1);
  const note=[
   'The fee for '+name+' covers '+list(F)+'. There is an extra charge for '+list(P)+'.',
   'When booking '+name+', budget separately for '+list(P)+'. Your payment already includes '+list(F)+'.',
   'Booking '+name+' gives you '+list(F)+' at no additional cost. Add '+list(P)+' for a separate fee.'
  ][n%3]+' Please bring '+list(O)+' yourself.';
  const targets=[F.slice(0,2),P.slice(1),O,[P[0],P[2]],F][k];
  const pool=[...targets,...(k===0?[P[1],O[0],P[0]]:k===1?[O[1],F[2],F[0]]:k===2?[P[0],F[0],P[2]]:k===3?[F[1],F[2],F[0]]:[O[1],P[1],P[0]])];
  return task(note,['Which TWO are covered by the fee?','Which TWO cost extra?','Which TWO must you supply?','Which TWO are excluded from the basic fee?','Which THREE are included?'][k],targets,pool,
   say(['To‘lovga kiradi','Qo‘shimcha haq olinadi','O‘zingiz olib kelasiz','To‘lovga kirmaydi','To‘lovga kiradi'],
       ['Included','Extra charge','Bring these yourself','Excluded from the fee','Included'],
       ['Входит в стоимость','За доплату','Нужно взять с собой','Не входит в стоимость','Входит в стоимость'])[k]+' — '+targets.join(', ')+'. '+
   say('“Bring”dan keyin o‘zingiz olib keladigan narsalar sanalgan.','“Bring” introduces the items you must supply yourself.','После “bring” перечислено то, что нужно принести с собой.'),targets[0],{proofs:targets});
 }
 if(t===4||t===5||t===6){
  const parts=row.map(x=>x.split('~')),text=parts.map(x=>x[0]),terms=parts.map(x=>x[1]),people=text.map(x=>x.split(' ')[0]);
  const goal=(k<3?k:(k+n)%3);
  const explanation=say('Shu fikrning boshqa ifodasi','The same idea in other words','Та же мысль другими словами')+' — “'+terms[goal]+'”. '+text[goal];
  if(t===4&&k<2)return task(text[goal],'Choose the best heading.',terms[goal],terms,explanation,text[goal]);
  if(t===5&&k===1)return task(text[goal],'Which detail is given?',terms[goal],terms,explanation,text[goal]);
  if(t===6&&k===1)return task(text[1],people[1],terms[1],terms,explanation,text[1]);
  const ids=mix([0,1,2]),clips=ids.map(i=>text[i]),answers=t===6?people:ids.map((_,i)=>abc(i));
  const key=i=>t===6?people[i]:abc(ids.indexOf(i));
  if(k===3){
   const pair=[goal,(goal+1)%3],match=(i,j)=>key(i)+' · '+terms[j];
   const right=pair.map(i=>match(i,i));
   return task(clips,'Which TWO pairs match?',right,[...right,match(pair[0],pair[1]),match(pair[1],goal),match((goal+2)%3,goal)],say('Mos juftliklar','Matching pairs','Верные пары')+' — '+pair.map(i=>key(i)+' — '+text[i]).join(' '),text[goal],{proofs:pair.map(i=>text[i])});
  }
  if(k===4){
   const seq=mix([0,1,2]),order=seq.map(key),form=a=>a.join(' → ');
   return task(clips,'1. '+terms[seq[0]]+'\n2. '+terms[seq[1]]+'\n3. '+terms[seq[2]],form(order),[order,[order[1],order[0],order[2]],[order[2],order[1],order[0]],[order[0],order[2],order[1]]].map(form),say('To‘g‘ri tartib','Correct order','Верный порядок')+' — '+seq.map(i=>key(i)+' — '+terms[i]).join(' • '),text[seq[0]]);
  }
  return task(clips,terms[goal],key(goal),answers,explanation,text[goal],{fixed:t!==6});
 }
 if(t===7){
  const ends=row.slice(3,6),starts=row.slice(6),i=k%3,reverse=k===1;
  const sentence=j=>starts[j]+' '+ends[j]+'.';
  if(k===3)return task(row.slice(0,2),'Choose TWO accurate sentences.',[sentence(0),sentence(1)],[sentence(0),sentence(1),starts[0]+' '+ends[1]+'.',starts[1]+' '+ends[0]+'.'],say('Ikkala bog‘lanishni ham tekshiring.','Check both connections.','Проверьте обе связи.')+' '+row[0]+' '+row[1],row[0]);
  if(k===4){
   const order=mix([0,1,2]),comb=(x,y)=>ends[x]+' / '+ends[y];
   const [x,y,z]=order;
   return task([row[x],row[y]],starts[x]+' …\n'+starts[y]+' …',comb(x,y),[comb(x,y),comb(y,x),comb(z,x),comb(x,z)],say('To‘liq gaplar','Complete sentences','Полные предложения')+' — '+sentence(x)+' '+sentence(y),row[x]);
  }
  return task(row[i],reverse?'… '+ends[i]+'.':starts[i]+' …',reverse?starts[i]:ends[i],reverse?starts:ends ,say('To‘liq gap','Complete sentence','Полное предложение')+' — '+sentence(i)+' '+say('Harakat va uning sababini tekshiring.','Check how the action and its cause fit together.','Сверьте действие и его причину с текстом.'),row[i]);
 }


 if(t===8||t===9||t===14){
  const words=values.flat(),answer=words[k],short=t===14;
  const clue=focus(lines,answer),prompt=short?row[k+1]:focus(row[1],answer).replace(new RegExp('\\b'+answer+'\\b','i'),'_____');
  const options=k<2?[answer,...mix(words.filter(v=>v!==answer)).slice(0,2)]:null;
  return task(clue,prompt,answer,options,
   short?say('So‘ralgan ma’lumot','The detail requested','Нужная деталь')+' — “'+answer+'”. '+clue:
    say('To‘ldirilgan gap','Completed sentence','Предложение с ответом')+' — '+prompt.replace('_____',answer)+' '+say('Parchadagi so‘z','Word from the extract','Слово из отрывка')+' — “'+answer+'”.',answer);
 }
 if(t===10){
  const [topic,...facts]=row,answer=facts[k],source=facts.at(-1);
  const fields=['Instructor','Day','Venue','Bring along','Final product'];
  const picks=k<2?[answer,...[1,3,7,11].map(delta=>sets[t][(n+delta)%20][k+1])]:null;
  return task(source,cap(topic)+'\n'+fields[k]+'  ·  _____',answer,picks,say('Qayddagi ma’lumot','Detail in the note','Деталь заметки')+' — '+fields[k]+' → '+answer+'. '+focus(source,answer),answer,{note:true});
 }
 if(t===11){
  const names=row.slice(0,3),nums=row.slice(3,6),items=row.slice(6);
  const id=[0,1,2,0,1][k],field=[0,1,2,1,2][k];
  const variant=n%3,sentence=i=>[
   'The '+names[i]+' room seats '+nums[i]+' people and has its own ' +items[i]+'.',
   'With space for '+nums[i]+' visitors, '+names[i]+' also offers a ' +items[i]+'.',
   'Choose '+names[i]+' for access to a ' +items[i]+'. Its capacity is '+nums[i]+'.'
  ][variant].replace(/ a ([aeiou])/,' an $1');
  const cols=[names,nums,items],cells=cols.map(col=>col[id]),answer=cells[field];
  cells[field]='_____';
  const more=k>=3?[sentence(2),sentence(id)]:sentence(id);
  return task(more,'',answer,k<2?cols[field]:null,
   say('Xona','Room','Помещение')+' — '+names[id]+'. '+say('Sig‘im','Capacity','Вместимость')+' — '+nums[id]+'. '+say('Jihoz','Facility','Оснащение')+' — '+items[id]+'.',answer,{table:cells,reference:k>=3?cols.map(col=>col[2]):null});
 }
 if(t===12){
  const order=row.slice(0,5).map(bare),word=row[k].match(/\[(.*?)\]/)[1],from=Math.max(0,k-1);
  const excerpt=row.slice(5+from,6+k).join(' ');
  return task(excerpt,'',word,k<2?row.slice(0,5).map(s=>s.match(/\[(.*?)\]/)[1]):null,say('Bosqich','Step','Шаг')+' '+(k+1)+' — “'+order[k]+'”. '+(k?say('Avvalgi amal','Previous step','Предыдущий шаг')+' — “'+order[k-1]+'”.':say('Birinchi fe’l boshlang‘ich amalni bildiradi.','The first verb gives the starting action.','Первый глагол указывает на начальное действие.')),word,{flow:[...(k?[order[k-1]]:[]),row[k].replace(mark,'_____')]});
 }
 if(t===13){
  seed=1037+1951*n;
  const objects=row.slice(1),letters=mix(['A','B','C','D','E']),i=(n+k)%5;
  const where=['in the north-west corner','in the north-east corner','in the centre','in the south-west corner','in the south-east corner'];
  const positions=say(['yuqori chap','yuqori o‘ng','markaz','pastki chap','pastki o‘ng'],
   ['top left','top right','centre','bottom left','bottom right'],['вверху слева','вверху справа','в центре','внизу слева','внизу справа']);
  const sentence=j=>cap(objects[j])+' — '+where[j]+'.';
  const text='This plan shows the '+first+' with north at the top. '+mix([i,(i+2)%5,(i+4)%5]).map(sentence).join(' ');
  const reverse=k===0,answer=reverse?letters[i]:objects[i];
  return task(text,reverse?cap(objects[i])+' → ?':letters[i]+' → _____',answer,reverse?['A','B','C','D','E']:k===1?objects:null,'“'+where[i]+'” — '+positions[i]+'. '+say('Belgi','Label','Метка')+' '+letters[i]+' → '+objects[i]+'.',objects[i],{diagram:letters,hot:reverse?-1:i,fixed:reverse});
 }
 const names=row.slice(0,3),examples=row.slice(3,6).map(split);
 const note=i=>row[i+6];
 const i=(n+k)%3,subject=examples[i][k<3?0:1];
 if(k===3)return task(mix([0,1,2]).map(note),names[i],examples[i],[...examples[i],examples[(i+1)%3][0],examples[(i+2)%3][1]],say('Har ikkisi bir guruhga kiradi.','Both belong to the same group.','Оба примера относятся к одной группе.')+' '+note(i),note(i));
 return task(mix([0,1,2]).map(note),cap(subject),names[i],names,say('Mos guruh','Matching category','Подходящая группа')+' — “'+subject+'” → '+names[i]+'. '+note(i),note(i));
}

