-- ============================================================================
-- chronicle-shift seed data
--
-- Populates the quiz-content service with the app's seed dataset:
--   * 2 root domains + 1 second-level domain each (drill-down testable)
--   * 3 question sets (5 + 3 + 3 questions) with raw options/correct_answer
--   * added_at offsets mirror src/server/Repo/seed.ts: sets 1-2 sit inside
--     the 10-day Daily Mix window, set 3 is outside it
--
-- WARNING: deletes existing rows in questions / question_sets / domains
-- (dependency order) before inserting — re-running wipes prior content.
--
-- Run in the Supabase SQL editor (or psql) against your project.
-- Compatible with the schema in src/server/Repo/rdbms-api.md; advances
-- serial sequences when the tables were created with them.
-- ============================================================================

BEGIN;

DELETE FROM questions;
DELETE FROM question_sets;
DELETE FROM domains;

INSERT INTO domains (id, parent_id, image_url, title, desc) VALUES
  (1, 0, '/domains/history.png', 'History', 'Events, civilizations and people that shaped the world.'),
  (2, 0, '/domains/science.png', 'Science', 'Physics, space and the natural world.'),
  (3, 1, '', 'Ancient World', 'Antiquity: empires, pharaohs and early civilizations.'),
  (4, 2, '', 'Space', 'Orbits, planets and the physics beyond our sky.');

INSERT INTO question_sets (set_id, domain_id, no_of_question, title, image_url, desc) VALUES
  (1, 1, 5, 'Ancient Civilizations', '/sets/ancient.png', 'Test your knowledge of the ancient world.'),
  (2, 1, 3, 'World Wars', '/sets/wars.png', 'Key events of the 20th century conflicts.'),
  (3, 2, 3, 'Space & Physics', '/sets/space.png', 'From orbits to elementary forces.');

INSERT INTO questions
  (id, set_id, set_index, question, options, correct_answer, image_url, timeout_seconds, level, added_at)
VALUES
  -- set 1: Ancient Civilizations (inside the 10-day daily window)
  (1,  1, 0, 'Which ancient city was buried by the eruption of Mount Vesuvius in 79 AD?',
        '["Pompeii","Carthage","Sparta","Athens"]'::jsonb, 'Pompeii', '', 30, 1,
        EXTRACT(EPOCH FROM NOW())::bigint - 1 * 86400),
  (2,  1, 1, 'The Great Pyramid of Giza was built for which pharaoh?',
        '["Khufu","Tutankhamun","Ramesses II","Akhenaten"]'::jsonb, 'Khufu', '', 30, 2,
        EXTRACT(EPOCH FROM NOW())::bigint - 2 * 86400),
  (3,  1, 2, 'Along which river did ancient Egyptian civilization develop?',
        '["The Nile","The Tigris","The Euphrates","The Indus"]'::jsonb, 'The Nile', '', 25, 1,
        EXTRACT(EPOCH FROM NOW())::bigint - 3 * 86400),
  (4,  1, 3, 'Who was the first emperor of Rome?',
        '["Julius Caesar","Augustus","Nero","Constantine"]'::jsonb, 'Augustus', '', 30, 2,
        EXTRACT(EPOCH FROM NOW())::bigint - 4 * 86400),
  (5,  1, 4, 'Which civilization built Machu Picchu?',
        '["The Inca","The Aztec","The Maya","The Olmec"]'::jsonb, 'The Inca', '', 25, 1,
        EXTRACT(EPOCH FROM NOW())::bigint - 5 * 86400),
  -- set 2: World Wars (inside the 10-day daily window)
  (6,  2, 0, 'World War I began in which year?',
        '["1912","1914","1916","1918"]'::jsonb, '1914', '', 0, 1,
        EXTRACT(EPOCH FROM NOW())::bigint - 6 * 86400),
  (7,  2, 1, 'In which year did the D-Day landings take place?',
        '["1941","1942","1943","1944"]'::jsonb, '1944', '', 20, 1,
        EXTRACT(EPOCH FROM NOW())::bigint - 7 * 86400),
  (8,  2, 2, 'Who was the British Prime Minister at the start of World War II?',
        '["Winston Churchill","Neville Chamberlain","Clement Attlee","Anthony Eden"]'::jsonb,
        'Neville Chamberlain', '', 30, 2,
        EXTRACT(EPOCH FROM NOW())::bigint - 8 * 86400),
  -- set 3: Space & Physics (older than the 10-day daily window)
  (9,  3, 0, 'Approximately how long does sunlight take to reach Earth?',
        '["8 seconds","8 minutes","8 hours","8 days"]'::jsonb, '8 minutes', '', 25, 1,
        EXTRACT(EPOCH FROM NOW())::bigint - 12 * 86400),
  (10, 3, 1, 'Which force keeps planets in orbit around the Sun?',
        '["Gravity","Magnetism","Friction","Inertia"]'::jsonb, 'Gravity', '', 20, 1,
        EXTRACT(EPOCH FROM NOW())::bigint - 13 * 86400),
  (11, 3, 2, 'What is the approximate speed of light in a vacuum?',
        '["30,000 km/s","300,000 km/s","3,000,000 km/s","30,000,000 km/s"]'::jsonb,
        '300,000 km/s', '', 30, 2,
        EXTRACT(EPOCH FROM NOW())::bigint - 14 * 86400);

-- Advance serial/identity sequences past the explicit ids (no-op when the
-- columns are plain integers with no sequence attached).
DO $$
DECLARE
  seq text;
BEGIN
  seq := pg_get_serial_sequence('domains', 'id');
  IF seq IS NOT NULL THEN
    PERFORM setval(seq, (SELECT MAX(id) FROM domains));
  END IF;
  seq := pg_get_serial_sequence('question_sets', 'set_id');
  IF seq IS NOT NULL THEN
    PERFORM setval(seq, (SELECT MAX(set_id) FROM question_sets));
  END IF;
  seq := pg_get_serial_sequence('questions', 'id');
  IF seq IS NOT NULL THEN
    PERFORM setval(seq, (SELECT MAX(id) FROM questions));
  END IF;
END $$;

-- Indexes for the hot read paths (idempotent — re-running the seed is safe).
-- questions.set_id lookups are covered by UNIQUE (set_id, set_index).
CREATE INDEX IF NOT EXISTS domains_parent_id_idx ON domains(parent_id);
CREATE INDEX IF NOT EXISTS question_sets_domain_id_idx ON question_sets(domain_id);

COMMIT;
