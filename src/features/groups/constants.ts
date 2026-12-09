export const GROUP_LIST_ENDPOINT = '/api/groups/user/groups';

export const GROUP_LIST_QUERY_PARAMS = {
  page: 'page',
  size: 'size',
  sortBy: 'sortBy',
  sortDirection: 'sortDirection',
  name: 'name',
} as const;

export const GROUP_LIST_DEFAULTS = {
  page: 0,
  size: 15,
  sortBy: 'createdAt',
  sortDirection: 'DESC',
} as const;

export const GROUP_LIST_PAGE_MIN = 0;

export const GROUP_LIST_SIZE_LIMITS = {
  min: 1,
  max: 100,
} as const;

export const GROUP_LIST_SUCCESS_STATUS_CODE = 200;
export const GROUP_LIST_SUPPORTED_SORT_FIELDS = ['name', 'createdAt', 'updatedAt'] as const;
export const GROUP_LIST_SUPPORTED_SORT_DIRECTIONS = ['ASC', 'DESC'] as const;
export const GROUP_LIST_SUPPORTED_FILTERS = [GROUP_LIST_QUERY_PARAMS.name] as const;
