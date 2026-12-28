import { describe, expect, it } from 'vitest';
import { buildPictureFileUrl } from './pictureApi';

describe('buildPictureFileUrl', () => {
  it('encodes relative image path and optional thumb flag cleanly', () => {
    expect(buildPictureFileUrl('2026/旅行/01.jpg', false, '/movies')).toBe(
      '/movies/api/v1/pictures/file?path=2026%2F%E6%97%85%E8%A1%8C%2F01.jpg',
    );
    expect(buildPictureFileUrl('Album A/img 1.png', true, 'http://localhost:8080/')).toBe(
      'http://localhost:8080/api/v1/pictures/file?path=Album+A%2Fimg+1.png&thumb=true',
    );
  });
});
