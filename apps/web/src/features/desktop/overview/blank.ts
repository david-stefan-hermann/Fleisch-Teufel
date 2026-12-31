import type { DeskData } from '../data/deskData';

/** An account without any food, movement or weigh-in: nothing to evaluate yet. */
export const isBlank = (desk: Pick<DeskData, 'weights' | 'rows'>) =>
  desk.weights.length === 0 &&
  desk.rows.every((r) => !r.logged && r.exerciseMinutes === 0 && r.steps === null);
