import { isRecord, request } from '@/lib/api-client';
import {
  GROUP_LIST_DEFAULTS,
  GROUP_LIST_ENDPOINT,
  GROUP_LIST_PAGE_MIN,
  GROUP_LIST_QUERY_PARAMS,
  GROUP_LIST_SIZE_LIMITS,
  GROUP_LIST_SUPPORTED_FILTERS,
  GROUP_LIST_SUPPORTED_SORT_DIRECTIONS,
  GROUP_LIST_SUPPORTED_SORT_FIELDS,
  GROUP_LIST_SUCCESS_STATUS_CODE,
} from './constants';
import type {
  AddMemberResponse,
  CreateGroupRequest,
  Group,
  GroupFilterField,
  GroupListOptions,
  GroupMember,
  GroupSortField,
  ListResponse,
  SortDirection,
} from './types';

function isGroupSortField(value: unknown): value is GroupSortField {
  return GROUP_LIST_SUPPORTED_SORT_FIELDS.some((field) => field === value);
}

function isSortDirection(value: unknown): value is SortDirection {
  return GROUP_LIST_SUPPORTED_SORT_DIRECTIONS.some((direction) => direction === value);
}

function isGroupFilterField(value: unknown): value is GroupFilterField {
  return GROUP_LIST_SUPPORTED_FILTERS.some((filter) => filter === value);
}

function isGroupMember(value: unknown): value is GroupMember {
  return isRecord(value)
    && typeof value.userId === 'number'
    && typeof value.name === 'string'
    && (value.email === undefined || value.email === null || typeof value.email === 'string')
    && (value.phone === undefined || value.phone === null || typeof value.phone === 'string')
    && (value.profilePicture === undefined || value.profilePicture === null || typeof value.profilePicture === 'string');
}

function isGroup(value: unknown): value is Group {
  return isRecord(value)
    && typeof value.groupId === 'number'
    && typeof value.name === 'string'
    && (value.description === undefined || value.description === null || typeof value.description === 'string')
    && (value.groupImage === undefined || value.groupImage === null || typeof value.groupImage === 'string')
    && (value.createdAt === undefined || value.createdAt === null || typeof value.createdAt === 'string')
    && (value.updatedAt === undefined || value.updatedAt === null || typeof value.updatedAt === 'string')
    && (value.members === undefined || (Array.isArray(value.members) && value.members.every(isGroupMember)))
    && (value.createdBy === undefined || value.createdBy === null || isGroupMember(value.createdBy));
}

function isGroupListResponse(value: unknown): value is ListResponse<Group> {
  if (!isRecord(value) || !Array.isArray(value.data) || !value.data.every(isGroup)) return false;
  if (!isRecord(value.sort) || !Array.isArray(value.sort.supported)) return false;
  if (!value.sort.supported.every(isGroupSortField)
    || !isGroupSortField(value.sort.field)
    || !isSortDirection(value.sort.direction)) return false;
  if (!isRecord(value.filters)
    || !Array.isArray(value.filters.supported)
    || !value.filters.supported.every(isGroupFilterField)
    || !isRecord(value.filters.applied)
    || (value.filters.applied[GROUP_LIST_QUERY_PARAMS.name] !== undefined
      && typeof value.filters.applied[GROUP_LIST_QUERY_PARAMS.name] !== 'string')) return false;
  if (!isRecord(value.meta)
    || !Number.isInteger(value.meta.totalElements)
    || !Number.isInteger(value.meta.page)
    || !Number.isInteger(value.meta.size)
    || !Number.isInteger(value.meta.totalPages)) return false;
  return value.statusCode === GROUP_LIST_SUCCESS_STATUS_CODE;
}

export async function createGroup(token: string, body: CreateGroupRequest): Promise<Group> {
  const group = await request<unknown>('/api/groups', { method: 'POST', token, body });
  if (!isRecord(group) || typeof group.groupId !== 'number') {
    throw new Error('Group creation returned successfully, but its response did not include a numeric groupId.');
  }
  return group as Group;
}

export async function getGroups(
  token: string,
  options: GroupListOptions = {},
): Promise<ListResponse<Group>> {
  const page = options.page ?? GROUP_LIST_DEFAULTS.page;
  const size = options.size ?? GROUP_LIST_DEFAULTS.size;
  const sortBy = options.sortBy ?? GROUP_LIST_DEFAULTS.sortBy;
  const sortDirection = options.sortDirection ?? GROUP_LIST_DEFAULTS.sortDirection;
  if (!Number.isInteger(page) || page < GROUP_LIST_PAGE_MIN) {
    throw new RangeError(`Group list page must be an integer greater than or equal to ${GROUP_LIST_PAGE_MIN}.`);
  }
  if (
    !Number.isInteger(size)
    || size < GROUP_LIST_SIZE_LIMITS.min
    || size > GROUP_LIST_SIZE_LIMITS.max
  ) {
    throw new RangeError(
      `Group list size must be an integer between ${GROUP_LIST_SIZE_LIMITS.min} and ${GROUP_LIST_SIZE_LIMITS.max}.`,
    );
  }

  const query = new URLSearchParams({
    [GROUP_LIST_QUERY_PARAMS.page]: String(page),
    [GROUP_LIST_QUERY_PARAMS.size]: String(size),
    [GROUP_LIST_QUERY_PARAMS.sortBy]: sortBy,
    [GROUP_LIST_QUERY_PARAMS.sortDirection]: sortDirection,
  });
  const name = options.name?.trim();
  if (name) query.set(GROUP_LIST_QUERY_PARAMS.name, name);

  const result = await request<unknown>(`${GROUP_LIST_ENDPOINT}?${query.toString()}`, {
    token,
    unwrapData: false,
  });
  if (!isGroupListResponse(result)) {
    throw new Error(`GET ${GROUP_LIST_ENDPOINT} did not return a valid group list response.`);
  }
  return result;
}

export async function addMember(token: string, groupId: number, userId: number): Promise<AddMemberResponse> {
  const result = await request<unknown>(`/api/groups/${groupId}/members/${userId}`, {
    method: 'POST',
    token,
  });
  if (!isRecord(result) || typeof result.success !== 'boolean') {
    throw new Error('The add-member endpoint did not return a valid success response.');
  }
  if (!result.success) {
    throw new Error(typeof result.message === 'string' ? result.message : 'Unable to add member.');
  }
  return result as AddMemberResponse;
}