import {el,listen} from '../js/dom.js';
import {prefersReducedMotion} from './riwi/motion.js';

// Short Uzbek translations and excerpts. Each author appears once per cycle.
export const quotes = [
 ['Eng avvalo, qat’iyatli bo‘lishimiz va o‘zimizga ishonishimiz kerak.', 'Mariya Kyuri'],
 ['Eng muhimi, savol berishdan to‘xtamang.', 'Albert Eynshteyn'],
 ['Boshqalardan uzoqroqni ko‘rgan bo‘lsam, bu ulug‘larning yelkasida turganim tufayli.', 'Isaak Nyuton'],
 ['Bir soatini ham behuda sarflashga rozi odam hayotning qadrini hali anglamagan.', 'Charlz Darvin'],
 ['Kashfiyotda omad faqat unga tayyor bo‘lganlarga kulib boqadi.', 'Lui Paster'],
 ['Ilmda bir kishining asosli fikri ming kishining obro‘sidan ustun.', 'Galileo Galiley'],
 ['Tabiat qonunlariga mos kelsa, eng hayratlanarli narsa ham haqiqat bo‘lishi mumkin.', 'Maykl Faradey'],
 ['Avvalo, o‘zingizni aldamang. Axir odam eng oson alday oladigan kishi — o‘zi.', 'Richard Feynman'],
 ['Ilm-fan, avvalo, fikrlash tarzidir.', 'Karl Sagan'],
 ['Boshingizni ko‘tarib, yulduzlarga qarang. Ko‘rganlaringizni anglashga harakat qiling.', 'Stiven Hoking'],
 ['Men savol berardim. Chunki nima uchun shunday bo‘lishini bilishni istardim.', 'Ketrin Jonson'],
 ['Har kuni dunyoni oz bo‘lsa ham o‘zgartirasiz. Qanday o‘zgartirish o‘zingizga bog‘liq.', 'Jeyn Gudoll'],
 ['Ixtirochi uchun o‘z g‘oyasining ro‘yobga chiqishini ko‘rishdan ortiq zavq yo‘q.', 'Nikola Tesla'],
 ['Ilm-fanni kundalik hayotdan ajratib bo‘lmaydi.', 'Rozalind Franklin'],
 ['Tasavvur — kashfiyot qilishga yo‘l ochadigan eng muhim qobiliyat.', 'Ada Lavleys'],
 ['Yaxshi hayotga mehr ilhom beradi, bilim esa yo‘l ko‘rsatadi.', 'Bertran Rassell'],
 ['Unumli o‘tgan kun kishiga oromli uyqu baxsh etadi.', 'Leonardo da Vinchi'],
 ['Biror ishni qilishni o‘sha ishni bajarib o‘rganamiz.', 'Arastu'],
 ['O‘z hayotingni sarhisob qilmay yashashning nima qadri bor?', 'Suqrot'],
 ['Har qanday ishning eng muhim qismi — uning boshlanishi.', 'Aflotun'],
 ['Nimani bilishingni ham, nimani bilmasligingni ham anglash — chin bilimdir.', 'Konfutsiy'],
 ['Ming chaqirimlik yo‘l ham bir qadamdan boshlanadi.', 'Lao Szi'],
 ['Avval kim bo‘lishni istashingni aniqlab ol. So‘ng shunga yarasha harakat qil.', 'Epiktet'],
 ['Jur’at etmaganimiz uchun ham ish bizga qiyin tuyuladi.', 'Seneka'],
 ['Yaxshi inson qanday bo‘lishi kerakligi haqida bahslashaverma. O‘zing shunday bo‘l.', 'Mark Avreliy'],
 ['Oz-oz o‘rganib dono bo‘lur, qatra-qatra yig‘ilib daryo bo‘lur.', 'Alisher Navoiy'],
 ['Ishni boshlagan odam uning yarmini bajarib bo‘lgan.', 'Horatsiy'],
 ['Omad jasurlarga kulib boqadi.', 'Vergiliy'],
 ['Tomchilab tushgan suv toshni ham o‘yadi.', 'Ovidiy'],
 ['Bilim tufayli go‘yo ko‘kka yo‘l topiladi.', 'Yusuf Xos Hojib'],
 ['Shubhalarimiz bizni urinishdan qo‘rqitib, erishishimiz mumkin bo‘lgan yutuqlardan ayiradi.', 'Uilyam Shekspir'],
 ['Bilishning o‘zi yetmaydi, uni amalda qo‘llash kerak. Istashning o‘zi yetmaydi, harakat qilish kerak.', 'Iogann Volfgang Gyote'],
 ['Siz ezgulik va bilimga intilish uchun yaralgansiz.', 'Dante Aligyeri'],
 ['Kelajakni yaratishda orzuga teng keladigani yo‘q.', 'Viktor Gyugo'],
 ['Hamma insoniyatni o‘zgartirish haqida o‘ylaydi, lekin hech kim o‘zini o‘zgartirishni o‘ylamaydi.', 'Lev Tolstoy'],
 ['Insonning yuzi ham, kiyimi ham, qalbi ham, fikrlari ham go‘zal bo‘lishi kerak.', 'Anton Chexov'],
 ['Ilm inson uchun g‘oyat oliy va muqaddas bir fazilatdir.', 'Abdulla Avloniy'],
 ['O‘zingga ishon. Bu so‘zlar har bir yurakda aks sado beradi.', 'Ralf Uoldo Emerson'],
 ['Orzulari sari ishonch bilan qadam tashlagan odam o‘zi kutmagan yutuqlarga erishadi.', 'Genri Devid Toro'],
 ['Birgina ko‘ngilni sinishdan asray olsam, umrim behuda o‘tmagan bo‘ladi.', 'Emili Dikinson'],
 ['Yolg‘iz qo‘limizdan oz ish keladi. Birga esa juda ko‘p ishga qodirmiz.', 'Helen Keller'],
 ['Jasorat — qo‘rquvni yenga bilish, uni o‘z irodangga bo‘ysundirish.', 'Mark Tven'],
 ['Hammamiz loyga botganmiz, ammo ba’zilarimiz yulduzlarga qarayapmiz.', 'Oskar Uayld'],
 ['Umid bilan yo‘l yurish manzilga yetishdan ham afzal.', 'Robert Luis Stivenson'],
 ['Bir-birimizning og‘irimizni yengil qilmasak, nima uchun yashaymiz?', 'Jorj Eliot'],
 ['Bo‘ronlardan qo‘rqmayman, chunki kemamni boshqarishni o‘rganyapman.', 'Luiza Mey Olkott'],
 ['Quyosh botganiga ko‘z yosh to‘ksang, yulduzlarni ham ko‘rmay qolasan.', 'Robindranat Tagor'],
 ['Mehnat — mehrning ko‘zga ko‘rinadigan shakli.', 'Jubron Xalil Jubron'],
 ['Har kimki vafo qilsa, vafo topqusidur.', 'Zahiriddin Muhammad Bobur'],
 ['Odamlar bir tananing a’zolaridir, chunki ular bir gavhardan yaralgan.', 'Sa’diy Sheroziy'],
 ['Boy berilgan vaqt hech qachon qaytmaydi.', 'Benjamin Franklin'],
 ['Yodda tuting, muvaffaqiyatga erishish yo‘lidagi o‘z qat’iyatingiz hamma narsadan muhim.', 'Avraam Linkoln'],
 ['Harakat bor joyda xato va kamchiliklar ham bo‘ladi.', 'Teodor Ruzvelt'],
 ['Kurash bo‘lmasa, taraqqiyot ham bo‘lmaydi.', 'Frederik Duglas'],
 ['Dunyoni o‘zgartirish uchun qo‘limizdagi eng kuchli qurol — ta’lim.', 'Nelson Mandela'],
 ['Ucha olmasang, yugur. Yugura olmasang, yur. Yura olmasang, emakla. Nima bo‘lsa ham, olg‘a intil.', 'Martin Lyuter King'],
 ['Kuchning manbai — bukilmas iroda.', 'Mahatma Gandi'],
 ['Aynan «qo‘limdan kelmaydi» deb o‘ylagan ishingizni qiling.', 'Eleanor Ruzvelt'],
 ['Bir bola, bir o‘qituvchi, bir kitob va bir qalam dunyoni o‘zgartira oladi.', 'Malala Yusufzoy'],
 ['Buyuk ish qilishning yagona yo‘li — qilayotgan ishingizni sevish.', 'Stiv Jobs'],
];


const DAY=86_400_000, TASHKENT=5*3_600_000;
const sessionSeen=new Map();
// All these strides are coprime to 60, so every author appears before a repeat.
const strides=[1,7,11,13,17,19,23,29,31,37,41,43,47,49,53,59];
function seedFor(id){
 let value=0;
 for(const c of String(id))value=(Math.imul(value,31)+c.charCodeAt(0))>>>0;
 return value;
}
export function quoteFor(id,now=Date.now()){
 const seed=seedFor(id),day=Math.floor((now+TASHKENT)/DAY);
 const stride=strides[(seed>>>8)%strides.length];
 const index=(seed+day*stride)%quotes.length;
 return {entry:quotes[index],day,next:(day+1)*DAY-TASHKENT};
}

// Keep the entire text in flow while revealing the prefix. A word and its
// punctuation stay on the same line from the first keystroke to the last.
function typeLine(tag,text){
 const written=el('span',{class:'daily-written'},text);
 const remaining=el('span',{class:'daily-remaining'});
 const node=el(tag,{},written,remaining);
 const chars=text.match(/[oOgG][‘’ʻʼ]|./gu)??[];
 function show(n){
  written.textContent=chars.slice(0,n).join('');
  remaining.textContent=chars.slice(n).join('');
 }
 return {node,show,length:chars.length};
}
export function quoteCard([quote,author]){
 const words=typeLine('blockquote',quote),name=typeLine('figcaption',author);
 const card=el('figure',{class:'la-daily-quote',lang:'uz','data-daily-quote':''},
  el('span',{class:'daily-mark','aria-hidden':'true'},'“'),words.node,name.node);
 function reveal(n){
  words.show(n);name.show(Math.max(0,n-words.length));
  card.dataset.reveal=n<words.length?'words':n<words.length+name.length?'author':'done';
 }
 return {card,reveal,length:words.length+name.length};
}

export function mountQuote(ctx,host){
 const id=ctx.session.user.id,signal=ctx.signal;
 const key='la:daily-inspiration:'+seedFor(id).toString(36);
 let element,day,alarm,ticker,paused=false,started=false;
 function seen(today){
  try{return window.localStorage.getItem(key)===String(today)||sessionSeen.get(key)===today;}
  catch{return sessionSeen.get(key)===today;}
 }
 function remember(){
  sessionSeen.set(key,day);
  try{window.localStorage.setItem(key,String(day));}catch{/* Storage blocked. Keep this tab's marker. */}
 }
 function finish(){
  window.clearTimeout(ticker);
  if(element)element.reveal(element.length);
 }
 function play(n=0){
  if(paused||signal.aborted)return;
  // The opening video and reward dialog can take longer than the quote.
  if(!element.card.isConnected||document.hidden||element.card.closest('[inert],[hidden],[data-riwi-entry-pending]')||
     document.querySelector('[data-riwi-scene="welcome"],dialog[open]')){
   ticker=window.setTimeout(()=>play(n),160);
   return;
  }
  if(!started){
   if(seen(day)){finish();return;}
   started=true;remember();
  }
  if(prefersReducedMotion()||!window.matchMedia){finish();return;}
  element.reveal(++n);
  if(n<element.length)ticker=window.setTimeout(()=>play(n),32);
 }
 function refresh(){
  if(paused||signal.aborted)return;
  const now=Date.now(),current=quoteFor(id,now);
  window.clearTimeout(alarm);
  alarm=window.setTimeout(refresh,current.next-now+10);
  if(day===current.day&&started)return;
  window.clearTimeout(ticker);
  if(day!==current.day){
   day=current.day;
   const next=quoteCard(current.entry);
   if(element)element.card.replaceWith(next.card);else host.append(next.card);
   element=next;started=false;
  }
  if(seen(day)){started=true;finish();return;}
  if(!prefersReducedMotion()&&window.matchMedia)element.reveal(0);
  ticker=window.setTimeout(()=>play(),80);
 }
 function stop(){
  paused=true;window.clearTimeout(alarm);finish();
 }
 ctx.onPause?.(stop);
 ctx.onResume?.(()=>{paused=false;refresh();});
 signal.addEventListener('abort',stop,{once:true});
 listen(document,'visibilitychange',()=>{if(!document.hidden)refresh();},signal);
 refresh();
}
