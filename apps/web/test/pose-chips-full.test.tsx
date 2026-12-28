import { MAX_POSES, posesOf, SETTINGS_ID, uuidv7, type ProgressPhoto } from '@ft/shared';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { UserDb } from '@/db/dexie';
import { saveSettings } from '@/db/settings';
import { PoseChips } from '@/features/progress/photos/PoseChips';

/** "+ Pose" on a photo with a full list: the dialog stays with the name and says why. */

let db: UserDb;
vi.mock('@/app/session', () => ({ useDb: () => db }));
const notifyMock = vi.hoisted(() => ({ error: vi.fn() }));
vi.mock('@/lib/notify', () => ({ notify: notifyMock }));

const full = Array.from({ length: MAX_POSES }, (_, i) => `Pose ${i + 1}`);
const photo = { id: uuidv7(), pose: null } as ProgressPhoto;

beforeEach(async () => {
  db = new UserDb(`pose-full-${uuidv7()}`);
  await saveSettings(db, { poses: full });
});
afterEach(() => cleanup());

it('refuses a new pose under the field and keeps the name', async () => {
  render(<PoseChips photo={photo} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Pose' }));
  const field = await screen.findByRole('textbox', { name: 'Name' });
  fireEvent.change(field, { target: { value: 'Neu' } });
  fireEvent.click(screen.getByRole('button', { name: 'Speichern' }));

  const refusal = await screen.findByRole('alert');
  expect(refusal.textContent).toBe(`Höchstens ${MAX_POSES} Posen`);
  expect(field.getAttribute('aria-describedby')).toBe(refusal.id);
  expect(screen.getByRole('dialog')).toBeTruthy();
  expect((field as HTMLInputElement).value).toBe('Neu');
  expect(notifyMock.error).not.toHaveBeenCalled();
  expect(posesOf((await db.settings.get(SETTINGS_ID))!)).toEqual(full);

  // Typing takes the message away.
  fireEvent.change(field, { target: { value: 'Neue' } });
  await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
});
