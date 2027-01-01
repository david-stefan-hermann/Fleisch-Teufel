# Feature notes

One file per area of the app. Each starts with a short introduction, then the precise notes: which functions,
components, settings and rules hold the behaviour, and the decisions that must not be undone by accident. Read the
file of an area before you change it; update it in the same change when behaviour changes.

Paths in these files are relative to `apps/web/src` unless they start with `apps/`, `packages/`, `tools/` or `docs/`.

| File                                                       | Area                                                                                                      |
| ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| [`diary-meals.md`](diary-meals.md)                         | Meals of a day: assignment of entries, the meal card and its time, names, drag and drop, start of the day |
| [`diary.md`](diary.md)                                     | Diary rows and groups, clipboard, group editor, suggestions, week strip, closing and sharing a day        |
| [`logging.md`](logging.md)                                 | Add menu, the food page `/photo`, quick entry, camera, "into" targets                                     |
| [`navigation.md`](navigation.md)                           | Back, returning to the diary, leaving editors, unsaved changes                                            |
| [`food-search.md`](food-search.md)                         | Search matching and ranking, the OFF catalog, `/add`, barcodes without a hit                              |
| [`amounts.md`](amounts.md)                                 | `AmountEditor` and its wheels, `TotalAmount`, units and portions, body weight entry                       |
| [`meals-and-foods.md`](meals-and-foods.md)                 | Saved meals, recipe mode, own food editor                                                                 |
| [`ai-analysis.md`](ai-analysis.md)                         | Photo analysis on the server, review, waiting analyses, label reading, AI budget                          |
| [`assistant.md`](assistant.md)                             | The voice and text assistant                                                                              |
| [`trainings.md`](trainings.md)                             | Sports, own sports, saved trainings, the training card                                                    |
| [`training-plan.md`](training-plan.md)                     | Training plans: units, sheet, clock, diary entry, 3D exercises                                            |
| [`plan.md`](plan.md)                                       | The week plan: data, functions, into the diary, onto a shopping list                                      |
| [`shopping.md`](shopping.md)                               | Shopping lists: pages, the entry field, selection, data, order, photos, trash                             |
| [`shopping-api.md`](shopping-api.md)                       | Shopping lists for other programs: accesses, routes, examples                                             |
| [`shopping-mcp.md`](shopping-mcp.md)                       | Shopping lists in Claude: connecting, tools, rules of the MCP server                                      |
| [`shopping-home-assistant.md`](shopping-home-assistant.md) | Shopping lists in Home Assistant: the custom integration, install, renewal, tests                         |
| [`steps.md`](steps.md)                                     | Steps from Apple Health and Health Connect                                                                |
| [`weight-and-energy.md`](weight-and-energy.md)             | Goals, need calculation, expenditure from own data                                                        |
| [`forecasts.md`](forecasts.md)                             | The weight model and the forecast chart                                                                   |
| [`creatine.md`](creatine.md)                               | Creatine phases (water weight)                                                                            |
| [`bolus.md`](bolus.md)                                     | Bolus advice for diary meals (selected accounts only)                                                     |
| [`progress-photos.md`](progress-photos.md)                 | Progress photos and the wide history view                                                                 |
| [`charts-and-nutrients.md`](charts-and-nutrients.md)       | Charts, the calorie ring, excess colours, nutrient display                                                |
| [`appearance.md`](appearance.md)                           | Theme, logo, app icon, diary looks, devil drawings, page pattern                                          |
| [`app-shell.md`](app-shell.md)                             | Start guard, banners, sync cloud, route errors, zoom                                                      |
| [`desktop.md`](desktop.md)                                 | The desktop variant: frame, overview, analysis, weight                                                    |
| [`account-and-data.md`](account-and-data.md)               | "Daten & Sync", backup, error log, account page, trash                                                    |
| [`server.md`](server.md)                                   | Login limits, housekeeping, push reminder                                                                 |

Cross-cutting documents: [`../../AGENTS.md`](../../AGENTS.md) (rules for every change),
[`../design-system.md`](../design-system.md) (every UI change), [`../sync.md`](../sync.md) and
[`../data-layer.md`](../data-layer.md) (synced data). Plans and mockups behind the features are in
[`../plans/`](../plans/); research and reports in [`../research/`](../research/README.md).
