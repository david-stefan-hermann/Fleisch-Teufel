/** The choices of the page that belong to the browser history; the frame knows them before the page shows. */
import { trailed } from '@/components/desktop/trail';

export const viewTrail = trailed<'training' | 'plan'>('trainingPlan.view', 'training', {
  path: '/training-plan',
});
/** The unit chosen by hand, with the day: `<day>:<unit>`. Another day shows the suggested one again. */
export const unitTrail = trailed('trainingPlan.unit', '', { path: '/training-plan' });
