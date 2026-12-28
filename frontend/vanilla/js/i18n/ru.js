// Russian interface copy. Keep English study material and the existing API locales.
export default {
 locale:{switchLabel:'Язык',uz:'O‘zbekcha',en:'English',ru:'Русский'},
 theme:{toggle:'Сменить тему',day:'Дневной режим',night:'Ночной режим'},
 managementMenu:{
  Overview:'Обзор',Finance:'Финансы',Admissions:'Приём',Leads:'Заявки','Access requests':'Заявки на доступ',People:'Люди',
  Users:'Пользователи','My students':'Мои ученики',Guardians:'Родители','Import and export':'Импорт и экспорт',Groups:'Группы',
  Attendance:'Посещаемость','Learner support':'Помощь ученикам','Mock tests':'Пробные тесты',Teaching:'Обучение',
  'Live classes':'Онлайн-занятия',Speaking:'Устная речь',Homework:'Домашние задания',Progress:'Результаты','Study plans':'Учебные планы',
  Materials:'Материалы','Video lessons':'Видеоуроки',Reading:'Чтение',Writing:'Письмо',Listening:'Аудирование',Grammar:'Грамматика',
  Analytics:'Аналитика','Capacity and revenue':'Загрузка и доход',Settings:'Настройки',Support:'Поддержка',Sections:'Разделы',
  'Find a section':'Найти раздел','No sections found':'Разделы не найдены','Teaching and admin':'Обучение и управление',
  Close:'Закрыть','Back to learning':'К занятиям',Expenses:'Расходы',Payments:'Платежи','Monthly charges':'Начисления за месяц',Debtors:'Должники'
 },
 loadingPage:{label:'Загрузка…'},
 roles:{student:'Ученик',teacher:'Преподаватель',admin:'Администратор',owner:'Владелец',branch_admin:'Администратор филиала',guardian:'Родитель'},
 common:{history:'История',edit:'Изменить',error:'Произошла ошибка.',save:'Сохранить',saving:'Сохранение…',saved:'Сохранено',cancel:'Отмена',confirm:'Подтвердить',delete:'Удалить',continue:'Продолжить',back:'Назад',loading:'Загрузка…',backToSite:'На сайт',words:'слов',minutes:'мин'},
 shell:{
  learningNav:'Разделы обучения',managementNav:'Разделы управления',utilities:'Инструменты',managementMode:'Режим управления',
  management:'Управление',support:'Поддержка',account:'Аккаунт',back:'Назад',search:'Поиск',searchPlaceholder:'Найти раздел',
  searchHint:'Введите название раздела',searching:'Поиск…',noResults:'Ничего не найдено',noResultsHint:'Попробуйте изменить запрос',
  clear:'Очистить',resultsCountOne:'Результатов — {n}',resultsCountMany:'Результатов — {n}',openSearch:'Открыть поиск',
  closeSearch:'Закрыть поиск',switchToManagement:'Перейти к управлению',profile:'Профиль',keyboardHint:'Управление с клавиатуры'
 },
 nav:{
  groupMain:'Главное',groupModules:'Занятия',groupProgress:'Результаты',supportInbox:'Обращения',manageLiveClasses:'Онлайн-занятия',
  manageSpeaking:'Устная речь',ownerTools:'Инструменты владельца',auditLog:'Журнал действий',retention:'Запоминание',mockTests:'Пробные тесты',
  menu:'Меню',dashboard:'Главная',coach:'Наставник',assignments:'Задания',liveClasses:'Онлайн-занятия',main:'Главная',track:'Направление',
  course:'Курс',courseModules:'Разделы курса',videoLessons:'Видеоуроки',listening:'Аудирование',reading:'Чтение',writing:'Письмо',
  speaking:'Устная речь',grammar:'Грамматика',vocabulary:'Словарь',mocks:'Пробные тесты',progress:'Мои результаты',teacher:'Преподаватель',
  teacherStudents:'Ученики',admin:'Администратор',owner:'Владелец',admissions:'Приём',adminUsers:'Пользователи',adminPrompts:'Задания',
  profile:'Профиль',logout:'Выйти',management:'Управление',backToLearning:'К занятиям',people:'Пользователи',teaching:'Обучение',
  content:'Материалы',contentLibrary:'Библиотека',support:'Поддержка',statistics:'Статистика',payments:'Платежи'
 },
 dashboard:{
  greeting:'С возвращением',activeCourse:'Текущий курс',targetBand:'Целевой балл',streak:'Дней подряд',continueLearning:'Продолжить обучение',
  recentFeedback:'Последний отзыв о письме',retentionDrillHint:'Читайте текст две минуты. Затем за пять минут запишите то, что запомнили.',
  retentionDrillAction:'Начать тренировку',vocabDue:'Слова для повторения',skillSummary:'Навыки',noAttemptsYet:'Попыток пока нет.',
  startWriting:'Потренироваться в письме',reviewVocab:'Повторить слова',lastModule:'Последнее занятие',pickUp:'Продолжить',
  nothingYet:'Здесь появятся ваши первые результаты.',myTasks:'Мои задания',noTasks:'Нет открытых заданий.',attempts:'попыток',
  nextClass:'Ближайшее занятие',openNow:'Открыто сейчас',fullRoadmap:'Весь план',nothingOpenYet:'Занятия откроются по расписанию учебного центра.'
 },
 profile:{studyTitle:'Моя учёба',saveStudy:'Сохранить',studySaved:'Сохранено',day:'День',month:'Месяц',year:'Год',telegramAccount:'Аккаунт Telegram',
  telegramChange:'Сменить аккаунт',title:'Профиль',subtitle:'Управляйте данными аккаунта.',displayName:'Отображаемое имя',saveName:'Сохранить имя',
  editName:'Изменить имя',saving:'Сохранение…',saved:'Сохранено',failed:'Не удалось сохранить',firstName:'Имя',lastName:'Фамилия',fullNameRequired:'Укажите имя и фамилию.'},
 auth:{
  telegramLink:'Подключить Telegram',continueWithTelegramRegister:'Регистрация через Telegram',telegramWaiting:'Подтвердите вход в Telegram',
  telegramRegisterWaiting:'Завершите регистрацию в Telegram',telegramOpen:'Открыть Telegram',telegramCancel:'Отмена',telegramExpired:'Время ожидания истекло.',
  telegramConflict:'Аккаунт Telegram уже подключён.',telegramNoAccount:'Сначала создайте аккаунт.',telegramRegisterPending:'Заявка отправлена.',
  telegramAlreadyActive:'Аккаунт уже активен.',telegramAlreadyPending:'Заявка уже отправлена.',telegramSuspended:'Доступ приостановлен.',
  telegramAlreadySignedIn:'Вы уже вошли.',or:'или',loginTitle:'С возвращением',loginSubtitle:'Войдите в свой аккаунт.',
  registerTitle:'Создать аккаунт',registerSubtitle:'Заполните данные для регистрации.',name:'Имя и фамилия',email:'Электронная почта',
  password:'Пароль',loginCta:'Войти',registerCta:'Создать аккаунт',haveAccount:'Уже есть аккаунт?',noAccount:'Нет аккаунта?',
  forgotPassword:'Забыли пароль?',continueWithGoogle:'Войти через Google',continueWithTelegram:'Войти через Telegram',
  telegramNotSubscribed:'Подпишитесь на канал в Telegram.',telegramFullNameRequired:'Введите имя и фамилию.',
  telegramPhoneRequired:'Поделитесь номером в Telegram.',telegramMembershipUnavailable:'Не удалось проверить подписку.',telegramUnavailable:'Telegram временно недоступен.',
  resetTitle:'Сброс пароля',resetSubtitle:'Введите электронную почту.',resetSend:'Отправить ссылку',resetConfirmTitle:'Новый пароль',
  resetConfirmCta:'Сохранить пароль',gender:'Пол',chooseGender:'Выберите пол',errorGenderRequired:'Выберите пол.',genderMale:'Мужской',genderFemale:'Женский',
  signOut:'Выйти',signOutConfirmTitle:'Выйти из аккаунта?',signOutConfirmBody:'Чтобы продолжить занятия, нужно будет войти снова.',
  errorNetwork:'Проверьте подключение к интернету.',errorServer:'Ошибка сервера. Повторите попытку.',errorInvalidCredentials:'Проверьте адрес почты и пароль.'
 },
 riwi:{send:'Отправить',clear:'Удалить переписку',explainOfficialAnswer:'Объяснить ответ'}
};
