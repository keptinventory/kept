import { describe, expect, it } from 'vitest';
import { MAP_MODEL_KEYS, MAP_MODELS, type MapModelKey, mapModel } from './map.js';
import {
  foldText,
  SHAPE_GROUP,
  SHAPE_GROUPS,
  SHAPE_LANGS,
  SHAPE_WORD_LANGS,
  SHAPE_WORDS,
  type ShapeInput,
  searchShapes,
  shapeOnAdd,
  shapeWordsByLang,
  suggestShapes,
} from './map-shapes.js';

const first = (input: ShapeInput) => suggestShapes(input).shapes[0]?.model;
const sure = (input: ShapeInput) => suggestShapes(input).confident;

describe('the shape catalogue', () => {
  it('puts every shape in a group and gives it words', () => {
    for (const key of MAP_MODEL_KEYS) {
      expect(SHAPE_GROUPS, key).toContain(SHAPE_GROUP[key]);
      expect(SHAPE_WORDS[key].length, key).toBeGreaterThan(0);
    }
  });

  it('has a small device for gadgets with no model of their own, at a gadget’s size', () => {
    const d = mapModel('device');
    expect(d.w).toBeLessThanOrEqual(0.3);
    expect(d.d).toBeLessThanOrEqual(0.3);
    expect(d.h).toBeLessThanOrEqual(0.15);
    expect(d.small).toBe(true);
    expect(MAP_MODELS.device.kind).toBe('thing');
  });

  it('folds Vietnamese marks and đ, and Cyrillic й and ї, keeping the letters', () => {
    expect(foldText('Máy giặt')).toBe('may giat');
    expect(foldText('Đèn bàn')).toBe('den ban');
    expect(foldText('Холодильник')).toBe('холодильник');
    expect(foldText('Чайник')).toBe('чаиник');
    expect(foldText('Їжа')).toBe('іжа');
  });

  it('folds accents, ß and Arabic letter forms', () => {
    expect(foldText('Téléviseur')).toBe('televiseur');
    expect(foldText('Gießkanne')).toBe('giesskanne');
    expect(foldText('ثلاجة')).toBe('ثلاجه');
    expect(foldText('أريكة')).toBe('اريكه');
    expect(foldText('TV-Möbel')).toBe('tv mobel');
  });
});

describe('suggestShapes: the type first', () => {
  it('gives a TV-type thing the TV shape, confidently, whatever its name', () => {
    const s = suggestShapes({ name: 'Living room 55"', typeKey: 'tv_display' });
    expect(s.shapes[0]).toMatchObject({ model: 'tv', from: 'type' });
    expect(s.confident).toBe(true);
    expect(s.shapes[0]?.score).toBeGreaterThanOrEqual(0.9);
  });

  it('names cars, bicycles, motorbikes and boxes from the type', () => {
    expect(first({ name: 'Corolla', typeKey: 'car' })).toBe('car');
    expect(first({ name: 'Brompton', typeKey: 'bicycle' })).toBe('bike');
    expect(first({ name: 'Vespa', typeKey: 'motorbike' })).toBe('bike');
    expect(first({ name: 'Winter things', typeKey: 'box_bin', isContainer: true })).toBe('box');
    for (const typeKey of ['car', 'bicycle', 'motorbike', 'box_bin'])
      expect(sure({ name: 'X1', typeKey }), typeKey).toBe(true);
  });

  it('only ranks from a category, never decides', () => {
    const s = suggestShapes({ name: 'Thing 12', typeKey: 'electronics' });
    expect(s.shapes.map((x) => x.model)).toEqual(
      expect.arrayContaining(['tv', 'monitor', 'laptop', 'device']),
    );
    expect(s.confident).toBe(false);
    expect(sure({ name: 'Bosch thing', typeKey: 'large_appliance' })).toBe(false);
  });

  it('reads a custom type’s own name as the type', () => {
    const s = suggestShapes({ name: 'Wohnzimmer', typeName: 'Fernseher' });
    expect(s.shapes[0]).toMatchObject({ model: 'tv', from: 'type' });
    expect(s.confident).toBe(true);
  });

  it('is not sure when the type and the name disagree', () => {
    const s = suggestShapes({ name: 'LG monitor', typeKey: 'tv_display' });
    expect(s.shapes[0]?.model).toBe('monitor');
    expect(s.shapes.map((x) => x.model)).toContain('tv');
    expect(s.confident).toBe(false);
  });
});

describe('suggestShapes: then the name, in each language', () => {
  it.each([
    ['Samsung TV, 55″', 'tv'],
    ['Sony Fernseher', 'tv'],
    ['Flachbildfernseher', 'tv'],
    ['téléviseur du salon', 'tv'],
    ['Televisore Philips', 'tv'],
    ['تلفزيون الصالة', 'tv'],
    ['تلفاز Samsung', 'tv'],
    ['Kühlschrank', 'fridge'],
    ['Réfrigérateur', 'fridge'],
    ['frigorifero', 'fridge'],
    ['ثلاجة المطبخ', 'fridge'],
    ['Waschmaschine', 'washer'],
    ['Lave-linge', 'washer'],
    ['lavatrice', 'washer'],
    ['غسالة', 'washer'],
    ['Canapé', 'sofa'],
    ['divano letto', 'sofa'],
    ['الكنبة', 'sofa'],
    ['MacBook Air', 'laptop'],
    ['Ordinateur portable', 'laptop'],
    ['لابتوب', 'laptop'],
    ['Dell monitor', 'monitor'],
    ['Bike', 'bike'],
    ['Fahrrad', 'bike'],
    ['دراجة', 'bike'],
    ['Bohrmaschine', 'drill'],
    ['Perceuse', 'drill'],
    ['Trapano', 'drill'],
    ['Moving boxes', 'cardboard'],
    ['Gießkanne', 'watering_can'],
  ] as const)('%s → %s', (name, model) => {
    expect(first({ name })).toBe(model);
  });

  it('gives a clear name’s shape by itself', () => {
    expect(sure({ name: 'Samsung TV' })).toBe(true);
    expect(sure({ name: 'Fernseher' })).toBe(true);
    expect(sure({ name: 'تلفزيون' })).toBe(true);
    expect(sure({ name: 'Kühlschrank' })).toBe(true);
  });

  it('lets a longer phrase win over a word inside it', () => {
    expect(first({ name: 'TV stand' })).toBe('tv_stand');
    expect(first({ name: 'Meuble TV' })).toBe('tv_stand');
    expect(first({ name: 'حامل تلفاز' })).toBe('tv_stand');
    expect(first({ name: 'Coffee table' })).toBe('coffee_table');
    expect(first({ name: 'Macchina da caffè' })).toBe('coffee_machine');
    expect(first({ name: 'Bedside table' })).toBe('bedside');
    expect(sure({ name: 'TV stand' })).toBe(true);
  });

  it('is not sure about a word with two meanings', () => {
    const s = suggestShapes({ name: 'Screen' });
    expect(s.shapes.slice(0, 2).map((x) => x.model)).toEqual(['tv', 'monitor']);
    expect(s.confident).toBe(false);
    expect(sure({ name: 'شاشة' })).toBe(false);
  });

  it('is less sure about the end of a compound than a whole word', () => {
    const s = suggestShapes({ name: 'Flachbildfernseher' });
    expect(s.shapes[0]?.score).toBeLessThan(0.9);
    expect(s.confident).toBe(false);
  });

  it('does not read words inside other words', () => {
    expect(first({ name: 'Cardigan' })).not.toBe('car');
    expect(first({ name: 'Scarf' })).not.toBe('car');
    expect(first({ name: 'Tube of glue' })).not.toBe('crate');
    expect(first({ name: 'Bathroom scale' })).not.toBe('stairs');
    // "controller" ends in "roller" (a German scooter): too short to be a compound's end.
    expect(suggestShapes({ name: 'PS5 controller' }).shapes.map((x) => x.model)).not.toContain(
      'bike',
    );
  });
});

describe('suggestShapes: everyday electronics (#130)', () => {
  it.each([
    ['HD webcam', 'webcam'],
    ['Logitech webcam', 'webcam'],
    ['Webcam', 'webcam'],
    ['Caméra web', 'webcam'],
    ['كاميرا ويب', 'webcam'],
    ['Canon camera', 'camera'],
    ['Kamera', 'camera'],
    ['caméra', 'camera'],
    ['Fotocamera Nikon', 'camera'],
    ['كاميرا', 'camera'],
    ['Wi-Fi router', 'router'],
    ['Routeur', 'router'],
    ['Bluetooth speaker', 'portable_speaker'],
    ['PC-Lautsprecher', 'speaker'],
    ['altoparlante da scrivania', 'speaker'],
    ['سماعة بلوتوث', 'portable_speaker'],
    ['Floorstanding speaker', 'floor_speaker'],
    ['Echo Dot', 'smart_speaker'],
    ['Barre de son', 'soundbar'],
    ['Kopfhörer', 'headphones'],
    ['cuffie Sony', 'headphones'],
    ['Logitech mouse', 'mouse'],
    ['Souris', 'mouse'],
    ['Tastatur', 'keyboard'],
    ['tastiera', 'keyboard'],
    ['لوحة مفاتيح', 'keyboard'],
    ['HP printer', 'printer'],
    ['Drucker', 'printer'],
    ['stampante', 'printer'],
    ['طابعة', 'printer'],
    ['PlayStation 5', 'console'],
    ['PS5 controller', 'controller'],
    ['يد تحكم PS5', 'controller'],
    ['iPhone 15', 'phone'],
    ['Handy', 'phone'],
    ['هاتف', 'phone'],
    ['iPad Air', 'tablet'],
    ['Tablette', 'tablet'],
    ['Steckdosenleiste', 'power_strip'],
    ['ciabatta', 'power_strip'],
    ['Samsung T7 SSD', 'external_drive'],
    ['Disque dur externe', 'external_drive'],
    ['Gaming PC', 'pc_tower'],
  ] as const)('%s gets the %s, given by itself', (name, model) => {
    const s = suggestShapes({ name });
    expect(s.shapes[0]).toMatchObject({ model, from: 'name' });
    expect(s.confident).toBe(true);
  });

  it('gives a webcam its own shape at a webcam’s size, not a box’s', () => {
    expect(shapeOnAdd({ name: 'HD webcam' })).toEqual({ model: 'webcam', from: 'name' });
    const m = mapModel('webcam');
    expect(m.w).toBeLessThanOrEqual(0.15);
    expect(m.d).toBeLessThanOrEqual(0.1);
  });

  it('draws everyday things at their real sizes', () => {
    // [width, depth, height] in centimetres, within a fifth either way.
    const sizes: Record<string, [number, number, number]> = {
      mouse: [6.5, 11.5, 4],
      keyboard: [44, 14, 3],
      phone: [7.5, 15.5, 1],
      tablet: [25, 18, 1],
      soundbar: [90, 10, 7],
      floor_speaker: [20, 28, 100],
      printer: [43, 36, 20],
      pc_tower: [20, 43, 45],
    };
    for (const [key, [w, d, h]] of Object.entries(sizes)) {
      const m = mapModel(key as MapModelKey);
      expect(m.w * 100, key).toBeCloseTo(w, -0.7);
      expect(m.d * 100, key).toBeCloseTo(d, -0.7);
      expect((m.h ?? 0) * 100, key).toBeCloseTo(h, -0.7);
      expect(SHAPE_GROUP[key as MapModelKey], key).toBe('electronics');
    }
  });

  it('suggests from the type: a phone, a tablet and a console by itself, a camera ranked', () => {
    expect(shapeOnAdd({ name: 'Work', typeKey: 'phone' })).toEqual({
      model: 'phone',
      from: 'type',
    });
    expect(shapeOnAdd({ name: 'Kids', typeKey: 'tablet' })).toEqual({
      model: 'tablet',
      from: 'type',
    });
    expect(shapeOnAdd({ name: 'Living room', typeKey: 'console' })).toEqual({
      model: 'console',
      from: 'type',
    });
    const cam = suggestShapes({ name: 'Front door', typeKey: 'camera' });
    expect(cam.shapes.slice(0, 2).map((x) => x.model)).toEqual(['camera', 'webcam']);
    expect(cam.confident).toBe(false);
    expect(first({ name: 'Office', typeKey: 'network_device' })).toBe('router');
    // A webcam typed as a camera: the name settles it.
    expect(shapeOnAdd({ name: 'HD webcam', typeKey: 'camera' })).toEqual({
      model: 'webcam',
      from: 'name',
    });
  });

  it('is not sure about an accessory: a case is not the phone it is for', () => {
    for (const name of ['Phone case', 'Laptop stand', 'Coque iPhone', 'Custodia tablet']) {
      const s = suggestShapes({ name });
      expect(s.confident, name).toBe(false);
    }
    expect(first({ name: 'Phone case' })).toBe('phone');
    expect(first({ name: 'Phone charger' })).toBe('device');
    expect(first({ name: 'TV remote' })).toBe('device');
    expect(sure({ name: 'TV remote' })).toBe(false);
    // Inside a shape's own phrase an accessory word is just a word.
    expect(shapeOnAdd({ name: 'TV stand' })).toEqual({ model: 'tv_stand', from: 'name' });
    expect(sure({ name: 'حامل تلفاز' })).toBe(true);
  });
});

describe('suggestShapes: headsets, earbuds, speakers in sizes and monitor arms', () => {
  it.each([
    ['AirPods Pro', 'earbuds'],
    ['airpods case', 'earbuds'],
    ['Galaxy Buds', 'earbuds'],
    ['Écouteurs sans fil', 'earbuds'],
    ['سماعات أذن', 'earbuds'],
    ['gaming headset', 'headset'],
    ['HyperX Cloud headset', 'headset'],
    ['Jabra headset', 'headset'],
    ['Casque micro', 'headset'],
    ['Sony WH-1000XM5 headphones', 'headphones'],
    ['Bose QC headphones', 'headphones'],
    ['JBL Flip 6', 'portable_speaker'],
    ['UE Boom 3', 'portable_speaker'],
    ['JBL PartyBox 110', 'boombox'],
    ['Ghetto blaster', 'boombox'],
    ['Edifier desk speakers', 'speaker'],
    ['Echo Dot', 'smart_speaker'],
    ['Ergotron LX', 'monitor_arm'],
    ['Amazon Basics monitor arm', 'monitor_arm'],
    ['Monitor mount', 'monitor_arm'],
    ['dual monitor arm', 'dual_monitor_arm'],
    ['Doppel-Monitorarm', 'dual_monitor_arm'],
  ] as const)('%s gets the %s, given by itself', (name, model) => {
    const s = suggestShapes({ name });
    expect(s.shapes[0]).toMatchObject({ model, from: 'name' });
    expect(s.confident).toBe(true);
  });

  it('suggests every speaker size for a plain speaker, and gives none by itself', () => {
    for (const name of ['speaker', 'Lautsprecher', 'سماعة']) {
      const s = suggestShapes({ name });
      expect(s.confident, name).toBe(false);
      expect(s.shapes.map((x) => x.model).sort(), name).toEqual(
        [
          'boombox',
          'floor_speaker',
          'portable_speaker',
          'smart_speaker',
          'soundbar',
          'speaker',
        ].sort(),
      );
    }
  });

  it('does not give a monitor stand the monitor', () => {
    const s = suggestShapes({ name: 'monitor stand' });
    expect(s.confident).toBe(false);
    expect(shapeOnAdd({ name: 'monitor stand' }).from).toBe('guess');
  });

  it('keeps the accessory rule for everything but the earbuds’ own case', () => {
    expect(sure({ name: 'Phone case' })).toBe(false);
    expect(sure({ name: 'Headphones case' })).toBe(false);
    expect(shapeOnAdd({ name: 'Etui AirPods' })).toEqual({ model: 'earbuds', from: 'name' });
  });

  it('draws them at their real sizes, small enough to stand on things but the boombox', () => {
    const sizes: Record<string, [number, number, number]> = {
      headset: [19, 10, 21],
      earbuds: [8, 7, 3],
      portable_speaker: [18, 7, 7],
      boombox: [35, 20, 55],
      monitor_arm: [10, 10, 45],
      dual_monitor_arm: [10, 10, 45],
    };
    for (const [key, [w, d, h]] of Object.entries(sizes)) {
      const m = mapModel(key as MapModelKey);
      expect(m.w * 100, key).toBeCloseTo(w, -0.7);
      expect(m.d * 100, key).toBeCloseTo(d, -0.7);
      expect((m.h ?? 0) * 100, key).toBeCloseTo(h, -0.7);
      expect(SHAPE_GROUP[key as MapModelKey], key).toBe('electronics');
      expect(m.small === true, key).toBe(key !== 'boombox');
    }
  });
});

describe('suggestShapes: a notebook is a laptop, notebooks and paper ones are not sure', () => {
  it.each([
    'Notebook',
    'Gaming notebook',
    'Notebook computer',
    'Notebook computers',
    'Lenovo notebook',
  ])('%s is a laptop, by itself', (name) => {
    expect(first({ name })).toBe('laptop');
    expect(sure({ name })).toBe(true);
  });

  it.each(['Notebooks', 'Gaming notebooks', 'Notebooks für die Schule'])(
    '%s suggests the laptop but asks',
    (name) => {
      const s = suggestShapes({ name });
      expect(s.shapes[0]?.model).toBe('laptop');
      expect(s.shapes[0]?.score).toBeLessThan(0.9);
      expect(s.confident).toBe(false);
    },
  );

  it.each([
    'Spiral notebook',
    'Paper notebooks',
    'A5 notebook, dotted',
    'Notebook à spirale',
    'Notebook papier',
    'Notebook kariert',
    'Notebook a righe',
    'notebook ورقي',
  ])('%s is stationery: a small thing, not a laptop', (name) => {
    const s = suggestShapes({ name });
    expect(s.shapes.map((x) => x.model)).not.toContain('laptop');
    expect(s.shapes[0]).toMatchObject({ model: 'item', from: 'guess' });
    expect(s.confident).toBe(false);
  });

  it('keeps the laptop for a computer type, but not by itself for notebooks', () => {
    expect(first({ name: 'Notebooks', typeKey: 'computer' })).toBe('laptop');
    expect(sure({ name: 'Notebooks', typeKey: 'computer' })).toBe(false);
    expect(shapeOnAdd({ name: 'Spiral notebook' })).toEqual({ model: 'item', from: 'guess' });
  });
});

describe('suggestShapes: things with no shape of their own', () => {
  it.each(['Thermostat', 'Smart hub', 'Ladegerät', 'Video doorbell', 'كاشف دخان'])(
    '%s gets the small device, suggested but not given by itself',
    (name) => {
      const s = suggestShapes({ name });
      expect(s.shapes[0]?.model).toBe('device');
      expect(s.shapes[0]?.from).toBe('name');
      expect(s.confident).toBe(false);
    },
  );

  it('falls back to a small thing, never something absurd, when nothing fits', () => {
    const s = suggestShapes({ name: "Grandma's vase" });
    expect(s.shapes[0]).toMatchObject({ model: 'item', from: 'guess', score: 0 });
    expect(s.confident).toBe(false);
    expect(s.shapes.length).toBeGreaterThanOrEqual(3);
    for (const x of s.shapes) expect(mapModel(x.model).w, x.model).toBeLessThan(1);
  });

  it('falls back to storage for a container', () => {
    const s = suggestShapes({ name: 'Grey one', isContainer: true });
    expect(s.shapes.map((x) => x.model)).toEqual(['box', 'cardboard', 'crate']);
    expect(s.confident).toBe(false);
  });

  it('returns at least three and at most the limit', () => {
    expect(suggestShapes({ name: 'TV' }).shapes.length).toBeGreaterThanOrEqual(3);
    expect(suggestShapes({ name: 'x' }, 3).shapes).toHaveLength(3);
    const many = suggestShapes({ name: 'Tisch', typeKey: 'furniture' }, 6).shapes;
    expect(many.length).toBeLessThanOrEqual(6);
    expect(new Set(many.map((x) => x.model)).size).toBe(many.length);
  });
});

describe('shapeOnAdd', () => {
  it('never replaces a shape someone chose', () => {
    expect(shapeOnAdd({ name: 'Samsung TV', typeKey: 'tv_display' }, 'monitor')).toEqual({
      model: 'monitor',
      from: 'chosen',
    });
  });

  it('says where a confident shape came from, and that anything else is a guess', () => {
    expect(shapeOnAdd({ name: 'Living room', typeKey: 'tv_display' })).toEqual({
      model: 'tv',
      from: 'type',
    });
    expect(shapeOnAdd({ name: 'Samsung TV' })).toEqual({ model: 'tv', from: 'name' });
    expect(shapeOnAdd({ name: 'Logitech webcam' })).toEqual({ model: 'webcam', from: 'name' });
    expect(shapeOnAdd({ name: 'Thermostat' })).toEqual({ model: 'device', from: 'guess' });
    expect(shapeOnAdd({ name: 'Screen' })).toEqual({ model: 'tv', from: 'guess' });
  });
});

describe('searchShapes', () => {
  const names = {
    tv: 'TV',
    monitor: 'Monitor',
    fridge: 'Fridge',
    device: 'Small device',
    car: 'Car',
    camera: 'Camera',
    webcam: 'Webcam',
    tool_cart: 'Tool cart',
    watering_can: 'Watering can',
    cabinet: 'Filing cabinet',
    succulent: 'Succulent',
    keyboard: 'Keyboard',
  };
  const before = (list: string[], a: string, b: string) =>
    expect(list.indexOf(a), `${a} before ${b} in ${list.join(', ')}`).toBeLessThan(
      list.indexOf(b) < 0 ? Number.POSITIVE_INFINITY : list.indexOf(b),
    );

  it('finds a shape by its name, then by its words in any language', () => {
    expect(searchShapes('tv', names)[0]).toBe('tv');
    expect(searchShapes('fern', names)).toContain('tv');
    expect(searchShapes('télé', names)).toContain('tv');
    expect(searchShapes('تلفاز', names)).toContain('tv');
    expect(searchShapes('kühl', names)).toEqual(['fridge']);
    expect(searchShapes('webcam', names)).toEqual(['webcam']);
    expect(searchShapes('router', names)[0]).toBe('router');
  });

  it('ranks the reader’s own names first', () => {
    expect(searchShapes('mon', { ...names, monitor: 'Monitor' })[0]).toBe('monitor');
  });

  it('puts word starts and synonyms before later words: “Ca” finds Camera and Webcam first', () => {
    for (const q of ['Ca', 'ca', 'cam']) {
      const found = searchShapes(q, names);
      for (const m of ['camera', 'webcam']) {
        expect(found, q).toContain(m);
        before(found, m, 'tool_cart');
        before(found, m, 'watering_can');
        before(found, m, 'cabinet');
      }
    }
    expect(searchShapes('ca', names).slice(0, 3)).toEqual(['car', 'camera', 'webcam']);
    // "cam" is a webcam's own word, whole.
    expect(searchShapes('cam', names).slice(0, 2)).toEqual(['webcam', 'camera']);
  });

  it('matches inside a word only from three letters, or when nothing else matches', () => {
    // "ca" is inside "bookcase": two letters never find the bookshelf, three do.
    expect(searchShapes('ca', names)).not.toContain('bookshelf');
    expect(searchShapes('cas', names)).toContain('bookshelf');
    // Nothing starts with "ul": then inside a word counts (Succulent).
    expect(searchShapes('ul', names)[0]).toBe('succulent');
  });

  it('reads the reader’s language and English by word starts, the others by whole words', () => {
    // English: Car, Camera and Webcam first; nothing for canapé, cassa, caisse, casque or cage.
    const en = searchShapes('ca', names, 'en');
    expect(en.slice(0, 3)).toEqual(['car', 'camera', 'webcam']);
    for (const m of ['sofa', 'speaker', 'floor_speaker', 'crate', 'headphones', 'stairwell'])
      expect(en, m).not.toContain(m);
    expect(searchShapes('cam', names, 'en')).toEqual(['webcam', 'camera']);
    // French: "ca" finds the sofa by "canapé", its French name first.
    const fr = { sofa: 'Canapé', car: 'Voiture', camera: 'Appareil photo', webcam: 'Webcam' };
    expect(searchShapes('ca', fr, 'fr')[0]).toBe('sofa');
    expect(searchShapes('ca', fr, 'fr')).toContain('headphones');
    // Italian and German by their own starts.
    expect(searchShapes('cuff', {}, 'it')[0]).toBe('headphones');
    expect(searchShapes('tast', {}, 'de')[0]).toBe('keyboard');
    // A whole word in another language still finds its shape: Kühlschrank in English.
    expect(searchShapes('Kühlschrank', names, 'en')[0]).toBe('fridge');
    // And when the reader's language finds nothing, the others' starts count: "kühl".
    expect(searchShapes('kühl', names, 'en')).toEqual(['fridge']);
    // Arabic is its own: "كام" finds the camera and the webcam for an Arabic reader.
    expect(searchShapes('كام', {}, 'ar').slice(0, 2).sort()).toEqual(['camera', 'webcam']);
  });

  it('lists only real words as French, German or Italian', () => {
    const all = new Set(MAP_MODEL_KEYS.flatMap((k) => SHAPE_WORDS[k]));
    for (const [lang, ws] of Object.entries(SHAPE_WORD_LANGS))
      for (const w of ws) expect(all.has(w), `${lang}: ${w}`).toBe(true);
  });

  it('ranks word starts and synonyms in each language', () => {
    // Arabic, English, French, German, Italian, each by its own word's start.
    expect(searchShapes('keyb', names)[0]).toBe('keyboard');
    expect(searchShapes('clav', {}, 'fr')[0]).toBe('keyboard');
    expect(searchShapes('tast', {}, 'de')[0]).toBe('keyboard');
    expect(searchShapes('cuff', {}, 'it')[0]).toBe('headphones');
    expect(searchShapes('لوحة مف', {}, 'ar')[0]).toBe('keyboard');
    expect(searchShapes('سماعة ر', {}, 'ar')[0]).toBe('headphones');
    // A later word's start in a phrase: "barre de son" for "son".
    expect(searchShapes('son', {}, 'fr')).toContain('soundbar');
    // A whole word beats a longer word that starts with it: "pc" is the PC, not "pc portable".
    expect(searchShapes('pc', names)[0]).toBe('pc_tower');
  });

  it('is every shape when empty, and nothing for nonsense', () => {
    expect(searchShapes('  ', names)).toEqual(MAP_MODEL_KEYS);
    expect(searchShapes('zzqx', names)).toEqual([]);
  });
});

describe('suggestShapes: things on a wall (#138)', () => {
  it('gives a wall TV, a shelf, a cabinet, a picture, a clock and hooks from their names', () => {
    const cases: [string, MapModelKey][] = [
      ['Wall TV', 'wall_tv'],
      ['Wall-mounted TV', 'wall_tv'],
      ['Wandfernseher', 'wall_tv'],
      ['Télé murale', 'wall_tv'],
      ['تلفزيون حائط', 'wall_tv'],
      ['Floating shelf', 'wall_shelf'],
      ['Mensola', 'wall_shelf'],
      ['رف حائط', 'wall_shelf'],
      ['Wall cabinet', 'wall_cabinet'],
      ['Hängeschrank', 'wall_cabinet'],
      ['Pensile', 'wall_cabinet'],
      ['Mirror', 'picture'],
      ['Painting', 'picture'],
      ['Miroir', 'picture'],
      ['Specchio', 'picture'],
      ['مرآة', 'picture'],
      ['Wall clock', 'clock'],
      ['Wanduhr', 'clock'],
      ['Horloge', 'clock'],
      ['ساعة حائط', 'clock'],
      ['Coat rack', 'hooks'],
      ['Coat hooks', 'hooks'],
      ['Portemanteau', 'hooks'],
      ['Attaccapanni', 'hooks'],
      ['شماعة', 'hooks'],
      ['Pegboard', 'tool_wall'],
      ['Lochwand', 'tool_wall'],
    ];
    for (const [name, model] of cases) expect(first({ name }), name).toBe(model);
    // Clear names are given by themselves, as the docs say.
    for (const name of ['Wall TV', 'Floating shelf', 'Mirror', 'Pegboard'])
      expect(sure({ name }), name).toBe(true);
  });

  it('keeps a TV a TV, a printer a printer and an alarm clock off the wall', () => {
    expect(first({ name: 'TV' })).toBe('tv');
    expect(first({ name: 'TV stand' })).toBe('tv_stand');
    expect(first({ name: 'Printer' })).toBe('printer');
    expect(first({ name: 'Bildschirm' })).not.toBe('picture');
    expect(first({ name: 'Alarm clock' })).toBe('device');
    expect(first({ name: 'Wecker' })).toBe('device');
    // A TV-type thing stays a standing TV, a wall TV among its suggestions.
    const tv = suggestShapes({ name: 'Living room screen', typeKey: 'tv_display' });
    expect(tv.shapes[0]?.model).toBe('tv');
    expect(tv.shapes.map((s) => s.model)).toContain('wall_tv');
  });

  it('puts every wall shape in the On the wall group', () => {
    for (const k of [
      'wall_tv',
      'wall_shelf',
      'wall_cabinet',
      'picture',
      'clock',
      'hooks',
      'tool_wall',
    ] as const)
      expect(SHAPE_GROUP[k], k).toBe('wall');
  });
});

describe('suggestShapes: homelab gear and server racks (#171)', () => {
  const HOMELAB = [
    'rack_wall_6u',
    'rack_wall_12u',
    'rack_24u',
    'rack_42u',
    'mini_pc',
    'nas',
    'sbc',
    'network_switch',
    'patch_panel',
    'ups',
  ] as const;
  const RACKS = ['rack_wall_6u', 'rack_wall_12u', 'rack_24u', 'rack_42u'] as const;

  it.each([
    ['Intel NUC', 'mini_pc'],
    ['Mac mini', 'mini_pc'],
    ['Mini PC', 'mini_pc'],
    ['Mini-Rechner', 'mini_pc'],
    ['Synology DS923+', 'nas'],
    ['NAS', 'nas'],
    ['Netzwerkspeicher', 'nas'],
    ['Raspberry Pi 5', 'sbc'],
    ['Orange Pi', 'sbc'],
    ['Einplatinencomputer', 'sbc'],
    ['راسبيري باي', 'sbc'],
    ['8-port switch', 'network_switch'],
    ['PoE switch', 'network_switch'],
    ['Netzwerk-Switch', 'network_switch'],
    ['Switch réseau', 'network_switch'],
    ['سويتش شبكة', 'network_switch'],
    ['Patch panel', 'patch_panel'],
    ['Panneau de brassage', 'patch_panel'],
    ['Patchfeld', 'patch_panel'],
    ['APC UPS', 'ups'],
    ['Onduleur', 'ups'],
    ['USV', 'ups'],
    ['Gruppo di continuità', 'ups'],
    ['12U wall rack', 'rack_wall_12u'],
    ['Wall rack 6U', 'rack_wall_6u'],
    ['6HE Wandverteiler', 'rack_wall_6u'],
    ['Rack 42U', 'rack_42u'],
    ['Server rack 24U', 'rack_24u'],
    ['42HE Serverschrank', 'rack_42u'],
  ] as const)('%s gets the %s, given by itself', (name, model) => {
    const s = suggestShapes({ name });
    expect(s.shapes[0]).toMatchObject({ model, from: 'name' });
    expect(s.confident).toBe(true);
  });

  it('suggests every rack for a plain server rack, the wall ones for a wall rack, and gives none', () => {
    for (const name of ['Server rack', 'Serverschrank', 'Baie serveur', 'خزانة سيرفر']) {
      const s = suggestShapes({ name });
      expect(s.confident, name).toBe(false);
      expect(
        s.shapes
          .slice(0, 4)
          .map((x) => x.model)
          .sort(),
        name,
      ).toEqual([...RACKS].sort());
    }
    const wall = suggestShapes({ name: 'Wall rack' });
    expect(wall.confident).toBe(false);
    expect(
      wall.shapes
        .slice(0, 2)
        .map((x) => x.model)
        .sort(),
    ).toEqual(['rack_wall_12u', 'rack_wall_6u']);
  });

  it('keeps a plain rack a shelf, a Switch a console and raspberries food', () => {
    expect(first({ name: 'Rack' })).toBe('metal_shelf');
    expect(first({ name: 'Shoe rack' })).toBe('metal_shelf');
    expect(first({ name: 'Nintendo Switch' })).toBe('console');
    expect(first({ name: 'نينتندو سويتش' })).toBe('console');
    expect(first({ name: 'Raspberry jam' })).not.toBe('sbc');
    expect(first({ name: 'Light switch' })).not.toBe('network_switch');
    expect(first({ name: 'Switch' })).not.toBe('network_switch');
  });

  it('gives a size word the shape its family word could only suggest', () => {
    // "Wall rack" names both wall racks; "12U" says which.
    expect(shapeOnAdd({ name: 'StarTech 12U wall-mount rack' })).toEqual({
      model: 'rack_wall_12u',
      from: 'name',
    });
    // The same for speakers: "Echo" says which speaker.
    expect(shapeOnAdd({ name: 'Echo speaker' })).toEqual({ model: 'smart_speaker', from: 'name' });
  });

  it('draws them at their real sizes', () => {
    // [width, depth, height] in centimetres, within a fifth either way.
    const sizes: Record<(typeof HOMELAB)[number], [number, number, number]> = {
      rack_wall_6u: [60, 40, 37],
      rack_wall_12u: [60, 40, 64],
      rack_24u: [60, 80, 120],
      rack_42u: [60, 100, 200],
      mini_pc: [12, 12, 5],
      nas: [20, 22, 17],
      sbc: [9, 6.5, 3],
      network_switch: [44, 18, 4.4],
      patch_panel: [48, 5, 4.4],
      ups: [10, 36, 24],
    };
    for (const [key, [w, d, h]] of Object.entries(sizes)) {
      const m = mapModel(key as MapModelKey);
      expect(m.w * 100, key).toBeCloseTo(w, -0.7);
      expect(m.d * 100, key).toBeCloseTo(d, -0.7);
      expect((m.h ?? 0) * 100, key).toBeCloseTo(h, -0.7);
      // Drawn in code: nothing to download.
      expect(m.glb, key).toBeUndefined();
    }
  });

  it('puts racks with storage, wall racks on the wall, and the gear with electronics', () => {
    expect(SHAPE_GROUP.rack_24u).toBe('storage');
    expect(SHAPE_GROUP.rack_42u).toBe('storage');
    expect(SHAPE_GROUP.rack_wall_6u).toBe('wall');
    expect(SHAPE_GROUP.rack_wall_12u).toBe('wall');
    for (const k of RACKS) {
      const m = mapModel(k);
      expect(m.kind, k).toBe('storage');
      expect(m.holds, k).toBe(true);
      expect(m.top, k).toBeUndefined();
    }
    expect(mapModel('rack_wall_6u').wall).toBeGreaterThan(1);
    expect(mapModel('rack_wall_12u').wall).toBeGreaterThan(1);
    for (const k of HOMELAB.filter((x) => !RACKS.includes(x as (typeof RACKS)[number]))) {
      expect(SHAPE_GROUP[k], k).toBe('electronics');
      expect(mapModel(k).small, k).toBe(true);
      expect(mapModel(k).kind, k).toBe('thing');
    }
  });

  it('ranks them from a network device or computer type', () => {
    const net = suggestShapes({ name: 'Office', typeKey: 'network_device' }).shapes.map(
      (s) => s.model,
    );
    expect(net.slice(0, 3)).toEqual(['router', 'network_switch', 'nas']);
    const pc = suggestShapes({ name: 'Office', typeKey: 'computer' }).shapes.map((s) => s.model);
    expect(pc).toContain('mini_pc');
    expect(pc[0]).toBe('laptop');
  });

  it('no longer stands in the small device for a NAS or a Raspberry Pi', () => {
    expect(SHAPE_WORDS.device).not.toContain('nas');
    expect(SHAPE_WORDS.device).not.toContain('raspberry pi');
  });

  it('finds them by search in each language', () => {
    const racks = searchShapes('rack');
    for (const k of RACKS) expect(racks, k).toContain(k);
    expect(searchShapes('nas')[0]).toBe('nas');
    expect(searchShapes('switch')).toContain('network_switch');
    expect(searchShapes('ondul', {}, 'fr')[0]).toBe('ups');
    expect(searchShapes('patchf', {}, 'de')[0]).toBe('patch_panel');
    expect(searchShapes('continuit', {}, 'it')[0]).toBe('ups');
    expect(searchShapes('راسبيري', {}, 'ar')[0]).toBe('sbc');
  });

  it('lists each shape’s words by language, as written', () => {
    const w = shapeWordsByLang('ups');
    expect(w.en).toContain('ups');
    expect(w.fr).toContain('onduleur');
    expect(w.de).toContain('usv');
    expect(w.it).toContain('gruppo di continuità');
    expect(w.ar.length).toBeGreaterThan(0);
    // As written: English "television", French "télévision".
    expect(shapeWordsByLang('tv').en).toContain('television');
    expect(shapeWordsByLang('tv').fr).not.toContain('television');
    expect(shapeWordsByLang('tv').fr).toContain('télévision');
    for (const k of HOMELAB)
      for (const lang of SHAPE_LANGS)
        expect(shapeWordsByLang(k)[lang].length, `${k} ${lang}`).toBeGreaterThan(0);
  });
});

describe('a cube shelf sized by its grid and a bookcase with levels (#240, #241)', () => {
  it.each([
    ['Kallax', 'cube_grid'],
    ['IKEA Kallax 2x4', 'cube_grid'],
    ['Kallax-Regal', 'cube_grid'],
    ['Expedit', 'cube_grid'],
    ['Cube storage', 'cube_grid'],
    ['Cube organizer', 'cube_grid'],
    ['Würfelregal', 'cube_grid'],
    ['Étagère cube', 'cube_grid'],
    ['Scaffale a cubi', 'cube_grid'],
    ['وحدة تخزين مكعبات', 'cube_grid'],
    ['Billy', 'bookcase'],
    ['Billy bookcase', 'bookcase'],
    ['Billy-Regal', 'bookcase'],
    ['Tall bookcase', 'bookcase'],
    ['Narrow bookcase', 'bookcase'],
    ['Hohes Bücherregal', 'bookcase'],
    ['Libreria alta', 'bookcase'],
    ['مكتبة طويلة', 'bookcase'],
  ] as const)('%s gets the %s, given by itself', (name, model) => {
    const s = suggestShapes({ name });
    expect(s.shapes[0]).toMatchObject({ model, from: 'name' });
    expect(s.confident).toBe(true);
  });

  it('suggests both cube shelves for a plain cube shelf, and both bookcases for a bookcase', () => {
    for (const [name, pair] of [
      ['Cube shelf', ['cube_grid', 'cube_shelf']],
      ['Bookcase', ['bookcase', 'bookshelf']],
      ['Bookshelf', ['bookcase', 'bookshelf']],
      ['Bücherregal', ['bookcase', 'bookshelf']],
      ['Bibliothèque', ['bookcase', 'bookshelf']],
    ] as const) {
      const s = suggestShapes({ name });
      expect(s.confident, name).toBe(false);
      expect(
        s.shapes
          .slice(0, 2)
          .map((x) => x.model)
          .sort(),
        name,
      ).toEqual([...pair].sort());
    }
    // The fixed display shelf keeps its own word.
    expect(shapeOnAdd({ name: 'Display shelf' })).toEqual({ model: 'cube_shelf', from: 'name' });
  });

  it('finds them by search in each language, with storage', () => {
    expect(searchShapes('kallax')[0]).toBe('cube_grid');
    expect(searchShapes('cube stor')[0]).toBe('cube_grid');
    expect(searchShapes('würfel', {}, 'de')[0]).toBe('cube_grid');
    expect(searchShapes('étagère cube', {}, 'fr')[0]).toBe('cube_grid');
    expect(searchShapes('scaffale a cubi', {}, 'it')[0]).toBe('cube_grid');
    expect(searchShapes('billy')[0]).toBe('bookcase');
    expect(searchShapes('tall book')[0]).toBe('bookcase');
    expect(searchShapes('bookcase')).toEqual(expect.arrayContaining(['bookcase', 'bookshelf']));
    expect(SHAPE_GROUP.cube_grid).toBe('storage');
    expect(SHAPE_GROUP.bookcase).toBe('storage');
    for (const k of ['cube_grid', 'bookcase'] as const)
      for (const lang of SHAPE_LANGS)
        expect(shapeWordsByLang(k)[lang].length, `${k} ${lang}`).toBeGreaterThan(0);
  });
});

describe('Spanish, Ukrainian and Vietnamese words', () => {
  it('search them by any start in the reader\u2019s language', () => {
    expect(searchShapes('lavad', {}, 'es')[0]).toBe('washer');
    expect(searchShapes('холод', {}, 'uk')[0]).toBe('fridge');
    expect(searchShapes('tủ lạ', {}, 'vi')[0]).toBe('fridge');
    // Without its marks, as it is often typed.
    expect(searchShapes('may giat', {}, 'vi')[0]).toBe('washer');
    expect(searchShapes('đèn bàn', {}, 'vi')[0]).toBe('table_lamp');
  });

  it('count in another language only as whole words', () => {
    // "cam" starts Spanish "cama": the Spanish reader's bed, not the English reader's.
    expect(searchShapes('cam', {}, 'es')).toContain('bed');
    expect(searchShapes('cam', {}, 'en')).not.toContain('bed');
    expect(searchShapes('cama', {}, 'en')).toContain('bed');
    // A word of a phrase isn't enough: "so" isn't Vietnamese "tủ hồ sơ", nor "de" "mesa de centro".
    expect(searchShapes('so', {}, 'en')).not.toContain('cabinet');
    expect(searchShapes('de', {}, 'en')).not.toContain('coffee_table');
    expect(searchShapes('холодильник', {}, 'en')[0]).toBe('fridge');
    expect(searchShapes('máy giặt', {}, 'en')[0]).toBe('washer');
  });

  it.each([
    ['Lavadora', 'washer'],
    ['Nevera', 'fridge'],
    ['Taladro', 'drill'],
    ['Холодильник', 'fridge'],
    ['Пральна машина', 'washer'],
    ['Ноутбук', 'laptop'],
    ['Tủ lạnh', 'fridge'],
    ['Máy giặt', 'washer'],
    ['Máy ảnh', 'camera'],
  ] as const)('%s gets the %s, given by itself', (name, model) => {
    const s = suggestShapes({ name });
    expect(s.shapes[0]).toMatchObject({ model, from: 'name' });
    expect(s.confident).toBe(true);
  });

  it.each(['Red', 'Mesa', 'Sol', 'Pan', 'May', 'Den', 'Ban', 'Tu', 'Ke', 'Red box of cables'])(
    'read no shape from another language in %s',
    (name) => {
      const before = name === 'Red box of cables' ? ['box'] : [];
      expect(
        suggestShapes({ name })
          .shapes.filter((s) => s.from === 'name')
          .map((s) => s.model),
      ).toEqual(before);
    },
  );

  it('read an accessory as one in these languages too', () => {
    for (const name of ['Funda de móvil', 'Чохол телефон', 'Ốp điện thoại'])
      expect(sure({ name }), name).toBe(false);
  });

  it('list each word under its language, as written', () => {
    expect(shapeWordsByLang('washer').es).toContain('lavadora');
    expect(shapeWordsByLang('washer').en).not.toContain('lavadora');
    expect(shapeWordsByLang('fridge').uk).toContain('холодильник');
    expect(shapeWordsByLang('washer').vi).toContain('máy giặt');
    for (const lang of ['es', 'uk', 'vi'] as const)
      for (const k of MAP_MODEL_KEYS)
        expect(shapeWordsByLang(k)[lang].length, `${k} ${lang}`).toBeGreaterThan(0);
  });
});

describe('suggestShapes: what a thing is for, in Spanish and Vietnamese', () => {
  it.each([
    'Ventilador de torre',
    'Cuadro eléctrico',
    'Mochila para portátil',
    'Túi laptop',
    'Lente de cámara',
    'Túi máy ảnh',
    'Mando del televisor',
    'Mando a distancia',
    'Điều khiển tivi',
    'Mực máy in',
    'Sạc điện thoại',
    'Cáp laptop',
    'Estuche de móvil',
    'Carcasa de teléfono',
    'Correa de cámara',
    'Pila de cámara',
  ])('is not sure about %s', (name) => {
    expect(sure({ name })).toBe(false);
  });

  it.each([
    ['Tower fan'],
    ['Backpack for laptop'],
    ['Laptop bag'],
    ['Camera bag'],
    ['Camera lens'],
    ['TV remote'],
    ['Printer ink'],
  ])('as in English: %s', (name) => {
    expect(sure({ name })).toBe(false);
  });

  it.each([
    ['Torre', 'pc_tower'],
    ['Cuadro', 'picture'],
    ['Mando', 'controller'],
    ['Máy in', 'printer'],
    ['Máy ảnh', 'camera'],
    ['Portátil', 'laptop'],
  ])('still gives %s its shape', (name, model) => {
    const { shapes, confident } = suggestShapes({ name });
    expect(shapes[0]?.model).toBe(model);
    expect(confident).toBe(true);
  });

  it('reads Cajón as a drawer, not a crate', () => {
    const models = suggestShapes({ name: 'Cajón' }).shapes.filter((s) => s.from === 'name');
    expect(models.map((s) => s.model)).not.toContain('crate');
    expect(models[0]?.model).toBe('drawers');
  });

  it("doesn't read the English May in as a printer", () => {
    const named = suggestShapes({ name: 'May in the box' }).shapes.filter((s) => s.from === 'name');
    expect(named.map((s) => s.model)).not.toContain('printer');
  });
});

describe('a water purifier standing on the floor (#443)', () => {
  it.each([
    ['Water purifier', 'water_purifier'],
    ['Kitchen water purifier', 'water_purifier'],
    ['Water filtration system', 'water_purifier'],
    ['Water dispenser', 'water_purifier'],
    ['Purificateur d’eau', 'water_purifier'],
    ['Fontaine à eau', 'water_purifier'],
    ['Wasserspender', 'water_purifier'],
    ['Depuratore d’acqua', 'water_purifier'],
    ['Purificador de agua', 'water_purifier'],
    ['Очищувач води', 'water_purifier'],
    ['Máy lọc nước', 'water_purifier'],
    ['جهاز تنقية المياه', 'water_purifier'],
    ['جهاز تنقية مياه', 'water_purifier'],
    ['Wasserfilteranlage', 'water_purifier'],
  ] as const)('%s gets the %s, given by itself', (name, model) => {
    const s = suggestShapes({ name });
    expect(s.shapes[0]).toMatchObject({ model, from: 'name' });
    expect(s.confident).toBe(true);
  });

  it('is not sure about a filter cartridge, and keeps the water tank its own', () => {
    expect(sure({ name: 'Water filter cartridge' })).toBe(false);
    expect(first({ name: 'Water tank' })).toBe('water_tank');
    expect(first({ name: 'Bồn nước' })).toBe('water_tank');
  });

  // A water filter is as often a jug, a cartridge or a tap's as the cabinet on the floor: the
  // plain filter words don't name it, and what these got before the shape came, they still get.
  it.each([
    'Water filter',
    'Water filter jug',
    'Water filter pitcher',
    'Brita water filter',
    'Shower water filter',
    'Water filter replacement',
    'Wasserfilter',
    'Wasserfilter Kanne',
    'Wasserfilter Kartusche',
    'Carafe filtre à eau',
    'Jarra filtro de agua',
    "Filtro per l'acqua",
    'Фільтр для води',
    'Bình lọc nước',
    'فلتر مياه',
    'Pet water dispenser',
    'Fontaine à eau pour chat',
  ])('gives %s no water purifier', (name) => {
    expect(shapeOnAdd({ name })).toEqual({ model: 'item', from: 'guess' });
    expect(suggestShapes({ name }).shapes.map((x) => x.model)).not.toContain('water_purifier');
  });

  it('never gives a thing of the Filters type the water purifier', () => {
    // The sample household's filter (apps/server/src/seed/inventory.ts) keeps its box.
    for (const name of ['Water filter cartridge', 'Water filter', 'Water purifier filter'])
      expect(shapeOnAdd({ name, typeKey: 'filters' }), name).toEqual({
        model: 'box',
        from: 'guess',
      });
    expect(
      suggestShapes({ name: 'Water purifier', typeKey: 'filters' }).shapes.map((x) => x.model),
    ).not.toContain('water_purifier');
    // As the map's server reads it: the type's key and its name.
    expect(
      shapeOnAdd({ name: 'Water filter cartridge', typeKey: 'filters', typeName: 'Filters' }),
    ).toEqual({ model: 'box', from: 'guess' });
  });

  it('is only a guess for a jug, a cartridge or a replacement named after it', () => {
    for (const name of [
      'Water purifier cartridge',
      'Water purifier replacement',
      'Wasserspender Kanne',
    ])
      expect(sure({ name }), name).toBe(false);
  });

  it('finds it by search in each language, with the kitchen and laundry', () => {
    expect(searchShapes('water pur')[0]).toBe('water_purifier');
    expect(searchShapes('wasserspen', {}, 'de')[0]).toBe('water_purifier');
    expect(searchShapes('máy lọc', {}, 'vi')[0]).toBe('water_purifier');
    expect(SHAPE_GROUP.water_purifier).toBe('kitchen');
    for (const lang of SHAPE_LANGS)
      expect(shapeWordsByLang('water_purifier')[lang].length, lang).toBeGreaterThan(0);
  });

  it('is drawn at 31 × 36 × 129 cm, standing on the floor', () => {
    const m = mapModel('water_purifier');
    expect([m.w, m.d, m.h]).toEqual([0.31, 0.36, 1.29]);
    expect(m.kind).toBe('thing');
    expect(m.small).toBeUndefined();
    expect(m.wall).toBeUndefined();
  });
});

describe('a shelving unit sized by its numbers (#485)', () => {
  it.each([
    ['Shelving unit', 'shelving_unit'],
    ['Storage shelf', 'shelving_unit'],
    ['Garage shelving', 'shelving_unit'],
    ['Pantry shelf', 'shelving_unit'],
    ['Étagère de rangement', 'shelving_unit'],
    ['Lagerregal', 'shelving_unit'],
    ['Scaffale da garage', 'shelving_unit'],
    ['Estantería de almacenaje', 'shelving_unit'],
    ['Стелаж для зберігання', 'shelving_unit'],
    ['Kệ để đồ', 'shelving_unit'],
    ['وحدة رفوف', 'shelving_unit'],
  ] as const)('%s gets the %s, given by itself', (name, model) => {
    const s = suggestShapes({ name });
    expect(s.shapes[0]).toMatchObject({ model, from: 'name' });
    expect(s.confident).toBe(true);
  });

  it('suggests it beside the metal shelf for plain shelving, giving neither by itself', () => {
    const s = suggestShapes({ name: 'Shelving' });
    expect(s.confident).toBe(false);
    expect(s.shapes.map((x) => x.model)).toEqual(
      expect.arrayContaining(['metal_shelf', 'shelving_unit']),
    );
    // A plain shelf or rack stays the metal shelf.
    expect(first({ name: 'Rack' })).toBe('metal_shelf');
    expect(first({ name: 'Shelf' })).toBe('metal_shelf');
  });

  it('finds it by search in each language, with storage', () => {
    expect(searchShapes('shelving u')[0]).toBe('shelving_unit');
    expect(searchShapes('lagerreg', {}, 'de')[0]).toBe('shelving_unit');
    expect(SHAPE_GROUP.shelving_unit).toBe('storage');
    for (const lang of SHAPE_LANGS)
      expect(shapeWordsByLang('shelving_unit')[lang].length, lang).toBeGreaterThan(0);
  });
});

/** Given by itself from its name alone, as a whole word or phrase. */
const givenBy = (name: string, model: MapModelKey) => {
  const s = suggestShapes({ name });
  expect(s.shapes[0], name).toMatchObject({ model, from: 'name' });
  expect(s.confident, name).toBe(true);
};

describe('a guitar on its stand, and one on the wall (#566)', () => {
  it.each([
    ['Guitar', 'guitar'],
    ['Electric guitar', 'guitar'],
    ['Acoustic guitar', 'guitar'],
    ['Fender Stratocaster guitar', 'guitar'],
    ['Bass guitar', 'guitar'],
    ['Gitarre', 'guitar'],
    ['E-Gitarre', 'guitar'],
    ['Guitare électrique', 'guitar'],
    ['Chitarra acustica', 'guitar'],
    ['Guitarra eléctrica', 'guitar'],
    ['جيتار', 'guitar'],
    ['غيتار كهربائي', 'guitar'],
    ['Гітара', 'guitar'],
    ['Електрогітара', 'guitar'],
    ['Đàn guitar', 'guitar'],
    ['Đàn ghi ta', 'guitar'],
    ['Guitar hanger', 'wall_guitar'],
    ['Wall-mounted guitar', 'wall_guitar'],
    ['Guitar on the wall', 'wall_guitar'],
    ['Gitarrenwandhalter', 'wall_guitar'],
    ['Guitare murale', 'wall_guitar'],
    ['Chitarra a parete', 'wall_guitar'],
    ['Guitarra de pared', 'wall_guitar'],
    ['جيتار على الحائط', 'wall_guitar'],
    ['Гітара на стіні', 'wall_guitar'],
    ['Đàn guitar treo tường', 'wall_guitar'],
  ] as const)('%s gets the %s, given by itself', (name, model) => givenBy(name, model));

  it.each([
    '12-string guitar',
    'Six-string guitar',
    'Steel string guitar',
    'Nylon string guitar',
    'Chitarra 12 corde',
    'Guitare 12 cordes',
    'Guitarra de 12 cuerdas',
  ])('%s is a guitar however many strings it has', (name) => givenBy(name, 'guitar'));

  it('gives a guitar’s case, stand, amp or strings no guitar by itself', () => {
    for (const name of [
      'Guitar case',
      'Guitar stand',
      'Guitar amp',
      'Guitar amplifier',
      'Guitar strings',
      'Nylon guitar strings',
      'Corde per chitarra',
      'Cordes de guitare',
      'Cuerdas de guitarra',
      'Guitar pedal',
      'Guitar tuner',
      'Gitarrenverstärker',
      'Gitarre Verstärker',
      'Ampli guitare',
      'Amplificatore per chitarra',
      'Amplificador de guitarra',
      'Підсилювач для гітари',
    ])
      expect(shapeOnAdd({ name }), name).not.toMatchObject({ model: 'guitar', from: 'name' });
  });

  it('stands on the floor at a guitar’s size; the other hangs on the wall', () => {
    const g = mapModel('guitar');
    expect(g).toMatchObject({ kind: 'thing' });
    expect(g.wall).toBeUndefined();
    expect(g.small).toBeUndefined();
    expect(g.h).toBeGreaterThanOrEqual(1);
    expect(g.h).toBeLessThanOrEqual(1.1);
    const w = mapModel('wall_guitar');
    expect(w.wall).toBeGreaterThan(1);
    expect(w.d).toBeLessThanOrEqual(0.4);
    expect(SHAPE_GROUP.guitar).toBe('other');
    expect(SHAPE_GROUP.wall_guitar).toBe('wall');
  });

  it('finds both by search, the floor one first', () => {
    expect(searchShapes('guitar').slice(0, 2)).toEqual(['guitar', 'wall_guitar']);
    expect(searchShapes('gitar', {}, 'de')[0]).toBe('guitar');
    for (const lang of SHAPE_LANGS) {
      expect(shapeWordsByLang('guitar')[lang].length, lang).toBeGreaterThan(0);
      expect(shapeWordsByLang('wall_guitar')[lang].length, lang).toBeGreaterThan(0);
    }
  });
});

describe('an aquarium on a desk or a cabinet (#567)', () => {
  it.each([
    'Aquarium',
    'Fish tank',
    'Tropical fish tank',
    'Acquario',
    'Acuario',
    'Pecera',
    'حوض سمك',
    'حوض أسماك',
    'Акваріум',
    'Bể cá',
    'Hồ cá',
  ])('%s gets the aquarium, given by itself', (name) => givenBy(name, 'aquarium'));

  it('keeps a water tank and a sink their own, and an aquarium’s filter or food a guess', () => {
    expect(first({ name: 'Water tank' })).toBe('water_tank');
    expect(first({ name: 'حوض مطبخ' })).toBe('sink');
    for (const name of [
      'Aquarium filter',
      'Aquarium heater',
      'Aquarium pump',
      'Fish tank filter',
      'Fish food',
      'Aquariumfilter',
      'Filtre aquarium',
    ])
      expect(shapeOnAdd({ name }), name).not.toMatchObject({ model: 'aquarium', from: 'name' });
  });

  it('is 60 × 30 × 40 cm, standing on a desk or cabinet', () => {
    const m = mapModel('aquarium');
    expect([m.w, m.d, m.h]).toEqual([0.6, 0.3, 0.4]);
    expect(m).toMatchObject({ kind: 'thing', small: true });
    expect(searchShapes('aqua')[0]).toBe('aquarium');
    expect(searchShapes('fish')[0]).toBe('aquarium');
    for (const lang of SHAPE_LANGS)
      expect(shapeWordsByLang('aquarium')[lang].length, lang).toBeGreaterThan(0);
  });
});

describe('a stick vacuum standing upright (#568)', () => {
  it.each([
    'Vacuum',
    'Vacuum cleaner',
    'Cordless vacuum',
    'Stick vacuum',
    'Dyson V15 stick vacuum',
    'Hoover',
    'Staubsauger',
    'Akku-Staubsauger',
    'Aspirateur balai',
    'Aspirateur',
    'Aspirapolvere',
    'Scopa elettrica',
    'Aspiradora',
    'مكنسة كهربائية',
    'مكنسة كهربائية عمودية',
    'Пилосос',
    'Máy hút bụi',
  ])('%s gets the stick vacuum, given by itself', (name) => givenBy(name, 'stick_vacuum'));

  it('gives a robot vacuum, a vacuum flask, sealer or bags no stick vacuum', () => {
    for (const name of [
      'Robot vacuum',
      'Robot vacuum cleaner',
      'Saugroboter',
      'Aspirateur robot',
      'Robot aspirapolvere',
      'Robot aspirador',
      'Робот пилосос',
      'Robot hút bụi',
      'Vacuum flask',
      'Vacuum sealer',
      'Vacuum bags',
      'Vacuum cleaner bags',
      'Vacuum storage bags',
      'Staubsaugerbeutel',
      'Vacuum tube',
      'Vacuum filter',
      'Vacuum hose',
      'Vacuum packed rice',
      'Vacuum sealed bags',
      'Vacuum cleaner attachment',
    ])
      expect(shapeOnAdd({ name }), name).not.toMatchObject({
        model: 'stick_vacuum',
        from: 'name',
      });
  });

  it('gives Spain’s word too, and leaves a handheld vacuum a guess, not a 115 cm stick', () => {
    givenBy('Aspirador', 'stick_vacuum');
    givenBy('Aspirador escoba', 'stick_vacuum');
    for (const name of ['Handheld vacuum', 'Handstaubsauger', 'Máy hút bụi cầm tay'])
      expect(sure({ name }), name).toBe(false);
    // "Cầm tay" folds to "cam tay": handheld, never a webcam.
    for (const name of ['Máy hút bụi cầm tay', 'Quạt cầm tay'])
      expect(first({ name }), name).not.toBe('webcam');
    expect(first({ name: 'Web cam' })).toBe('webcam');
  });

  it('stands upright at a stick vacuum’s size, with the kitchen and laundry', () => {
    const m = mapModel('stick_vacuum');
    expect(m.h).toBeGreaterThanOrEqual(1.1);
    expect(m.w).toBeLessThanOrEqual(0.3);
    expect(m.d).toBeLessThanOrEqual(0.3);
    expect(m.small).toBeUndefined();
    expect(SHAPE_GROUP.stick_vacuum).toBe('kitchen');
    expect(searchShapes('vacu')[0]).toBe('stick_vacuum');
    for (const lang of SHAPE_LANGS)
      expect(shapeWordsByLang('stick_vacuum')[lang].length, lang).toBeGreaterThan(0);
  });
});

describe('a kitchen island standing free in the room (#569)', () => {
  it.each([
    'Kitchen island',
    'Island counter',
    'Island bench',
    'Breakfast bar',
    'Kücheninsel',
    'Kochinsel',
    'Îlot central',
    'Isola cucina',
    'Isla de cocina',
    'جزيرة مطبخ',
    'جزيرة المطبخ',
    'Кухонний острів',
    'Đảo bếp',
  ])('%s gets the kitchen island, given by itself', (name) => givenBy(name, 'kitchen_island'));

  it('leaves the kitchen counter as it was', () => {
    for (const name of ['Kitchen counter', 'Worktop', 'Arbeitsplatte', 'Bàn bếp', 'سطح مطبخ'])
      expect(first({ name }), name).toBe('counter');
    expect(first({ name: 'Island' })).not.toBe('counter');
  });

  it('is in the kitchen and laundry, found by search', () => {
    expect(SHAPE_GROUP.kitchen_island).toBe('kitchen');
    expect(searchShapes('island')[0]).toBe('kitchen_island');
    expect(searchShapes('kücheninsel', {}, 'de')[0]).toBe('kitchen_island');
    for (const lang of SHAPE_LANGS)
      expect(shapeWordsByLang('kitchen_island')[lang].length, lang).toBeGreaterThan(0);
  });
});

describe('an oven, a cooker with its hob, apart from the microwave (#570)', () => {
  it.each([
    'Oven',
    'Gas oven',
    'Electric oven',
    'Cooker',
    'Gas cooker',
    'Range cooker',
    'Gas stove',
    'Bosch oven',
    'Backofen',
    'Ofen',
    'Herd',
    'Elektroherd',
    'Gasherd',
    'Cuisinière',
    'Cuisinière à gaz',
    'Four électrique',
    'Gazinière',
    'Forno',
    'Forno elettrico',
    'Cucina a gas',
    'Horno',
    'Horno eléctrico',
    'Cocina de gas',
    'فرن',
    'فرن غاز',
    'بوتاجاز',
    'Духовка',
    'Кухонна плита',
    'Електрична плита',
    'Газова плита',
    'Lò nướng',
    'Bếp ga',
  ])('%s gets the oven, given by itself', (name) => givenBy(name, 'oven'));

  it.each([
    'Microwave',
    'Microwave oven',
    'Toaster oven',
    'Mini oven',
    'Air fryer',
    'Toaster',
    'Mikrowelle',
    'Mikrowellenofen',
    'Minibackofen',
    'Micro-ondes',
    'Four à micro-ondes',
    'Forno a microonde',
    'Forno microonde',
    'Microondas',
    'Horno microondas',
    'Horno de microondas',
    'ميكروويف',
    'فرن ميكروويف',
    'Мікрохвильова піч',
    'Lò vi sóng',
  ])('%s stays the microwave, given by itself', (name) => givenBy(name, 'microwave'));

  it('gives a rice cooker, a Dutch oven or oven gloves no oven', () => {
    for (const name of [
      'Rice cooker',
      'Slow cooker',
      'Pressure cooker',
      'Dutch oven',
      'Oven gloves',
      'Oven mitts',
      'Oven tray',
      'Cooker hood',
      'Oven light',
      'Oven bulb',
      'Gas oven gloves',
      'Range cooker hood',
      'Extractor hood for gas cooker',
      'Ofenhandschuh',
      'Backofen Lampe',
      'Guanti da forno',
      'Lampadina forno',
      'Gants de four',
      'Hotte cuisinière',
      'Manoplas de horno',
      'Guantes de horno',
      'Campana horno',
      'Плита OSB',
      'Гіпсова плита',
      'Бетонна плита',
    ])
      expect(shapeOnAdd({ name }), name).not.toMatchObject({ model: 'oven', from: 'name' });
  });

  it('gives an oven lamp or an oven dish neither the oven nor the lamp or dish its word names', () => {
    for (const name of ['Oven lamp', 'Oven dish', 'Lampada forno'])
      expect(shapeOnAdd({ name }), name).toMatchObject({ from: 'guess' });
  });

  it('keeps a multifunction or steam oven and an induction range cooker the oven', () => {
    for (const name of ['Multifunction oven', 'Steam oven', 'Induction range cooker'])
      givenBy(name, 'oven');
  });

  it('stands on the floor at a cooker’s size, with the kitchen and laundry', () => {
    const m = mapModel('oven');
    expect([m.w, m.d, m.h]).toEqual([0.6, 0.6, 0.9]);
    expect(m.kind).toBe('thing');
    expect(m.small).toBeUndefined();
    expect(SHAPE_GROUP.oven).toBe('kitchen');
    expect(searchShapes('oven')[0]).toBe('oven');
    expect(searchShapes('cooker')[0]).toBe('oven');
    expect(searchShapes('micro')[0]).toBe('microwave');
    for (const lang of SHAPE_LANGS)
      expect(shapeWordsByLang('oven')[lang].length, lang).toBeGreaterThan(0);
    // A large appliance suggests it with the fridge and the washing machine.
    expect(
      suggestShapes({ name: 'Bosch', typeKey: 'large_appliance' }).shapes.map((s) => s.model),
    ).toContain('oven');
  });
});

describe('a corner sofa with its chaise, beside the sofa (#571)', () => {
  it.each([
    'Corner sofa',
    'Corner couch',
    'Sectional',
    'Sectional sofa',
    'L-shaped sofa',
    'L-shaped couch',
    'Corner lounge',
    'Modular lounge',
    'Sofa with chaise',
    'Ecksofa',
    'Eckcouch',
    'Wohnlandschaft',
    'Canapé d’angle',
    'Canapé d’angle convertible',
    'Divano angolare',
    'Divano ad angolo',
    'Sofá esquinero',
    'Sofá en L',
    'كنبة زاوية',
    'كنبة ركنة',
    'ركنة',
    'Кутовий диван',
    'Sofa góc',
    'Ghế sofa góc',
    'Sofa chữ L',
  ])('%s gets the corner sofa, given by itself', (name) => givenBy(name, 'corner_sofa'));

  it('keeps a plain sofa or couch the sofa, and a lounge the room it often is', () => {
    for (const name of ['Sofa', 'Couch', 'Canapé', 'Divano', 'Sofá', 'كنبة', 'Диван', 'Ghế sofa'])
      expect(first({ name }), name).toBe('sofa');
    expect(sure({ name: 'Couch' })).toBe(true);
    for (const name of ['Lounge', 'Lounge chair', 'Living room lounge'])
      expect(
        suggestShapes({ name }).shapes.map((s) => s.model),
        name,
      ).not.toContain('corner_sofa');
  });

  it('is a large L, in the furniture', () => {
    const m = mapModel('corner_sofa');
    expect(m.w).toBeGreaterThanOrEqual(2.6);
    expect(m.w).toBeLessThanOrEqual(3);
    expect(m.d).toBeGreaterThanOrEqual(1.5);
    expect(m.d).toBeLessThanOrEqual(1.6);
    expect(m.kind).toBe('furniture');
    expect(SHAPE_GROUP.corner_sofa).toBe('furniture');
    expect(searchShapes('corner so')[0]).toBe('corner_sofa');
    expect(searchShapes('sofa')[0]).toBe('sofa');
    for (const lang of SHAPE_LANGS)
      expect(shapeWordsByLang('corner_sofa')[lang].length, lang).toBeGreaterThan(0);
  });
});

describe('a dishwasher of its own, apart from the washing machine (#648)', () => {
  it.each([
    'Dishwasher',
    'Dish washer',
    'Bosch dishwasher',
    'Freestanding dishwasher',
    'Dishwashing machine',
    'Lave-vaisselle',
    'Lave-vaisselle Bosch',
    'Machine à laver la vaisselle',
    'Geschirrspüler',
    'Spülmaschine',
    'Geschirrspülmaschine',
    'Lavastoviglie',
    'Lavavajillas',
    'غسالة صحون',
    'غسالة أطباق',
    'غسالة الصحون',
    'Посудомийна машина',
    'Посудомийка',
    'Máy rửa bát',
    'Máy rửa chén',
    'Máy rửa chén bát',
  ])('%s gets the dishwasher, given by itself', (name) => givenBy(name, 'dishwasher'));

  it('keeps the washing machine and the dryer the washer', () => {
    for (const name of [
      'Washing machine',
      'Washer',
      'Tumble dryer',
      'Lave-linge',
      'Waschmaschine',
      'Lavatrice',
      'Lavadora',
      'غسالة',
      'Máy giặt',
    ])
      givenBy(name, 'washer');
  });

  // What goes in or with it gets no shape from its name at all: not the dishwasher, and not the
  // tablet, shelf, cabinet or basket its words name on their own (a guess, so the picker asks).
  it.each([
    'Dishwasher tablets',
    'Dishwasher tablet',
    'Dishwasher tabs',
    'Dishwasher tab',
    'Dishwasher pods',
    'Dishwasher pod',
    'Dishwasher capsule',
    'Dishwasher salt',
    'Dishwasher rinse aid',
    'Dishwasher detergent',
    'Dishwasher cleaner',
    'Dishwasher rack',
    'Dishwasher cutlery basket',
    'Dishwasher filter',
    'Dishwasher hose',
    'Dishwasher safe container',
    'Pastilles lave-vaisselle',
    'Tablettes lave-vaisselle',
    'Tablette lave-vaisselle',
    'Sel pour lave-vaisselle',
    'Geschirrspüler Tabs',
    'Geschirrspüler Tabletten',
    'Pastiglie per lavastoviglie',
    'Sale per lavastoviglie',
    'Pastillas para lavavajillas',
    'Sal para lavavajillas',
    'أقراص غسالة الصحون',
    'ملح غسالة الصحون',
    'ملمع غسالة الصحون',
    'مسحوق غسالة الصحون',
  ])('%s gets no shape from its name', (name) => {
    expect(shapeOnAdd({ name }), name).toMatchObject({ from: 'guess' });
  });

  it('gives a dishwasher-safe lunch box the box, not the cabinet "safe" names', () => {
    expect(shapeOnAdd({ name: 'Dishwasher-safe lunch box' })).toEqual({
      model: 'box',
      from: 'name',
    });
  });

  // What it comes with, or what it saves, is the dishwasher's, not a part sold for it.
  it.each([
    'Bosch dishwasher with third rack',
    'Dishwasher with cutlery tray',
    'Dishwasher 60 cm with cutlery drawer',
    'Dishwasher for sale',
    'Dishwasher on sale',
    'Lavastoviglie con cestello per posate',
    'Lave-vaisselle avec panier à couverts',
    'Geschirrspüler mit Besteckkorb',
    'Máy rửa bát tiết kiệm nước',
    'Máy rửa chén nước nóng',
  ])('%s gets the dishwasher, given by itself', (name) => givenBy(name, 'dishwasher'));

  it('asks between the sink and the dishwasher for Spanish "lavaplatos", which names both', () => {
    const s = suggestShapes({ name: 'Lavaplatos' });
    expect(s.shapes.map((x) => x.model).slice(0, 2)).toEqual(
      expect.arrayContaining(['sink', 'dishwasher']),
    );
    expect(s.confident).toBe(false);
  });

  it('stands on the floor at 87 × 59.6 × 57 cm, found by its own words and no longer the washer’s', () => {
    const m = mapModel('dishwasher');
    expect([m.w, m.d, m.h]).toEqual([0.596, 0.57, 0.87]);
    expect(m.kind).toBe('thing');
    expect(m.small).toBeUndefined();
    expect(SHAPE_GROUP.dishwasher).toBe('kitchen');
    for (const q of ['dishwasher', 'dish wa', 'lave-vaisselle', 'geschirrsp', 'lavastoviglie'])
      expect(searchShapes(q)[0], q).toBe('dishwasher');
    expect(searchShapes('lavavajillas', {}, 'es')[0]).toBe('dishwasher');
    expect(searchShapes('غسالة صحون', {}, 'ar')[0]).toBe('dishwasher');
    expect(searchShapes('máy rửa bát', {}, 'vi')[0]).toBe('dishwasher');
    expect(searchShapes('посудомийна', {}, 'uk')[0]).toBe('dishwasher');
    expect(searchShapes('dishwasher')).not.toContain('washer');
    expect(searchShapes('washing machine')[0]).toBe('washer');
    for (const w of [
      'dishwasher',
      'lave vaisselle',
      'geschirrspüler',
      'spülmaschine',
      'lavastoviglie',
      'غسالة صحون',
    ])
      expect(SHAPE_WORDS.washer, w).not.toContain(w);
    for (const lang of SHAPE_LANGS)
      expect(shapeWordsByLang('dishwasher')[lang].length, lang).toBeGreaterThan(0);
    // A large appliance suggests it with the fridge, the washing machine and the oven.
    expect(
      suggestShapes({ name: 'Bosch', typeKey: 'large_appliance' }).shapes.map((s) => s.model),
    ).toContain('dishwasher');
  });
});
