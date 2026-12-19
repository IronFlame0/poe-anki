/** Карточка колоды — формат из docs/spec.md, «Модель данных». */
export interface DeckCard {
  id: string;
  word: string;
  pos?: string;
  source?: string;
  machine?: boolean;
  forms?: string;
  ipa?: string;
  example?: string;
  translation?: string;
  synonyms?: string[];
  exampleTranslation?: string;
  poeNote?: string;
  freq?: number;
  updatedAt?: string;
}

/** Карточка в локальной базе: плюс колода и порядок внутри неё. */
export interface StoredCard extends DeckCard {
  deckId: string;
  ord: number;
}

export interface DeckFile {
  id: string;
  title: string;
  order?: number;
  /** колода-пример из public/decks; обновляется приложением по version */
  sample?: boolean;
  version?: number;
  cards: DeckCard[];
}

export interface Deck {
  id: string;
  title: string;
  order: number;
  importedAt: string;
  sample?: boolean;
  version?: number;
}

export type Rating = 1 | 2 | 3 | 4;

/** Событие лога. Лог только дописывается; состояние карточек пересчитывается из него. */
export interface ReviewEvent {
  id: string;
  cardId: string;
  ts: string;
  type: 'review' | 'suspend' | 'unsuspend' | 'undo';
  rating?: Rating;
  activeMs?: number;
  hintUsed?: boolean;
  /** для undo — id отменяемого события */
  ref?: string;
  device: string;
}

/** Кэш состояния FSRS одной карточки (пересобирается из events). */
export interface CardState {
  cardId: string;
  /** 0 New, 1 Learning, 2 Review, 3 Relearning — как State в ts-fsrs */
  state: number;
  due: string;
  stability: number;
  difficulty: number;
  scheduledDays: number;
  learningSteps: number;
  reps: number;
  lapses: number;
  lastReview?: string;
  /** когда карточку впервые оценили — для лимита новых в день */
  firstReview?: string;
  suspended: boolean;
}
