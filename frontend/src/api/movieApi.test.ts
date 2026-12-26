import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, movieApi } from './movieApi';

describe('movieApi', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('fetches all movies via /api/v1/movies/all', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify([]), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const res = await movieApi.findAll('http://api.test');
    expect(res).toEqual([]);
    expect(fetchMock).toHaveBeenCalledWith(
      'http://api.test/api/v1/movies/all',
      expect.objectContaining({ method: 'GET' }),
    );
  });

  it('calls search endpoint with serialized query params', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({ content: [], page: 0, size: 20, totalElements: 0, totalPages: 0 }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const res = await movieApi.search({ q: 'alpha', hasStats: true, page: 0, size: 20 }, 'http://api.test');

    expect(res.totalElements).toBe(0);
    expect(fetchMock).toHaveBeenCalledWith(
      'http://api.test/api/v1/movies?q=alpha&hasStats=true&page=0&size=20',
      expect.objectContaining({ method: 'GET' }),
    );
  });

  it('parses RFC 7807 ProblemDetail into ApiError', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          status: 400,
          code: 'VALIDATION_ERROR',
          detail: '入力内容に誤りがあります。',
          errors: [{ field: 'title', message: 'タイトルは必須です。' }],
        }),
        { status: 400, headers: { 'Content-Type': 'application/problem+json' } },
      ),
    );

    await expect(
      movieApi.create({ uid: 'u1', title: '' }, 'http://api.test'),
    ).rejects.toMatchObject({
      name: 'ApiError',
      status: 400,
      code: 'VALIDATION_ERROR',
      errors: [{ field: 'title', message: 'タイトルは必須です。' }],
    });
  });

  it('handles 204 No Content on delete', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 204 }));
    await expect(movieApi.delete(10, 'http://api.test')).resolves.toBeUndefined();
  });

  it('throws ApiError even if error body is non-JSON', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('Bad Gateway', { status: 502 }));
    await expect(movieApi.findById(1, 'http://api.test')).rejects.toBeInstanceOf(ApiError);
  });
});
