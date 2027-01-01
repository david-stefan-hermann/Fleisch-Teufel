import type { DeskData } from '../data/deskData';

/**
 * An account that never logged food or movement: nothing to evaluate yet. A weight alone does not count, every
 * new account has the one from the onboarding.
 */
export const isBlank = (desk: Pick<DeskData, 'rows'>) =>
  desk.rows.every((r) => !r.logged && r.exerciseMinutes === 0 && r.steps === null);
