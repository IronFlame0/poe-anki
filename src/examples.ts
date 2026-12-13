import extra from './lessons.json' with {type:'json'};
const extraLessons = new Map(Object.entries(extra));
import type { DeckCard } from './types';

const lessons: Record<string, [string, string]> = {
  which: ['**Which** door is open?', 'Какая дверь открыта?'],
  me: ['Can you hear **me**?', 'Ты меня слышишь?'],
  one: ['I have **one** book.', 'У меня одна книга.'],
  its: ['The cat closed **its** eyes.', 'Кошка закрыла глаза.'],
  some: ['I need **some** water.', 'Мне нужно немного воды.'],
  our: ['This is **our** house.', 'Это наш дом.'],
  her: ['I know **her** name.', 'Я знаю её имя.'],
  into: ['Come **into** the room.', 'Войди в комнату.'],
  their: ['This is **their** home.', 'Это их дом.'],
  any: ['Do you have **any** water?', 'У тебя есть хоть немного воды?'],
  about: ['It took **about** an hour.', 'Это заняло около часа.'],
  moisture: ['The soil holds **moisture**.', 'Почва удерживает влагу.'],
  multitude: ['We saw a **multitude** of stars.', 'Мы увидели множество звёзд.'],
  success: ['The play was a **success**.', 'Спектакль имел успех.'],
  presume: ['I **presume** you know the way.', 'Полагаю, ты знаешь дорогу.'],
  discourage: ['Do not let one mistake **discourage** you.', 'Не падай духом из-за одной ошибки.'],
  vacuum: ['Sound cannot travel through a **vacuum**.', 'В вакууме звук не распространяется.'],
  capital: ['Paris is the **capital** of France.', 'Париж — столица Франции.'],
  drizzle: ['A light **drizzle** began to fall.', 'Начал моросить мелкий дождь.'],
  civilization: ['We studied an ancient **civilization**.', 'Мы изучали древнюю цивилизацию.'],
  flirt: ['They like to **flirt**.', 'Они любят флиртовать.'],
  heathen: ['They called him a **heathen**.', 'Они называли его язычником.'],
};

export function exampleFor(card: DeckCard) {
  const word = card.word.toLowerCase();
  const entry = extraLessons.get(word);
  if (entry) return entry.slice(1);
  if (Object.hasOwn(lessons, word)) return lessons[word];
  if (card.machine || (card.source && card.source !== 'Учебный пример')) return;
  if (card.example && card.exampleTranslation && !/…|\.{3}/.test(card.example + card.exampleTranslation))
    return [card.example, card.exampleTranslation];
}

const meanings = new Map<string,[string,string]>([
  ['one',['числ.', 'один']], ['her',['мест.', 'её, ей']], ['its',['мест.', 'его, её, свой']],
  ['their',['мест.', 'их']], ['our',['мест.', 'наш']], ['some',['мест.', 'немного, несколько']],
  ['any',['мест.', 'сколько-нибудь, любой']], ['which',['мест.', 'какой, который']],
  ['into',['предл.', 'в, внутрь']], ['me',['мест.', 'меня, мне']],
  ['capital',['сущ.', 'столица, капитал']], ['vacuum',['сущ.', 'вакуум, пустота']],
  ['flirt',['гл.', 'флиртовать']], ['heathen',['сущ.', 'язычник']], ['drizzle',['сущ.', 'мелкий дождь']],
]);

export function meaning(card: DeckCard) {
  const entry = extraLessons.get(card.word.toLowerCase());
  if (entry) return {translation:entry[0],pos:entry[3]};
  const pair = meanings.get(card.word.toLowerCase());
  return pair ? {pos:pair[0], translation:pair[1]} : card;
}
