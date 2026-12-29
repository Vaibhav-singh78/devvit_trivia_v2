import type {
  AdhocSet,
  Domain,
  FetchedQuestion,
  Question,
  QuestionSet,
} from '../../shared/schema';
import { DAILY_ADHOC_SET_ID, encodeAnswer } from '../../shared/schema';

export const seedDomains: Domain[] = [
  {
    id: 1,
    parent_id: 0,
    image_url: '/domains/history.png',
    title: 'History',
    desc: 'Events, civilizations and people that shaped the world.',
  },
  {
    id: 2,
    parent_id: 0,
    image_url: '/domains/science.png',
    title: 'Science',
    desc: 'Physics, space and the natural world.',
  },
  {
    id: 3,
    parent_id: 1,
    image_url: '',
    title: 'Ancient World',
    desc: 'Antiquity: empires, pharaohs and early civilizations.',
  },
  {
    id: 4,
    parent_id: 2,
    image_url: '',
    title: 'Space',
    desc: 'Orbits, planets and the physics beyond our sky.',
  },
];

export const seedQuestionSets: QuestionSet[] = [
  {
    set_id: 1,
    domain_id: 1,
    no_of_question: 5,
    title: 'Ancient Civilizations',
    image_url: '/sets/ancient.png',
    desc: 'Test your knowledge of the ancient world.',
  },
  {
    set_id: 2,
    domain_id: 1,
    no_of_question: 3,
    title: 'World Wars',
    image_url: '/sets/wars.png',
    desc: 'Key events of the 20th century conflicts.',
  },
  {
    set_id: 3,
    domain_id: 2,
    no_of_question: 3,
    title: 'Space & Physics',
    image_url: '/sets/space.png',
    desc: 'From orbits to elementary forces.',
  },
];

/** Server-side meta for the daily ad-hoc set (no RDBMS row — Redis-only). */
export const seedDailyAdhocSet: AdhocSet = {
  set_id: DAILY_ADHOC_SET_ID,
  title: 'Daily Mix',
  desc: 'Fresh questions from the last 10 days, newest first.',
  image_url: '/sets/daily.png',
};

const DAY_SECONDS = 24 * 60 * 60;
const NOW = Math.floor(Date.now() / 1000);

/** Reference time of `seedQuestions[].added_at` — rebased when seeding daily refs. */
export const SEED_REFERENCE_NOW = NOW;

/** Wraps a question with its RDBMS `added_at` (epoch s) for the daily window. */
const added = (daysAgo: number, question: Question): FetchedQuestion => ({
  question,
  added_at: NOW - daysAgo * DAY_SECONDS,
});

// Sets 1–2 sit inside the 10-day daily window; set 3 is older (outside it).
export const seedQuestions: Record<number, FetchedQuestion[]> = {
  1: [
    added(1, {
      question: 'Which ancient city was buried by the eruption of Mount Vesuvius in 79 AD?',
      answer: encodeAnswer(['Pompeii', 'Carthage', 'Sparta', 'Athens'], 'Pompeii'),
      imageURL: '',
      timeOut: 30,
      set_index: 0,
      level: 1,
    }),
    added(2, {
      question: 'The Great Pyramid of Giza was built for which pharaoh?',
      answer: encodeAnswer(['Khufu', 'Tutankhamun', 'Ramesses II', 'Akhenaten'], 'Khufu'),
      imageURL: '',
      timeOut: 30,
      set_index: 1,
      level: 2,
    }),
    added(3, {
      question: 'Along which river did ancient Egyptian civilization develop?',
      answer: encodeAnswer(['The Nile', 'The Tigris', 'The Euphrates', 'The Indus'], 'The Nile'),
      imageURL: '',
      timeOut: 25,
      set_index: 2,
      level: 1,
    }),
    added(4, {
      question: 'Who was the first emperor of Rome?',
      answer: encodeAnswer(['Julius Caesar', 'Augustus', 'Nero', 'Constantine'], 'Augustus'),
      imageURL: '',
      timeOut: 30,
      set_index: 3,
      level: 2,
    }),
    added(5, {
      question: 'Which civilization built Machu Picchu?',
      answer: encodeAnswer(['The Inca', 'The Aztec', 'The Maya', 'The Olmec'], 'The Inca'),
      imageURL: '',
      timeOut: 25,
      set_index: 4,
      level: 1,
    }),
  ],
  2: [
    added(6, {
      question: 'World War I began in which year?',
      answer: encodeAnswer(['1912', '1914', '1916', '1918'], '1914'),
      imageURL: '',
      timeOut: 0, // untimed example
      set_index: 0,
      level: 1,
    }),
    added(7, {
      question: 'In which year did the D-Day landings take place?',
      answer: encodeAnswer(['1941', '1942', '1943', '1944'], '1944'),
      imageURL: '',
      timeOut: 20,
      set_index: 1,
      level: 1,
    }),
    added(8, {
      question: 'Who was the British Prime Minister at the start of World War II?',
      answer: encodeAnswer(
        ['Winston Churchill', 'Neville Chamberlain', 'Clement Attlee', 'Anthony Eden'],
        'Neville Chamberlain'
      ),
      imageURL: '',
      timeOut: 30,
      set_index: 2,
      level: 2,
    }),
  ],
  3: [
    added(12, {
      question: 'Approximately how long does sunlight take to reach Earth?',
      answer: encodeAnswer(['8 seconds', '8 minutes', '8 hours', '8 days'], '8 minutes'),
      imageURL: '',
      timeOut: 25,
      set_index: 0,
      level: 1,
    }),
    added(13, {
      question: 'Which force keeps planets in orbit around the Sun?',
      answer: encodeAnswer(['Gravity', 'Magnetism', 'Friction', 'Inertia'], 'Gravity'),
      imageURL: '',
      timeOut: 20,
      set_index: 1,
      level: 1,
    }),
    added(14, {
      question: 'What is the approximate speed of light in a vacuum?',
      answer: encodeAnswer(
        ['30,000 km/s', '300,000 km/s', '3,000,000 km/s', '30,000,000 km/s'],
        '300,000 km/s'
      ),
      imageURL: '',
      timeOut: 30,
      set_index: 2,
      level: 2,
    }),
  ],
};
