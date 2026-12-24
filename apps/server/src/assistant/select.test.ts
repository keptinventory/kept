import { readFileSync } from 'node:fs';
import { TOOL_DEFS, type ToolName } from '@kept/mcp';
import { ASSISTANT_OUTPUT, MODULE_IDS, REASONING_ALLOWANCE } from '@kept/shared';
import { describe, expect, it } from 'vitest';
import { requestTokens } from '../ai/call.js';
import type { KeptMessage } from '../ai/convert.js';
import { MOCK_SCRIPTS_PATH } from '../ai/mock-script.js';
import { toolsIn } from '../tools/context.js';
import { fitToCeiling } from './fit.js';
import { instructionsFor, toolSpecOf } from './prompt.js';
import { askOf, CORE_TOOLS, offeredTools } from './select.js';

const owner = { userId: 'u', mfa: true, scope: 'write' as const };
/** Every tool the assistant may call with every module on, as an owner. */
const ALL = toolsIn(owner, 'assistant', 'owner', new Set(MODULE_IDS));
const offered = (question: string, used: string[] = []) =>
  offeredTools(ALL, { questions: [question], used })[0] as ToolName[];

describe('Spanish stems stay on Spanish words', () => {
  it.each([
    ['Quelle est la réponse ?', 'adjust_stock'],
    ['How do I recuperate the cost?', 'return_thing'],
    ['Why did they devolve the power?', 'return_thing'],
    ['Devolved power in the proximity of it', 'upcoming'],
    ['Let me revisit the garage list', 'log_service'],
    ['Track the revisions to the floor plan', 'log_service'],
    ['Rivedi le revisioni della lista', 'log_service'],
  ])('%s offers no %s', (question, tool) => {
    expect(offered(question)).not.toContain(tool);
  });

  it.each([
    ['Repón el café', 'adjust_stock'],
    ['Tengo que reponer las pilas', 'adjust_stock'],
    ['Repongo el papel mañana', 'adjust_stock'],
    ['Recuperé la cámara', 'return_thing'],
    ['Ya he recuperado el taladro', 'return_thing'],
    ['Tengo que recuperar la escalera', 'return_thing'],
    ['Tengo que devolverlo', 'return_thing'],
    ['Lo devolvimos ayer', 'return_thing'],
    ['¿Qué hay próximamente?', 'upcoming'],
    ['Las próximas tareas', 'upcoming'],
    ['El próximo mantenimiento', 'upcoming'],
    ['La revisión del coche', 'log_service'],
    ['Anota la revision de la moto', 'log_service'],
    ['Las revisiones de la furgoneta', 'log_service'],
  ])('%s still offers %s', (question, tool) => {
    expect(offered(question)).toContain(tool);
  });
});

describe('choosing the tools a step offers', () => {
  it('a question naming no topic gets the core: finding things and the everyday changes', () => {
    expect(offered('Are you working?')).toEqual(ALL.filter((t) => CORE_TOOLS.includes(t)));
    expect(offered('Are you working?')).toEqual([
      'capabilities',
      'list_locations',
      'search_things',
      'where_is',
      'get_thing',
      'list_contents',
      'add_thing',
      'update_thing',
      'move_thing',
      'mark_seen',
    ]);
  });

  it.each([
    ['Who borrowed the ladder?', 'lend_thing'],
    ['I lent the drill to Louis', 'lend_thing'],
    ['Louis gave the ladder back', 'return_thing'],
    ['The drill came back', 'return_thing'],
    ['Il trapano è tornato', 'return_thing'],
    ['أعرت المثقاب لبروس', 'lend_thing'],
    ['J’ai prêté la perceuse à Louis', 'lend_thing'],
    ['Ich habe die Leiter verliehen', 'lend_thing'],
    ['Ho prestato il trapano a Louis', 'lend_thing'],
    ['I handed the camera kit to Talia', 'lend_thing'],
    ['Ich habe Peter die Kamera übergeben', 'lend_thing'],
    ['What is due this week?', 'upcoming'],
    ['ما الصيانة القادمة؟', 'upcoming'],
    ['Was ist diese Woche fällig?', 'upcoming'],
    ['Quali sono le scadenze?', 'upcoming'],
    ['I cleaned the filter, mark the task done', 'complete_schedule'],
    ['Postpone the boiler service to May', 'snooze_schedule'],
    ['Where is the receipt for the TV?', 'find_documents'],
    ['أين فاتورة التلفزيون؟', 'find_documents'],
    ['Où est la facture de la télé ?', 'find_documents'],
    ['The TV has a two-year warranty', 'add_warranty'],
    ['Open a claim for the broken kettle', 'open_claim'],
    ['الغلاية عليها ضمان سنتين', 'add_warranty'],
    ['I filled up the car: 40 litres', 'log_fuel'],
    ['Die Inspektion am Auto ist gemacht', 'log_service'],
    ['The odometer reads 52,300 km', 'log_reading'],
    ['فولت العربية بنزين', 'log_fuel'],
    ['Abbiamo fatto il pieno di benzina', 'log_fuel'],
    ['We ran out of AA batteries', 'adjust_stock'],
    ['خلص الصابون', 'adjust_stock'],
    ['What happened to the kettle?', 'thing_history'],
    ['Who moved the HD webcam?', 'thing_history'],
    ['Add a shelf in the study', 'create_place'],
    ['Rename the study to Office', 'update_place'],
    ['Put the shelves in custom order', 'update_place'],
    ['Turn the crates into boxes', 'turn_into_boxes'],
    ['حوّل الرفوف إلى صناديق', 'turn_into_boxes'],
    ['Renommer la pièce en bureau', 'update_place'],
    ['I want to add a photo of the receipt', 'attach_link'],
    ['Tag the tent and the cool box camping', 'tag_things'],
    ['Which tags do we have?', 'list_tags'],
    ['ضع وسم التخييم على الخيمة', 'tag_things'],
    ['Quels tags avons-nous ?', 'list_tags'],
    ['Turn the Kallax on its side', 'update_place'],
    // A place's own icon.
    ['Give the den a sofa icon', 'update_place'],
    ['غيّر أيقونة المرآب', 'update_place'],
    ['غيّر أيقونتها إلى كنبة', 'update_place'],
    ['Ändere das Symbol der Garage', 'update_place'],
    ['Cambia el icono del taller', 'update_place'],
    ['Change l’icône du garage', 'update_place'],
    ['Cambia l’icona del garage', 'update_place'],
    ['Zmień ikonę warsztatu', 'update_place'],
    ['Зміни іконку гаража', 'update_place'],
    ['Познач майстерню іншим значком', 'update_place'],
    ['Đổi biểu tượng của gara', 'update_place'],
    ['更换车库的图标', 'update_place'],
    // #484: a rack set up or changed.
    ['Make the hall rack 24 units, numbered from the top', 'update_place'],
    ['Nummeriere den Serverschrank von oben', 'update_place'],
    ['把机架改成 24U', 'update_place'],
    ['Add a kitchen, 4 by 3 metres', 'create_place'],
    ['Tourne la bibliothèque sur le côté', 'update_place'],
    ['Ajoute une cuisine de 4 mètres sur 3', 'create_place'],
    ['Leg das Kallax auf die Seite', 'update_place'],
    ['Füge eine Küche hinzu, 4 mal 3 Meter', 'create_place'],
    ['Metti il Kallax sul fianco', 'update_place'],
    ['Aggiungi una cucina di 4 metri per 3', 'create_place'],
    ['اقلب الكالاكس على جنبه', 'update_place'],
    ['أضف مطبخ ٤ في ٣ متر', 'create_place'],
    ['Cho mượn máy khoan cho Louis', 'lend_thing'],
    ['Louis đã trả cái thang', 'return_thing'],
    ['Lịch bảo dưỡng nào đến hạn tuần này?', 'upcoming'],
    ['Hóa đơn của TV ở đâu?', 'find_documents'],
    ['Hoá đơn của TV ở đâu?', 'find_documents'],
    ['TV còn bảo hành không?', 'add_warranty'],
    ['Tôi vừa đổ xăng cho xe máy', 'log_fuel'],
    ['Thêm một phòng bếp 4 x 3 mét', 'create_place'],
    ['Xoay tủ sách nằm nghiêng', 'update_place'],
    ['Chuyển các kệ thành hộp', 'turn_into_boxes'],
    ['Gắn thẻ cắm trại cho cái lều', 'tag_things'],
    ['Pin AA còn lại bao nhiêu?', 'adjust_stock'],
    ['Ai đã chuyển webcam HD?', 'thing_history'],
    // A room with its size, said as people say it.
    ['Add a bedroom, 4 by 3', 'create_place'],
    ['Add a bathroom 2.5 x 2 m', 'create_place'],
    ['Add a kitchen, 4m by 3m', 'create_place'],
    ['Ajoute une chambre de 4 sur 3', 'create_place'],
    ['Füge ein Schlafzimmer hinzu, 4 x 3 m', 'create_place'],
    ['Leg ein Badezimmer an', 'create_place'],
    ['Aggiungi una camera da letto 4x3', 'create_place'],
    ['un bagno di 3 per 2 m', 'create_place'],
    ['أضف مطبخ ٤ في ٣', 'create_place'],
    ['Pin AA còn mấy cái?', 'adjust_stock'],
    ['Lịch bảo trì của máy lọc nước', 'upcoming'],
    // Ukrainian, inflected as it is asked.
    ['Я позичив дриль Луїсу', 'lend_thing'],
    ['Позичила драбину Брюсу', 'lend_thing'],
    ['Кому я дав камеру?', 'lend_thing'],
    ['У кого драбина?', 'lend_thing'],
    ['Хто взяв камеру?', 'lend_thing'],
    ['Брюс забрав камеру', 'lend_thing'],
    ['Ми передали камеру Талії', 'lend_thing'],
    ['Луїс повернув драбину', 'return_thing'],
    ['Дриль повернули', 'return_thing'],
    ['Що треба зробити цього тижня?', 'upcoming'],
    ['Що на цьому тижні?', 'upcoming'],
    ['Яке обслуговування прострочене?', 'upcoming'],
    ['Нагадай про фільтр', 'upcoming'],
    ['Який наступний термін?', 'upcoming'],
    ['Завдання виконано', 'complete_schedule'],
    ['Відклади обслуговування котла на травень', 'snooze_schedule'],
    ['Де чек на телевізор?', 'find_documents'],
    ['Де чек?', 'find_documents'],
    ['Немає чека на чайник', 'find_documents'],
    ['Знайди квитанцію', 'find_documents'],
    ['Де інструкція до чайника?', 'find_documents'],
    ['Покажи документи на телевізор', 'find_documents'],
    ['Рахунку за чайник немає', 'find_documents'],
    ['У телевізора гарантія на два роки', 'add_warranty'],
    ['Чайник ще на гарантії?', 'add_warranty'],
    ['Гарантійний талон на чайник', 'add_warranty'],
    ['Відкрий рекламацію на чайник', 'open_claim'],
    ['Чайник зламався', 'open_claim'],
    ['Телевізор не працює, потрібен ремонт', 'open_claim'],
    ['Заправив автомобіль: 40 літрів', 'log_fuel'],
    ['Залив бензин в авто', 'log_fuel'],
    ['Заправив мою машину', 'log_fuel'],
    ['Пробіг 52 300 км', 'log_reading'],
    ['Показання лічильника електроенергії', 'log_reading'],
    ['Пройшов техогляд автівки', 'log_service'],
    ['Замінили шини на зимові', 'log_service'],
    ['Замінив масло в машині', 'log_service'],
    ['Закінчились батарейки AA', 'adjust_stock'],
    ['Скільки мила залишилось?', 'adjust_stock'],
    ['Поповни запас мила', 'adjust_stock'],
    ['Запасів батарейок немає', 'adjust_stock'],
    ['Використали всі фільтри', 'adjust_stock'],
    ['Що сталося з чайником?', 'thing_history'],
    ['Хто перемістив вебкамеру?', 'thing_history'],
    ['Історія телевізора', 'thing_history'],
    ['Коли я купив чайник?', 'thing_history'],
    ['Додай полицю в кабінеті', 'create_place'],
    ['Створи кімнату', 'create_place'],
    ['Що у спальні?', 'create_place'],
    ['Шафа в коридорі', 'create_place'],
    ['Перейменуй кабінет на офіс', 'update_place'],
    ['Зміни порядок полиць', 'update_place'],
    ['Поверни Kallax на бік', 'update_place'],
    ['Перетвори ящики на коробки', 'turn_into_boxes'],
    ['Додай фото чека', 'attach_link'],
    ['Постав тег кемпінг на намет', 'tag_things'],
    ['Які теги у нас є?', 'list_tags'],
    ['Познач намет міткою', 'tag_things'],
    ['Скільки міток?', 'list_tags'],
    // A Ukrainian room with its size; a phone's "х" is often the Cyrillic letter.
    ['Додай майстерню 4 на 3', 'create_place'],
    ['Додай майстерню 4 м на 3 м', 'create_place'],
    ['Додай майстерню, 4 метри на 3', 'create_place'],
    ['Майстерня 3,5 на 2,5', 'create_place'],
    ['Майстерня 4х3', 'create_place'],
    // Russian, inflected as it is asked.
    ['Я одолжил дрель Луису', 'lend_thing'],
    ['Одолжила стремянку Брюсу', 'lend_thing'],
    ['Кому я дал камеру?', 'lend_thing'],
    ['У кого стремянка?', 'lend_thing'],
    ['Кто взял камеру?', 'lend_thing'],
    ['Мы передали камеру Талии', 'lend_thing'],
    ['Луис вернул стремянку', 'return_thing'],
    ['Дрель вернули', 'return_thing'],
    ['Что нужно сделать на этой неделе?', 'upcoming'],
    ['Какое обслуживание просрочено?', 'upcoming'],
    ['Напомни про фильтр', 'upcoming'],
    ['Какой ближайший срок?', 'upcoming'],
    ['Задача выполнена', 'complete_schedule'],
    ['Отложи обслуживание котла на май', 'snooze_schedule'],
    ['Где чек на телевизор?', 'find_documents'],
    ['Нет чека на чайник', 'find_documents'],
    ['Найди квитанцию', 'find_documents'],
    ['Где инструкция к чайнику?', 'find_documents'],
    ['Покажи документы на телевизор', 'find_documents'],
    ['Счёт за чайник', 'find_documents'],
    ['У телевизора гарантия на два года', 'add_warranty'],
    ['Чайник ещё на гарантии?', 'add_warranty'],
    ['Открой обращение по чайнику', 'open_claim'],
    ['Чайник сломался', 'open_claim'],
    ['Телевизор не работает, нужен ремонт', 'open_claim'],
    ['Заправил машину: 40 литров', 'log_fuel'],
    ['Залил бензин в авто', 'log_fuel'],
    ['Пробег 52 300 км', 'log_reading'],
    ['Показания счётчика электроэнергии', 'log_reading'],
    ['Мотоцикл прошёл техосмотр', 'log_service'],
    ['Поменяли шины на зимние', 'log_service'],
    ['Поменял масло в машине', 'log_service'],
    ['Закончились батарейки AA', 'adjust_stock'],
    ['Сколько мыла осталось?', 'adjust_stock'],
    ['Пополни запас мыла', 'adjust_stock'],
    ['Использовали все фильтры', 'adjust_stock'],
    ['Что случилось с чайником?', 'thing_history'],
    ['Кто переместил вебкамеру?', 'thing_history'],
    ['История телевизора', 'thing_history'],
    ['Когда я купил чайник?', 'thing_history'],
    ['Добавь полку в кабинете', 'create_place'],
    ['Создай комнату', 'create_place'],
    ['Что в спальне?', 'create_place'],
    ['Шкаф в коридоре', 'create_place'],
    ['Переименуй кабинет в офис', 'update_place'],
    ['Измени порядок полок', 'update_place'],
    ['Поверни Kallax на бок', 'update_place'],
    ['Смени иконку на диван', 'update_place'],
    ['Сделай кровать значком детской', 'update_place'],
    ['Преврати ящики в коробки', 'turn_into_boxes'],
    ['Добавь фото чека', 'attach_link'],
    ['Поставь тег кемпинг на палатку', 'tag_things'],
    ['Какие у нас теги?', 'list_tags'],
    ['Сколько меток?', 'list_tags'],
    // A Russian room with its size.
    ['Добавь мастерскую 4 на 3', 'create_place'],
    ['Добавь мастерскую 4 м на 3 м', 'create_place'],
    ['Добавь мастерскую, 5 метров на 3', 'create_place'],
    ['Мастерская 3,5 на 2,5', 'create_place'],
    ['Мастерская 4х3', 'create_place'],
    // Spanish, as it is asked.
    ['Presté el taladro a Louis', 'lend_thing'],
    ['Le presté la escalera a Bruce', 'lend_thing'],
    ['¿A quién le di la cámara?', 'lend_thing'],
    ['¿Quién tiene la escalera?', 'lend_thing'],
    ['¿Quién se llevó la cámara?', 'lend_thing'],
    ['Le entregué la cámara a Talia', 'lend_thing'],
    ['Louis devolvió la escalera', 'return_thing'],
    ['Me devolvieron el taladro', 'return_thing'],
    ['¿Qué hay que hacer esta semana?', 'upcoming'],
    ['¿Qué mantenimiento está atrasado?', 'upcoming'],
    ['Recuérdame cambiar el filtro', 'upcoming'],
    ['¿Cuál es el próximo vencimiento?', 'upcoming'],
    ['La tarea está hecha', 'complete_schedule'],
    ['Pospón el mantenimiento de la caldera a mayo', 'snooze_schedule'],
    ['¿Dónde está el recibo del televisor?', 'find_documents'],
    ['Busca la factura', 'find_documents'],
    ['¿Dónde está el manual de la tetera?', 'find_documents'],
    ['Muéstrame los documentos del televisor', 'find_documents'],
    ['El televisor tiene garantía de dos años', 'add_warranty'],
    ['¿La tetera sigue en garantía?', 'add_warranty'],
    ['Abre una reclamación por la tetera', 'open_claim'],
    ['La tetera se ha roto', 'open_claim'],
    ['El televisor no funciona, hay que repararlo', 'open_claim'],
    ['Reposté el coche: 40 litros', 'log_fuel'],
    ['Eché gasolina al coche', 'log_fuel'],
    ['El cuentakilómetros marca 52 300 km', 'log_reading'],
    ['Lectura del contador de electricidad', 'log_reading'],
    ['El coche pasó la ITV', 'log_service'],
    ['Cambié los neumáticos', 'log_service'],
    ['Cambié el aceite del coche', 'log_service'],
    ['Se acabaron las pilas AA', 'adjust_stock'],
    ['¿Cuánto jabón queda?', 'adjust_stock'],
    ['Repón el jabón', 'adjust_stock'],
    ['Se han agotado los filtros', 'adjust_stock'],
    ['¿Qué le pasó a la tetera?', 'thing_history'],
    ['¿Quién movió la webcam?', 'thing_history'],
    ['Historial del televisor', 'thing_history'],
    ['¿Cuándo compré la tetera?', 'thing_history'],
    ['Añade un estante en el despacho', 'create_place'],
    ['Crea una habitación', 'create_place'],
    ['¿Qué hay en el dormitorio?', 'create_place'],
    ['Armario en el pasillo', 'create_place'],
    ['Renombra el despacho a oficina', 'update_place'],
    ['Cambia el orden de los estantes', 'update_place'],
    ['Pon el Kallax de lado', 'update_place'],
    ['Convierte los cajones en cajas', 'turn_into_boxes'],
    ['Añade una foto del recibo', 'attach_link'],
    ['Etiqueta la tienda con camping', 'tag_things'],
    ['¿Qué etiquetas tenemos?', 'list_tags'],
    // A Spanish room with its size.
    ['Añade un taller de 4 por 3', 'create_place'],
    ['Añade un taller de 4 m por 3 m', 'create_place'],
    ['Añade un taller, 4 metros por 3', 'create_place'],
    ['Taller de 3,5 por 2,5', 'create_place'],
    // Polish, inflected as it is asked.
    ['Pożyczyłem wiertarkę Tomkowi', 'lend_thing'],
    ['Pożyczyłam drabinę sąsiadce', 'lend_thing'],
    ['Komu dałem aparat?', 'lend_thing'],
    ['Kto ma drabinę?', 'lend_thing'],
    ['U kogo jest aparat?', 'lend_thing'],
    ['Kto wziął aparat?', 'lend_thing'],
    ['Przekazaliśmy aparat Ani', 'lend_thing'],
    ['Tomek oddał drabinę', 'return_thing'],
    ['Wiertarka wróciła', 'return_thing'],
    ['Co trzeba zrobić w tym tygodniu?', 'upcoming'],
    ['Jaki przegląd jest po terminie?', 'upcoming'],
    ['Przypomnij mi o filtrze', 'upcoming'],
    ['Jaki jest najbliższy termin?', 'upcoming'],
    ['Zadanie wykonane', 'complete_schedule'],
    ['Odłóż przegląd pieca na maj', 'snooze_schedule'],
    ['Gdzie jest paragon za telewizor?', 'find_documents'],
    ['Znajdź fakturę', 'find_documents'],
    ['Gdzie jest instrukcja do czajnika?', 'find_documents'],
    ['Pokaż dokumenty telewizora', 'find_documents'],
    ['Telewizor ma dwa lata gwarancji', 'add_warranty'],
    ['Czy czajnik jest jeszcze na gwarancji?', 'add_warranty'],
    ['Złóż reklamację czajnika', 'open_claim'],
    ['Czajnik się zepsuł', 'open_claim'],
    ['Telewizor nie działa, trzeba go naprawić', 'open_claim'],
    ['Zatankowałem samochód: 40 litrów', 'log_fuel'],
    ['Wlałem benzynę do auta', 'log_fuel'],
    ['Przebieg 52 300 km', 'log_reading'],
    ['Odczyt licznika prądu', 'log_reading'],
    ['Samochód przeszedł przegląd', 'log_service'],
    ['Wymieniłem opony na zimowe', 'log_service'],
    ['Wymiana oleju w aucie', 'log_service'],
    ['Skończyły się baterie AA', 'adjust_stock'],
    ['Ile zostało mydła?', 'adjust_stock'],
    ['Uzupełnij zapas mydła', 'adjust_stock'],
    ['Zużyliśmy wszystkie filtry', 'adjust_stock'],
    ['Co się stało z czajnikiem?', 'thing_history'],
    ['Kto przeniósł kamerkę?', 'thing_history'],
    ['Historia telewizora', 'thing_history'],
    ['Kiedy kupiłem czajnik?', 'thing_history'],
    ['Dodaj półkę w gabinecie', 'create_place'],
    ['Co stoi na regale w garażu?', 'create_place'],
    ['Dodaj regal do piwnicy', 'create_place'],
    ['Utwórz pokój', 'create_place'],
    ['Co jest w sypialni?', 'create_place'],
    ['Co jest w łazience?', 'create_place'],
    ['Szafa w przedpokoju', 'create_place'],
    ['Zmień nazwę gabinetu na biuro', 'update_place'],
    ['Zmień kolejność półek', 'update_place'],
    ['Połóż Kallax na boku', 'update_place'],
    ['Zamień skrzynki na pudełka', 'turn_into_boxes'],
    ['Dodaj zdjęcie paragonu', 'attach_link'],
    ['Dodaj tag kemping do namiotu', 'tag_things'],
    ['Otaguj namiot jako kemping', 'tag_things'],
    ['Jakie mamy tagi?', 'list_tags'],
    // A Polish room with its size.
    ['Dodaj warsztat 4 na 3', 'create_place'],
    ['Dodaj warsztat 4 m na 3 m', 'create_place'],
    ['Dodaj warsztat, 4 metry na 3', 'create_place'],
    ['Warsztat 3,5 na 2,5', 'create_place'],
    ['Warsztat 4x3', 'create_place'],
  ] as const)('“%s” offers %s', (question, tool) => {
    expect(offered(question)).toContain(tool);
    // The core is always there.
    for (const t of CORE_TOOLS) expect(offered(question)).toContain(t);
  });

  it.each([
    ['What size is the TV?', 'create_place'],
    ['How long is the HDMI cable? What length?', 'create_place'],
    ['Who turned the heater on?', 'update_place'],
    ['Where is the upright vacuum?', 'update_place'],
    ['Where is the 5 metre tape measure?', 'create_place'],
    ['Dov’è il metro a nastro?', 'create_place'],
    ['Dov’è la ruota di scorta?', 'update_place'],
    ['Wo ist der Drehmomentschlüssel?', 'update_place'],
    ['Où est le mètre ruban ?', 'create_place'],
    ['Where is my camera?', 'create_place'],
    ['كم كيلومتر على العداد؟', 'create_place'],
    ['Máy ảnh ở đâu?', 'create_place'],
    ['Tủ lạnh mua khi nào?', 'create_place'],
    ['Trả lời giúp tôi: cái khoan ở đâu?', 'return_thing'],
    ['Thẻ nhớ ở đâu?', 'tag_things'],
    ['Lịch sử của cái TV', 'upcoming'],
    ['Đồ du lịch để ở đâu?', 'upcoming'],
    ['Де мій фотоапарат?', 'create_place'],
    ['Де спальний мішок?', 'create_place'],
    ['Де кухонний ніж?', 'create_place'],
    ['Де місцевий путівник?', 'create_place'],
    ['Де кімнатна рослина?', 'create_place'],
    ['Де ванночка?', 'create_place'],
    ['Де сканер?', 'create_place'],
    ['Де шафран?', 'create_place'],
    ['Який розмір телевізора?', 'create_place'],
    ['Де рулетка на 5 метрів?', 'create_place'],
    ['Хто увімкнув обігрівач?', 'update_place'],
    ['Де вертикальний пилосос?', 'update_place'],
    ['Все в порядку?', 'update_place'],
    ['Де паперові рушники?', 'find_documents'],
    ['Де пральна машина?', 'log_fuel'],
    ['Де автор цієї книги?', 'log_fuel'],
    ['Де автомат?', 'log_fuel'],
    ['Де шинка?', 'log_fuel'],
    ['Де газонокосарка?', 'log_fuel'],
    ['Де бензопила?', 'log_fuel'],
    ['Де вершкове масло?', 'log_service'],
    ['Де сервіз?', 'log_service'],
    ['Де запасне колесо?', 'adjust_stock'],
    ['Я залишила ключі на столі', 'adjust_stock'],
    ['Де розкладний стіл?', 'upcoming'],
    ['Де термінал?', 'upcoming'],
    ['Де графіка до книги?', 'upcoming'],
    ['Давно купив дриль', 'lend_thing'],
    ['Де передавач?', 'lend_thing'],
    ['Де віддалений пульт?', 'lend_thing'],
    ['Де поверхня столу?', 'return_thing'],
    ['Де колиска?', 'thing_history'],
    ['Где мой фотоаппарат?', 'create_place'],
    ['Где спальный мешок?', 'create_place'],
    ['Где кухонный нож?', 'create_place'],
    ['Где столовая ложка?', 'create_place'],
    ['Где комнатное растение?', 'create_place'],
    ['Где сканер?', 'create_place'],
    ['Где местный путеводитель?', 'create_place'],
    ['Какого размера телевизор?', 'create_place'],
    ['Где рулетка на 5 метров?', 'create_place'],
    ['Кто включил обогреватель?', 'update_place'],
    ['Где вертикальный пылесос?', 'update_place'],
    ['Всё в порядке?', 'update_place'],
    ['Где бабушкина икона?', 'update_place'],
    ['Что значит эта надпись?', 'update_place'],
    ['Где бумажные полотенца?', 'find_documents'],
    ['Где стиральная машина?', 'log_fuel'],
    ['Где автор этой книги?', 'log_fuel'],
    ['Где бензопила?', 'log_fuel'],
    ['Где газонокосилка?', 'log_fuel'],
    ['Где сливочное масло?', 'log_service'],
    ['Где чайный сервиз?', 'log_service'],
    ['Где запасное колесо?', 'adjust_stock'],
    ['Я оставила ключи на столе', 'adjust_stock'],
    ['Где раскладной стол?', 'upcoming'],
    ['Где графика к книге?', 'upcoming'],
    ['Давно купил дрель', 'lend_thing'],
    ['Где передатчик?', 'lend_thing'],
    ['Где пульт дистанционного управления?', 'lend_thing'],
    ['Где рекламная сумка?', 'open_claim'],
    ['¿Dónde está el ordenador?', 'update_place'],
    ['¿Dónde está la silla giratoria?', 'update_place'],
    ['¿Todo en orden?', 'update_place'],
    ['¿Dónde están las baldosas?', 'create_place'],
    ['¿Dónde está el escáner?', 'create_place'],
    ['¿Cuál es el tamaño del televisor?', 'create_place'],
    ['¿Dónde está la cinta métrica de 5 metros?', 'create_place'],
    ['¿Dónde está el papel de cocina?', 'find_documents'],
    ['¿Dónde está el aceite de oliva?', 'log_service'],
    ['¿Dónde está el cochecito?', 'log_fuel'],
    ['¿Dónde está el libro de repostería?', 'log_fuel'],
    ['¿Dónde está la rueda de repuesto?', 'adjust_stock'],
    ['Dejé las llaves en la mesa', 'adjust_stock'],
    ['Dejé las llaves en la mesa', 'lend_thing'],
    ['¿Dónde están los pendientes de oro?', 'upcoming'],
    ['¿Dónde está el programador de riego?', 'upcoming'],
    ['Hace tiempo compré un taladro', 'lend_thing'],
    ['¿Averiguaste dónde está?', 'open_claim'],
    ['¿Dónde está el rompecabezas?', 'open_claim'],
    ['Gdzie jest skaner?', 'create_place'],
    ['Gdzie jest roślina pokojowa?', 'create_place'],
    ['Gdzie jest szafran?', 'create_place'],
    ['Gdzie jest miarka na 5 metrów?', 'create_place'],
    ['Jaki rozmiar ma telewizor?', 'create_place'],
    ['Gdzie jest odkurzacz pionowy?', 'update_place'],
    ['Wszystko w porządku?', 'update_place'],
    ['Gdzie są ręczniki papierowe?', 'find_documents'],
    ['Gdzie jest pilarka benzynowa?', 'log_fuel'],
    ['Gdzie jest samochodzik?', 'log_fuel'],
    ['Gdzie jest serwis obiadowy?', 'log_service'],
    ['Gdzie jest olej rzepakowy?', 'log_service'],
    ['Gdzie jest koło zapasowe?', 'adjust_stock'],
    ['Gdzie jest przekaźnik?', 'lend_thing'],
    ['Gdzie jest zwrotnica?', 'return_thing'],
    ['Kiedyś kupiłem wiertarkę', 'thing_history'],
    ['Czy to naprawdę wiertarka?', 'open_claim'],
    ['Gdzie jest torba reklamowa?', 'open_claim'],
    // Polish keywords must leave other languages' words alone.
    ['¿Dónde está la ropa de invierno?', 'log_fuel'],
    ['Where is the rope?', 'log_fuel'],
    ['¿Dónde están los mil tornillos?', 'log_fuel'],
    ['Where is the spare motor for the pump?', 'log_fuel'],
    ['Where is the polka dot dress?', 'create_place'],
  ] as const)('“%s” is an ordinary question: no %s', (question, tool) => {
    expect(offered(question)).not.toContain(tool);
  });

  it('matches a word’s start in Latin scripts: “scarves” is not a car', () => {
    expect(offered('Where are the winter scarves?')).not.toContain('log_fuel');
    expect(offered('Where are the winter scarves?')).not.toContain('log_service');
  });

  it('matches Vietnamese whole words with their tone marks: “muốn” (want) is not “mượn” (borrow)', () => {
    expect(offered('Tôi muốn tìm máy khoan')).not.toContain('lend_thing');
    expect(offered('Tôi muốn tìm máy khoan')).toEqual(offered('Are you working?'));
  });

  it('matches a Ukrainian stem at a word’s start, and a short word whole: “чекаю” (wait) is not “чек”', () => {
    // A stem matches at a word’s start: “коли” (when) finds “Коли я…”, but a whole short
    // keyword must not run into a longer word — “колишній” (former) is not “коли”.
    expect(offered('Де колишній телевізор?')).toEqual(offered('Are you working?'));
    // “чекаю” (I wait) is not the receipt stem “чека/чек”.
    expect(offered('Я чекаю на посилку')).toEqual(offered('Are you working?'));
  });

  it('folds й and ї in Ukrainian on both sides, whichever way a keyboard writes them', () => {
    expect(offered('Що у гарантіі?')).toContain('add_warranty');
    expect(offered('Перейменуи кабінет')).toContain('update_place');
    expect(offered('Перейменуй кабінет'.normalize('NFD'))).toContain('update_place');
  });

  it('folds ё and й in Russian on both sides, whichever way a keyboard writes them', () => {
    expect(offered('Счет за чайник')).toContain('find_documents');
    expect(offered('Счётчик воды'.normalize('NFD'))).toContain('log_reading');
    expect(offered('Переименуй кабинет'.normalize('NFD'))).toContain('update_place');
  });

  it('matches a short Russian word whole: “метко” (aptly) is not “метка” (tag)', () => {
    expect(offered('Метко сказано')).toEqual(offered('Are you working?'));
  });

  it('matches a Spanish stem at a word’s start, and a short word whole: “ordenador” is not “ordena”', () => {
    expect(offered('Ordena los estantes')).toContain('update_place');
    expect(offered('¿Dónde está el ordenador?')).toEqual(offered('Are you working?'));
  });

  it('folds Spanish accents and ñ on both sides, whichever way a keyboard writes them', () => {
    expect(offered('Abre una reclamacion')).toContain('open_claim');
    expect(offered('Cuando compre la tetera?')).toContain('thing_history');
    expect(offered('Que hay en el bano?')).toContain('create_place');
    expect(offered('Abre una reclamación'.normalize('NFD'))).toContain('open_claim');
  });

  it('folds Polish accents on both sides, and finds ł typed as l', () => {
    expect(offered('Pozyczylem wiertarke Tomkowi')).toContain('lend_thing');
    expect(offered('Ile zostalo mydla?')).toContain('adjust_stock');
    expect(offered('Czajnik sie zepsul')).toContain('open_claim');
    expect(offered('Odloz przeglad pieca')).toContain('snooze_schedule');
    expect(offered('Co jest na polce w lazience?')).toContain('create_place');
    expect(offered('Gwarancja na czajnik'.normalize('NFD'))).toContain('add_warranty');
  });

  it('matches Simplified Chinese questions without word spaces', () => {
    expect(offered('把电钻借给 Louis 了')).toContain('lend_thing');
    expect(offered('洗衣机的说明书和发票在哪')).toContain('find_documents');
    expect(offered('卧室 4米乘3米')).toContain('create_place');
    expect(offered('电池库存还剩多少')).toContain('adjust_stock');
    expect(offered('汽车上次加油和保养记录')).toContain('log_fuel');
    expect(offered('螺丝刀放在哪里？')).toEqual(offered('Are you working?'));
  });

  it('keeps a tool the thread already used, and one the model asked for and was not offered', () => {
    expect(offered('and the drill?', ['lend_thing'])).toContain('lend_thing');
    expect(offered('and the drill?', ['start_move'])).not.toContain('start_move');
  });

  it('never offers a tool the person may not call, in the order the registry lists them', () => {
    const viewer = toolsIn(owner, 'assistant', 'viewer', new Set(MODULE_IDS));
    const picked = offeredTools(viewer, { questions: ['I lent the drill to Louis'], used: [] })[0];
    expect(picked?.every((t) => TOOL_DEFS[t].scope === 'read')).toBe(true);
    expect(picked).toEqual(viewer.filter((t) => picked?.includes(t)));
  });

  it('moving tools are MCP’s only: a moving question still finds things, with no moving tool', () => {
    const picked = offered('Which boxes are still packed for the move?');
    expect(picked).toContain('search_things');
    expect(picked).toContain('list_contents');
    expect(picked.some((t) => TOOL_DEFS[t].module === 'moving')).toBe(false);
  });

  it('answers smaller fallbacks: the latest question alone, then the core', () => {
    const tiers = offeredTools(ALL, {
      questions: ['Who borrowed the ladder?', 'and is the TV warranty still good?'],
      used: [],
    });
    expect(tiers[0]).toContain('lend_thing');
    expect(tiers[0]).toContain('add_warranty');
    expect(tiers[1]).not.toContain('lend_thing');
    expect(tiers[1]).toContain('add_warranty');
    expect(tiers.at(-1)).toEqual(offered('Are you working?'));
  });

  it('the thread’s last questions and the tools it called', () => {
    const user = (text: string): KeptMessage => ({ role: 'user', parts: [{ type: 'text', text }] });
    const messages: KeptMessage[] = [
      user('one'),
      user('two'),
      {
        role: 'assistant',
        parts: [{ type: 'tool_call', callId: 'c1', tool: 'lend_thing', input: {} }],
      },
      user('three'),
      user('four'),
    ];
    expect(askOf(messages)).toEqual({ questions: ['two', 'three', 'four'], used: ['lend_thing'] });
  });
});

describe('the evaluation set’s scripted tools are offered for its questions', () => {
  type Case = { id: string; question: string; mock?: { calls?: { tool: string }[] }[] };
  const cases = (JSON.parse(readFileSync(MOCK_SCRIPTS_PATH, 'utf8')) as { cases: Case[] }).cases;
  it.each(cases.map((c) => [c.id, c] as const))('%s', (_id, c) => {
    const picked = offered(c.question);
    for (const step of c.mock ?? []) {
      for (const call of step.calls ?? []) expect(picked, call.tool).toContain(call.tool);
    }
  });
});

describe('the first request fits Groq’s free tier (8,000 tokens a minute)', () => {
  const locations = [
    {
      id: '0b6f3a52-6c1e-4f43-9c1a-2f4f8c1d9e01',
      name: 'Home',
      role: 'owner' as const,
      canWrite: true,
    },
    {
      id: '7d2e9c44-1a5b-4e7f-8b3c-5a6d7e8f9a02',
      name: 'Garage',
      role: 'owner' as const,
      canWrite: true,
    },
  ];
  const instructions = instructionsFor({ locale: 'en', locations, context: null, writes: true });
  const maxOut = ASSISTANT_OUTPUT.maxTokens + REASONING_ALLOWANCE.low;
  const size = (tools: readonly ToolName[], question: string, out: number) =>
    requestTokens('groq', {
      instructions,
      tools: tools.map((t) => toolSpecOf(t)),
      messages: [{ role: 'user', parts: [{ type: 'text', text: question }] }],
      maxOutputTokens: out,
    });

  it('every module on, two locations: under 8,000 with the whole output allowance', () => {
    const tokens = size(offered('Are you working?'), 'Are you working?', maxOut);
    expect(tokens).toBeLessThan(8000 * 0.95);
    const fitted = fitToCeiling({
      messages: [{ role: 'user', parts: [{ type: 'text', text: 'Are you working?' }] }],
      maxOut,
      floor: ASSISTANT_OUTPUT.expectedToolStep + REASONING_ALLOWANCE.low,
      ceiling: 8000,
      measure: (m, out) =>
        requestTokens('groq', {
          instructions,
          tools: offered('Are you working?').map((t) => toolSpecOf(t)),
          messages: m,
          maxOutputTokens: out,
        }),
    });
    expect(fitted?.maxOut).toBe(maxOut);
  });

  it('a question on every topic still fits with the step’s output floor', () => {
    const question =
      'Who borrowed the ladder, what is due, where is the TV receipt and warranty, log the car fuel, we ran out of soap, add a shelf';
    const tiers = offeredTools(ALL, { questions: [question], used: [] });
    const floor = ASSISTANT_OUTPUT.expectedToolStep + REASONING_ALLOWANCE.low;
    expect(tiers.some((t) => size(t, question, floor) <= 8000 * 0.95)).toBe(true);
  });
});
