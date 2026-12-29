import type {
  AnswerRequest,
  AnswerResponse,
  AuthorDomainResponse,
  AuthorQuestionResponse,
  AuthorSetResponse,
  CreateDomainRequest,
  CreateQuestionRequest,
  CreateSetRequest,
  DailyResponse,
  DomainsResponse,
  InitResponse,
  ModActionResponse,
  ModQueueResponse,
  QuestionsResponse,
  SetsResponse,
} from '../../shared/schema';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const toApiError = (body: unknown, status: number): Error => {
  if (status === 401) {
    return new Error('Log in to Reddit to play quizzes and earn points.');
  }
  if (isRecord(body) && typeof body.message === 'string') {
    return new Error(body.message);
  }
  return new Error(`HTTP ${status}`);
};

const getJson = async <T>(path: string): Promise<T> => {
  const res = await fetch(path);
  if (!res.ok) {
    const body: unknown = await res.json().catch(() => null);
    throw toApiError(body, res.status);
  }
  const data: T = await res.json();
  return data;
};

const postJson = async <T>(path: string, payload: unknown): Promise<T> => {
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const body: unknown = await res.json().catch(() => null);
    throw toApiError(body, res.status);
  }
  const data: T = await res.json();
  return data;
};

export const fetchInit = async (): Promise<InitResponse> => {
  const data = await getJson<InitResponse>('/api/init');
  if (data.type !== 'init') throw new Error('Unexpected init response');
  return data;
};

export const fetchSets = async (domainId: number): Promise<SetsResponse> => {
  const data = await getJson<SetsResponse>(`/api/sets?domainId=${domainId}`);
  if (data.type !== 'sets') throw new Error('Unexpected sets response');
  return data;
};

export const fetchDomains = async (parentId: number): Promise<DomainsResponse> => {
  const data = await getJson<DomainsResponse>(`/api/domains?parentId=${parentId}`);
  if (data.type !== 'domains') throw new Error('Unexpected domains response');
  return data;
};

export const fetchQuestions = async (setId: number): Promise<QuestionsResponse> => {
  const data = await getJson<QuestionsResponse>(`/api/questions?setId=${setId}`);
  if (data.type !== 'questions') throw new Error('Unexpected questions response');
  return data;
};

export const fetchDaily = async (): Promise<DailyResponse> => {
  const data = await getJson<DailyResponse>('/api/daily');
  if (data.type !== 'daily') throw new Error('Unexpected daily response');
  return data;
};

export const postAnswer = async (body: AnswerRequest): Promise<AnswerResponse> => {
  const data = await postJson<AnswerResponse>('/api/answer', body);
  if (data.type !== 'answer') throw new Error('Unexpected answer response');
  return data;
};

export const fetchAuthoringDomains = async (): Promise<DomainsResponse> => {
  const data = await getJson<DomainsResponse>('/api/authoring/domains');
  if (data.type !== 'domains') throw new Error('Unexpected domains response');
  return data;
};

export const postCreateDomain = async (
  body: CreateDomainRequest
): Promise<AuthorDomainResponse> => {
  const data = await postJson<AuthorDomainResponse>('/api/authoring/domain', body);
  if (data.type !== 'author-domain') throw new Error('Unexpected author-domain response');
  return data;
};

export const postCreateSet = async (body: CreateSetRequest): Promise<AuthorSetResponse> => {
  const data = await postJson<AuthorSetResponse>('/api/authoring/set', body);
  if (data.type !== 'author-set') throw new Error('Unexpected author-set response');
  return data;
};

export const postCreateQuestion = async (
  body: CreateQuestionRequest
): Promise<AuthorQuestionResponse> => {
  const data = await postJson<AuthorQuestionResponse>('/api/authoring/question', body);
  if (data.type !== 'author-question') throw new Error('Unexpected author-question response');
  return data;
};

export const fetchModQueue = async (): Promise<ModQueueResponse> => {
  const data = await getJson<ModQueueResponse>('/api/mod/queue');
  if (data.type !== 'mod-queue') throw new Error('Unexpected mod-queue response');
  return data;
};

export const postModRemove = async (id: string): Promise<ModActionResponse> => {
  const data = await postJson<ModActionResponse>('/api/mod/remove', { id });
  if (data.type !== 'mod-action') throw new Error('Unexpected mod-action response');
  return data;
};

export const postModRestore = async (id: string): Promise<ModActionResponse> => {
  const data = await postJson<ModActionResponse>('/api/mod/restore', { id });
  if (data.type !== 'mod-action') throw new Error('Unexpected mod-action response');
  return data;
};
