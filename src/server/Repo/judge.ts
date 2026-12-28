import type { AnswerFlag } from '../../shared/schema';

/** Outcome flag for one submitted answer ('c' correct, 'w' wrong, 't' timed out). */
export const judgeAnswer = (
  choice: string,
  correctAnswer: string,
  timedOut: boolean
): AnswerFlag => {
  if (timedOut) return 't';
  return choice === correctAnswer ? 'c' : 'w';
};
