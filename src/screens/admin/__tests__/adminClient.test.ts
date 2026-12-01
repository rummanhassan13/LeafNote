import { AdminApiError, fetchAdminStats, patchAdminUser } from '@/backend/adminClient';

import { fixture, json } from './helpers';

jest.mock('@/ai/fetch', () => ({ getApiBaseUrl: () => 'http://api.test' }));
jest.mock('@/backend/client/session', () => ({
  getAccessToken: jest.fn(async () => 'tok'),
  isBackendConfigured: () => true,
}));

const getToken = async () => 'tok-123';

describe('adminClient', () => {
  it('sends the bearer token and validates the stats payload', async () => {
    const data = fixture();
    const fetchImpl = jest.fn(async () => json(200, data));
    const stats = await fetchAdminStats(30, { baseUrl: '', fetchImpl, getToken });
    expect(stats.users).toHaveLength(data.users.length);
    expect(fetchImpl).toHaveBeenCalledWith(
      '/api/admin/stats?days=30',
      expect.objectContaining({
        method: 'GET',
        headers: expect.objectContaining({ authorization: 'Bearer tok-123' }),
      }),
    );
  });

  it('uses getApiBaseUrl off the web and the session token by default', async () => {
    const fetchImpl = jest.fn(async () => json(200, fixture()));
    await fetchAdminStats(7, { fetchImpl });
    expect(fetchImpl).toHaveBeenCalledWith(
      'http://api.test/api/admin/stats?days=7',
      expect.objectContaining({ headers: expect.objectContaining({ authorization: 'Bearer tok' }) }),
    );
  });

  it('rejects an invalid payload with invalid_response', async () => {
    const bad = { ...fixture(), totals: { users: 'many' } };
    const fetchImpl = jest.fn(async () => json(200, bad));
    await expect(fetchAdminStats(30, { baseUrl: '', fetchImpl, getToken })).rejects.toMatchObject({
      code: 'invalid_response',
    });
  });

  it.each([
    [401, 'auth_required'],
    [403, 'forbidden'],
    [503, 'not_configured'],
    [500, 'http'],
  ])('maps %i to %s', async (status, code) => {
    const fetchImpl = jest.fn(async () => json(status, { error: 'nope', code }));
    await expect(fetchAdminStats(30, { baseUrl: '', fetchImpl, getToken })).rejects.toMatchObject({
      code,
      status,
    });
  });

  it('is auth_required without a token and never calls the API', async () => {
    const fetchImpl = jest.fn();
    await expect(
      fetchAdminStats(30, { baseUrl: '', fetchImpl, getToken: async () => null }),
    ).rejects.toBeInstanceOf(AdminApiError);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('turns a network failure into a network error', async () => {
    const fetchImpl = jest.fn(async () => {
      throw new TypeError('Failed to fetch');
    });
    await expect(fetchAdminStats(30, { baseUrl: '', fetchImpl, getToken })).rejects.toMatchObject({
      code: 'network',
    });
  });

  it('PATCHes a user and validates the request and the response', async () => {
    const user = fixture().users[1];
    const fetchImpl = jest.fn(async () => json(200, { ...user, aiEnabled: false }));
    const saved = await patchAdminUser(user.id, { aiEnabled: false }, { baseUrl: '', fetchImpl, getToken });
    expect(saved.aiEnabled).toBe(false);
    expect(fetchImpl).toHaveBeenCalledWith(
      `/api/admin/users/${user.id}`,
      expect.objectContaining({ method: 'PATCH', body: JSON.stringify({ aiEnabled: false }) }),
    );

    await expect(patchAdminUser(user.id, {}, { baseUrl: '', fetchImpl, getToken })).rejects.toMatchObject({
      code: 'invalid_request',
    });
    const badFetch = jest.fn(async () => json(200, { id: user.id }));
    await expect(
      patchAdminUser(user.id, { isAdmin: true }, { baseUrl: '', fetchImpl: badFetch, getToken }),
    ).rejects.toMatchObject({ code: 'invalid_response' });
  });
});
