import { describe, expect, it } from 'vitest';
import { groupPicture, ownPhotoIds } from '../src/diary.js';

/*
 * Plans 2026-12-lebensmittel-entwurf-und-gruppenfoto (P2) and 2026-12-trainingsfotos-eigene-bilder: a logged
 * group shows its own photos; while it never had a list of its own, the photo of its saved meal (or
 * training) stands in, also of a deleted one; an empty list shows nothing for good.
 */

const meal = { photoId: 'meal-photo', deleted: false };

describe('ownPhotoIds', () => {
  it('a list, also an empty one, is the own list; an older record has only photoId; else none', () => {
    expect(ownPhotoIds({ photoId: 'a', photoIds: ['a', 'b'] })).toEqual(['a', 'b']);
    expect(ownPhotoIds({ photoId: null, photoIds: [] })).toEqual([]);
    expect(ownPhotoIds({ photoId: 'a', photoIds: null })).toEqual(['a']);
    expect(ownPhotoIds({ photoId: 'a' })).toEqual(['a']);
    expect(ownPhotoIds({ photoId: null, photoIds: null })).toBeNull();
    expect(ownPhotoIds({})).toBeNull();
  });
});

describe('groupPicture', () => {
  it('never had photos: the saved meal photo stands in', () => {
    expect(groupPicture({ photoId: null, photoIds: null }, meal)).toEqual({
      ids: ['meal-photo'],
      standIn: true,
    });
  });

  it('own photos win over the saved meal', () => {
    expect(groupPicture({ photoId: 'p1', photoIds: ['p1', 'p2'] }, meal)).toEqual({
      ids: ['p1', 'p2'],
      standIn: false,
    });
    // An older record with only `photoId`.
    expect(groupPicture({ photoId: 'p1', photoIds: null }, meal)).toEqual({ ids: ['p1'], standIn: false });
  });

  it('the last photo removed (own or standing in): nothing, the meal photo does not come back', () => {
    expect(groupPicture({ photoId: null, photoIds: [] }, meal)).toEqual({ ids: [], standIn: false });
  });

  it('a deleted saved meal stands in too; an own list, also an empty one, wins over it', () => {
    const deleted = { ...meal, deleted: true };
    expect(groupPicture({ photoId: null, photoIds: null }, deleted)).toEqual({
      ids: ['meal-photo'],
      standIn: true,
    });
    expect(groupPicture({ photoId: null, photoIds: [] }, deleted)).toEqual({ ids: [], standIn: false });
    expect(groupPicture({ photoId: 'p1', photoIds: ['p1'] }, deleted).ids).toEqual(['p1']);
  });

  it('nothing to stand in: no photo on the saved meal, no saved meal', () => {
    expect(groupPicture({ photoId: null, photoIds: null }, { photoId: null, deleted: false })).toEqual({
      ids: [],
      standIn: false,
    });
    expect(groupPicture({ photoId: null, photoIds: null }, undefined)).toEqual({ ids: [], standIn: false });
  });

  it('a training package (a list, no `photoId`; a record from before the field has neither)', () => {
    const training = { photoId: 't1', deleted: false };
    for (const none of [{}, { photoIds: undefined }, { photoIds: null }]) {
      expect(groupPicture(none, training)).toEqual({ ids: ['t1'], standIn: true });
      expect(groupPicture(none, { ...training, deleted: true })).toEqual({ ids: ['t1'], standIn: true });
    }
    expect(groupPicture({ photoIds: ['own'] }, training)).toEqual({ ids: ['own'], standIn: false });
    expect(groupPicture({ photoIds: [] }, training)).toEqual({ ids: [], standIn: false });
  });
});
