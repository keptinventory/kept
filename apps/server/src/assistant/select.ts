import type { ToolName } from '@kept/mcp';
import type { KeptMessage } from '../ai/convert.js';

// The tools one assistant step offers. Every tool's description and schema go to the model on
// every request, and a small per-minute limit counts them: Groq's free tier (8,000 tokens a
// minute) refuses a single request over it, and the 27 tools alone come to about 5,000 tokens.
// So a step offers what the question is about, chosen without a model call:
//
// - the core, always: finding things (where_is, search_things, get_thing, list_contents, the
//   locations) and the everyday changes (add, update, move, mark seen);
// - a topic's tools when the thread's last questions name it, by keywords in the interface
//   languages (lending, schedules, warranties, documents, vehicles and meters, stock, history,
//   places and capture links, tags). A Latin or Cyrillic keyword matches at a word's start, so a
//   stem takes its inflected forms, or as a whole word when it ends in `$`, where a stem would take
//   other words too (чек$ is not чекаю); an Arabic one anywhere (its prefixes join the word: الـ،
//   و، ب، ل); a Vietnamese one as whole words, with its tone marks kept, since folding them joins
//   different words (mượn "borrow", muốn "want");
// - any tool the thread already called, or asked for and was not offered, so a follow-up
//   ("and the drill?") keeps its tools and the model can ask again;
// - never a tool the person may not call: `available` is already narrowed by module, role and
//   door (tools/context.ts toolsIn). The moving tools are MCP's only.
//
// The answer is a list of choices, largest first: the last questions' topics, the latest
// question's alone, then the core. The loop sends the first one that fits the provider's limit.

/** Offered on every step. */
export const CORE_TOOLS: readonly ToolName[] = Object.freeze([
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

type Lang = 'ar' | 'de' | 'en' | 'es' | 'fr' | 'it' | 'pl' | 'ru' | 'uk' | 'vi' | 'zh';
type Topic = { tools: readonly ToolName[]; words: Readonly<Record<Lang, string>> };

/** Keywords per topic and language, `|` between them, written plainly: `normalise` (or, for
 * Vietnamese, `normaliseVi`) folds both sides the same way. Vietnamese writes some syllables
 * with the tone mark in two places (hóa, hoá); both are listed. Ukrainian folds й as и and ї as і,
 * so a stem is written once; it inflects heavily, so its keywords are stems, whole words only
 * where a stem would run on into another word (`$`, or the forms listed one by one: кухня, кухні
 * but never кухонний). Spanish takes the same `$` where a stem runs on: ordena$ is not ordenador,
 * and forms are spelled out where a stem would take another language's word: repone is not French
 * réponse, próximo$ not English proximity, revisión$ not English revisit or Italian revisioni.
 * Polish folds ą, ę, ó, ś, ć, ń, ź and ż but not ł, so a keyword with ł is listed again with l, as
 * it is often typed; it inflects heavily too, so its keywords are stems, and whole forms where a
 * stem runs on: szafa$ is not szafran, naprawa$ not naprawdę, zapas$ not zapasowe. Russian folds
 * ё as е and й as и, and takes the same `$` and spelled-out forms: графики$ is not графика, метка$
 * not метко. A bare машина is as often a washing machine, so a car's is мою машин or в машине. */
const TOPICS: Readonly<Record<string, Topic>> = {
  history: {
    tools: ['thing_history'],
    words: {
      ar: 'سجل|تاريخ|حصل|حدث|من نقل|من غير|متى',
      de: 'verlauf|geschichte|passiert|wer hat|wann',
      en: 'history|happened|who moved|who changed|who added|when did|last time',
      es: 'histori|qué pasó|qué ha pasado|ha pasado|le pasó|ocurrió|sucedió|quién movió|quién cambió|quién añadió|quién ha|quién puso|cuándo$|última vez',
      fr: 'historique|arrivé|qui a',
      it: 'cronologia|storia|successo|chi ha',
      pl: 'histori|co się stał|co się stal|co się dział|co się dzial|co się zmieni|kto przenios|kto przełoż|kto przeloz|kto przesun|kto przestaw|kto zmieni|kto doda|kto rusza|kto wyją|kiedy$|ostatnio|ostatni raz|poprzednio',
      ru: 'истори|случилос|произош|что стало с|кто перемест|кто перенес|кто перелож|кто перестав|кто передвин|кто измен|кто поменя|кто добав|кто трога|когда$|в последний раз|в прошлый раз',
      uk: 'історі|сталос|трапил|хто перемі|хто перест|хто перен|хто пересун|хто змін|хто дода|коли$|востаннє|останній раз|минулого разу',
      vi: 'lịch sử|đã xảy ra|chuyện gì|ai đã|ai chuyển|ai sửa|ai thêm|khi nào|lần cuối',
      zh: '历史|记录|发生了什么|谁动过|谁移|谁改|谁加|什么时候|上次',
    },
  },
  documents: {
    tools: ['find_documents'],
    words: {
      ar: 'إيصال|وصل|فاتورة|دليل|كتيب|مستند|وثيقة|ورق',
      de: 'beleg|quittung|rechnung|anleitung|handbuch|dokument',
      en: 'receipt|manual|invoice|document|paperwork|pdf|instructions for',
      es: 'recibo$|recibos$|factura|manual$|manuales$|ticket$|tickets$|tique$|tiques$|comprobante|documento|documentación|papeles$|papeleo|instrucciones',
      fr: 'reçu|facture|manuel|notice|mode d’emploi',
      it: 'ricevuta|scontrino|fattura|manuale|documento|istruzioni',
      pl: 'paragon|rachun|faktur|instrukcj|podręcznik|dokument|dowód zakupu|dowodu zakupu|dowody zakupu|papiery$|papierów$|pdf',
      ru: 'чек$|чека$|чеку$|чеки$|чеков$|чеком$|чеке$|чеками$|квитанц|счет$|счета$|счет-фактур|накладная$|накладную$|накладной$|инструкци|руководств|документ|пдф',
      uk: 'квитанці|чек$|чека$|чеку$|чеки$|чеків$|чеком$|рахунок|рахунк|фактур|інструкці|посібник|керівництв|документ|папери|паперів|пдф',
      vi: 'hóa đơn|hoá đơn|biên lai|tài liệu|giấy tờ|chứng từ|hướng dẫn sử dụng|sách hướng dẫn',
      zh: '收据|小票|发票|说明书|使用手册|手册|文档|证件|凭证',
    },
  },
  // #313: changing a place (its name, kind, parent, order) and turning places into boxes.
  // #238/#372: turning furniture, and a room's size. #432: the furniture templates there are
  // (making and changing one is MCP's only). #484: a rack set up or changed.
  places: {
    tools: [
      'create_place',
      'update_place',
      'turn_into_boxes',
      'attach_link',
      'list_place_templates',
    ],
    words: {
      ar: 'غرفة|مطبخ|حمام|ممر|شرفة|بلكونة|رف|درج|خزانة|دولاب|مكان|أنشئ|صورة|رابط|تسمية|صندوق|صناديق|ترتيب|دوّر ال|اقلب|على جنبه|على جنبها|على الجنب|أثاث|مكتبة|أيقونة|ايقونة',
      de: 'serverschrank|rack|raum|zimmer|schlafzimmer|badezimmer|wohnzimmer|arbeitszimmer|kinderzimmer|küche|flur|dachboden|keller|regal|schublade|schrank|anlegen|erstell|foto|bild|umbenenn|in kisten|in eine kiste|reihenfolge|drehen|umdreh|auf die seite|auf der seite|möbel|bücherregal|icon|symbol',
      en: 'rack|place|room|bedroom|bathroom|kitchen|hallway|balcony|attic|basement|shelf|shelves|drawer|cupboard|cabinet|zone|create|photo|picture|scan|link|attach|rename|into a box|into boxes|custom order|move up|move down|rotate|on its side|stand it up|furniture|bookcase|bookshelf|wardrobe|dimensions|icon',
      es: 'bastidor|rack|habitaci|dormitorio|cuarto de|salón$|salones$|sala de estar|comedor|cocina$|cocinas$|baño$|baños$|aseo$|aseos$|pasillo|recibidor|despacho|oficina|balcón|terraza|desván|buhardilla|ático|sótano|trastero|garaje|despensa|estante|balda$|baldas$|repisa|cajón|armario|alacena|ropero|mueble|librería|zona$|zonas$|lugar$|lugares$|crea$|crear$|créame$|foto$|fotos$|fotografía|imagen$|imágenes$|escanea|enlace|vincul|adjunt|renombr|cambia el nombre|cambiar el nombre|cambia de nombre|en caja|en una caja|el orden$|orden de$|orden personalizado|ordena$|ordenar$|ordénalo$|ordénala$|reordena|mueve arriba|mueve abajo|mover arriba|mover abajo|más arriba|más abajo|gira$|girar$|gíralo$|gírala$|rotar$|rótalo$|rótala$|voltea|de lado$|de costado$|de pie$|en vertical$|dimensiones|icono|ícono',
      fr: 'baie|rack|pièce|chambre|cuisine|salle de bain|couloir|grenier|étagère|tiroir|placard|armoire|créer|lien|renommer|en boîte|en boîtes|ordre|tourner|tournez|tourne le|tourne la|tourne l’|pivot|sur le côté|meuble|bibliothèque|icône',
      it: 'rack|stanza|camera da letto|bagno|cucina|corridoio|soffitta|cantina|scaffal|cassetto|armadio|crea|collegamento|rinomin|in scatol|ordine|girare|giralo|girala|gira il|gira la|gira lo|ruotare|ruotalo|ruotala|di lato|sul fianco|mobil|libreria|icona$|icone$',
      pl: 'rack|serwerowni|pokój$|pokoju$|pokoje$|pokoi$|pokojem$|pokojach$|pokojami$|pokojów$|sypialni|łazienk|łazienc|lazienk|lazienc|kuchni|salon|jadalni|gabinet|gabinec|korytarz|przedpok|hol$|holu$|balkon|taras|strych|poddasz|piwnic|garaż|spiżarni|schowek|schowk|pomieszczeni|regał|regal$|regalu$|regaly$|regale$|regalach$|regalami$|regalem$|regalow$|półk|półc|półek|polki$|polke$|polce$|polek$|polkach$|polkami$|szuflad|szafa$|szafy$|szafę$|szafie$|szafą$|szaf$|szafach$|szafami$|szafk|szafc|komod|kredens|garderob|mebl|biblioteczk|biblioteczc|stref|miejsce$|miejsca$|miejscu$|miejscem$|miejsc$|stwórz|utwórz|zdjęc|foto$|fotk|zeskanuj|zeskanow|skanuj$|link$|linku$|linka$|linki$|linkiem$|odnośnik|załącz|zalacz|zmień nazwę|zmienić nazwę|przemianuj|na pudełk|na pudelk|na pudł|na pudl|w pudełko$|w pudelko$|w pudełka$|w pudelka$|kolejnoś|posortuj|uporządkuj|przesuń wyżej|przesuń niżej|przesuń w górę|przesuń w dół|przesuń w dol|obróć|na bok$|na boku$|bokiem$|pionowo$|poziomo$|wymiar|ikon',
      ru: 'стойка$|стойки$|стойку$|стойке$|стойкой$|комната$|комнаты$|комнату$|комнате$|комнатой$|комнат$|комнатах$|спальня$|спальни$|спальню$|спальне$|спальней$|ванная$|ванной$|ванную$|ванна$|ванну$|ванне$|кухня$|кухни$|кухню$|кухне$|кухней$|гостиная$|гостиной$|гостиную$|столовую$|в столовой$|кабинет|коридор|прихож|балкон|лоджи|чердак|подвал|погреб|кладовая$|кладовой$|кладовую$|кладовк|гараж|полка$|полки$|полку$|полке$|полкой$|полок$|полках$|полочк|ящик$|ящика$|ящику$|ящике$|ящиком$|ящики$|ящиков$|ящиках$|шкаф|стеллаж|комод$|комода$|комоде$|тумбочк|гардероб|мебел|зона$|зоны$|зону$|зоне$|зоной$|место$|места$|месте$|местом$|мест$|местах$|помещени|созда|фото$|фотограф|фотк|сфотограф|снимок|снимк|картинк|изображени|сканируй|отсканир|просканир|ссылк|прикреп|переимен|измени название|изменить название|смени название|в коробку$|в коробки$|порядок$|в своем порядке|упорядоч|отсортир|перемести вверх|перемести вниз|перемести выше|перемести ниже|передвинь выше|передвинь ниже|поверни$|поверните$|повернуть$|разверни$|развернуть$|переверни$|перевернуть$|на бок$|набок$|на боку$|вертикально$|горизонтально$|стоймя|габарит|иконк|иконок$|значок$|значка$|значком$|значки$|значков$',
      uk: 'стійк|кімната|кімнати|кімнату|кімнаті|кімнатою|кімнат$|спальня|спальню|спальні|спальнею|спалень|ванна|ванну|ванні|ванною|кухня|кухні|кухню|кухнею|вітальня|вітальні|вітальню|вітальнею|коридор|передпок|балкон|лоджі|горищ|підвал|льох|комор|полиц|поличк|поличц|шухляд|шафа|шафи|шафу|шафі|шафою|шаф$|шафк|шафц|комод|стелаж|гардероб|мебл|зона|зони|зону|зоні|зоною|місце$|місця$|місці$|місцем$|місць$|місцях$|приміщен|створ|фото$|фотограф|фотк|фоток|сфотограф|знімок|знімк|зображен|картинк|картинц|скану|відскан|посилан|лінк$|лінка$|лінку$|лінки$|прикріп|переймену|на коробк|на ящик|у коробк|в коробк|у ящик|в ящик|порядок$|власному порядку|упорядк|впорядк|перемісти вгору|перемісти вниз|перемісти вище|перемісти нижче|посунь вище|посунь нижче|розверн|розверт|оберн|оберт|на бік|набік|на боку|вертикально$|сторч|габарит|іконк|іконок|значок$|значка$|значки$',
      vi: 'tủ rack|vị trí|phòng|kệ|giá sách|tủ quần áo|tủ sách|tủ đồ|ngăn kéo|nội thất|tạo|chụp|chụp ảnh|hình ảnh|quét|liên kết|đính kèm|đổi tên|thành hộp|thứ tự|xoay|nằm nghiêng|dựng đứng|biểu tượng',
      zh: '机架|机柜|房间|卧室|厨房|卫生间|浴室|客厅|走廊|阳台|阁楼|地下室|置物架|书架|抽屉|橱柜|衣柜|书柜|家具|新建位置|创建房间|拍照|照片|扫码|链接|重命名|转为收纳箱|改成箱子|排序|上移|下移|旋转|侧放|横放|竖放|立起来|图标',
    },
  },
  schedules: {
    tools: ['upcoming', 'complete_schedule', 'snooze_schedule'],
    words: {
      ar: 'موعد|مستحق|صيانة|تذكير|قريبا|تنتهي|ينتهي|القادم|خلصت|أجل|تأجيل|مهمة',
      de: 'fällig|termin|erinner|wartung|bald|abgelaufen|läuft ab|nächst|erledigt|verschieb|aufgabe',
      en: 'due|overdue|schedul|remind|maintenance|upcoming|soon|expir|next|done|snooze|postpone|put off|later|task|this week|this month',
      es: 'venc|caduc|plazo|fecha límite|programado$|programada$|programados$|programadas$|programación|calendario|agenda$|recuerda|recordatorio|recordar$|avísame|mantenimiento|próximo$|próxima$|próximos$|próximas$|próximamente$|pronto$|atrasad|retras|está hecho|está hecha|ya hecho|ya hecha|terminad|completad|pospon|pospuest|aplaz|posterg|más tarde|tarea|esta semana|este mes',
      fr: 'échéance|prévu|rappel|entretien|bientôt|prochain|fait|report|tâche',
      it: 'scadenz|scade|promemoria|manutenzion|presto|prossim|fatto|rimand|posticip|compito',
      pl: 'termin$|terminu$|terminy$|terminów$|terminie$|terminem$|terminach$|terminami$|zaleg|przeterminowan|harmonogram|przypomn|przypomina|konserwacj|przegląd$|przeglądu$|przeglądy$|przeglądów$|przeglądzie$|przeglądem$|wkrótce|niedługo|niedlugo|nadchodząc|następn|najbliższ|wygasa|wygasł|wygasl|wygaśnie|wygasną|upły|uply|zrobione$|wykonane$|wykonano$|gotowe$|odhacz|odłóż|odloz|przełóż|przeloz|odrocz|później$|zadani|w tym tygodniu|w tym miesiącu|w przysz',
      ru: 'срок$|срока$|сроки$|сроков$|сроку$|сроком$|просроч|расписани|график$|графики$|графику$|графике$|напомн|напомин|обслуживани|ближайш|предстоящ|следующ|скоро$|вскоре|истека|истеч|заканчивается|закончится|нужно сделать|надо сделать|сделано$|выполн|готово$|отложи|отложен|откладыва|позже$|задач|задани|на этой неделе|на эту неделю|в этом месяце|на этот месяц|на следующей неделе',
      uk: 'термін$|терміну$|терміни$|терміном$|простроч|розклад$|розкладу$|розкладі$|розкладом$|графік$|графіку$|графіки$|графіком$|нагад|обслуговуван|найближч|наступн|скоро$|незабаром|невдовзі|сплив|закінчується|закінчиться|зроблено|викона|готово$|відклад|відклас|відстроч|пізніше|завдан|задач|цього тижня|цей тиждень|цьому тижні|цього місяця|цей місяць|цьому місяці',
      vi: 'lịch trình|lịch bảo dưỡng|lịch hẹn|bảo dưỡng|bảo trì|đến hạn|quá hạn|nhắc|sắp tới|hết hạn|tiếp theo|xong|hoãn|dời|để sau|tác vụ|việc cần làm|tuần này|tháng này',
      zh: '到期|逾期|过期|日程|计划|提醒|维护|即将|下一次|已完成|推迟|延后|待办|本周|这个月|本月',
    },
  },
  lending: {
    tools: ['lend_thing', 'return_thing', 'borrow_thing', 'upcoming'],
    words: {
      ar: 'أعار|أعرت|استعار|استلف|سلف|إعارة|رجع|أرجع|مع مين|عند مين|عند من|اقترض|سلمت|تسليم',
      de: 'verleih|verlieh|geliehen|ausgeliehen|ausleih|leih|zurück|übergeb|übergab',
      en: 'lend|lent|loan|borrow|return|gave|give back|got back|came back|is back|brought back|back from|who has|hand over|handed|hand-over|handover',
      es: 'prest|devuel|devolver|devolvi|devolvemos|devolvéis|devoluci|quién tiene|quién se llevó|quién cogió|quién tomó|a quién|le di$|le dejé$|le he dado|le he dejado|me dejó$|me ha dejado|entreg|ha vuelto|volvió$|de vuelta|recupera$|recuperas$|recuperan$|recuperar|recuperamos|recuperad|recuperando|recupere|recupero|se lo llevó|se la llevó',
      fr: 'prêt|emprunt|rendu|rendre|revenu|confié|remis',
      it: 'prest|restitu|ridat|riavut|tornat|consegn|affidat',
      pl: 'pożycz|wypożycz|użycz|odda|zwróć|zwrot$|zwrotu$|zwrotem$|z powrotem|wróci|kto ma$|u kogo|komu dał|komu dal|kto wzi|kto zabra|przekaż$|przekazał|przekazal|przekazać$|przekazan',
      ru: 'одолж|одалжива|взаймы|дал$|дала$|дали$|отдал|отдай|отдать$|выдал|забрал|забери|забрать$|у кого|кому$|кто взял|кто брал|взял у$|взяла у$|взяли у$|передал|передай|передать$|верни$|верните$|вернул|вернут|вернет$|возвращ|возврат|обратно$',
      uk: 'позич|запозич|одолж|борг|дав$|дала$|дали$|віддав|віддала$|віддали$|віддай|передав$|передала|передали|передати$|передай|передано|поверн|верну|назад$|забра|у кого|в кого|хто взяв|хто взяла|хто має|взяв у$|взяла у$|взяли у$|взяв в$|взяла в$|взяли в$',
      vi: 'cho mượn|mượn|trả lại|đã trả|trả cho|trả về|lấy lại|nhận lại|ai đang giữ|ai giữ|đang giữ|bàn giao|giao cho',
      zh: '借出|借给|借走|借用|借入|归还|还回|还给|拿回|在谁那|谁拿了|交接',
    },
  },
  warranties: {
    tools: ['add_warranty', 'open_claim', 'update_claim', 'find_documents', 'upcoming'],
    words: {
      ar: 'ضمان|كفالة|مطالبة|إصلاح|تصليح|عطل|مكسور|بايظ',
      de: 'gewährleistung|reklamation|reparatur|kaputt|defekt',
      en: 'warrant|guarantee|claim|repair|broken|rma',
      es: 'garant|reclam|reparaci|reparar$|repara$|reparad|repáralo$|repararlo$|arregl|estrope|roto$|rota$|rotos$|rotas$|rompi|avería$|averías$|averiad|averió$|defectuos|no funciona|aseguradora|póliza',
      fr: 'garantie|réclamation|réparation|panne|cassé',
      it: 'garanzia|reclamo|riparazion|rotto|guasto',
      pl: 'gwaranc|rękojm|reklamacj|reklamuj$|zareklamow|zareklamuj|napraw$|naprawa$|naprawy$|naprawę$|naprawie$|naprawą$|naprawić$|naprawił|naprawil|naprawien|naprawcz|zepsu|popsu|usterk|usterc|awari|uszkodz|nie działa|nie dziala|ubezpiecz|polisa$|polisy$|polisę$|polisie$|polisą$',
      ru: 'гаранти|рекламаци|претензи|обращени|страхов|ремонт|отремонт|почин|сломал|сломан|поломк|полома|разбит|разбил|неисправн|дефект|не работает|не включается',
      uk: 'гаранті|рекламаці|претензі|страхов|ремонт|відремонт|полагод|лагод|злама|полама|розбит|розбив|розбил|несправн|дефект|не працює',
      vi: 'bảo hành|yêu cầu bảo hành|sửa chữa|đi sửa|hỏng|hư|đổi trả',
      zh: '保修|质保|联保|理赔|报修|维修|修理|坏了|故障|返修',
    },
  },
  vehicles: {
    tools: ['log_service', 'log_reading', 'log_fuel', 'upcoming'],
    words: {
      ar: 'سيارة|عربية|موتوسيكل|صيانة|زيت|كاوتش|إطار|عداد|كيلو|بنزين|وقود|سولار|فول|تفويل|قراءة|كهرباء',
      de: 'auto|fahrzeug|wagen|inspektion|ölwechsel|reifen|kilometer|tacho|benzin|zähler|getankt',
      en: 'car|cars|vehicle|bike|motorbike|servic|oil|tyre|tire|mileage|odometer|km|miles|fuel|petrol|gas|diesel|refuel|filled up|fill up|fill-up|tank|reading|meter|hours|electricity',
      es: 'coche$|coches$|carro$|carros$|auto$|autos$|automóvil|vehículo|moto$|motos$|motocicleta|bici$|bicis$|bicicleta|furgoneta|revisión$|revisiones$|itv$|cambio de aceite|cambié el aceite|cambiado el aceite|cambiar el aceite|aceite del coche|aceite de motor|aceite del motor|neumátic|rueda$|ruedas$|kilometraje|kilómetro|cuentakilómetros|odómetro|km$|millas$|combustible|gasolina|diésel|gasóleo|repostar$|reposta$|reposté$|repostó$|repostado$|repostaje$|depósito lleno|lectura$|lecturas$|contador$|contadores$|electricidad|kilovatio|kwh',
      fr: 'voiture|véhicule|vidange|pneu|kilométrage|compteur|essence|carburant|gazole|plein|relevé',
      it: 'macchina|veicolo|tagliando|olio|gomm|chilometr|contachilometri|benzina|carburante|gasolio|pieno|lettura|contatore',
      pl: 'samochód$|samochodu$|samochodem$|samochodzie$|samochodowi$|samochody$|samochodów$|samochodach$|samochodami$|auto$|auta$|autu$|autem$|aucie$|aut$|autach$|autami$|pojazd|motocykl|motoru$|motorem$|motorze$|motory$|skuter|rower|hulajnog|przegląd$|przeglądu$|przeglądy$|przeglądzie$|przeglądem$|do serwisu|w serwisie|z serwisu|wymiana oleju|wymianę oleju|wymiany oleju|wymienić olej|wymieniłem olej|wymieniłam olej|wymieniliśmy olej|wymienilem olej|wymienilam olej|olej silnikow|oleju silnikow|opona$|opony$|oponę$|oponie$|oponą$|opon$|oponach$|oponami$|przebieg|licznik|kilometr|paliw|benzyna$|benzyny$|benzynę$|benzyną$|benzynie$|diesel|diesl|tankow|zatank|dotank|do pełna|do pelna|bak$|baku$|bakiem$|odczyt|wodomierz|gazomierz|prąd$|prądu$|prądem$|prądzie$|energi|motogodzin',
      ru: 'автомобил|авто$|моя машин|мою машин|моей машин|наша машин|нашу машин|нашей машин|на машине$|в машине$|у машины$|транспорт|мотоцикл|скутер|мопед|велосипед|байк$|в сервис$|в сервисе$|автосервис|техосмотр|техобслуживани|обслуживани|замена масла|замену масла|замены масла|заменил масло|заменила масло|заменили масло|поменял масло|поменяла масло|поменяли масло|моторное масло|моторного масла|шина$|шины$|шину$|шине$|шин$|покрышк|покрышек|шиномонтаж|зимнюю резину|летнюю резину|пробег|одометр|спидометр|километр|км$|миль$|топлив|бензин$|бензина$|бензином$|бензобак|дизел|солярк|заправ|полный бак|счетчик|показани|моточас|электроэнерг|киловатт|квт',
      uk: 'автомобіл|авто$|автівк|автівц|транспортн|моя машин|мою машин|моєї машин|моїй машин|наша машин|нашу машин|нашої машин|на машині$|у машині$|в машині$|мотоцикл|скутер|мопед|велосипед|байк$|сервіс|техогляд|техобслугов|заміна масла|заміну масла|заміни масла|замінив масло|замінила масло|замінили масло|моторн|мастил|шина|шини|шину|шині|шин$|покришк|покришок|шиномонтаж|пробіг|одометр|спідометр|кілометр|км$|миль$|пальне|пального|пальним|пальному|бензин|бензобак|дизел|солярк|заправ|повний бак|лічильник|показання|показань|показник|мотогодин|електроенерг|кіловат|квт',
      vi: 'xe|ô tô|phương tiện|bảo dưỡng|thay dầu|dầu|nhớt|lốp|số km|cây số|công tơ|công-tơ-mét|nhiên liệu|xăng|đổ xăng|đổ đầy|chỉ số|đồng hồ đo|đồng hồ điện|điện năng|kwh',
      zh: '汽车|轿车|车辆|摩托|自行车|保养|机油|轮胎|里程|公里|汽油|柴油|加油|加满|充电|油箱|读数|表计|电表',
    },
  },
  // #209: the tags themselves; tagging one thing is update_thing's, in the core.
  tags: {
    tools: ['list_tags', 'tag_things'],
    words: {
      ar: 'وسم|وسوم|موسوم|تاغ',
      de: 'schlagwort|tag|tags|getaggt',
      en: 'tag|tags|tagged|untag',
      es: 'etiquet',
      fr: 'tag|étiquette',
      it: 'tag|etichetta',
      pl: 'otag|odtag|słowa kluczow|slowa kluczow',
      ru: 'тег|протег|хештег|хэштег|метка$|метки$|метку$|метке$|меткой$|меток$|метками$|ярлык|ярлычк',
      uk: 'тег|протег|мітк|мітц|міток|ярлик|ярлич',
      vi: 'gắn thẻ|bỏ thẻ|các thẻ|thẻ nào|thẻ này',
      zh: '标签|打标签|取消标签',
    },
  },
  stock: {
    tools: ['adjust_stock', 'upcoming'],
    words: {
      ar: 'مخزون|متبقي|باقي|نفد|نفذ|خلص|استهلك|كمية',
      de: 'vorrat|bestand|aufgebraucht|übrig|verbrauch|nachfüll|leer',
      en: 'stock|used up|use up|ran out|run out|running out|left|remaining|refill|restock|consumable|supply|supplies|top up',
      es: 'existencias|stock|reserva$|reservas$|queda$|quedan$|quedado$|sobra$|sobran$|restante|agotad|agotó$|se acab|acabado$|acabada$|acabados$|acabadas$|gastad|consumible|repone|repong|repón$|rellenar$|rellena$|suministro|cantidad',
      fr: 'reste|épuisé|consommable|réappro|utilisé',
      it: 'scorta|scorte|rimast|esaurit|consumabil|usat|finit',
      pl: 'zapas$|zapasu$|zapasy$|zapasów$|zapasem$|zapasach$|zapasami$|stan magazyn|ile zosta|ile jeszcze|ile mam$|ile mamy$|resztk|skończ|kończy się|kończą się|wyczerp|zuży|uzupełn|uzupeln|dokup|eksploatac|ilość|brakuje|nie ma już|już nie ma',
      ru: 'запас$|запаса$|запасы$|запасов$|запасом$|запасах$|припас|осталос|осталас|осталис|остался$|остаток|остатк|закончил|заканчива|кончил|кончае|израсход|расходник|расходн|использовал|использован|исчерп|больше нет$|больше не осталось|пополн|докуп|количеств',
      uk: 'запас$|запасу$|запаси$|запасів$|запасом$|запасах$|припас|залишилос|залишилас|залишилис|залишився|залишок|залишк|лишилос|лишилас|лишилис|лишився|закінч|скінч|вичерп|більше немає|немає більше|використав|використала|використали|використано|поповн|докуп|витратн|кількіст|кількост',
      vi: 'tồn kho|còn lại|còn bao nhiêu|còn mấy|sắp hết|dùng hết|hết rồi|vật tư|tiêu hao|bổ sung|nạp thêm|mua thêm|số lượng',
      zh: '库存|余量|还剩|用完|耗尽|快没了|补货|补充|耗材|数量',
    },
  },
};

/**
 * Text folded for matching: lower case, accents off (é → e, ä → a, й → и, ї → і), Arabic's alef
 * forms as ا, ta marbuta as ه, alef maqsura as ي, no tatweel or short vowels, and the curly
 * apostrophe as the straight one.
 */
export function normalise(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ـ/g, '')
    .replace(/[’‘]/g, "'");
}

/** Vietnamese folded for matching: lower case and composed, tone marks kept. */
export function normaliseVi(s: string): string {
  return s.toLowerCase().normalize('NFC').replace(/[’‘]/g, "'");
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** A word-start keyword: to the end of the word when it ends in `$`, else any word it begins. */
const atStart = (w: string) =>
  w.endsWith('$') ? `${escapeRe(w.slice(0, -1))}(?![\\p{L}\\p{N}])` : escapeRe(w);

/** Two patterns per topic: Latin and Cyrillic keywords at a word's start and Arabic or Chinese
 * ones anywhere, on `normalise`d text; Vietnamese ones as whole words, on `normaliseVi`d text. */
const PATTERNS: readonly [Topic, RegExp, RegExp][] = Object.values(TOPICS).map((topic) => {
  const list = (langs: Lang[], fold: (s: string) => string, source = escapeRe) =>
    langs.flatMap((l) => topic.words[l].split('|')).map((w) => source(fold(w)));
  const re = `(?<![\\p{L}\\p{N}])(?:${list(['de', 'en', 'es', 'fr', 'it', 'pl', 'ru', 'uk'], normalise, atStart).join('|')})|${list(['ar', 'zh'], normalise).join('|')}`;
  const vi = `(?<![\\p{L}\\p{N}])(?:${list(['vi'], normaliseVi).join('|')})(?![\\p{L}\\p{N}])`;
  return [topic, new RegExp(re, 'u'), new RegExp(vi, 'u')];
});

/** A size said as two numbers, "4 by 3", "2.5 x 2 m", "4 sur 3", "٤ في ٣", "4 por 3", "4 na 3",
 * "4 на 3" (or "4х3", the Cyrillic letter), "4乘3": a room with its size (#372). Words such as
 * "size" or "metre" alone say too little (a TV's size, a tape measure). */
const DIMENSIONS =
  /\p{Nd}+(?:[.,٫]\p{Nd}+)?\s*(?:cm|m|metres?|meters?|metri|metros?|meter|см|м|метр(?:и|а|ів|ов)?|metr(?:y|ow|a)?|厘米|米)?\s*(?:x|×|by|sur|per|por|mal|na|في|на|х|乘)\s*\p{Nd}/u;

/** The tools of every topic `text` names. */
function topicTools(text: string): Set<ToolName> {
  const folded = normalise(text);
  const kept = normaliseVi(text);
  const out = new Set<ToolName>();
  for (const [topic, re, vi] of PATTERNS) {
    if (re.test(folded) || vi.test(kept)) for (const t of topic.tools) out.add(t);
  }
  if (DIMENSIONS.test(folded)) for (const t of TOPICS.places?.tools ?? []) out.add(t);
  return out;
}

export type Ask = {
  /** The thread's last questions, oldest first; the last is this turn's. */
  questions: readonly string[];
  /** Tool names the thread's model called, offered or not. */
  used: readonly string[];
};

/** How many of the thread's last questions choose the topics. */
const QUESTIONS = 3;

/** The thread's last questions and every tool it called. */
export function askOf(messages: readonly KeptMessage[]): Ask {
  const questions: string[] = [];
  const used = new Set<string>();
  for (const m of messages) {
    if (m.role === 'user') {
      const text = m.parts.flatMap((p) => (p.type === 'text' ? [p.text] : [])).join('\n');
      if (text) questions.push(text);
    }
    for (const p of m.parts) if (p.type === 'tool_call') used.add(p.tool);
  }
  return { questions: questions.slice(-QUESTIONS), used: [...used] };
}

/**
 * The tool sets a step may offer, largest first, each in `available`'s order: the last
 * questions' topics, the latest question's alone, the core. Repeats are left out.
 */
export function offeredTools(available: readonly ToolName[], ask: Ask): ToolName[][] {
  const used = new Set(ask.used);
  const pick = (topics: Set<ToolName>) =>
    available.filter((t) => CORE_TOOLS.includes(t) || used.has(t) || topics.has(t));
  const all = new Set<ToolName>();
  for (const q of ask.questions) for (const t of topicTools(q)) all.add(t);
  const latest = ask.questions.at(-1);
  const tiers = [pick(all), pick(latest ? topicTools(latest) : new Set()), pick(new Set())];
  return tiers.filter((t, i) => i === 0 || t.join() !== tiers[i - 1]?.join());
}
