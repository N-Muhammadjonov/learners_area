import {sets} from './practice-material.js';
// One dataset per skill. A passage has five different tasks. Only the lines
// needed to decide the active question are sent to the reading pane.
export const phases=[
 ['Qayta ifoda','Xato detal','Dalil chegarasi','O‘zgargan so‘z','Hukm'],
 ['Muallif fikri','Kalit ibora','Fikr chegarasi','O‘zgargan so‘z','Hukm'],
 ['Dastlabki reja','O‘zgarish','Sabab','Boshqa vazifa','Yakuniy tanlov'],
 ['Narxga kiradi','Alohida to‘lov','O‘zingiz bilan','Istisnolar','Uchta javob'],
 ['Asosiy g‘oya','Keyingi fikr','Teskari qidiruv','Ikki sarlavha','Uch parcha'],
 ['Tayanch ibora','Qayta ifoda','Aniq tafsilot','Ikki dalil','Uch parcha'],
 ['Harakat egasi','Vazifa','Ismni topish','Juftliklar','Uch kishi'],
 ['Gap oxiri','Gap boshi','Sabab','Ikki gap','Mos yakun'],
 ['Tayanch so‘z','Gap tuzilishi','Qayta ifoda','Aniq imlo','Mustaqil javob'],
 ['Mavzu','Bog‘lanish','Qisqa mazmun','Aniq so‘z','Xulosa'],
 ['Kim?','Qachon?','Manzil','Kerakli buyum','Natija'],
 ['Qator','Sig‘im','Jihoz','Taqqoslash','Bo‘sh katak'],
 ['Boshlanish','Keyingi qadam','Oraliq amal','Davomi','Oxirgi qadam'],
 ['Mo‘ljal','Yo‘nalish','Joy nomi','Aniq imlo','Belgi nomi'],
 ['Savol maqsadi','Kalit so‘z','Aniq detal','Bir so‘z','Qisqa javob'],
 ['Birinchi belgi','Ikkinchi belgi','Uchinchi belgi','Umumiy toifa','Aralash guruh']
];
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
export function exercise(type,passage,level){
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
 function task(text,instruction,prompt,answer,choices,why,proof,extras={}){
  return {text:Array.isArray(text)?text:[text],instruction,prompt,right:[answer].flat(),choices:choices?(extras.fixed?choices:mix(choices)):null,why,proof,...extras};
 }
 const values=Array.from(first.matchAll(mark),m=>m[1].split('/'));
 const lines=bare(first);
 if(t<2){
  const [,yes,ng,why,opposite]=row,judges=t?['YES','NO','NOT GIVEN']:['TRUE','FALSE','NOT GIVEN'];
  const [[a,x],[b,y]]=values;
  const alter=i=>bare(first.split(/(?<=[.!?])\s+/).find(v=>v.includes('['+values[i].join('/')+']')).replace('['+values[i].join('/')+']',values[i][1]));
  if(!k)return task(lines,t?'Muallifning bahosini saqlagan gapni tanlang. Fikrga qo‘shilgan yangi shartni tekshiring.':'Mazmunni o‘zgartirmasdan qayta ifodalagan gapni toping. Vaqt va miqdorni solishtiring.',t?'Which view does the writer express?':'Which statement is supported?',yes,[yes,ng,opposite],why+' Qo‘shimcha taxminni matndan isbotlab bo‘lmaydi.',b);
  if(k===1)return task(focus(lines,a),'Xato detalni toping. Uning o‘rniga parchaning o‘zidan bitta so‘z yoki son yozing.',alter(0),a,null,'“'+x+'” o‘rnida “'+a+'” bo‘lishi kerak. '+why,a,{repair:x});
  if(k===2){
   const missing=n%3!==1;
   return task(lines,t?'Qarshi fikr aytilganmi yoki muallif bu masalaga to‘xtalmaganmi?':'Fikrni inkor qiladigan aniq dalil bormi? Ma’lumot yetarli bo‘lmasa NOT GIVEN tanlang.',missing?ng:opposite,judges[missing?2:1],judges.slice(1),missing?why+' Bu qo‘shimcha da’voni tasdiqlashga ham, rad etishga ham dalil yo‘q.':'Parcha aksini bildiradi — “'+yes+'” '+why,b,{fixed:true});
  }
  if(k===3)return task(lines,'Asl gapdagi bittadan so‘z almashtirilgan ikki variantni tanlang. Ma’nosi saqlangan qayta ifodani ajrating.','Which TWO options copy a sentence with one detail changed?',[alter(0),alter(1)],[alter(0),alter(1),ng,yes],'“'+x+'” va “'+y+'” o‘rnida “'+a+'” hamda “'+b+'” keladi. '+why,a,{proofs:[a,b]});
  const idx=[1,0,2,2,0,1,0,1,2,0,1,2,1,2,0,2,0,1,1,0][t?19-n:n];
  return task(lines,'Faqat berilgan parchaga tayaning. Hukmni tanlashdan oldin dalilni ichingizda aytib ko‘ring.',[yes,opposite,ng][idx],judges[idx],judges,why+' '+['Savol shu ma’noni saqlagan.','Parcha aksini aytadi — “'+yes+'”','Bu tafsilot haqida xulosa qilishga asos yo‘q.'][idx],idx===1?values[n%2][0]:b,{fixed:true});
 }
 if(t===2){
  const [a,b,c]=values.flat(),reason=row[1];
  const questions=['Which option was planned or used at first?','What took its place?','What prompted the change?','Which item plays a separate role in the account?','Which sequence shows the initial plan followed by the actual choice?'];
  const hints=['Dastlabki rejani keyingi qarordan ajrating.','O‘zgarishdan keyin tanlangan variantni belgilang.','Vaziyat nega o‘zgarganini aniqlang. Sababni natijadan ajrating.','Uchinchi nom boshqa vazifada kelgan. Dastlabki yoki yakuniy tanlovga kirmaganini toping.','Ikki nom ham to‘g‘ri bo‘lishi kerak. Avval dastlabki, so‘ng amaldagi variant keladi.'];
  const seq=(x,y)=>x+' → '+y;
  const answer=[a,b,reason,c,seq(a,b)][k];
  return task(lines,hints[k],questions[k],answer,k===2?row.slice(1):k===4?[answer,seq(b,a),seq(c,b),seq(a,c)]:[a,b,c],['“'+a+'” — dastlabki reja.','“'+b+'” avvalgi tanlov o‘rniga kelgan.','“'+reason+'” o‘zgarishga sabab bo‘lgan.','“'+c+'” boshqa vazifada tilga olingan.',a+' → '+b+'. O‘zgarish sababi — '+reason+'.'][k],k===2||k===4?b:answer);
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
  return task(note,['Narx ichidagi ikkita xizmatni toping.','Alohida to‘lanadigan ikkita variantni tanlang.','Qatnashuvchi o‘zi olib kelishi kerak bo‘lgan ikki narsani toping.','Variantlardan asosiy to‘lovga kirmaydigan ikkitasini toping.','Uchala tanlovni ham alohida tekshiring.'][k],['Which TWO are covered by the fee?','Which TWO cost extra?','Which TWO must you supply?','Which TWO are excluded from the basic fee?','Which THREE are included?'][k],targets,pool,['To‘lovga kiradi','Qo‘shimcha haq olinadi','O‘zingiz olib kelasiz','To‘lovdan tashqari','To‘lovga kiradi'][k]+' — '+targets.join(', ')+'. “Bring” bilan berilgan ro‘yxat qatnashuvchi zimmasida.',targets[0],{proofs:targets});
 }
 if(t===4||t===5||t===6){
  const parts=row.map(x=>x.split('~')),text=parts.map(x=>x[0]),terms=parts.map(x=>x[1]),people=text.map(x=>x.split(' ')[0]);
  const goal=(k<3?k:(k+n)%3);
  const explanation='“'+terms[goal]+'” iborasi shu mazmunni beradi. '+text[goal];
  if(t===4&&k<2)return task(text[goal],['Butun parchani bitta sarlavha bilan ifodalang.','Parchaning asosiy fikrini eng aniq ifodalagan sarlavhani tanlang.','','Eng mos sarlavhani ajrating. Bitta o‘xshash so‘z yetarli emas.'][k],'Choose the best heading.',terms[goal],terms,explanation,text[goal]);
  if(t===5&&k===1)return task(text[goal],'Asl gap bilan ma’nosi bir xil bo‘lgan izohni belgilang.','Which detail is given?',terms[goal],terms,explanation,text[goal]);
  if(t===6&&k===1)return task(text[1],'Shaxs nima qilganini topib, o‘sha harakatning boshqa ifodasini belgilang.',people[1],terms[1],terms,explanation,text[1]);
  const ids=mix([0,1,2]),clips=ids.map(i=>text[i]),answers=t===6?people:ids.map((_,i)=>abc(i));
  const key=i=>t===6?people[i]:abc(ids.indexOf(i));
  if(k===3){
   const pair=[goal,(goal+1)%3],match=(i,j)=>key(i)+' · '+terms[j];
   const right=pair.map(i=>match(i,i));
   return task(clips,'Ikki to‘g‘ri juftlikni belgilang. Har bir bog‘lanishni parchadan alohida tekshiring.','Which TWO pairs match?',right,[...right,match(pair[0],pair[1]),match(pair[1],goal),match((goal+2)%3,goal)],pair.map(i=>key(i)+' — '+text[i]).join(' '),text[goal],{proofs:pair.map(i=>text[i])});
  }
  if(k===4){
   const seq=mix([0,1,2]),order=seq.map(key),form=a=>a.join(' → ');
   return task(clips,'Uchta ibora uchun mos '+(t===6?'ismlarni':'harflarni')+' berilgan tartibda toping.','1. '+terms[seq[0]]+'\n2. '+terms[seq[1]]+'\n3. '+terms[seq[2]],form(order),[order,[order[1],order[0],order[2]],[order[2],order[1],order[0]],[order[0],order[2],order[1]]].map(form),seq.map(i=>key(i)+' — '+terms[i]).join(' • '),text[seq[0]]);
  }
  return task(clips,t===4?'Sarlavha qaysi parchani umumlashtiradi?':t===5?'Tafsilot qaysi parchada aytilganini aniqlang. Ma’nodosh so‘zlarga qarang.':'Harakatni bajargan kishini belgilang.',terms[goal],key(goal),answers,explanation,text[goal],{fixed:t!==6});
 }
 if(t===7){
  const ends=row.slice(3,6),starts=row.slice(6),i=k%3,reverse=k===1;
  const sentence=j=>starts[j]+' '+ends[j]+'.';
  if(k===3)return task(row.slice(0,2),'Faqat ikkita gap mazmunan mos keladi. Boshlanishi bilan sababini birga tekshiring.','Choose TWO accurate sentences.',[sentence(0),sentence(1)],[sentence(0),sentence(1),starts[0]+' '+ends[1]+'.',starts[1]+' '+ends[0]+'.'],row[0]+' '+row[1],row[0]);
  if(k===4){
   const order=mix([0,1,2]),comb=(x,y)=>ends[x]+' / '+ends[y];
   const [x,y,z]=order;
   return task([row[x],row[y]],'Ikkita gapning oxirini berilgan tartibda belgilang.',starts[x]+' …\n'+starts[y]+' …',comb(x,y),[comb(x,y),comb(y,x),comb(z,x),comb(x,z)],sentence(x)+' '+sentence(y),row[x]);
  }
  return task(row[i],reverse?'Berilgan yakunga mos gap boshini toping.':'Gapni yakunlang. Har bir variantni bosh qism bilan qo‘shib o‘qing.',reverse?'… '+ends[i]+'.':starts[i]+' …',reverse?starts[i]:ends[i],reverse?starts:ends,'To‘liq gap — '+sentence(i)+' Parchadagi harakat va uning sababini yonma-yon tekshiring.',row[i]);
 }


 if(t===8||t===9||t===14){
  const words=values.flat(),answer=words[k],short=t===14;
  const clue=focus(lines,answer),prompt=short?row[k+1]:focus(row[1],answer).replace(new RegExp('\\b'+answer+'\\b','i'),'_____');
  const tip=short?'Savol nima so‘rayotganini aniqlang.':t===8?'Bo‘shliq atrofidagi so‘zlarni parchadagi ifoda bilan solishtiring.':'Qisqa xulosada asl fikr boshqa so‘zlar bilan qanday berilganini toping.';
  const options=k<2?[answer,...mix(words.filter(v=>v!==answer)).slice(0,2)]:null;
  return task(clue,tip+(options?' Mos variantni belgilang.':' Bir so‘z yoki sonni aynan ko‘chiring.'),prompt,answer,options,short?'Savoldagi “'+prompt.split(' ').slice(0,2).join(' ')+'” so‘rog‘iga qisqa javob — '+answer+'. '+clue:'Javobni gapga qo‘yib o‘qing. '+prompt.replace('_____',answer)+ ' Parchada aynan “'+answer+'” ishlatilgan.',answer);
 }
 if(t===10){
  const [topic,...facts]=row,answer=facts[k],source=facts.at(-1);
  const fields=['Instructor','Day','Venue','Bring along','Final product'];
  const picks=k<2?[answer,...[1,3,7,11].map(delta=>sets[t][(n+delta)%20][k+1])]:null;
  return task(source,['Mashg‘ulotni olib boradigan odamni toping.','E’londagi hafta kunini toping.','Mashg‘ulot o‘tkaziladigan joyni ko‘chiring.','O‘zingiz bilan olib boriladigan buyum nomini yozing.','Dars oxirida nima tayyor bo‘lishini aniqlang.'][k],cap(topic)+'\n'+fields[k]+'  ·  _____',answer,picks,fields[k]+' → '+answer+'. '+focus(source,answer),answer,{note:true});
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
  return task(more,'Ustun sarlavhasini o‘qing. Shu qatorga tegishli '+['joy nomini','odamlar sonini','jihozni'][field]+(k<2?' tanlang.':' yozing.'),'',answer,k<2?cols[field]:null,'“'+names[id]+'” qatorining sig‘imi '+nums[id]+', jihozi esa '+items[id]+'.',answer,{table:cells,reference:k>=3?cols.map(col=>col[2]):null});
 }
 if(t===12){
  const order=row.slice(0,5).map(bare),word=row[k].match(/\[(.*?)\]/)[1],from=Math.max(0,k-1);
  const excerpt=row.slice(5+from,6+k).join(' ');
  const labels=['Boshlang‘ich amal uchun kerakli so‘zni toping.','Ikkinchi qadamda nima ishlatilishi yoki bajarilishini aniqlang.','Birinchi berilgan amaldan keyingi qadamni to‘ldiring.','Oldingi natija keyingi amal bilan qanday bog‘langanini kuzating.','Yakuniy qadam uchun aynan bir so‘zni ko‘chiring.'];
  return task(excerpt,labels[k],'',word,k<2?row.slice(0,5).map(s=>s.match(/\[(.*?)\]/)[1]):null,'Jarayonning '+(k+1)+'-qadami — “'+order[k]+'”. '+(k?'Undan oldingi amal — “'+order[k-1]+'”.':'Birinchi fe’l boshlang‘ich harakatni bildiradi.'),word,{flow:[...(k?[order[k-1]]:[]),row[k].replace(mark,'_____')]});
 }
 if(t===13){
  seed=1037+1951*n;
  const objects=row.slice(1),letters=mix(['A','B','C','D','E']),i=(n+k)%5;
  const where=['in the north-west corner','in the north-east corner','in the centre','in the south-west corner','in the south-east corner'];
  const positions=['yuqori chap','yuqori o‘ng','markaz','pastki chap','pastki o‘ng'];
  const sentence=j=>cap(objects[j])+' — '+where[j]+'.';
  const text='This plan shows the '+first+' with north at the top. '+mix([i,(i+2)%5,(i+4)%5]).map(sentence).join(' ');
  const reverse=k===0,answer=reverse?letters[i]:objects[i];
  return task(text,reverse?'Obyekt joylashgan nuqtaning harfini tanlang. Tepada shimol, chap tomonda g‘arb.':'Chizmada ajratilgan harfni toping. Tavsifdagi yo‘nalish orqali shu joy nomini '+(k===1?'tanlang.':'yozing.'),reverse?cap(objects[i])+' → ?':letters[i]+' → _____',answer,reverse?['A','B','C','D','E']:k===1?objects:null,'“'+where[i]+'” — '+positions[i]+'. Shu joydagi '+letters[i]+' belgisi “'+objects[i]+'”ga mos.',objects[i],{diagram:letters,hot:reverse?-1:i,fixed:reverse});
 }
 const names=row.slice(0,3),examples=row.slice(3,6).map(split);
 const note=i=>row[i+6];
 const i=(n+k)%3,subject=examples[i][k<3?0:1];
 if(k===3)return task(mix([0,1,2]).map(note),'Berilgan toifaga tegishli ikkala misolni toping. Boshqa guruhlardan bittadan chalg‘ituvchi berilgan.',names[i],examples[i],[...examples[i],examples[(i+1)%3][0],examples[(i+2)%3][1]],note(i),note(i));
 return task(mix([0,1,2]).map(note),'Ushbu band qaysi guruhga kiradi? Matndagi ma’nodosh iborani variantlar bilan solishtiring.',cap(subject),names[i],names,'“'+subject+'” → '+names[i]+'. '+note(i),note(i));
}

