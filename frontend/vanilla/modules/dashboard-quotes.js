import {el,listen} from '../js/dom.js';
import {prefersReducedMotion} from './riwi/motion.js';

// Short excerpts and free translations on learning, reading and discovery.
// Each row is one author and thought. The cycle picks a row before localizing it.
const inspiration=[
 {
  uz:["Tafsilotlarga o‘tishdan oldin asosiy tamoyillarni yaxshilab tushunib oling.", "Ilon Mask"],
  en:["Make sure you understand the fundamental principles before you get into the details.", "Elon Musk"],
  ru:["Прежде чем углубляться в детали, хорошо разберитесь в основных принципах.", "Илон Маск"],
 },
 {
  uz:["Qiziqishim va ichki sezgim ortidan borib o‘rganganlarim keyinchalik bebaho bo‘lib chiqdi.", "Stiv Jobs"],
  en:["Much of what I stumbled into by following my curiosity and intuition turned out to be priceless later on.", "Steve Jobs"],
  ru:["Многое из того, что я узнал, следуя любопытству и интуиции, позже оказалось бесценным.", "Стив Джобс"],
 },
 {
  uz:["Eng muhimi, savol berishdan to‘xtamang.", "Albert Eynshteyn"],
  en:["The important thing is not to stop questioning.", "Albert Einstein"],
  ru:["Главное — не переставать задавать вопросы.", "Альберт Эйнштейн"],
 },
 {
  uz:["Men ilm-fanda ulkan go‘zallikni ko‘radigan insonlardanman.", "Mariya Kyuri"],
  en:["I am among those who think that science has great beauty.", "Marie Curie"],
  ru:["Я из тех, кто видит в науке огромную красоту.", "Мария Кюри"],
 },
 {
  uz:["Biror narsaning nomini bilish bilan o‘zini tushunish orasidagi farqni juda erta angladim.", "Richard Feynman"],
  en:["I learned very early the difference between knowing the name of something and knowing something.", "Richard Feynman"],
  ru:["Я рано понял разницу между знанием названия вещи и пониманием самой вещи.", "Ричард Фейнман"],
 },
 {
  uz:["Ilm-fan, eng avvalo, fikrlash usulidir.", "Karl Sagan"],
  en:["Science is a way of thinking much more than it is a body of knowledge.", "Carl Sagan"],
  ru:["Наука — это прежде всего способ мышления.", "Карл Саган"],
 },
 {
  uz:["Ko‘rganlaringizni anglashga intiling. Koinot nega mavjudligi haqida o‘ylab ko‘ring.", "Stiven Hoking"],
  en:["Try to make sense of what you see, and wonder about what makes the universe exist.", "Stephen Hawking"],
  ru:["Старайтесь понять то, что видите, и задавайтесь вопросом, почему существует Вселенная.", "Стивен Хокинг"],
 },
 {
  uz:["Qancha ko‘p o‘qisam, izlanishga ishtiyoqim shuncha ortadi.", "Ada Lavleys"],
  en:["The more I study, the more insatiable do I feel my genius for it to be.", "Ada Lovelace"],
  ru:["Чем больше я учусь, тем сильнее моя жажда знаний.", "Ада Лавлейс"],
 },
 {
  uz:["Uzoqroqni ko‘ra olgan bo‘lsam, bu mendan oldin o‘tgan buyuklar yelkasida turganim tufayli.", "Isaak Nyuton"],
  en:["If I have seen further, it is by standing on the shoulders of giants.", "Isaac Newton"],
  ru:["Если я видел дальше других, то потому, что стоял на плечах гигантов.", "Исаак Ньютон"],
 },
 {
  uz:["Kuzatish chog‘ida omad faqat tayyor aqlga kulib boqadi.", "Lui Paster"],
  en:["In the fields of observation, chance favours only the prepared mind.", "Louis Pasteur"],
  ru:["В наблюдениях случай благоприятствует лишь подготовленному уму.", "Луи Пастер"],
 },
 {
  uz:["Boshqalar payqamaydigan narsalarni ilg‘ab, sinchiklab kuzatish mening kuchli tomonim edi.", "Charlz Darvin"],
  en:["I was good at noticing things that easily escape attention and observing them carefully.", "Charles Darwin"],
  ru:["Я умел замечать то, что легко ускользает от внимания, и тщательно это исследовать.", "Чарльз Дарвин"],
 },
 {
  uz:["Ilm-fanni kundalik hayotdan ajratib bo‘lmaydi, ajratish ham kerak emas.", "Rozalind Franklin"],
  en:["Science and everyday life cannot and should not be separated.", "Rosalind Franklin"],
  ru:["Науку нельзя и не следует отделять от повседневной жизни.", "Розалинд Франклин"],
 },
 {
  uz:["Dalilga yosh boladek ochiq qarang. Avvalgi qarashlaringizdan voz kechishga tayyor bo‘ling.", "Tomas Haksli"],
  en:["Sit down before fact as a little child. Be prepared to give up every preconceived notion.", "Thomas Huxley"],
  ru:["Смотрите на факты с открытостью ребёнка. Будьте готовы отказаться от предвзятых представлений.", "Томас Гексли"],
 },
 {
  uz:["Eng muhim ishim, hatto kompilyator yaratishdan ham muhimrog‘i, yoshlarga ta’lim berish bo‘ldi.", "Greys Hopper"],
  en:["My most important achievement, even more than building the compiler, is training young people.", "Grace Hopper"],
  ru:["Моё самое важное достижение, даже более важное, чем создание компилятора, — обучение молодёжи.", "Грейс Хоппер"],
 },
 {
  uz:["Kitob do‘stlarim bilan dildan suhbatlashishimga hech qanday jismoniy to‘siq xalal berolmaydi.", "Helen Keller"],
  en:["No barrier of the senses shuts me out from the sweet, gracious discourse of my book-friends.", "Helen Keller"],
  ru:["Никакие преграды чувств не мешают мне наслаждаться беседой с моими друзьями — книгами.", "Хелен Келлер"],
 },
 {
  uz:["Koinot kitobini o‘qish uchun avval uning tilini — matematikani o‘rganish kerak.", "Galileo Galiley"],
  en:["To read the book of the universe, we must first learn its language, mathematics.", "Galileo Galilei"],
  ru:["Чтобы прочесть книгу Вселенной, сначала нужно выучить её язык — математику.", "Галилео Галилей"],
 },
 {
  uz:["Biror ishni bajarishni o‘sha ishni qilib o‘rganamiz.", "Arastu"],
  en:["For the things we have to learn before we can do them, we learn by doing them.", "Aristotle"],
  ru:["Тому, что нужно уметь делать, мы учимся, делая это.", "Аристотель"],
 },
 {
  uz:["Fikr yuritmay o‘qish — behuda mehnat. Bilim olmay fikr yuritish esa xatarli.", "Konfutsiy"],
  en:["Learning without thought is labour lost. Thought without learning is perilous.", "Confucius"],
  ru:["Учиться без размышления — напрасный труд. Размышлять без учения опасно.", "Конфуций"],
 },
 {
  uz:["Boshqalarga o‘rgatib, o‘zimiz ham o‘rganamiz.", "Seneka"],
  en:["While we teach, we learn.", "Seneca"],
  ru:["Обучая других, мы учимся сами.", "Сенека"],
 },
 {
  uz:["Biror narsani allaqachon bilaman deb o‘ylasangiz, uni o‘rganishga kirisha olmaysiz.", "Epiktet"],
  en:["It is impossible to begin to learn what you think you already know.", "Epictetus"],
  ru:["Невозможно начать изучать то, что, по твоему мнению, ты уже знаешь.", "Эпиктет"],
 },
 {
  uz:["Aqlga bilimni shunchaki joylashdan ko‘ra, unda izlanish ishtiyoqini uyg‘otish muhim.", "Plutarx"],
  en:["The mind needs kindling like wood to inspire a desire for discovery.", "Plutarch"],
  ru:["В уме, как в огне, нужно разжечь стремление к самостоятельному поиску.", "Плутарх"],
 },
 {
  uz:["Mutolaa bilimni boyitadi, suhbat hozirjavoblikni, yozish esa aniqlikni o‘rgatadi.", "Frensis Bekon"],
  en:["Reading maketh a full man, conference a ready man, and writing an exact man.", "Francis Bacon"],
  ru:["Чтение обогащает человека, беседа учит находчивости, а письмо — точности.", "Фрэнсис Бэкон"],
 },
 {
  uz:["Siz ezgulik va bilimga intilish uchun yaralgansiz.", "Dante Aligyeri"],
  en:["You were made to pursue virtue and knowledge.", "Dante Alighieri"],
  ru:["Вы созданы для того, чтобы стремиться к добродетели и знанию.", "Данте Алигьери"],
 },
 {
  uz:["Mutolaa bilim uchun material beradi. O‘qiganimizni tafakkur orqali o‘zlashtiramiz.", "Jon Lokk"],
  en:["Reading furnishes the mind only with materials of knowledge. It is thinking that makes what we read ours.", "John Locke"],
  ru:["Чтение даёт уму материал для знания. Размышляя, мы делаем прочитанное своим.", "Джон Локк"],
 },
 {
  uz:["Masalaning faqat o‘ziga ma’qul tomonini bilgan kishi o‘sha tomonni ham yaxshi bilmaydi.", "Jon Styuart Mill"],
  en:["He who knows only his own side of the case knows little even of that.", "John Stuart Mill"],
  ru:["Кто знает только свою сторону вопроса, тот и её знает плохо.", "Джон Стюарт Милль"],
 },
 {
  uz:["Yaxshi kitoblarni o‘qish o‘tgan asrlarning eng yetuk insonlari bilan suhbatlashishga o‘xshaydi.", "Rene Dekart"],
  en:["Reading good books is like a conversation with the finest minds of past centuries.", "René Descartes"],
  ru:["Чтение хороших книг подобно беседе с лучшими умами прошлых веков.", "Рене Декарт"],
 },
 {
  uz:["Ishtiyoqsiz o‘qish xotirani zaiflashtiradi. O‘rgangan narsang yodingda qolmaydi.", "Leonardo da Vinchi"],
  en:["Study without desire spoils the memory, and it retains nothing that it takes in.", "Leonardo da Vinci"],
  ru:["Учение без интереса ослабляет память, и она не удерживает прочитанного.", "Леонардо да Винчи"],
 },
 {
  uz:["Adabiyot bilan shug‘ullanish yoshlikda aqlni charxlaydi, keksalikda quvonch baxsh etadi.", "Sitseron"],
  en:["The study of literature sharpens youth and delights old age.", "Cicero"],
  ru:["Изучение литературы оттачивает ум в юности и радует в старости.", "Цицерон"],
 },
 {
  uz:["Oz-oz o‘rganib dono bo‘lur, qatra-qatra yig‘ilib daryo bo‘lur.", "Alisher Navoiy"],
  en:["Little by little we learn and grow wise. Drop by drop a river forms.", "Alisher Navoi"],
  ru:["По крупицам учишься и становишься мудрее. Капля за каплей собирается река.", "Алишер Навои"],
 },
 {
  uz:["Ilm inson uchun g‘oyat oliy, muqaddas bir fazilatdir.", "Abdulla Avloniy"],
  en:["Learning is one of the highest and most sacred human virtues.", "Abdulla Avloni"],
  ru:["Стремление к знаниям — одно из высших, священных достоинств человека.", "Абдулла Авлони"],
 },
 {
  uz:["Bilimni buyuk bil, uquvni ulug‘.", "Yusuf Xos Hojib"],
  en:["Hold knowledge in high regard and honour understanding.", "Yusuf Balasaguni"],
  ru:["Высоко цени знание и почитай разум.", "Юсуф Баласагуни"],
 },
 {
  uz:["Bor pulingni bilimga sarfla. O‘rganganingni sendan hech kim tortib ololmaydi.", "Benjamin Franklin"],
  en:["Empty your purse into your head, and no man can take it from you.", "Benjamin Franklin"],
  ru:["Вложи деньги в знания, и никто не сможет их у тебя отнять.", "Бенджамин Франклин"],
 },
 {
  uz:["Kitobni yozishda qancha e’tibor va mulohaza kerak bo‘lsa, o‘qishda ham shuncha kerak.", "Genri Devid Toro"],
  en:["Books must be read as deliberately and reservedly as they were written.", "Henry David Thoreau"],
  ru:["Книги нужно читать так же вдумчиво и сосредоточенно, как они были написаны.", "Генри Дэвид Торо"],
 },
 {
  uz:["Bizni olis o‘lkalarga eltishda hech bir kema kitobga teng kelolmaydi.", "Emili Dikinson"],
  en:["There is no frigate like a book to take us lands away.", "Emily Dickinson"],
  ru:["Ни один корабль не унесёт нас так далеко, как книга.", "Эмили Дикинсон"],
 },
 {
  uz:["Ta’lim — dunyoni o‘zgartirish uchun qo‘lingizdagi eng kuchli qurol.", "Nelson Mandela"],
  en:["Education is the most powerful weapon which you can use to change the world.", "Nelson Mandela"],
  ru:["Образование — самое мощное оружие, с помощью которого можно изменить мир.", "Нельсон Мандела"],
 },
 {
  uz:["Ta’lim insonni chuqur va tanqidiy fikrlashga o‘rgatishi kerak.", "Martin Lyuter King"],
  en:["The function of education is to teach one to think intensively and to think critically.", "Martin Luther King Jr."],
  ru:["Задача образования — научить человека мыслить глубоко и критически.", "Мартин Лютер Кинг"],
 },
 {
  uz:["Bir bola, bir o‘qituvchi, bir kitob va bir qalam dunyoni o‘zgartira oladi.", "Malala Yusufzoy"],
  en:["One child, one teacher, one book, one pen can change the world.", "Malala Yousafzai"],
  ru:["Один ребёнок, один учитель, одна книга и одна ручка могут изменить мир.", "Малала Юсуфзай"],
 },
 {
  uz:["Yetakchilik va o‘rganish bir-biriga chambarchas bog‘liq.", "Jon Kennedi"],
  en:["Leadership and learning are indispensable to each other.", "John F. Kennedy"],
  ru:["Лидерство и учёба неотделимы друг от друга.", "Джон Кеннеди"],
 },
 {
  uz:["Men kitoblarsiz yashay olmayman.", "Tomas Jefferson"],
  en:["I cannot live without books.", "Thomas Jefferson"],
  ru:["Я не могу жить без книг.", "Томас Джефферсон"],
 },
 {
  uz:["Kitoblarni toping, o‘qing va sinchiklab o‘rganing.", "Avraam Linkoln"],
  en:["Get books, and read and study them carefully.", "Abraham Lincoln"],
  ru:["Достаньте книги, читайте их и тщательно изучайте.", "Авраам Линкольн"],
 },
 {
  uz:["Ta’lim — shaxsiy kamolot va jamiyatimiz kelajagining kaliti.", "Antoniu Guterrish"],
  en:["Education is the key to personal development and the future of societies.", "António Guterres"],
  ru:["Образование — ключ к личному развитию и будущему общества.", "Антониу Гутерриш"],
 },
 {
  uz:["Savol berishdan qo‘rqmang. Yordam so‘rash — kuchli ekaningiz belgisi.", "Barak Obama"],
  en:["Don’t be afraid to ask questions. Asking for help is a sign of strength.", "Barack Obama"],
  ru:["Не бойтесь задавать вопросы. Просить о помощи — признак силы.", "Барак Обама"],
 },
 {
  uz:["Yangi narsalarni o‘rganish va ularni qanchalik tushunganimni tekshirish uchun hamon asosan kitob o‘qiyman.", "Bill Geyts"],
  en:["Reading is still the main way that I both learn new things and test my understanding.", "Bill Gates"],
  ru:["Чтение по-прежнему мой главный способ узнавать новое и проверять, насколько я это понял.", "Билл Гейтс"],
 },
 {
  uz:["Yangi narsalarni o‘rganishdan to‘xtasangiz, katta va foydali ishlar qilishdan ham to‘xtaysiz.", "Satya Nadella"],
  en:["If you are not learning new things, you stop doing great and useful things.", "Satya Nadella"],
  ru:["Перестав учиться новому, вы перестаёте делать большие и полезные дела.", "Сатья Наделла"],
 },
 {
  uz:["Bir yilda ikki baravar ko‘p tajriba o‘tkazsangiz, ixtirochilik qobiliyatingiz ham ikki baravar ortadi.", "Jeff Bezos"],
  en:["If you double the number of experiments you do per year, you’re going to double your inventiveness.", "Jeff Bezos"],
  ru:["Если за год вы проведёте вдвое больше экспериментов, ваша изобретательность тоже удвоится.", "Джефф Безос"],
 },
 {
  uz:["Qancha ko‘p o‘qisangiz, shuncha ko‘p narsani bilasiz.", "Doktor Syuss"],
  en:["The more that you read, the more things you will know.", "Dr. Seuss"],
  ru:["Чем больше читаешь, тем больше узнаёшь.", "Доктор Сьюз"],
 },
 {
  uz:["Inson urinib ko‘rib, qoqilib o‘rganadi. Qoqilishning o‘zi unga keyingi safar yiqilmaslikni o‘rgatadi.", "Richard Brenson"],
  en:["You learn by doing and by falling over. Falling teaches you how to keep your balance next time.", "Richard Branson"],
  ru:["Мы учимся, пробуя и падая. Именно падения учат нас в следующий раз удержать равновесие.", "Ричард Брэнсон"],
 },
 {
  uz:["Ta’limning asl maqsadi — insonning o‘sib borishi.", "Jon Dyui"],
  en:["Education has no end beyond growth itself.", "John Dewey"],
  ru:["Цель образования — само развитие человека.", "Джон Дьюи"],
 },
 {
  uz:["O‘rganishni va o‘zgarishni o‘rgangan kishigina chinakam bilimlidir.", "Karl Rojers"],
  en:["The only person who is educated is the one who has learned how to learn and change.", "Carl Rogers"],
  ru:["По-настоящему образован тот, кто научился учиться и меняться.", "Карл Роджерс"],
 },
 {
  uz:["Men savollar berardim. Nega aynan shunday bo‘lishini bilishni istardim.", "Ketrin Jonson"],
  en:["I asked questions. I wanted to know why.", "Katherine Johnson"],
  ru:["Я задавала вопросы. Мне хотелось понять почему.", "Кэтрин Джонсон"],
 },
 {
  uz:["O‘sishga intilgan odam qiyin paytda ham o‘z imkoniyatlarini kengaytirishdan to‘xtamaydi.", "Kerol Duek"],
  en:["A growth mindset means stretching yourself and sticking with it, especially when things are difficult.", "Carol Dweck"],
  ru:["Установка на рост — это желание расширять свои возможности и продолжать учиться, особенно когда трудно.", "Кэрол Дуэк"],
 },
 {
  uz:["O‘rganish qobiliyatingiz bir umrga belgilab qo‘yilmagan. Uni mehnat bilan rivojlantira olasiz.", "Anjela Dakvort"],
  en:["The ability to learn is not fixed. It can change with your effort.", "Angela Duckworth"],
  ru:["Способность учиться можно развивать собственными усилиями.", "Анджела Дакворт"],
 },
 {
  uz:["Avval qiziqish tug‘iladi. Savollar yaxshi darsga yo‘l ochadi.", "Remzi Musallam"],
  en:["Curiosity comes first. Questions can be windows to great instruction.", "Ramsey Musallam"],
  ru:["Всё начинается с любопытства. Вопросы открывают путь к хорошему уроку.", "Рамси Мусаллам"],
 },
 {
  uz:["Bilmagan narsamni bilaman deb o‘ylamayman.", "Suqrot"],
  en:["What I do not know, I do not think I know.", "Socrates"],
  ru:["Я не считаю, что знаю то, чего не знаю.", "Сократ"],
 },
 {
  uz:["Xato qilishga tayyor bo‘lmasangiz, hech qachon o‘ziga xos yangi g‘oya topa olmaysiz.", "Ken Robinson"],
  en:["If you’re not prepared to be wrong, you’ll never come up with anything original.", "Ken Robinson"],
  ru:["Если вы не готовы ошибаться, то никогда не придумаете ничего оригинального.", "Кен Робинсон"],
 },
 {
  uz:["Har bir jamiyat va har bir oilada taraqqiyotning asosi ta’limdir.", "Kofi Annan"],
  en:["Education is the premise of progress, in every society, in every family.", "Kofi Annan"],
  ru:["В каждом обществе и в каждой семье образование служит основой прогресса.", "Кофи Аннан"],
 },
 {
  uz:["Bolaga o‘zi kashf eta oladigan narsani tayyor aytsak, uni kashf qilish imkonidan mahrum etamiz.", "Jan Piaje"],
  en:["When we teach children what they could discover themselves, we take away their chance to discover it.", "Jean Piaget"],
  ru:["Если дать ребёнку готовый ответ, который он мог найти сам, мы лишим его радости открытия.", "Жан Пиаже"],
 },
 {
  uz:["O‘qituvchi uchun eng katta yutuq — bolalarning uning yordamisiz ham mustaqil ishlay olishidir.", "Mariya Montessori"],
  en:["A teacher’s greatest sign of success is seeing the children work as if the teacher were not there.", "Maria Montessori"],
  ru:["Высший признак успеха учителя — видеть, как дети работают самостоятельно, словно его нет рядом.", "Мария Монтессори"],
 },
 {
  uz:["Yuzaki bilim xatarli. Ilm chashmasidan to‘yib iching.", "Aleksandr Poup"],
  en:["A little learning is a dangerous thing. Drink deep, or taste not the Pierian spring.", "Alexander Pope"],
  ru:["Поверхностное знание опасно. Пейте из источника знаний полной чашей.", "Александр Поуп"],
 },
 {
  uz:["Biror narsaga chin dildan qiziqsangiz, bu qiziqish sizni yana yangi bir mavzuga yetaklaydi.", "Eleanor Ruzvelt"],
  en:["When you are genuinely interested in one thing, it will always lead to something else.", "Eleanor Roosevelt"],
  ru:["Когда вы искренне увлечены чем-то одним, это всегда приводит к новому интересу.", "Элеонора Рузвельт"],
 },
];
export const quotes=inspiration.map(item=>item.uz);
const language=locale=>locale==='ru'||locale==='en'?locale:'uz';

const DAY=86_400_000, TASHKENT=5*3_600_000;
const sessionSeen=new Map();
// All these strides are coprime to 60, so every author appears before a repeat.
const strides=[1,7,11,13,17,19,23,29,31,37,41,43,47,49,53,59];
function seedFor(id){
 let value=0;
 for(const c of String(id))value=(Math.imul(value,31)+c.charCodeAt(0))>>>0;
 return value;
}
export function quoteFor(id,now=Date.now(),locale='uz'){
 const seed=seedFor(id),day=Math.floor((now+TASHKENT)/DAY);
 const stride=strides[(seed>>>8)%strides.length];
 const index=(seed+day*stride)%quotes.length;
 return {entry:inspiration[index][language(locale)],day,next:(day+1)*DAY-TASHKENT};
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
export function quoteCard([quote,author],locale='uz'){
 const words=typeLine('blockquote',quote),name=typeLine('figcaption',author);
 const card=el('figure',{class:'la-daily-quote',lang:language(locale),'data-daily-quote':''},
  el('span',{class:'daily-mark','aria-hidden':'true'},'“'),words.node,name.node);
 function reveal(n){
  words.show(n);name.show(Math.max(0,n-words.length));
  card.dataset.reveal=n<words.length?'words':n<words.length+name.length?'author':'done';
 }
 return {card,reveal,length:words.length+name.length};
}

export function mountQuote(ctx,host){
 const id=ctx.session.user.id,signal=ctx.signal,locale=language(ctx.uiLocale??ctx.locale);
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
  const now=Date.now(),current=quoteFor(id,now,locale);
  window.clearTimeout(alarm);
  alarm=window.setTimeout(refresh,current.next-now+10);
  if(day===current.day&&started)return;
  window.clearTimeout(ticker);
  if(day!==current.day){
   day=current.day;
   const next=quoteCard(current.entry,locale);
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
