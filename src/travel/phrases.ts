import units from './units.json';
import patterns from './patterns.json';

const topics: Record<string, [string,string][]> = {
  'Первый разговор': [
    ['Hello!', 'Здравствуйте!'],
    ['Thank you.', 'Спасибо.'],
    ['Excuse me.', 'Извините, можно вас?'],
    ['Can you help me?', 'Можете мне помочь?'],
    ["I don't understand.", 'Я не понимаю.'],
    ['Could you repeat that?', 'Повторите, пожалуйста.'],
    ['More slowly, please.', 'Помедленнее, пожалуйста.'],
    ['Could you write it down?', 'Можете это записать?'],
    ['Yes, please.', 'Да, пожалуйста.'],
    ['No, thank you.', 'Нет, спасибо.'],
  ],
  'Самое нужное': [
    ['Where is the toilet?', 'Где туалет?'],
    ['Water, please.', 'Воды, пожалуйста.'],
    ['How much is it?', 'Сколько это стоит?'],
    ['Can I pay by card?', 'Можно оплатить картой?'],
    ["I'm lost.", 'Я заблудилась.'],
    ['Can you show me on the map?', 'Покажете на карте?'],
    ['Where is the exit?', 'Где выход?'],
    ['I need a taxi.', 'Мне нужно такси.'],
    ['I need a doctor.', 'Мне нужен врач.'],
    ['Please call an ambulance.', 'Вызовите скорую, пожалуйста.'],
  ],
  'Аэропорт': [
    ['Where do I check in?', 'Где пройти регистрацию?'],
    ['Your passport, please.', 'Ваш паспорт, пожалуйста.'],
    ['Here you are.', 'Вот, пожалуйста.'],
    ['Any bags to check in?', 'Есть багаж для сдачи?'],
    ['Just hand luggage.', 'Только ручная кладь.'],
    ['Where is gate five?', 'Где выход на посадку номер пять?'],
    ['When does boarding start?', 'Когда начнётся посадка?'],
    ['The flight is delayed.', 'Рейс задерживается.'],
    ['Where is baggage claim?', 'Где выдача багажа?'],
    ["My bag is missing.", 'Мой багаж пропал.'],
  ],
  'Паспортный контроль': [
    ['What is the purpose of your visit?', 'Какова цель вашей поездки?'],
    ["I'm here on holiday.", 'Я здесь в отпуске.'],
    ['How long are you staying?', 'На сколько вы приехали?'],
    ['For a week.', 'На неделю.'],
    ['For ten days.', 'На десять дней.'],
    ['Where are you staying?', 'Где вы остановились?'],
    ['At a hotel.', 'В отеле.'],
    ['Here is the address.', 'Вот адрес.'],
    ['Do you have a return ticket?', 'У вас есть обратный билет?'],
    ['Yes, here it is.', 'Да, вот он.'],
  ],
  'Транспорт': [
    ['To this address, please.', 'По этому адресу, пожалуйста.'],
    ['How long will it take?', 'Сколько времени займёт дорога?'],
    ['About twenty minutes.', 'Около двадцати минут.'],
    ['Please stop here.', 'Остановите здесь, пожалуйста.'],
    ['Where is the bus stop?', 'Где автобусная остановка?'],
    ['Does this bus go to the centre?', 'Этот автобус идёт в центр?'],
    ['One ticket, please.', 'Один билет, пожалуйста.'],
    ['Where do I get off?', 'Где мне выходить?'],
    ['At the next stop.', 'На следующей остановке.'],
    ['When is the last bus?', 'Когда последний автобус?'],
  ],
  'Отель': [
    ['I have a reservation.', 'У меня забронирован номер.'],
    ['What name is it under?', 'На какое имя бронь?'],
    ['Can I check in now?', 'Можно уже заселиться?'],
    ['Your room is ready.', 'Ваш номер готов.'],
    ['Is breakfast included?', 'Завтрак включён?'],
    ['What time is breakfast?', 'Во сколько завтрак?'],
    ['From seven to ten.', 'С семи до десяти.'],
    ["What's the Wi-Fi password?", 'Какой пароль от вайфая?'],
    ['What time is check-out?', 'Во сколько нужно выехать?'],
    ['Can I leave my bags here?', 'Можно оставить здесь багаж?'],
  ],
  'Кафе и ресторан': [
    ['A table for two, please.', 'Столик на двоих, пожалуйста.'],
    ['Can I see the menu?', 'Можно меню?'],
    ['Are you ready to order?', 'Готовы сделать заказ?'],
    ["I'll have this, please.", 'Мне вот это, пожалуйста.'],
    ['Is it spicy?', 'Это острое?'],
    ['Without milk, please.', 'Без молока, пожалуйста.'],
    ['Still or sparkling?', 'Без газа или с газом?'],
    ['Still water, please.', 'Воду без газа, пожалуйста.'],
    ['Anything else?', 'Что-нибудь ещё?'],
    ['The bill, please.', 'Счёт, пожалуйста.'],
  ],
  'В городе': [
    ['Is it far?', 'Это далеко?'],
    ['Can I walk there?', 'Можно дойти пешком?'],
    ['Go straight ahead.', 'Идите прямо.'],
    ['Turn left.', 'Поверните налево.'],
    ['Turn right.', 'Поверните направо.'],
    ['Across the street.', 'На другой стороне улицы.'],
    ['Where is the beach?', 'Где пляж?'],
    ['What time do you open?', 'Во сколько вы открываетесь?'],
    ['Are you open today?', 'Вы сегодня работаете?'],
    ['Can I take a photo?', 'Можно сфотографировать?'],
  ],
  'Покупки': [
    ["I'm just looking, thanks.", 'Я просто смотрю, спасибо.'],
    ['Can I try it on?', 'Можно примерить?'],
    ['Do you have a smaller size?', 'Есть размер поменьше?'],
    ['Do you have a larger size?', 'Есть размер побольше?'],
    ["It's too expensive.", 'Это слишком дорого.'],
    ["I'll take it.", 'Я это возьму.'],
    ['Cash only.', 'Только наличные.'],
    ['Do you need a bag?', 'Вам нужен пакет?'],
    ['Can I have a receipt?', 'Можно чек?'],
    ['Where is the nearest ATM?', 'Где ближайший банкомат?'],
  ],
  'Если что-то пошло не так': [
    ['Where is the nearest pharmacy?', 'Где ближайшая аптека?'],
    ['I feel sick.', 'Меня тошнит.'],
    ['It hurts here.', 'У меня болит здесь.'],
    ["I'm allergic to nuts.", 'У меня аллергия на орехи.'],
    ['Please call the police.', 'Вызовите полицию, пожалуйста.'],
    ["I've lost my passport.", 'Я потеряла паспорт.'],
    ['My phone was stolen.', 'У меня украли телефон.'],
    ["My key doesn't work.", 'Мой ключ не работает.'],
    ['There is no hot water.', 'Нет горячей воды.'],
    ['Can I change rooms?', 'Можно поменять номер?'],
  ],
};

export const kinds = {
  word:'Слово', phrase:'Фраза', pattern:'Конструкция', audio:'На слух', reply:'Ответ собеседнику',
};
export type Kind = keyof typeof kinds;
export interface Exercise {
  id: string;
  topic: string;
  en: string;
  ru: string;
  kind: Kind;
  example?: string[];
  frame?: string;
  note?: string;
  prompt?: string;
}

export const original: Exercise[] = Array.from({length:10}, (_, i) =>
  Object.entries(topics).map(([topic, rows]) => {
    const [en, ru] = rows[i];
    return { topic, en, ru, id: 'travel:' + en, kind:'phrase' as const };
  })).flat();

type Slot = Kind | 'original';
export const levels: {name:string, slots:Slot[]}[] = [
  { name:'Выживание', slots:['original','word','original','audio'] },
  { name:'Турист', slots:['word','original','pattern','phrase','audio','word','original','reply','phrase','pattern'] },
  { name:'Комфорт', slots:['word','phrase','audio','word','pattern','phrase','reply','word','audio','phrase','pattern','phrase'] },
  { name:'Свободнее', slots:['word','phrase','reply','pattern','word','audio','phrase','word','reply','phrase','pattern','audio','word','phrase'] },
];

function makeUnit({topic, words, listening}: typeof units[number]) {
  const cards: Record<Kind, Exercise[]> = {word:[], phrase:[], audio:[], pattern:[], reply:[]};
  function add(kind:Kind, en:string, ru:string, extra:Partial<Exercise> = {}) {
    cards[kind].push({topic, kind, en, ru, id:'travel:' + en, ...extra});
  }
  for (const [word, translation, en, ru] of words) {
    add('word', word, translation, {example:[en,ru]});
    add('phrase', en, ru);
  }
  for (const [en, ru, answer, meaning] of listening) {
    add('audio', en, ru);
    if (answer) add('reply', answer, meaning, {prompt:en, example:[en,ru]});
  }
  for (const frame of patterns) {
    for (const [name, en, ru] of frame.examples) {
      if (name === topic) add('pattern',frame.en.replace('…',en),frame.ru.replace('…',ru),
        {frame:frame.en, note:frame.note});
    }
  }
  return cards;
}

// Stagger topics within each round so short sessions mix exercise types.
const banks = units.map(makeUnit);
let oldOffset = 0;
export const phrases = levels.flatMap(({slots},level) => {
  const rounds = slots.map((kind, round) => {
    if (kind === 'original') {
      const start = oldOffset;
      oldOffset += banks.length;
      return original.slice(start, oldOffset);
    }
    return banks.map((_,i) => {
      const offset = level === 0 ? (kind === 'audio' ? 1 : 6) : round * 7;
      const card = banks[(i + offset) % banks.length][kind].shift();
      if (!card) throw new Error('Missing travel exercise: ' + kind);
      return card;
    });
  });
  return banks.flatMap((_,i) => rounds.map(round => ({...round[i], level})));
});
export const categories = [...new Set(phrases.map(p=>p.topic))];
export const byId = new Map(phrases.map(p=>[p.id,p]));
