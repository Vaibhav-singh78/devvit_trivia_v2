export type StreakState = {
  current_streak: number;
  best_streak: number;
};

/** Streak transition after one answer: correct extends, wrong resets current. */
export const nextStreakState = (
  currentStreak: number,
  bestStreak: number,
  correct: boolean
): StreakState => {
  const nextCurrent = correct ? currentStreak + 1 : 0;
  return {
    current_streak: nextCurrent,
    best_streak: correct ? Math.max(bestStreak, nextCurrent) : bestStreak,
  };
};
