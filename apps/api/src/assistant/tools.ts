/**
 * The assistant's tools (from the spike, `assistant_test.py` / `assistant_test2.py`). Read tools run on
 * the server; write tools are only checked and collected as operations for the device.
 */
import type Anthropic from '@anthropic-ai/sdk';

type Tool = Anthropic.Beta.BetaTool;
type Props = Record<string, unknown>;

const obj = (properties: Props, required: string[] = []) => ({
  type: 'object' as const,
  properties,
  required,
});
const str = { type: 'string' };
const num = { type: 'number' };
const ids = { type: 'array', items: str };

/**
 * The tool list. It is the same for everyone (a meal is a free string: its short id or a name), so
 * it stays in the prompt cache.
 */
export function assistantTools(): Tool[] {
  const meal = { type: 'string', description: 'Meal of the day: its id from the diary (m1) or a name' };
  const date = { type: 'string', description: 'YYYY-MM-DD' };
  return [
    {
      name: 'search_foods',
      description:
        'Search the food database, the person\'s own foods and saved meals. Returns ids, kcal and macros per 100 g, portions and the last logged amount ("zuletzt").',
      input_schema: obj({ query: str }, ['query']),
    },
    {
      name: 'search_trainings',
      description: 'Search saved trainings and sports. Returns ids/keys and the last logged values.',
      input_schema: obj({ query: str }, ['query']),
    },
    {
      name: 'get_day',
      description:
        'Read entries, trainings and weight of a day that is not in the prompt (today, yesterday and the day the diary shows are).',
      input_schema: obj({ date }, ['date']),
    },
    {
      name: 'log_food',
      description:
        'Log foods into a diary meal. Several items of one dish share groupName. Set guessed on an item whose amount you had to assume. portion: the portion label from the search the amount refers to, if any.',
      input_schema: obj(
        {
          date,
          meal,
          items: {
            type: 'array',
            items: obj({ foodId: str, grams: num, portion: str, guessed: { type: 'boolean' } }, [
              'foodId',
              'grams',
            ]),
          },
          groupName: str,
        },
        ['date', 'items'],
      ),
    },
    {
      name: 'log_estimate',
      description:
        'Log a food or dish the search does not have, with your own estimate for the eaten amount. The app marks it as estimated.',
      input_schema: obj(
        { date, meal, name: str, grams: num, kcal: num, proteinG: num, carbsG: num, fatG: num },
        ['date', 'name', 'grams', 'kcal', 'proteinG', 'carbsG', 'fatG'],
      ),
    },
    {
      name: 'log_saved_meal',
      description: 'Log a saved meal by id (from search_foods).',
      input_schema: obj({ mealId: str, date, meal }, ['mealId', 'date']),
    },
    {
      name: 'log_quick',
      description:
        'Log plain values without a food (quick entry). text: what was eaten in the words of the person; leave it out when they named no food.',
      input_schema: obj({ date, meal, kcal: num, proteinG: num, carbsG: num, fatG: num, text: str }, [
        'date',
        'kcal',
      ]),
    },
    {
      name: 'update_entry',
      description:
        'Change only the amount of a diary entry. To swap its food for another, use replace_entry.',
      input_schema: obj({ entryId: str, grams: num }, ['entryId', 'grams']),
    },
    {
      name: 'replace_entry',
      description:
        'Swap the food of a diary entry for another food (from search_foods). The entry keeps its day, meal and group. grams: leave it out to keep the amount of the old entry. portion: the portion label from the search the amount refers to, if any.',
      input_schema: obj(
        { entryId: str, foodId: str, grams: num, portion: str, guessed: { type: 'boolean' } },
        ['entryId', 'foodId'],
      ),
    },
    {
      name: 'move_entries',
      description: 'Move diary entries to another meal and/or day.',
      input_schema: obj({ entryIds: ids, toDate: date, toMeal: meal }, ['entryIds', 'toDate', 'toMeal']),
    },
    {
      name: 'copy_entries',
      description: 'Log copies of existing diary entries on a day and meal (e.g. the same as yesterday).',
      input_schema: obj({ entryIds: ids, toDate: date, toMeal: meal }, ['entryIds', 'toDate']),
    },
    {
      name: 'delete_entries',
      description: 'Delete diary entries (they go to the trash, the person can undo).',
      input_schema: obj({ entryIds: ids }, ['entryIds']),
    },
    {
      name: 'delete_trainings',
      description: 'Delete trainings of the diary by their ids (x1). The person can undo.',
      input_schema: obj({ trainingIds: ids }, ['trainingIds']),
    },
    {
      name: 'save_meal',
      description:
        'Save diary entries as a reusable meal with a name. The entries stay in the diary as they are.',
      input_schema: obj({ name: str, entryIds: ids }, ['name', 'entryIds']),
    },
    {
      name: 'set_weight',
      description: 'Log or correct the body weight of a day.',
      input_schema: obj({ date, kg: num }, ['date', 'kg']),
    },
    {
      name: 'log_training',
      description:
        'Log trainings: a sport by key with minutes and intensity, or a saved training by id (its saved activities).',
      input_schema: obj(
        {
          date,
          items: {
            type: 'array',
            items: obj({
              sportKey: str,
              savedTrainingId: str,
              minutes: num,
              intensity: { type: 'string', enum: ['light', 'moderate', 'vigorous'] },
            }),
          },
        },
        ['date', 'items'],
      ),
    },
    {
      name: 'open_camera',
      description:
        'Open the camera for a photo analysis of a meal. The hint goes to the analysis: what the person said about the food in this utterance, empty when they said nothing about it. When the photos replace entries already in the diary, pass their ids in replaceEntryIds: they are deleted once the analysis is logged.',
      input_schema: obj({ date, meal, hint: str, replaceEntryIds: ids }, ['date', 'hint']),
    },
    {
      name: 'read_shopping_list',
      description:
        'Read the open entries (ids s1) and groups of a shopping list, and the names of the other lists. list: only when the person names one.',
      input_schema: obj({ list: str }),
    },
    {
      name: 'add_to_shopping_list',
      description:
        'Put entries on a shopping list, one per product, in the words of the person with the amount ("zwei Packungen Milch"). list, group: only when the person names one; "die Liste" is no name. newList: the person wants a new list with that name. An entry that is open on the list already is not added again, the answer says so; again: true only when the person asks for one more ("noch eine Milch dazu").',
      input_schema: obj(
        { entries: ids, list: str, group: str, newList: { type: 'boolean' }, again: { type: 'boolean' } },
        ['entries'],
      ),
    },
    {
      name: 'tick_shopping_entries',
      description: 'Tick entries as bought, by their ids from read_shopping_list.',
      input_schema: obj({ entryIds: ids }, ['entryIds']),
    },
    {
      name: 'ask',
      description:
        'Ask the person one question when it is really needed. Give two to four short answer options when they exist. Ends your turn.',
      input_schema: obj({ question: str, options: { type: 'array', items: str } }, ['question']),
    },
  ];
}

export const READ_TOOLS = new Set(['search_foods', 'search_trainings', 'get_day', 'read_shopping_list']);
