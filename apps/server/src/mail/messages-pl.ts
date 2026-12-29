// Polish mail. Same shape as the English table in messages.ts; keep them in step.
import type { SecurityEvent } from '../auth/security.js';
import type { AdminAction, AiCapFacts } from './mailer.js';
import {
  aiPage,
  type Chrome,
  type CoreTable,
  capFactsOf,
  capitalise,
  day,
  deviceName,
  diskFacts,
  type Message,
  type MessageContext,
  mailDay,
  mailTime,
  num,
  page,
  tokens,
} from './message-kit.js';

// The form a Polish noun takes after a number: one (1), few (2 to 4, 22 to 24 and so on, but not
// 12 to 14), many (0, 5 to 21, 25 and so on) or other (a fraction).
const plForm = (n: number) => new Intl.PluralRules('pl').select(n);

// How many, with the noun in the form the number asks for, and the number written the Polish way
// (1,5; 24 000).
const plCount = (n: number, one: string, few: string, many: string, other: string) => {
  const form = plForm(n);
  const noun = form === 'one' ? one : form === 'few' ? few : form === 'many' ? many : other;
  return `${new Intl.NumberFormat('pl').format(n)} ${noun}`;
};

// A role after „w roli” (the genitive): „w roli członka”.
const PL_ROLE = { admin: 'administratora', member: 'członka', viewer: 'przeglądającego' } as const;

const PL_NOT_YOU = 'Jeśli to nie Ty, od razu zresetuj hasło na stronie logowania.';

const PL_SECURITY: Record<SecurityEvent, (ctx: MessageContext) => Message> = {
  'passkey-added': () => ({
    subject: 'Do Twojego konta Kept dodano klucz dostępu',
    paragraphs: [
      'Do Twojego konta Kept dodano nowy klucz dostępu i wylogowano Cię ze wszystkich innych urządzeń.',
    ],
    footnote:
      'Jeśli to nie Ty, od razu zresetuj hasło i usuń ten klucz dostępu w sekcji Ustawienia → Logowanie i bezpieczeństwo.',
  }),
  'two-factor-disabled': () => ({
    subject: 'Wyłączono uwierzytelnianie dwuskładnikowe',
    paragraphs: [
      'Na Twoim koncie Kept wyłączono uwierzytelnianie dwuskładnikowe i wylogowano Cię ze wszystkich innych urządzeń.',
    ],
    footnote:
      'Jeśli to nie Ty, od razu zresetuj hasło i ponownie włącz uwierzytelnianie dwuskładnikowe.',
  }),
  'passkey-removed': () => ({
    subject: 'Z Twojego konta Kept usunięto klucz dostępu',
    paragraphs: [
      'Z Twojego konta Kept usunięto klucz dostępu i wylogowano Cię ze wszystkich innych urządzeń. Nie można się już nim zalogować.',
    ],
    footnote: PL_NOT_YOU,
  }),
  'two-factor-enabled': () => ({
    subject: 'Włączono uwierzytelnianie dwuskładnikowe',
    paragraphs: [
      'Na Twoim koncie Kept włączono uwierzytelnianie dwuskładnikowe i wylogowano Cię ze wszystkich innych urządzeń. Od teraz przy logowaniu trzeba podać kod z aplikacji uwierzytelniającej.',
    ],
    footnote:
      'Jeśli to nie Ty, od razu zresetuj hasło i sprawdź sekcję Ustawienia → Logowanie i bezpieczeństwo.',
  }),
  'two-factor-replaced': () => ({
    subject: 'Ponownie skonfigurowano uwierzytelnianie dwuskładnikowe',
    paragraphs: [
      'Na Twoim koncie Kept ponownie skonfigurowano uwierzytelnianie dwuskładnikowe z nową aplikacją uwierzytelniającą i wylogowano Cię ze wszystkich innych urządzeń. Kody ze starej aplikacji i stare kody zapasowe już nie działają.',
    ],
    footnote:
      'Jeśli to nie Ty, od razu zresetuj hasło i sprawdź sekcję Ustawienia → Logowanie i bezpieczeństwo.',
  }),
  'backup-codes-new': () => ({
    subject: 'Utworzono nowe kody zapasowe do Twojego konta Kept',
    paragraphs: [
      'Utworzono nowe kody zapasowe do uwierzytelniania dwuskładnikowego na Twoim koncie Kept i wylogowano Cię ze wszystkich innych urządzeń. Stare kody zapasowe już nie działają.',
    ],
    footnote: PL_NOT_YOU,
  }),
  'sign-in-unlinked': () => ({
    subject: 'Od Twojego konta Kept odłączono sposób logowania',
    paragraphs: [
      'Od Twojego konta Kept odłączono logowanie zewnętrzne (np. przez Google) i wylogowano Cię ze wszystkich innych urządzeń. Nie można się już w ten sposób zalogować.',
    ],
    footnote: PL_NOT_YOU,
  }),
  'password-changed': () => ({
    subject: 'Zmieniono hasło do Twojego konta Kept',
    paragraphs: [
      'Zmieniono hasło do Twojego konta Kept i wylogowano Cię ze wszystkich innych urządzeń.',
    ],
    footnote: PL_NOT_YOU,
  }),
  'unverified-account-reset': () => ({
    subject: 'Potwierdzono Twój adres e-mail',
    paragraphs: [
      'Hasło do Twojego konta Kept zresetowano za pomocą linku wysłanego do tej skrzynki pocztowej, co potwierdza, że adres e-mail konta należy do Ciebie.',
      'Ten adres nie był wcześniej potwierdzony, więc na wypadek gdyby konto założył ktoś inny, usunięto wszystkie dotychczasowe klucze dostępu i ustawienia uwierzytelniania dwuskładnikowego oraz wylogowano wszystkie urządzenia.',
    ],
    footnote:
      'Zaloguj się nowym hasłem i ponownie skonfiguruj uwierzytelnianie dwuskładnikowe, jeśli z niego korzystasz. Jeśli hasło zresetował ktoś inny, od razu zresetuj je jeszcze raz.',
  }),
  'unverified-account-link': () => ({
    subject: 'Potwierdzono Twój adres e-mail',
    paragraphs: [
      'Zalogowano się do Kept za pomocą linku wysłanego do tej skrzynki pocztowej, co potwierdza, że adres e-mail konta należy do Ciebie.',
      'Ten adres nie był wcześniej potwierdzony, więc na wypadek gdyby konto założył ktoś inny, usunięto hasło, klucze dostępu i ustawienia uwierzytelniania dwuskładnikowego tego konta oraz wylogowano wszystkie inne urządzenia.',
    ],
    footnote:
      'W ustawieniach konta ustaw nowe hasło i ponownie skonfiguruj uwierzytelnianie dwuskładnikowe, jeśli z niego korzystasz.',
  }),
  'email-confirmed-in-session': () => ({
    subject: 'Potwierdzono Twój adres e-mail',
    paragraphs: [
      'Link do logowania wysłany do tej skrzynki pocztowej otwarto w przeglądarce, która była już zalogowana na Twoje konto Kept. To potwierdza, że adres e-mail konta należy do Ciebie.',
      'Ponieważ link otwarto właśnie tam, hasło, klucze dostępu, ustawienia uwierzytelniania dwuskładnikowego i zalogowane urządzenia tego konta pozostały bez zmian.',
    ],
    footnote:
      'Jeśli hasło lub klucze dostępu tego konta ustawił ktoś inny albo nie rozpoznajesz zalogowanych urządzeń, od razu zresetuj hasło na stronie logowania i sprawdź sekcję Ustawienia → Logowanie i bezpieczeństwo.',
  }),
};

const PL_ADMIN: Record<AdminAction, (locationName: string) => Message> = {
  disabled: () => ({
    subject: 'Twoje konto Kept zostało wyłączone',
    paragraphs: [
      'Administrator tego serwera Kept wyłączył Twoje konto. Nie możesz się zalogować, dopóki nie zostanie ponownie włączone.',
    ],
  }),
  enabled: () => ({
    subject: 'Twoje konto Kept zostało ponownie włączone',
    paragraphs: [
      'Administrator ponownie włączył Twoje konto. Możesz logować się tak jak wcześniej.',
    ],
  }),
  'two-factor-reset': () => ({
    subject: 'Zresetowano uwierzytelnianie dwuskładnikowe na Twoim koncie',
    paragraphs: [
      'Administrator usunął z Twojego konta uwierzytelnianie dwuskładnikowe i wylogował Cię ze wszystkich urządzeń. Zwykle dzieje się tak po utracie aplikacji uwierzytelniającej.',
      'Skonfiguruj ponownie uwierzytelnianie dwuskładnikowe w ustawieniach konta.',
    ],
  }),
  'signed-out-everywhere': () => ({
    subject: 'Wylogowano Cię z Kept na wszystkich urządzeniach',
    paragraphs: [
      'Administrator wylogował Cię ze wszystkich urządzeń. Zaloguj się ponownie, aby kontynuować.',
    ],
  }),
  'instance-admin-granted': () => ({
    subject: 'Masz teraz uprawnienia administratora tego serwera Kept',
    paragraphs: [
      'Nadano Ci uprawnienia administratora serwera: możesz teraz zarządzać użytkownikami i ustawieniami tego serwera Kept.',
    ],
  }),
  'instance-admin-revoked': () => ({
    subject: 'Nie masz już uprawnień administratora tego serwera Kept',
    paragraphs: [
      'Odebrano Ci uprawnienia administratora serwera. Twoje własne lokalizacje i wszystko, co się w nich znajduje, pozostają bez zmian.',
    ],
  }),
  'password-reset-issued': () => ({
    subject: 'Wygenerowano kod resetowania hasła do Twojego konta',
    paragraphs: [
      'Osoba zarządzająca tym serwerem Kept wygenerowała jednorazowy kod resetowania hasła do Twojego konta. Wylogowano Cię przy tym ze wszystkich urządzeń.',
      'Ta osoba przekaże Ci kod, za pomocą którego ustawisz nowe hasło.',
    ],
  }),
  'location-ownership-received': (name) => ({
    subject: `Lokalizacja „${name}” należy teraz do Ciebie`,
    paragraphs: [
      `Osoba zarządzająca tym serwerem Kept przekazała Ci własność lokalizacji „${name}”.`,
    ],
  }),
  'location-ownership-moved': (name) => ({
    subject: `Lokalizacja „${name}” ma nowego właściciela`,
    paragraphs: [
      `Osoba zarządzająca tym serwerem Kept przekazała lokalizację „${name}” nowemu właścicielowi. Nadal masz w niej rolę administratora.`,
    ],
  }),
  'token-created': () => ({
    subject: 'Utworzono token dla Twojego konta',
    paragraphs: [
      'Osoba zarządzająca tym serwerem Kept utworzyła na serwerze osobisty token dla Twojego konta na potrzeby aplikacji, np. Home Assistant lub asystenta AI. Token może robić to samo co Ty w lokalizacjach, dla których go utworzono.',
      'Jeśli token nie powstał na Twoją prośbę, unieważnij go w sekcji Ustawienia → Połączenia.',
    ],
  }),
};

// AI caps (D206): the cap in words, as it stands alone or after a verb (nom) and after „80%” or
// „w ramach” (gen), and how much of it is used.
function plCapOf(c: AiCapFacts): { nom: string; gen: string } {
  switch (c.scope) {
    case 'location':
      return {
        nom: `limit AI lokalizacji „${c.target}”`,
        gen: `limitu AI lokalizacji „${c.target}”`,
      };
    case 'member':
      return c.target
        ? { nom: `limit AI użytkownika ${c.target}`, gen: `limitu AI użytkownika ${c.target}` }
        : { nom: 'limit AI jednej z osób', gen: 'limitu AI jednej z osób' };
    case 'account':
      return { nom: 'limit AI Twojego konta', gen: 'limitu AI Twojego konta' };
    case 'user':
      return { nom: 'Twój osobisty limit AI', gen: 'Twojego osobistego limitu AI' };
    case 'instance':
      return { nom: 'limit AI tego serwera', gen: 'limitu AI tego serwera' };
    case 'instance_account':
      return c.target
        ? {
            nom: `przydział użytkownika ${c.target} z klucza AI tego serwera`,
            gen: `przydziału użytkownika ${c.target} z klucza AI tego serwera`,
          }
        : {
            nom: 'przydział z klucza AI tego serwera',
            gen: 'przydziału z klucza AI tego serwera',
          };
  }
}
const plUsed = (c: AiCapFacts, region?: string | null) =>
  c.unit === 'money'
    ? `${c.used.replace('.', ',')} ${c.currency} z ${c.limit.replace('.', ',')} ${c.currency}`
    : `${tokens('pl', c.used, region)} z ${tokens('pl', c.limit, region)} tokenów`;

function plCap(level: 80 | 100, c: AiCapFacts, ctx: MessageContext, footnote: string): Message {
  const cap = plCapOf(c);
  if (level === 80) {
    return {
      subject: `Kept: w tym miesiącu wykorzystano 80% ${cap.gen}`,
      paragraphs: [
        `${capitalise(cap.nom)}: w tym miesiącu wykorzystano już ${plUsed(c, ctx.region)}.`,
        'Po osiągnięciu limitu działanie AI zostanie wstrzymane do pierwszego dnia następnego miesiąca. Dodawanie przedmiotów nadal będzie działać, a ich zdjęcia zostaną odczytane po wznowieniu działania AI.',
      ],
      action: { label: 'Otwórz ustawienia AI', url: aiPage(ctx, c.scope) },
      footnote,
    };
  }
  return {
    subject: `Kept: działanie AI wstrzymane do ${day(c.pausedUntil)}`,
    paragraphs: [
      `Wyczerpano ${cap.nom}: w tym miesiącu wykorzystano ${plUsed(c, ctx.region)}.`,
      `Działanie AI jest wstrzymane do ${day(c.pausedUntil)}. Dodawanie przedmiotów nadal działa, a ich zdjęcia zostaną odczytane po wznowieniu. Aby wznowić działanie AI wcześniej, zwiększ limit albo go usuń.`,
    ],
    action: { label: 'Wznów teraz', url: aiPage(ctx, c.scope) },
    footnote,
  };
}

export const PL: CoreTable = {
  'magic-link': (m) => ({
    subject: 'Twój link do logowania w Kept',
    paragraphs: [
      'Otwórz ten link, aby zalogować się do Kept. Link jest jednorazowy i ważny przez najbliższe 15 minut.',
    ],
    action: { label: 'Zaloguj się', url: m.url },
    footnote:
      'Jeśli to nie Ty próbujesz się zalogować, zignoruj tę wiadomość. Bez tego linku nikt się nie zaloguje.',
  }),
  'password-reset': (m) => ({
    subject: 'Zresetuj hasło do konta Kept',
    paragraphs: [
      'Ktoś poprosił o zresetowanie hasła do tego konta Kept. Otwórz ten link, aby ustawić nowe hasło. Link jest jednorazowy i ważny przez najbliższą godzinę.',
    ],
    action: { label: 'Ustaw nowe hasło', url: m.url },
    footnote: 'Jeśli to nie Ty, zignoruj tę wiadomość: Twoje hasło się nie zmieni.',
  }),
  'email-change-confirm': (m) => ({
    subject: 'Potwierdź nowy adres e-mail',
    paragraphs: [
      `Ktoś zalogowany na Twoje konto Kept chce zmienić adres e-mail tego konta na ${m.newEmail}. Jeśli to Ty, potwierdź zmianę tym linkiem w ciągu najbliższej godziny.`,
    ],
    action: { label: 'Potwierdź zmianę', url: m.url },
    footnote:
      'Jeśli to nie Ty, nie otwieraj linku: adres e-mail konta się nie zmieni. Warto też zmienić hasło.',
  }),
  'email-change-verify': (m) => ({
    subject: 'Potwierdź adres e-mail dla Kept',
    paragraphs: [
      'Otwórz ten link, aby dokończyć zmianę adresu e-mail Twojego konta Kept na ten adres.',
    ],
    action: { label: 'Potwierdź ten adres', url: m.url },
    footnote:
      'Jeśli nie spodziewasz się tej wiadomości, zignoruj ją: nic się nie zmieni, dopóki ktoś nie użyje linku.',
  }),
  'email-changed': (m) => ({
    subject: 'Zmieniono adres e-mail Twojego konta Kept',
    paragraphs: [
      `Twoje konto Kept używa teraz adresu ${m.newEmail}. Na dotychczasowy adres nie będą już przychodzić wiadomości z tego konta.`,
    ],
    footnote:
      'Jeśli ta zmiana nie pochodzi od Ciebie, skontaktuj się z osobą zarządzającą tym serwerem Kept.',
  }),
  'account-deletion': (m, ctx) => {
    const day = mailDay('pl', m.purgeAfter, m.timezone, ctx.region);
    return {
      subject: `Twoje konto Kept zostanie usunięte ${day}`,
      paragraphs: [
        `Na Twoją prośbę konto Kept zostanie usunięte ${day} razem z Twoją lokalizacją „Osobiste” i wszystkim, co się w niej znajduje.`,
        'Do tego czasu po zalogowaniu zobaczysz tę datę i możliwość zachowania konta. To, co dodano z Twojego konta do lokalizacji innych osób, tam pozostanie.',
      ],
      footnote:
        'Jeśli o usunięcie konta poprosił ktoś inny, od razu się zaloguj, wybierz „Zachowaj moje konto” i zmień hasło.',
    };
  },
  'report-ready': (m) => {
    const name = {
      inventory: 'Raport inwentarza',
      insurance: 'Raport dla ubezpieczyciela',
      vehicle_history: 'Historia pojazdu',
    }[m.report];
    return {
      subject: m.place ? `${name}: ${m.place}` : name,
      paragraphs: [
        m.attached
          ? 'Zamówiony raport jest gotowy. Znajdziesz go w załączniku jako plik PDF.'
          : 'Zamówiony raport jest gotowy, ale jest za duży, by dołączyć go do wiadomości. Aby go pobrać, wydrukuj raport ponownie w Kept.',
      ],
      footnote:
        'Zaplanowane raporty znajdziesz w sekcji Ustawienia → Ja → Powiadomienia, gdzie możesz je wyłączyć.',
    };
  },
  invite: (m) => ({
    subject: m.inviterName
      ? `${m.inviterName} zaprasza Cię do lokalizacji „${m.locationName}” w Kept`
      : `Zaproszenie do lokalizacji „${m.locationName}” w Kept`,
    paragraphs: [
      m.inviterName
        ? `${m.inviterName} zaprasza Cię do lokalizacji „${m.locationName}” w roli ${PL_ROLE[m.role]}.`
        : `Otrzymujesz zaproszenie do lokalizacji „${m.locationName}” w roli ${PL_ROLE[m.role]}.`,
      'Kept prowadzi spis Twoich przedmiotów: pokazuje, gdzie są i jakie terminy ich dotyczą.',
    ],
    action: { label: 'Zaakceptuj zaproszenie', url: m.url },
    footnote:
      'Jeśli nie spodziewasz się tego zaproszenia, zignoruj je: bez Twojej akceptacji nic się nie stanie.',
  }),
  'sign-up-existing': (_m, ctx) => ({
    subject: 'Ktoś próbował zarejestrować się na Twój adres e-mail',
    paragraphs: [
      'Ktoś próbował założyć konto Kept na ten adres, ale jest on już przypisany do konta. Nowego konta nie utworzono.',
      'Jeśli to Ty, po prostu się zaloguj. Jeśli nie pamiętasz hasła, możesz je zresetować na stronie logowania.',
    ],
    action: { label: 'Zaloguj się', url: page(ctx, '/signin') },
    footnote: 'Jeśli to nie Ty, nie musisz nic robić.',
  }),
  'security-notice': (m, ctx) => PL_SECURITY[m.event](ctx),
  'backup-code-used': (m, ctx) => {
    const when = mailTime('pl', m.at, m.timeZone, ctx.region);
    const device = deviceName(m, (browser, os) => `${browser} (${os})`);
    const form = plForm(m.left);
    return {
      subject: 'Do zalogowania się na Twoje konto Kept użyto kodu zapasowego',
      paragraphs: [
        device
          ? `Do zalogowania się na Twoje konto Kept użyto kodu zapasowego. Data i godzina: ${when}. Urządzenie: ${device}.`
          : `Do zalogowania się na Twoje konto Kept użyto kodu zapasowego. Data i godzina: ${when}.`,
        m.left === 0
          ? 'To był Twój ostatni kod zapasowy. Utwórz nowe w sekcji Ustawienia → Logowanie i bezpieczeństwo → Nowe kody zapasowe.'
          : `${form === 'one' ? 'Został' : form === 'few' ? 'Zostały' : 'Zostało'} ${plCount(m.left, 'kod zapasowy', 'kody zapasowe', 'kodów zapasowych', 'kodu zapasowego')}.`,
        'Jeśli kod został użyty, bo nie masz już aplikacji uwierzytelniającej, skonfiguruj ponownie uwierzytelnianie dwuskładnikowe z nową aplikacją w sekcji Ustawienia → Logowanie i bezpieczeństwo → Skonfiguruj ponownie. Dostaniesz wtedy także nowe kody zapasowe.',
      ],
      footnote:
        'Jeśli to nie Ty, od razu zresetuj hasło na stronie logowania. Następnie utwórz nowe kody zapasowe w sekcji Ustawienia → Logowanie i bezpieczeństwo → Nowe kody zapasowe (stare przestaną działać) i wyloguj się z pozostałych urządzeń w sekcji Ustawienia → Sesje i urządzenia → Wyloguj się ze wszystkich innych urządzeń.',
    };
  },
  'admin-action': (m) => ({
    ...PL_ADMIN[m.action](m.locationName ?? ''),
    footnote: 'To automatyczne powiadomienie dotyczące Twojego konta.',
  }),
  'owner-new-member': (m) => ({
    subject: `Nowa osoba w lokalizacji „${m.locationName}”: ${m.memberName}`,
    paragraphs: [
      m.managed
        ? `Do lokalizacji „${m.locationName}” dodano konto zarządzane w roli ${PL_ROLE[m.role]}: ${m.memberName}.`
        : `${m.memberName} ma teraz dostęp do lokalizacji „${m.locationName}” w roli ${PL_ROLE[m.role]}.`,
    ],
    footnote:
      'Jako właściciel dostajesz taką wiadomość o każdej nowej osobie w lokalizacji. W ustawieniach lokalizacji możesz zmieniać role osób lub usuwać je z lokalizacji.',
  }),
  'ai-cap': (m, ctx) =>
    plCap(
      m.level,
      m.cap,
      ctx,
      'Otrzymujesz tę wiadomość, bo ten limit ustawiono z Twojego konta albo obejmuje on Twoje korzystanie z AI. Taka wiadomość przychodzi raz w miesiącu.',
    ),
  'admin-alert': (m, ctx) => {
    const footnote =
      'Otrzymujesz tę wiadomość jako administrator tego serwera Kept. Przychodzi najwyżej raz dziennie, dopóki problem trwa.';
    if (m.alert === 'ai_instance_cap_warning' || m.alert === 'ai_instance_cap_reached') {
      const c = capFactsOf(m.details);
      if (c) return plCap(m.alert === 'ai_instance_cap_warning' ? 80 : 100, c, ctx, footnote);
    }
    if (m.alert === 'ai_instance_key_rejected') {
      return {
        subject: 'Kept: klucz AI serwera został odrzucony',
        paragraphs: [
          `${String(m.details.provider ?? 'Dostawca AI')} odrzuca klucz AI tego serwera, więc zadania AI opłacane z tego klucza czekają.`,
          'Wymień klucz w sekcji Administracja → AI. Oczekujące zadania zostaną wznowione po zapisaniu nowego klucza.',
        ],
        action: { label: 'Otwórz ustawienia AI', url: page(ctx, '/admin/ai') },
        footnote,
      };
    }
    if (m.alert === 'failed_jobs_rising') {
      const failed = num(m.details.failedLastHour);
      return {
        subject: 'Kept: zadania w tle kończą się błędem',
        paragraphs: [
          `W ciągu ostatniej godziny ${plForm(failed) === 'few' ? 'nie powiodły się' : 'nie powiodło się'} ${plCount(failed, 'zadanie w tle', 'zadania w tle', 'zadań w tle', 'zadania w tle')}.`,
          'Lista nieudanych zadań pokazuje, co się nie powiodło i dlaczego. Stamtąd możesz ponowić te zadania albo je odrzucić.',
        ],
        action: { label: 'Otwórz nieudane zadania', url: page(ctx, '/admin/jobs') },
        footnote,
      };
    }
    if (m.alert === 'backup_failed') {
      return {
        subject: 'Kept: nocna kopia zapasowa nie powiodła się',
        paragraphs: [
          `Nocna kopia zapasowa nie została ukończona: ${String(m.details.error ?? '')}`,
          m.details.lastOk
            ? `Ostatnia udana kopia zapasowa powstała ${day(m.details.lastOk)}. Dopóki kolejna kopia się nie uda, wszystko, co zapisano od tamtej pory, nie ma kopii zapasowej.`
            : 'Nie udała się jeszcze żadna kopia zapasowa, więc nic na tym serwerze Kept nie ma kopii zapasowej.',
        ],
        action: { label: 'Otwórz stronę statusu', url: page(ctx, '/admin/status') },
        footnote,
      };
    }
    if (m.alert === 'backup_stale') {
      return {
        subject: 'Kept: brak kopii zapasowej od ponad 36 godzin',
        paragraphs: [
          m.details.lastOkAt
            ? `Ostatnia udana kopia zapasowa powstała ${day(m.details.lastOkAt)}. Kept tworzy kopię zapasową co noc, więc nocne tworzenie kopii przestało działać.`
            : 'Kopie zapasowe są skonfigurowane, ale żadna nie została jeszcze ukończona.',
          'Na stronie kopii zapasowych widać każde wykonanie kopii i przyczynę niepowodzenia. Jeśli proces w tle Kept nie działa, uruchom go ponownie.',
        ],
        action: { label: 'Otwórz kopie zapasowe', url: page(ctx, '/admin/backups') },
        footnote,
      };
    }
    if (m.alert === 'disk_space_low') {
      const d = diskFacts(m.details, true);
      return {
        subject: d.backup
          ? 'Kept: dysk kopii zapasowych jest prawie pełny'
          : 'Kept: dysk danych jest prawie pełny',
        paragraphs: [
          `Dysk jest zapełniony w ${d.percent}%, zostało na nim ${d.gb} GB wolnego miejsca.`,
          d.backup
            ? 'Gdy się zapełni, nocna kopia zapasowa się nie powiedzie. Zwolnij trochę miejsca, przydziel większy dysk albo zmniejsz liczbę przechowywanych kopii w ustawieniach kopii zapasowych.'
            : 'Gdy się zapełni, Kept nie zapisze nowych zdjęć ani dokumentów, a jego baza danych może przestać działać. Zwolnij trochę miejsca albo przydziel większy dysk.',
        ],
        action: { label: 'Otwórz stronę statusu', url: page(ctx, '/admin/status') },
        footnote,
      };
    }
    if (m.alert === 'bucket_versioning_off') {
      return {
        subject: 'Kept: wersjonowanie zasobnika plików jest wyłączone',
        paragraphs: [
          'Kept przechowuje pliki w zasobniku S3, a nocna kopia zapasowa zostawia je tam, gdzie są. W tym zasobniku wersjonowanie jest wyłączone, więc pliku usuniętego lub nadpisanego przez pomyłkę albo przez kogoś, kto ma klucz do zasobnika, nie da się przywrócić.',
          'Włącz wersjonowanie zasobnika u swojego dostawcy usług przechowywania danych. Ten alert przestanie przychodzić, gdy kolejna kopia zapasowa wykryje, że wersjonowanie jest włączone.',
        ],
        action: { label: 'Otwórz stronę statusu', url: page(ctx, '/admin/status') },
        footnote,
      };
    }
    if (m.alert === 'restore_drill_due') {
      return {
        subject: 'Kept: czas na próbne przywracanie',
        paragraphs: [
          m.details.lastDrillAt
            ? `Ostatnie próbne przywracanie odbyło się ${day(m.details.lastDrillAt)}, ponad 30 dni temu.`
            : 'Nie przeprowadzono jeszcze żadnego próbnego przywracania.',
          'Próbne przywracanie odtwarza najnowszą kopię zapasową w tymczasowej bazie danych i sprawdza każdą tabelę, dzięki czemu wiesz, że kopie naprawdę da się przywrócić. Uruchom `kept admin backup drill` zgodnie z instrukcją przywracania.',
        ],
        action: { label: 'Otwórz kopie zapasowe', url: page(ctx, '/admin/backups') },
        footnote,
      };
    }
    if (m.alert === 'backup_verify_failed') {
      return {
        subject: 'Kept: cotygodniowe sprawdzenie kopii zapasowych wykryło problem',
        paragraphs: [
          `Cotygodniowe sprawdzenie repozytorium kopii zapasowych nie powiodło się: ${String(m.details.error ?? '')}`,
          'Twoich kopii zapasowych może nie dać się przywrócić w obecnym stanie. Otwórz sekcję Administracja → Kopie zapasowe, aby zobaczyć, co wykryło sprawdzenie, i sprawdź ponownie po usunięciu problemu.',
        ],
        action: { label: 'Otwórz kopie zapasowe', url: page(ctx, '/admin/backups') },
        footnote,
      };
    }
    if (m.alert === 'backup_suspicious_size') {
      return {
        subject: 'Kept: najnowsza kopia zapasowa wygląda na zbyt małą',
        paragraphs: [
          'Najnowsza kopia zapasowa jest znacznie mniejsza od ostatniej udanej. Została zachowana, ale żadnej starszej kopii nie usunięto, więc udane kopie nadal są dostępne.',
          'Jeśli celowo usunięto dużo danych, wszystko jest w porządku, a ten alert zniknie po kolejnych kopiach zapasowych. Jeśli nie, zanim cokolwiek przywrócisz, sprawdź, co się zmieniło.',
        ],
        action: { label: 'Otwórz kopie zapasowe', url: page(ctx, '/admin/backups') },
        footnote,
      };
    }
    if (m.alert === 'webhook_failing') {
      return {
        subject: 'Kept: webhook lokalizacji ciągle zawodzi',
        paragraphs: [
          `Od ${day(m.details.since)} webhook skonfigurowany w jednej z lokalizacji na tym serwerze Kept nie zdołał niczego dostarczyć, więc oznaczono go jako niedziałający.`,
          'Kept ponawia próbę przy każdym nowym zdarzeniu. Właściciele i administratorzy lokalizacji widzą ten problem i mogą naprawić lub usunąć webhook w sekcji Ustawienia lokalizacji → Webhooki.',
        ],
        action: { label: 'Otwórz stronę statusu', url: page(ctx, '/admin/status') },
        footnote,
      };
    }
    if (m.alert === 'reminders_not_scanned') {
      return {
        subject: 'Kept: przypomnienia przestały być wysyłane',
        paragraphs: [
          m.details.lastOkAt
            ? `Ostatnie sprawdzenie przypomnień do wysłania odbyło się ${day(m.details.lastOkAt)}, ponad 2 godziny temu. Dopóki Kept nie sprawdzi ich ponownie, nikt nie dostanie nowych przypomnień.`
            : 'Nie ukończono jeszcze ani jednego sprawdzenia przypomnień do wysłania, więc nikt nie dostaje przypomnień.',
          'Proces w tle Kept sprawdza przypomnienia co 15 minut. Lista nieudanych zadań pokazuje, dlaczego sprawdzanie się zatrzymało. Jeśli proces w tle nie działa, uruchom go ponownie.',
        ],
        action: { label: 'Otwórz nieudane zadania', url: page(ctx, '/admin/jobs') },
        footnote,
      };
    }
    if (m.alert === 'llm_default_partition') {
      return {
        subject: 'Kept: rekordy wywołań AI wymagają uwagi',
        paragraphs: [
          `Poza właściwą partycją miesięczną zapisano ${plCount(num(m.details.rows), 'rekord wywołania AI', 'rekordy wywołań AI', 'rekordów wywołań AI', 'rekordu wywołań AI')} (od ${day(m.details.oldest)} do ${day(m.details.newest)}).`,
          'Kept nie może utworzyć partycji dla tego miesiąca, dopóki te rekordy nie zostaną do niej przeniesione, więc nocne zadanie konserwacji danych AI nadal będzie kończyć się błędem. Trzeba je przenieść bezpośrednio w bazie danych, co należy do osoby zarządzającej tym serwerem Kept.',
        ],
        action: { label: 'Otwórz stronę statusu', url: page(ctx, '/admin/status') },
        footnote,
      };
    }
    return {
      subject: 'Kept: wpisy dziennika audytu wymagają uwagi',
      paragraphs: [
        `Poza właściwą partycją miesięczną zapisano ${plCount(num(m.details.rows), 'wpis dziennika audytu', 'wpisy dziennika audytu', 'wpisów dziennika audytu', 'wpisu dziennika audytu')} (od ${day(m.details.oldest)} do ${day(m.details.newest)}).`,
        'Kept nie może utworzyć partycji dla tego miesiąca, dopóki te wpisy nie zostaną do niej przeniesione, więc nocne zadanie konserwacji nadal będzie kończyć się błędem. Trzeba je przenieść bezpośrednio w bazie danych, co należy do osoby zarządzającej tym serwerem Kept.',
      ],
      action: { label: 'Otwórz stronę statusu', url: page(ctx, '/admin/status') },
      footnote,
    };
  },
};

export const PL_CHROME: Chrome = {
  dir: 'ltr',
  linkFallback: 'Jeśli przycisk nie działa, skopiuj ten adres do przeglądarki:',
  sentBy: (host) => `Wiadomość wysłana przez Kept z serwera ${host}.`,
  about: (site) => `Kept – inwentarz domowy o otwartym kodzie źródłowym: ${site}`,
};
