import { createPublicApi } from '@hanui-cms/api';

export const usePublicApi = () => createPublicApi(useRuntimeConfig().public.apiBase);
