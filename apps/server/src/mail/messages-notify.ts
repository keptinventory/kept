import { longDay, REMINDER_COUNT, type ReminderFacts, reminderWords } from '../notify/words.js';
import {
  type Message,
  type MessageContext,
  type NotifyTable,
  type Of,
  page,
} from './message-kit.js';
import type { MailLocale } from './messages.js';

// Step 4's mail (D29, D30, D46, D122, D204), in every language Kept mails in:
// a reminder sent at once, the day's digest, a membership that ended, a channel's test and a
// webhook that stopped answering. The reminder wording itself is notify/words.ts, which the push
// payload and the calendar feed share. Every reminder names the thing, its path, the location
// and the local date; none carries money or anyone's contact details.

const SETTINGS = '/settings/me/notifications';

type Words = {
  where: string;
  open: string;
  openKept: string;
  digestSubject: (count: string, day: string) => string;
  digestIntro: (day: string) => string;
  reminderFootnote: (url: string) => string;
  digestFootnote: (url: string) => string;
  role: Record<'admin' | 'member' | 'viewer', string>;
  ended: {
    subject: (member: string, location: string) => string;
    body: (member: string, location: string, role: string, day: string) => string;
    footnote: string;
  };
  test: { subject: string; body: string; footnote: string };
  failing: {
    subject: string;
    body: (name: string) => string;
    next: string;
    action: string;
    footnote: string;
  };
};

const WORDS: Record<MailLocale, Words> = {
  ar: {
    where: 'المكان',
    open: 'فتح في Kept',
    openKept: 'فتح Kept',
    digestSubject: (count, day) => `Kept: ${count} ليوم ${day}`,
    digestIntro: (day) => `ما يستحق وما تقترب نهايته، حتى ${day}:`,
    reminderFootnote: (url) =>
      `يصلك هذا لأن هذا النوع من التذكيرات مفعّل لديك. يمكنك تغيير ما يصلك من الإعدادات ← أنا ← الإشعارات: ${url}`,
    digestFootnote: (url) =>
      `يصلك هذا الملخّص مرة واحدة في اليوم، في الوقت الذي اخترته. يمكنك تغييره من الإعدادات ← أنا ← الإشعارات: ${url}`,
    role: { admin: 'مشرف', member: 'عضو', viewer: 'مشاهد' },
    ended: {
      subject: (member, location) => `لم يعد ${member} قادرًا على الوصول إلى «${location}»`,
      body: (member, location, role, day) =>
        `انتهى وصول ${member} إلى «${location}» بصفة ${role} في ${day}، وهو تاريخ الانتهاء المحدّد له.`,
      footnote: 'يصلك هذا بصفتك المالك. لمنحه الوصول مجددًا، ادعُه من إعدادات المكان.',
    },
    test: {
      subject: 'Kept: إشعار تجريبي',
      body: 'هذا هو الإشعار التجريبي الذي أرسلته من الإعدادات ← أنا ← الإشعارات. ستصل إلى هذا العنوان التذكيرات التي تختار تلقّيها بالبريد الإلكتروني.',
      footnote: 'لم يتغيّر شيء آخر.',
    },
    failing: {
      subject: 'Kept: لا يستجيب الـwebhook الخاص بك',
      body: (name) =>
        `حاول Kept طوال يوم تقريبًا إيصال تذكير إلى الـwebhook ‏${name}، ولم يصله أي رد، لذا لا تصل إليه التذكيرات.`,
      next: 'تأكّد من صحة العنوان ومن أن المستقبِل يعمل، ثم أرسل إشعارًا تجريبيًا من الإعدادات ← أنا ← الإشعارات.',
      action: 'فتح إعدادات الإشعارات',
      footnote: 'قنواتك الأخرى لم تتأثر.',
    },
  },
  de: {
    where: 'Wo',
    open: 'In Kept öffnen',
    openKept: 'Kept öffnen',
    digestSubject: (count, day) => `Kept: ${count} für den ${day}`,
    digestIntro: (day) => `Was fällig ist oder abläuft, Stand ${day}:`,
    reminderFootnote: (url) =>
      `Du erhältst das, weil diese Art Erinnerung für dich eingeschaltet ist. Ändere, was du erhältst, unter Einstellungen → Profil → Benachrichtigungen: ${url}`,
    digestFootnote: (url) =>
      `Diese Übersicht kommt einmal am Tag, zu der Uhrzeit, die du gewählt hast. Ändere sie unter Einstellungen → Profil → Benachrichtigungen: ${url}`,
    role: { admin: 'Admin', member: 'Mitglied', viewer: 'Betrachter' },
    ended: {
      subject: (member, location) => `${member} hat keinen Zugriff mehr auf „${location}“`,
      body: (member, location, role, day) =>
        `Der Zugriff von ${member} auf „${location}“ als ${role} endete am ${day}, dem dafür festgelegten Enddatum.`,
      footnote:
        'Du erhältst das als Eigentümer. Um wieder Zugriff zu geben, lade die Person in den Einstellungen des Standorts ein.',
    },
    test: {
      subject: 'Kept: eine Testbenachrichtigung',
      body: 'Das ist der Test, den du unter Einstellungen → Profil → Benachrichtigungen gesendet hast. Erinnerungen, die du per E-Mail erhalten willst, kommen an diese Adresse.',
      footnote: 'Sonst hat sich nichts geändert.',
    },
    failing: {
      subject: 'Kept: dein Webhook antwortet nicht',
      body: (name) =>
        `Kept hat etwa einen Tag lang versucht, eine Erinnerung an deinen Webhook ${name} zu senden, aber nie eine Antwort bekommen. Erinnerungen kommen dort also nicht an.`,
      next: 'Prüfe die Adresse und ob der Empfänger läuft, und sende dann einen Test unter Einstellungen → Profil → Benachrichtigungen.',
      action: 'Benachrichtigungseinstellungen öffnen',
      footnote: 'Deine anderen Kanäle sind nicht betroffen.',
    },
  },
  en: {
    where: 'Where',
    open: 'Open in Kept',
    openKept: 'Open Kept',
    digestSubject: (count, day) => `Kept: ${count} for ${day}`,
    digestIntro: (day) => `What’s due and expiring, as of ${day}:`,
    reminderFootnote: (url) =>
      `You get this because this kind of reminder is on for you. Change what you receive in Settings → Me → Notifications: ${url}`,
    digestFootnote: (url) =>
      `This digest comes once a day, at the time you chose. Change it in Settings → Me → Notifications: ${url}`,
    role: { admin: 'an admin', member: 'a member', viewer: 'a viewer' },
    ended: {
      subject: (member, location) => `${member} no longer has access to ${location}`,
      body: (member, location, role, day) =>
        `${member}’s access to ${location} as ${role} ended on ${day}, the end date set for it.`,
      footnote:
        'You get this as the owner. To give them access again, invite them from the location’s settings.',
    },
    test: {
      subject: 'Kept: a test notification',
      body: 'This is the test you sent from Settings → Me → Notifications. Reminders you choose to get by email arrive at this address.',
      footnote: 'Nothing else changed.',
    },
    failing: {
      subject: 'Kept: your webhook isn’t answering',
      body: (name) =>
        `Kept tried for about a day to deliver a reminder to your webhook ${name}, and it never answered, so reminders aren’t reaching it.`,
      next: 'Check that the address is right and the receiver is running, then send a test from Settings → Me → Notifications.',
      action: 'Open notification settings',
      footnote: 'Your other channels are unaffected.',
    },
  },
  es: {
    where: 'Dónde',
    open: 'Abrir en Kept',
    openKept: 'Abrir Kept',
    digestSubject: (count, day) => `Kept: ${count} para el ${day}`,
    digestIntro: (day) => `Lo que vence y expira, al ${day}:`,
    reminderFootnote: (url) =>
      `Recibes esto porque este tipo de recordatorio está activado para ti. Cambia lo que recibes en Configuración → Yo → Notificaciones: ${url}`,
    digestFootnote: (url) =>
      `Este resumen llega una vez al día, a la hora que elegiste. Cámbialo en Configuración → Yo → Notificaciones: ${url}`,
    role: { admin: 'administrador', member: 'miembro', viewer: 'espectador' },
    ended: {
      subject: (member, location) => `${member} ya no tiene acceso a ${location}`,
      body: (member, location, role, day) =>
        `El acceso de ${member} a ${location} como ${role} terminó el ${day}, la fecha de fin establecida.`,
      footnote:
        'Recibes esto como propietario. Para darles acceso de nuevo, invítalos desde la configuración de la ubicación.',
    },
    test: {
      subject: 'Kept: una notificación de prueba',
      body: 'Esta es la prueba que enviaste desde Configuración → Yo → Notificaciones. Los recordatorios que elijas recibir por correo llegan a esta dirección.',
      footnote: 'Nada más cambió.',
    },
    failing: {
      subject: 'Kept: tu webhook no responde',
      body: (name) =>
        `Kept intentó durante aproximadamente un día entregar un recordatorio a tu webhook ${name} y nunca respondió, así que los recordatorios no llegan.`,
      next: 'Verifica que la dirección sea correcta y que el receptor esté funcionando, luego envía una prueba desde Configuración → Yo → Notificaciones.',
      action: 'Abrir configuración de notificaciones',
      footnote: 'Tus otros canales no se ven afectados.',
    },
  },
  fr: {
    where: 'Où',
    open: 'Ouvrir dans Kept',
    openKept: 'Ouvrir Kept',
    digestSubject: (count, day) => `Kept : ${count} pour le ${day}`,
    digestIntro: (day) => `Ce qui arrive à échéance ou expire, au ${day} :`,
    reminderFootnote: (url) =>
      `Vous recevez ceci parce que ce type de rappel est activé pour vous. Modifiez ce que vous recevez dans Paramètres → Moi → Notifications : ${url}`,
    digestFootnote: (url) =>
      `Ce récapitulatif arrive une fois par jour, à l’heure que vous avez choisie. Modifiez-le dans Paramètres → Moi → Notifications : ${url}`,
    role: { admin: 'administrateur', member: 'membre', viewer: 'lecteur' },
    ended: {
      subject: (member, location) => `${member} n’a plus accès à ${location}`,
      body: (member, location, role, day) =>
        `L’accès de ${member} à ${location} en tant que ${role} a pris fin le ${day}, à la date de fin prévue.`,
      footnote:
        'Vous recevez ceci en tant que propriétaire. Pour lui redonner accès, invitez-le depuis les réglages du lieu.',
    },
    test: {
      subject: 'Kept : une notification de test',
      body: 'Voici le test envoyé depuis Paramètres → Moi → Notifications. Les rappels que vous choisissez de recevoir par e-mail arriveront à cette adresse.',
      footnote: 'Rien d’autre n’a changé.',
    },
    failing: {
      subject: 'Kept : votre webhook ne répond pas',
      body: (name) =>
        `Kept a essayé pendant environ une journée d’envoyer un rappel à votre webhook ${name}, sans jamais obtenir de réponse : les rappels ne lui parviennent pas.`,
      next: 'Vérifiez l’adresse et que le récepteur fonctionne, puis envoyez un test depuis Paramètres → Moi → Notifications.',
      action: 'Ouvrir les réglages des notifications',
      footnote: 'Vos autres canaux ne sont pas concernés.',
    },
  },
  it: {
    where: 'Dove',
    open: 'Apri in Kept',
    openKept: 'Apri Kept',
    digestSubject: (count, day) => `Kept: ${count} per il ${day}`,
    digestIntro: (day) => `Cosa è in scadenza o scade, al ${day}:`,
    reminderFootnote: (url) =>
      `Ricevi questo messaggio perché questo tipo di promemoria è attivo per te. Cambia cosa ricevi in Impostazioni → Profilo → Notifiche: ${url}`,
    digestFootnote: (url) =>
      `Questo riepilogo arriva una volta al giorno, all’ora che hai scelto. Cambialo in Impostazioni → Profilo → Notifiche: ${url}`,
    role: { admin: 'amministratore', member: 'membro', viewer: 'lettore' },
    ended: {
      subject: (member, location) => `${member} non ha più accesso a ${location}`,
      body: (member, location, role, day) =>
        `L’accesso di ${member} a ${location} come ${role} è terminato il ${day}, alla data di fine prevista.`,
      footnote:
        'Ricevi questo messaggio in quanto proprietario. Per ridare accesso, invita la persona dalle impostazioni del luogo.',
    },
    test: {
      subject: 'Kept: una notifica di prova',
      body: 'Questa è la prova inviata da Impostazioni → Profilo → Notifiche. I promemoria che scegli di ricevere via email arriveranno a questo indirizzo.',
      footnote: 'Non è cambiato nient’altro.',
    },
    failing: {
      subject: 'Kept: il tuo webhook non risponde',
      body: (name) =>
        `Kept ha provato per circa un giorno a inviare un promemoria al tuo webhook ${name}, senza mai ricevere risposta: i promemoria non gli arrivano.`,
      next: 'Controlla che l’indirizzo sia giusto e che il ricevitore sia attivo, poi invia una prova da Impostazioni → Profilo → Notifiche.',
      action: 'Apri le impostazioni delle notifiche',
      footnote: 'Gli altri canali non sono interessati.',
    },
  },
  pl: {
    where: 'Gdzie',
    open: 'Otwórz w Kept',
    openKept: 'Otwórz Kept',
    digestSubject: (count, day) => `Kept: ${count} na ${day}`,
    digestIntro: (day) => `Co ma termin lub wygasa – stan na ${day}:`,
    reminderFootnote: (url) =>
      `Otrzymujesz tę wiadomość, bo masz włączony ten rodzaj przypomnień. Możesz to zmienić w sekcji Ustawienia → Ja → Powiadomienia: ${url}`,
    digestFootnote: (url) =>
      `To podsumowanie przychodzi raz dziennie, o wybranej przez Ciebie godzinie. Możesz to zmienić w sekcji Ustawienia → Ja → Powiadomienia: ${url}`,
    // After „w roli” (the genitive), as the Polish invitation says it.
    role: { admin: 'administratora', member: 'członka', viewer: 'przeglądającego' },
    ended: {
      subject: (member, location) => `${member} nie ma już dostępu do lokalizacji „${location}”`,
      body: (member, location, role, day) =>
        `Dostęp użytkownika ${member} do lokalizacji „${location}” w roli ${role} wygasł ${day}, zgodnie z ustaloną datą zakończenia.`,
      footnote:
        'Otrzymujesz tę wiadomość jako właściciel lokalizacji. Aby przywrócić dostęp, zaproś tę osobę ponownie w ustawieniach lokalizacji.',
    },
    test: {
      subject: 'Kept: powiadomienie testowe',
      body: 'To jest powiadomienie testowe wysłane z sekcji Ustawienia → Ja → Powiadomienia. Przypomnienia, które chcesz dostawać e-mailem, będą przychodzić na ten adres.',
      footnote: 'Poza tym nic się nie zmieniło.',
    },
    failing: {
      subject: 'Kept: Twój webhook nie odpowiada',
      body: (name) =>
        `Przez mniej więcej dobę nie udało się dostarczyć przypomnienia do Twojego webhooka „${name}”. Webhook ani razu nie odpowiedział, więc przypomnienia do niego nie docierają.`,
      next: 'Sprawdź, czy adres jest poprawny i czy usługa pod tym adresem działa, a potem wyślij powiadomienie testowe z sekcji Ustawienia → Ja → Powiadomienia.',
      action: 'Otwórz ustawienia powiadomień',
      footnote: 'Nie dotyczy to Twoich pozostałych kanałów.',
    },
  },
  uk: {
    where: 'Де',
    open: 'Відкрити в Kept',
    openKept: 'Відкрити Kept',
    digestSubject: (count, day) => `Kept: ${count} на ${day}`,
    digestIntro: (day) => `Що настає і що закінчується, станом на ${day}:`,
    reminderFootnote: (url) =>
      `Ви отримуєте це, бо цей вид нагадувань увімкнено для вас. Змінити, що ви отримуєте, можна у розділі «Налаштування → Я → Сповіщення»: ${url}`,
    digestFootnote: (url) =>
      `Це зведення приходить раз на день, у час, який ви обрали. Змінити його можна у розділі «Налаштування → Я → Сповіщення»: ${url}`,
    role: { admin: 'адміністратор', member: 'учасник', viewer: 'спостерігач' },
    ended: {
      subject: (member, location) => `${member} більше не має доступу до локації «${location}»`,
      body: (member, location, role, day) =>
        `Доступ користувача ${member} до локації «${location}» як ${role} завершився ${day}, у встановлену для нього дату завершення.`,
      footnote:
        'Ви отримуєте це як власник. Щоб знову надати доступ, запросіть цю людину з налаштувань локації.',
    },
    test: {
      subject: 'Kept: тестове сповіщення',
      body: 'Це тест, який ви надіслали з розділу «Налаштування → Я → Сповіщення». Нагадування, які ви вирішите отримувати електронною поштою, надходитимуть на цю адресу.',
      footnote: 'Нічого іншого не змінилося.',
    },
    failing: {
      subject: 'Kept: ваш вебхук не відповідає',
      body: (name) =>
        `Kept близько доби намагався доставити нагадування на ваш вебхук ${name}, але той так і не відповів, тому нагадування до нього не доходять.`,
      next: 'Перевірте, чи правильна адреса і чи працює приймач, а потім надішліть тест з розділу «Налаштування → Я → Сповіщення».',
      action: 'Відкрити налаштування сповіщень',
      footnote: 'Це не стосується ваших інших каналів.',
    },
  },
  vi: {
    where: 'Ở đâu',
    open: 'Mở trong Kept',
    openKept: 'Mở Kept',
    digestSubject: (count, day) => `Kept: ${count} cho ${day}`,
    digestIntro: (day) => `Đến hạn và sắp hết hạn, tính đến ${day}:`,
    reminderFootnote: (url) =>
      `Bạn nhận được thông báo này vì loại lời nhắc này đang bật cho bạn. Thay đổi những gì bạn nhận trong Cài đặt → Tôi → Thông báo: ${url}`,
    digestFootnote: (url) =>
      `Bản tóm tắt này gửi một lần mỗi ngày, vào giờ bạn đã chọn. Thay đổi nó trong Cài đặt → Tôi → Thông báo: ${url}`,
    role: { admin: 'quản trị viên', member: 'thành viên', viewer: 'người xem' },
    ended: {
      subject: (member, location) => `${member} không còn quyền truy cập ${location}`,
      body: (member, location, role, day) =>
        `Quyền truy cập ${location} của ${member} với tư cách ${role} đã kết thúc vào ${day}, đúng ngày kết thúc đã đặt.`,
      footnote:
        'Bạn nhận được thông báo này với tư cách chủ sở hữu. Để cấp lại quyền truy cập, hãy mời họ từ cài đặt của địa điểm.',
    },
    test: {
      subject: 'Kept: một thông báo thử',
      body: 'Đây là thông báo thử bạn gửi từ Cài đặt → Tôi → Thông báo. Những lời nhắc bạn chọn nhận qua email sẽ đến địa chỉ này.',
      footnote: 'Không có gì khác thay đổi.',
    },
    failing: {
      subject: 'Kept: webhook của bạn không phản hồi',
      body: (name) =>
        `Kept đã thử khoảng một ngày để gửi một lời nhắc đến webhook ${name} của bạn, nhưng webhook không hề phản hồi, nên lời nhắc không đến được.`,
      next: 'Kiểm tra xem địa chỉ có đúng và bên nhận đang chạy không, sau đó gửi thử từ Cài đặt → Tôi → Thông báo.',
      action: 'Mở cài đặt thông báo',
      footnote: 'Các kênh khác của bạn không bị ảnh hưởng.',
    },
  },
  zh: {
    where: '位置',
    open: '在 Kept 中打开',
    openKept: '打开 Kept',
    digestSubject: (count, day) => `Kept：${day} 共有 ${count}`,
    digestIntro: (day) => `截至 ${day} 即将到期与待处理的事项：`,
    reminderFootnote: (url) =>
      `你收到此邮件是因为你已启用此类提醒。可在「设置 → 我 → 通知」中调整接收项：${url}`,
    digestFootnote: (url) =>
      `此每日摘要会在你设定的时间每天发送一次。可在「设置 → 我 → 通知」中更改：${url}`,
    role: { admin: '管理员', member: '成员', viewer: '查看者' },
    ended: {
      subject: (member, location) => `${member} 对「${location}」的访问权限已到期`,
      body: (member, location, role, day) =>
        `${member} 作为${role}对「${location}」的访问权限已于设定的截止日期（${day}）结束。`,
      footnote: '作为空间所有者你会收到此通知。如需重新授权，请在空间设置中再次发送邀请。',
    },
    test: {
      subject: 'Kept：测试通知',
      body: '这是你在「设置 → 我 → 通知」中发送的测试邮件。你选择通过邮件接收的提醒将发送至此邮箱。',
      footnote: '没有更改其他任何设置。',
    },
    failing: {
      subject: 'Kept：你的 Webhook 无响应',
      body: (name) =>
        `Kept 在过去约一天内尝试向你的 Webhook ${name} 投递提醒，但始终未收到响应，目前提醒无法送达该地址。`,
      next: '请检查地址是否正确以及接收端是否正常运行，然后在「设置 → 我 → 通知」中发送测试通知。',
      action: '打开通知设置',
      footnote: '你的其他通知渠道不受影响。',
    },
  },
};

/** The headline and the "where" line of one reminder, in `locale`. */
// ---------------------------------------------------------------------------------------------
// The AI monthly summary ("AI in September: 312 calls, 0.8M tokens, ≈ USD
// 1.12"), with the words the web's AI usage page uses for calls and tokens.
// ---------------------------------------------------------------------------------------------

type SummaryWords = {
  subject: (month: string) => string;
  line: (month: string, calls: string, tokens: string, cost: string | null) => string;
  unknown: (n: string) => string;
  action: string;
  footnote: string;
};

const SUMMARY: Record<MailLocale, SummaryWords> = {
  ar: {
    subject: (month) => `Kept: الذكاء الاصطناعي في ${month}`,
    line: (month, calls, tokens, cost) =>
      `الذكاء الاصطناعي في ${month}: الاستدعاءات ${calls}، والرموز ${tokens}${cost ? `، والتكلفة ≈ ${cost}` : ''}.`,
    unknown: (n) => `لم يكن لـ ${n} من الاستدعاءات سعر، لذا لا تشملها التكلفة.`,
    action: 'فتح استخدام الذكاء الاصطناعي',
    footnote:
      'تصلك هذه الرسالة مرة في الشهر عن الذكاء الاصطناعي الذي دفع حسابك أو مفتاحك الخاص تكلفته. يمكنك إيقافها من الإعدادات ← أنا ← الإشعارات.',
  },
  de: {
    subject: (month) => `Kept: KI im ${month}`,
    line: (month, calls, tokens, cost) =>
      `KI im ${month}: ${calls} Aufrufe, ${tokens} Tokens${cost ? `, ≈ ${cost}` : ''}.`,
    unknown: (n) => `${n} Aufrufe hatten keinen Preis, die Kosten enthalten sie nicht.`,
    action: 'KI-Nutzung öffnen',
    footnote:
      'Du erhältst das einmal im Monat für die KI, die dein Konto oder dein eigener Schlüssel bezahlt hat. Schalte es unter Einstellungen → Profil → Benachrichtigungen aus.',
  },
  en: {
    subject: (month) => `Kept: AI in ${month}`,
    line: (month, calls, tokens, cost) =>
      `AI in ${month}: ${calls} calls, ${tokens} tokens${cost ? `, ≈ ${cost}` : ''}.`,
    unknown: (n) => `${n} of the calls had no price, so the cost leaves them out.`,
    action: 'Open AI usage',
    footnote:
      'You get this once a month for the AI your account or your own key paid for. Turn it off in Settings → Me → Notifications.',
  },
  es: {
    subject: (month) => `Kept: IA en ${month}`,
    line: (month, calls, tokens, cost) =>
      `IA en ${month}: llamadas: ${calls}, tokens: ${tokens}${cost ? `, ≈ ${cost}` : ''}.`,
    unknown: (n) => `Llamadas sin precio: ${n}. El costo no las incluye.`,
    action: 'Abrir uso de IA',
    footnote:
      'Recibes esto una vez al mes por la IA que pagó tu cuenta o tu propia clave. Desactívalo en Configuración → Yo → Notificaciones.',
  },
  fr: {
    subject: (month) => `Kept : l’IA en ${month}`,
    line: (month, calls, tokens, cost) =>
      `L’IA en ${month} : ${calls} appels, ${tokens} jetons${cost ? `, ≈ ${cost}` : ''}.`,
    unknown: (n) => `${n} appels n’avaient pas de prix : le coût ne les inclut pas.`,
    action: 'Ouvrir l’utilisation de l’IA',
    footnote:
      'Vous recevez ce message une fois par mois pour l’IA payée par votre compte ou votre propre clé. Désactivez-le dans Paramètres → Moi → Notifications.',
  },
  it: {
    subject: (month) => `Kept: l’IA a ${month}`,
    line: (month, calls, tokens, cost) =>
      `L’IA a ${month}: ${calls} chiamate, ${tokens} token${cost ? `, ≈ ${cost}` : ''}.`,
    unknown: (n) => `${n} chiamate non avevano un prezzo, quindi il costo non le conta.`,
    action: 'Apri l’utilizzo dell’IA',
    footnote:
      'Ricevi questo messaggio una volta al mese per l’IA pagata dal tuo account o dalla tua chiave. Disattivalo in Impostazioni → Profilo → Notifiche.',
  },
  pl: {
    // The month comes in the nominative („wrzesień 2026”), which „za” takes as it is.
    subject: (month) => `Kept: użycie AI za ${month}`,
    line: (month, calls, tokens, cost) =>
      `Użycie AI za ${month} – wywołania: ${calls}, tokeny: ${tokens}${cost ? `, koszt ≈ ${cost}` : ''}.`,
    unknown: (n) => `Wywołania bez ceny: ${n}. Koszt ich nie uwzględnia.`,
    action: 'Zobacz użycie AI',
    footnote:
      'Otrzymujesz tę wiadomość raz w miesiącu. Dotyczy użycia AI, za które płaci Twoje konto lub Twój własny klucz. Możesz ją wyłączyć w sekcji Ustawienia → Ja → Powiadomienia.',
  },
  uk: {
    subject: (month) => `Kept: ШІ, ${month}`,
    line: (month, calls, tokens, cost) =>
      `ШІ, ${month}: викликів: ${calls}, токенів: ${tokens}${cost ? `, ≈ ${cost}` : ''}.`,
    unknown: (n) => `Викликів без ціни: ${n}. Вартість їх не враховує.`,
    action: 'Відкрити використання ШІ',
    footnote:
      'Ви отримуєте це раз на місяць щодо ШІ, оплаченого вашим обліковим записом чи вашим власним ключем. Вимкнути це можна у розділі «Налаштування → Я → Сповіщення».',
  },
  vi: {
    subject: (month) => `Kept: AI trong ${month}`,
    line: (month, calls, tokens, cost) =>
      `AI trong ${month}: ${calls} cuộc gọi, ${tokens} token${cost ? `, ≈ ${cost}` : ''}.`,
    unknown: (n) => `${n} cuộc gọi không có giá tiền, do đó chi phí không tính chúng.`,
    action: 'Mở mức sử dụng AI',
    footnote:
      'Bạn nhận được thông báo này mỗi tháng một lần về AI do tài khoản hoặc khóa riêng của bạn trả tiền. Tắt nó trong Cài đặt → Tôi → Thông báo.',
  },
  zh: {
    subject: (month) => `Kept：${month} AI 用量月报`,
    line: (month, calls, tokens, cost) =>
      `${month} AI 用量：${calls} 次调用，${tokens} token${cost ? `，约 ${cost}` : ''}。`,
    unknown: (n) => `另有 ${n} 次调用未配置单价，因此未计入费用。`,
    action: '查看 AI 用量',
    footnote:
      '针对由你的账号或自有密钥计费的 AI 调用，每月发送一次此摘要。可在「设置 → 我 → 通知」中关闭。',
  },
};

/** "September 2026" in `tag`, from YYYY-MM. */
function monthName(tag: string, month: string): string {
  const d = new Date(`${month}-01T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return month;
  return new Intl.DateTimeFormat(tag, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    d,
  );
}

function summary(locale: MailLocale, m: Of<'ai-summary'>, ctx: MessageContext): Message {
  const w = SUMMARY[locale];
  const { tag, numbers } = reminderWords(locale, ctx.region);
  const n = (v: number | string) => new Intl.NumberFormat(numbers).format(Number(v) || 0);
  const money = new Intl.NumberFormat(numbers, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  });
  const cost = m.cost.length
    ? m.cost.map((c) => `${c.currency} ${money.format(Number(c.amount) || 0)}`).join(' + ')
    : null;
  const month = monthName(tag, m.month);
  return {
    subject: w.subject(month),
    paragraphs: [
      w.line(month, n(m.calls), n(m.tokens), cost),
      ...(m.unknownCostCalls > 0 ? [w.unknown(n(m.unknownCostCalls))] : []),
    ],
    action: { label: w.action, url: page(ctx, '/settings/ai/usage') },
    footnote: w.footnote,
  };
}

function lines(
  locale: MailLocale,
  f: ReminderFacts,
  ctx: MessageContext,
): { headline: string; where: string } {
  const w = reminderWords(locale, ctx.region);
  return { headline: w.headline(f), where: `${WORDS[locale].where}: ${w.where(f)}` };
}

function table(locale: MailLocale): NotifyTable {
  const t = WORDS[locale];
  const tagOf = (ctx: MessageContext) => reminderWords(locale, ctx.region).tag;
  return {
    reminder: (m, ctx: MessageContext): Message => {
      const { headline, where } = lines(locale, m.item, ctx);
      return {
        subject: headline,
        paragraphs: [`${headline}.`, where],
        action: { label: t.open, url: page(ctx, m.item.link) },
        footnote: t.reminderFootnote(page(ctx, SETTINGS)),
      };
    },
    'reminder-digest': (m, ctx) => {
      const day = longDay(tagOf(ctx), m.day);
      return {
        subject: t.digestSubject(REMINDER_COUNT[locale](m.items.length), day),
        paragraphs: [
          t.digestIntro(day),
          ...m.items.map((f) => {
            const { headline, where } = lines(locale, f, ctx);
            return `${headline}. ${where}. ${page(ctx, f.link)}`;
          }),
        ],
        action: { label: t.openKept, url: page(ctx, '/') },
        footnote: t.digestFootnote(page(ctx, SETTINGS)),
      };
    },
    'membership-ended': (m, ctx) => ({
      subject: t.ended.subject(m.memberName, m.locationName),
      paragraphs: [
        t.ended.body(m.memberName, m.locationName, t.role[m.role], longDay(tagOf(ctx), m.endedOn)),
      ],
      footnote: t.ended.footnote,
    }),
    'channel-test': (_m, ctx) => ({
      subject: t.test.subject,
      paragraphs: [t.test.body],
      action: { label: t.failing.action, url: page(ctx, SETTINGS) },
      footnote: t.test.footnote,
    }),
    'ai-summary': (m, ctx) => summary(locale, m, ctx),
    'channel-failing': (m, ctx) => ({
      subject: t.failing.subject,
      paragraphs: [t.failing.body(m.label ?? m.host ?? ''), t.failing.next],
      action: { label: t.failing.action, url: page(ctx, SETTINGS) },
      footnote: t.failing.footnote,
    }),
  };
}

export const NOTIFY_MESSAGES: Record<MailLocale, NotifyTable> = {
  ar: table('ar'),
  de: table('de'),
  en: table('en'),
  es: table('es'),
  fr: table('fr'),
  it: table('it'),
  pl: table('pl'),
  uk: table('uk'),
  vi: table('vi'),
  zh: table('zh'),
};
