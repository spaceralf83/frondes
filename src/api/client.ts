import type {
  Account,
  AuthSession,
  CreateStatusPayload,
  CreateStatusResult,
  EditStatusPayload,
  InstanceInfo,
  MediaAttachment,
  Notification,
  PageResult,
  Relationship,
  ScheduledStatus,
  SearchResults,
  Status,
  StatusContext,
  StatusSource,
  StatusTag,
  UpdateProfilePayload,
  WebPushSubscription,
  WebPushSubscriptionInput,
} from '../types/mastodon';

export interface FediverseClient {
  readonly instanceUrl: string;
  readonly isDemo: boolean;
  verifyCredentials(signal?: AbortSignal): Promise<Account>;
  updateCredentials(payload: UpdateProfilePayload): Promise<Account>;
  getInstanceInfo(signal?: AbortSignal): Promise<InstanceInfo>;
  getHomeTimeline(
    maxId?: string,
    limit?: number,
    sinceId?: string,
    signal?: AbortSignal,
  ): Promise<PageResult<Status>>;
  getTagTimeline(
    hashtag: string,
    maxId?: string,
    limit?: number,
    signal?: AbortSignal,
  ): Promise<PageResult<Status>>;
  getNotifications(
    maxId?: string,
    types?: string[],
    limit?: number,
    sinceId?: string,
    signal?: AbortSignal,
  ): Promise<PageResult<Notification>>;
  getPushSubscription(): Promise<WebPushSubscription | null>;
  subscribeToPush(subscription: WebPushSubscriptionInput): Promise<WebPushSubscription>;
  unsubscribeFromPush(): Promise<void>;
  search(
    query: string,
    type?: 'accounts' | 'statuses' | 'hashtags',
    resolve?: boolean,
    limit?: number,
    signal?: AbortSignal,
  ): Promise<SearchResults>;
  searchHashtags(query: string, limit?: number, signal?: AbortSignal): Promise<StatusTag[]>;
  searchAccounts(query: string, limit?: number, signal?: AbortSignal): Promise<Account[]>;
  getAccount(id: string): Promise<Account>;
  getAccountStatuses(id: string, maxId?: string, limit?: number): Promise<PageResult<Status>>;
  getAccountFollowing(id: string, maxId?: string, limit?: number): Promise<PageResult<Account>>;
  getAccountFollowers(id: string, maxId?: string, limit?: number): Promise<PageResult<Account>>;
  getRelationships(ids: string[], signal?: AbortSignal): Promise<Relationship[]>;
  followAccount(id: string): Promise<Relationship>;
  unfollowAccount(id: string): Promise<Relationship>;
  blockAccount(id: string): Promise<Relationship>;
  unblockAccount(id: string): Promise<Relationship>;
  setAccountNotify(id: string, notify: boolean): Promise<Relationship>;
  uploadMedia(file: File, description?: string): Promise<MediaAttachment>;
  createStatus(payload: CreateStatusPayload): Promise<CreateStatusResult>;
  getStatusSource(id: string): Promise<StatusSource>;
  editStatus(id: string, payload: EditStatusPayload): Promise<Status>;
  getScheduledStatuses(
    maxId?: string,
    limit?: number,
    signal?: AbortSignal,
  ): Promise<PageResult<ScheduledStatus>>;
  updateScheduledStatus(id: string, scheduledAt: string): Promise<ScheduledStatus>;
  cancelScheduledStatus(id: string): Promise<void>;
  favouriteStatus(id: string): Promise<Status>;
  unfavouriteStatus(id: string): Promise<Status>;
  reblogStatus(id: string): Promise<Status>;
  unreblogStatus(id: string): Promise<Status>;
  bookmarkStatus(id: string): Promise<Status>;
  unbookmarkStatus(id: string): Promise<Status>;
  getBookmarks(maxId?: string, limit?: number, signal?: AbortSignal): Promise<PageResult<Status>>;
  getStatus(id: string): Promise<Status>;
  getStatusContext(id: string): Promise<StatusContext>;
  deleteStatus(id: string): Promise<void>;
}

export class MastodonApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'MastodonApiError';
    this.status = status;
  }
}

function parseNextMaxId(linkHeader: string | null, items: { id: string }[], limit: number): string | null {
  if (linkHeader) {
    const nextMatch = linkHeader.match(/<[^>]*[?&]max_id=([^&>]+)[^>]*>;\s*rel="next"/i);
    if (nextMatch?.[1]) {
      return decodeURIComponent(nextMatch[1]);
    }
  }
  // Fallback when CORS doesn't expose Link header (common on self-hosted GoToSocial)
  if (items.length >= limit) {
    return items[items.length - 1].id;
  }
  return null;
}

export class MastodonClient implements FediverseClient {
  readonly instanceUrl: string;
  readonly isDemo = false;
  private readonly accessToken: string;

  constructor(session: Pick<AuthSession, 'instanceUrl' | 'accessToken'>) {
    this.instanceUrl = session.instanceUrl.replace(/\/+$/, '');
    this.accessToken = session.accessToken;
  }

  private async request<T>(
    path: string,
    init?: RequestInit,
  ): Promise<{ data: T; response: Response }> {
    const headers = new Headers(init?.headers);
    headers.set('Authorization', `Bearer ${this.accessToken}`);
    headers.set('Accept', 'application/json');
    if (init?.body && !(init.body instanceof FormData) && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }

    const response = await fetch(`${this.instanceUrl}${path}`, {
      ...init,
      headers,
    });

    if (!response.ok) {
      let detail = '';
      try {
        const errJson = (await response.json()) as { error?: string; error_description?: string };
        detail = errJson.error_description || errJson.error || '';
      } catch {
        detail = await response.text().catch(() => '');
      }
      throw new MastodonApiError(detail || `API-Fehler (${response.status})`, response.status);
    }

    if (response.status === 204) {
      return { data: undefined as T, response };
    }

    const text = await response.text();
    const data = (text ? JSON.parse(text) : undefined) as T;
    return { data, response };
  }

  async verifyCredentials(signal?: AbortSignal): Promise<Account> {
    const { data } = await this.request<Account>('/api/v1/accounts/verify_credentials', {
      signal,
    });
    return data;
  }

  async updateCredentials(payload: UpdateProfilePayload): Promise<Account> {
    const formData = new FormData();
    if (payload.display_name !== undefined) {
      formData.append('display_name', payload.display_name);
    }
    if (payload.note !== undefined) {
      formData.append('note', payload.note);
    }
    if (payload.locked !== undefined) {
      formData.append('locked', String(payload.locked));
    }
    if (payload.avatar instanceof File) {
      formData.append('avatar', payload.avatar);
    }
    if (payload.header instanceof File) {
      formData.append('header', payload.header);
    }
    const { data } = await this.request<Account>('/api/v1/accounts/update_credentials', {
      method: 'PATCH',
      body: formData,
    });
    return data;
  }

  async getInstanceInfo(signal?: AbortSignal): Promise<InstanceInfo> {
    const domain = new URL(this.instanceUrl).host;
    try {
      const { data } = await this.request<{
        domain?: string;
        title?: string;
        description?: string;
        version?: string;
        configuration?: {
          statuses?: { max_characters?: number };
          vapid?: { public_key?: string };
        };
      }>('/api/v2/instance', { signal });
      return {
        domain: data.domain || domain,
        title: data.title || domain,
        description: data.description,
        version: data.version,
        maxCharacters: data.configuration?.statuses?.max_characters || 500,
        vapidPublicKey: data.configuration?.vapid?.public_key,
      };
    } catch (error) {
      if (signal?.aborted) throw error;
      // Fallback for GoToSocial / older Mastodon versions exposing v1
      try {
        const { data } = await this.request<{
          uri?: string;
          title?: string;
          short_description?: string;
          version?: string;
          max_toot_chars?: number;
          configuration?: {
            statuses?: { max_characters?: number };
            vapid?: { public_key?: string };
          };
        }>('/api/v1/instance', { signal });
        return {
          domain: data.uri || domain,
          title: data.title || domain,
          description: data.short_description,
          version: data.version,
          maxCharacters:
            data.configuration?.statuses?.max_characters || data.max_toot_chars || 500,
          vapidPublicKey: data.configuration?.vapid?.public_key,
        };
      } catch (error) {
        if (signal?.aborted) throw error;
        return { domain, title: domain, maxCharacters: 500 };
      }
    }
  }

  async getHomeTimeline(
    maxId?: string,
    limit = 20,
    sinceId?: string,
    signal?: AbortSignal,
  ): Promise<PageResult<Status>> {
    const params = new URLSearchParams({ limit: String(limit) });
    if (maxId) params.set('max_id', maxId);
    if (sinceId) params.set('since_id', sinceId);
    const { data, response } = await this.request<Status[]>(
      `/api/v1/timelines/home?${params.toString()}`,
      { signal },
    );
    return {
      items: data,
      nextMaxId: parseNextMaxId(response.headers.get('Link'), data, limit),
    };
  }

  async getTagTimeline(
    hashtag: string,
    maxId?: string,
    limit = 20,
    signal?: AbortSignal,
  ): Promise<PageResult<Status>> {
    const cleaned = hashtag.trim().replace(/^#+/, '');
    if (!cleaned) return { items: [], nextMaxId: null };
    const params = new URLSearchParams({ limit: String(limit) });
    if (maxId) params.set('max_id', maxId);
    const { data, response } = await this.request<Status[]>(
      `/api/v1/timelines/tag/${encodeURIComponent(cleaned)}?${params.toString()}`,
      { signal },
    );
    return {
      items: data,
      nextMaxId: parseNextMaxId(response.headers.get('Link'), data, limit),
    };
  }

  async getNotifications(
    maxId?: string,
    types?: string[],
    limit = 25,
    sinceId?: string,
    signal?: AbortSignal,
  ): Promise<PageResult<Notification>> {
    const params = new URLSearchParams({ limit: String(limit) });
    if (maxId) params.set('max_id', maxId);
    if (sinceId) params.set('since_id', sinceId);
    if (types && types.length > 0) {
      for (const t of types) {
        params.append('types[]', t);
      }
    }
    const { data, response } = await this.request<Notification[]>(
      `/api/v1/notifications?${params.toString()}`,
      { signal },
    );
    return {
      items: data,
      nextMaxId: parseNextMaxId(response.headers.get('Link'), data, limit),
    };
  }

  async getPushSubscription(): Promise<WebPushSubscription | null> {
    try {
      const { data } = await this.request<WebPushSubscription>('/api/v1/push/subscription');
      return data;
    } catch (error) {
      if (error instanceof MastodonApiError && error.status === 404) return null;
      throw error;
    }
  }

  async subscribeToPush(
    subscription: WebPushSubscriptionInput,
  ): Promise<WebPushSubscription> {
    const body = new URLSearchParams();
    body.set('subscription[endpoint]', subscription.endpoint);
    body.set('subscription[keys][p256dh]', subscription.keys.p256dh);
    body.set('subscription[keys][auth]', subscription.keys.auth);
    for (const alert of [
      'mention',
      'status',
      'reblog',
      'follow',
      'follow_request',
      'favourite',
      'poll',
      'update',
    ]) {
      body.set(`data[alerts][${alert}]`, 'true');
    }
    body.set('data[policy]', 'all');
    const { data } = await this.request<WebPushSubscription>('/api/v1/push/subscription', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });
    return data;
  }

  async unsubscribeFromPush(): Promise<void> {
    await this.request<Record<string, never>>('/api/v1/push/subscription', {
      method: 'DELETE',
    });
  }

  async search(
    query: string,
    type?: 'accounts' | 'statuses' | 'hashtags',
    resolve = true,
    limit = 20,
    signal?: AbortSignal,
  ): Promise<SearchResults> {
    const params = new URLSearchParams({
      q: query,
      resolve: String(resolve),
      limit: String(limit),
    });
    if (type) params.set('type', type);
    const { data } = await this.request<SearchResults>(`/api/v2/search?${params.toString()}`, {
      signal,
    });
    return {
      accounts: data.accounts || [],
      statuses: data.statuses || [],
      hashtags: data.hashtags || [],
    };
  }

  async searchHashtags(
    query: string,
    limit = 10,
    signal?: AbortSignal,
  ): Promise<StatusTag[]> {
    const cleaned = query.trim().replace(/^#/, '');
    if (!cleaned) return [];
    const results = await this.search(cleaned, 'hashtags', false, limit, signal);
    return results.hashtags;
  }

  async searchAccounts(
    query: string,
    limit = 10,
    signal?: AbortSignal,
  ): Promise<Account[]> {
    const cleaned = query.trim().replace(/^@/, '');
    if (!cleaned) return [];
    const results = await this.search(cleaned, 'accounts', false, limit, signal);
    return results.accounts;
  }

  async getAccount(id: string): Promise<Account> {
    const { data } = await this.request<Account>(`/api/v1/accounts/${encodeURIComponent(id)}`);
    return data;
  }

  async getAccountStatuses(
    id: string,
    maxId?: string,
    limit = 20,
  ): Promise<PageResult<Status>> {
    const params = new URLSearchParams({ limit: String(limit) });
    if (maxId) params.set('max_id', maxId);
    const { data, response } = await this.request<Status[]>(
      `/api/v1/accounts/${encodeURIComponent(id)}/statuses?${params.toString()}`,
    );
    return {
      items: data,
      nextMaxId: parseNextMaxId(response.headers.get('Link'), data, limit),
    };
  }

  async getAccountFollowing(
    id: string,
    maxId?: string,
    limit = 40,
  ): Promise<PageResult<Account>> {
    const params = new URLSearchParams({ limit: String(limit) });
    if (maxId) params.set('max_id', maxId);
    const { data, response } = await this.request<Account[]>(
      `/api/v1/accounts/${encodeURIComponent(id)}/following?${params.toString()}`,
    );
    return {
      items: data,
      nextMaxId: parseNextMaxId(response.headers.get('Link'), data, limit),
    };
  }

  async getAccountFollowers(
    id: string,
    maxId?: string,
    limit = 40,
  ): Promise<PageResult<Account>> {
    const params = new URLSearchParams({ limit: String(limit) });
    if (maxId) params.set('max_id', maxId);
    const { data, response } = await this.request<Account[]>(
      `/api/v1/accounts/${encodeURIComponent(id)}/followers?${params.toString()}`,
    );
    return {
      items: data,
      nextMaxId: parseNextMaxId(response.headers.get('Link'), data, limit),
    };
  }

  async getRelationships(ids: string[], signal?: AbortSignal): Promise<Relationship[]> {
    if (ids.length === 0) return [];
    const params = new URLSearchParams();
    for (const id of ids) {
      params.append('id[]', id);
    }
    const { data } = await this.request<Relationship[]>(
      `/api/v1/accounts/relationships?${params.toString()}`,
      { signal },
    );
    return data;
  }

  async followAccount(id: string): Promise<Relationship> {
    const { data } = await this.request<Relationship>(
      `/api/v1/accounts/${encodeURIComponent(id)}/follow`,
      { method: 'POST', body: JSON.stringify({}) },
    );
    return data;
  }

  async unfollowAccount(id: string): Promise<Relationship> {
    const { data } = await this.request<Relationship>(
      `/api/v1/accounts/${encodeURIComponent(id)}/unfollow`,
      { method: 'POST', body: JSON.stringify({}) },
    );
    return data;
  }

  async blockAccount(id: string): Promise<Relationship> {
    const { data } = await this.request<Relationship>(
      `/api/v1/accounts/${encodeURIComponent(id)}/block`,
      { method: 'POST', body: JSON.stringify({}) },
    );
    return data;
  }

  async unblockAccount(id: string): Promise<Relationship> {
    const { data } = await this.request<Relationship>(
      `/api/v1/accounts/${encodeURIComponent(id)}/unblock`,
      { method: 'POST', body: JSON.stringify({}) },
    );
    return data;
  }

  async setAccountNotify(id: string, notify: boolean): Promise<Relationship> {
    const { data } = await this.request<Relationship>(
      `/api/v1/accounts/${encodeURIComponent(id)}/follow`,
      { method: 'POST', body: JSON.stringify({ notify }) },
    );
    return data;
  }

  async uploadMedia(file: File, description?: string): Promise<MediaAttachment> {
    const buildFormData = () => {
      const formData = new FormData();
      formData.append('file', file);
      const trimmedDesc = description?.trim();
      if (trimmedDesc) {
        formData.append('description', trimmedDesc);
      }
      return formData;
    };

    let media: MediaAttachment;
    let statusCode: number;

    try {
      const res = await this.request<MediaAttachment>('/api/v2/media', {
        method: 'POST',
        body: buildFormData(),
      });
      media = res.data;
      statusCode = res.response.status;
    } catch (err) {
      // Fallback for older Mastodon/Fediverse servers without /api/v2/media
      const message = err instanceof Error ? err.message : '';
      if (message.includes('404')) {
        const res = await this.request<MediaAttachment>('/api/v1/media', {
          method: 'POST',
          body: buildFormData(),
        });
        return res.data;
      }
      throw err;
    }

    // Mastodon returns 202 while processing larger images/videos asynchronously.
    // Poll /api/v1/media/:id until processing completes (HTTP 200).
    if (statusCode === 202 && media.id) {
      const maxAttempts = 30;
      for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
        await new Promise((resolve) => window.setTimeout(resolve, 1000));
        const poll = await this.request<MediaAttachment>(
          `/api/v1/media/${encodeURIComponent(media.id)}`,
        );
        if (poll.response.status === 200 && poll.data?.url) {
          return poll.data;
        }
      }
      throw new Error('Medienverarbeitung dauert zu lange. Bitte versuche es erneut.');
    }

    return media;
  }

  async createStatus(payload: CreateStatusPayload): Promise<CreateStatusResult> {
    const { data } = await this.request<CreateStatusResult>('/api/v1/statuses', {
      method: 'POST',
      headers: payload.idempotencyKey
        ? { 'Idempotency-Key': payload.idempotencyKey }
        : undefined,
      body: JSON.stringify({
        status: payload.status,
        in_reply_to_id: payload.in_reply_to_id || undefined,
        visibility: payload.visibility || 'public',
        spoiler_text: payload.spoiler_text || undefined,
        sensitive: payload.sensitive || undefined,
        media_ids: payload.media_ids && payload.media_ids.length > 0 ? payload.media_ids : undefined,
        scheduled_at: payload.scheduled_at || undefined,
        language: payload.language || undefined,
      }),
    });
    return data;
  }

  async getStatusSource(id: string): Promise<StatusSource> {
    const { data } = await this.request<StatusSource>(
      `/api/v1/statuses/${encodeURIComponent(id)}/source`,
    );
    return data;
  }

  async editStatus(id: string, payload: EditStatusPayload): Promise<Status> {
    const { data } = await this.request<Status>(
      `/api/v1/statuses/${encodeURIComponent(id)}`,
      {
        method: 'PUT',
        body: JSON.stringify({
          status: payload.status,
          spoiler_text: payload.spoiler_text ?? '',
          sensitive: Boolean(payload.sensitive),
          media_ids: payload.media_ids ?? [],
          media_attributes:
            payload.media_attributes && payload.media_attributes.length > 0
              ? payload.media_attributes
              : undefined,
          language: payload.language || undefined,
        }),
      },
    );
    return data;
  }

  async getScheduledStatuses(
    maxId?: string,
    limit = 20,
    signal?: AbortSignal,
  ): Promise<PageResult<ScheduledStatus>> {
    const params = new URLSearchParams({ limit: String(limit) });
    if (maxId) params.set('max_id', maxId);
    const { data, response } = await this.request<ScheduledStatus[]>(
      `/api/v1/scheduled_statuses?${params.toString()}`,
      { signal },
    );
    return {
      items: data,
      nextMaxId: parseNextMaxId(response.headers.get('Link'), data, limit),
    };
  }

  async updateScheduledStatus(id: string, scheduledAt: string): Promise<ScheduledStatus> {
    const { data } = await this.request<ScheduledStatus>(
      `/api/v1/scheduled_statuses/${encodeURIComponent(id)}`,
      {
        method: 'PUT',
        body: JSON.stringify({ scheduled_at: scheduledAt }),
      },
    );
    return data;
  }

  async cancelScheduledStatus(id: string): Promise<void> {
    await this.request<Record<string, never>>(
      `/api/v1/scheduled_statuses/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
    );
  }

  async favouriteStatus(id: string): Promise<Status> {
    const { data } = await this.request<Status>(
      `/api/v1/statuses/${encodeURIComponent(id)}/favourite`,
      { method: 'POST' },
    );
    return data;
  }

  async unfavouriteStatus(id: string): Promise<Status> {
    const { data } = await this.request<Status>(
      `/api/v1/statuses/${encodeURIComponent(id)}/unfavourite`,
      { method: 'POST' },
    );
    return data;
  }

  async reblogStatus(id: string): Promise<Status> {
    const { data } = await this.request<Status>(
      `/api/v1/statuses/${encodeURIComponent(id)}/reblog`,
      { method: 'POST' },
    );
    return data;
  }

  async unreblogStatus(id: string): Promise<Status> {
    const { data } = await this.request<Status>(
      `/api/v1/statuses/${encodeURIComponent(id)}/unreblog`,
      { method: 'POST' },
    );
    return data;
  }

  async bookmarkStatus(id: string): Promise<Status> {
    const { data } = await this.request<Status>(
      `/api/v1/statuses/${encodeURIComponent(id)}/bookmark`,
      { method: 'POST' },
    );
    return data;
  }

  async unbookmarkStatus(id: string): Promise<Status> {
    const { data } = await this.request<Status>(
      `/api/v1/statuses/${encodeURIComponent(id)}/unbookmark`,
      { method: 'POST' },
    );
    return data;
  }

  async getBookmarks(
    maxId?: string,
    limit = 20,
    signal?: AbortSignal,
  ): Promise<PageResult<Status>> {
    const params = new URLSearchParams({ limit: String(limit) });
    if (maxId) params.set('max_id', maxId);
    const { data, response } = await this.request<Status[]>(
      `/api/v1/bookmarks?${params.toString()}`,
      { signal },
    );
    return {
      items: data,
      nextMaxId: parseNextMaxId(response.headers.get('Link'), data, limit),
    };
  }

  async getStatus(id: string): Promise<Status> {
    const { data } = await this.request<Status>(`/api/v1/statuses/${encodeURIComponent(id)}`);
    return data;
  }

  async getStatusContext(id: string): Promise<StatusContext> {
    const { data } = await this.request<StatusContext>(
      `/api/v1/statuses/${encodeURIComponent(id)}/context`,
    );
    return data;
  }

  async deleteStatus(id: string): Promise<void> {
    await this.request<void>(`/api/v1/statuses/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  }
}
