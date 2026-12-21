import { describe, expect, it } from 'vitest';
import { groupPicture, ownPhotoIds } from '../src/diary.js';

/*
 * Plan 2026-12-lebensmittel-entwurf-und-gruppenfoto, P2: a logged group shows its own photos; while it never
 * had a list of its own, the photo of its live saved meal (or training) stands in; an empty list (the last
 * photo removed) shows nothing for good.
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
  it('never had photos: the live saved meal photo stands in', () => {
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

  it('only a live saved meal stands in', () => {
    expect(groupPicture({ photoId: null, photoIds: null }, { ...meal, deleted: true })).toEqual({
      ids: [],
      standIn: false,
    });
    expect(groupPicture({ photoId: null, photoIds: null }, { photoId: null, deleted: false })).toEqual({
      ids: [],
      standIn: false,
    });
    expect(groupPicture({ photoId: null, photoIds: null }, undefined)).toEqual({ ids: [], standIn: false });
    // A deleted meal changes nothing about own photos.
    expect(groupPicture({ photoId: 'p1', photoIds: ['p1'] }, { ...meal, deleted: true }).ids).toEqual(['p1']);
  });

  it('a training package (no photo fields of its own) takes its live saved training photo', () => {
    expect(groupPicture({}, { photoId: 't1', deleted: false })).toEqual({ ids: ['t1'], standIn: true });
    expect(groupPicture({}, { photoId: 't1', deleted: true })).toEqual({ ids: [], standIn: false });
  });
});
