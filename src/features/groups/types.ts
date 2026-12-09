import {
  GROUP_LIST_SUPPORTED_FILTERS,
  GROUP_LIST_SUPPORTED_SORT_DIRECTIONS,
  GROUP_LIST_SUPPORTED_SORT_FIELDS,
} from './constants';

export interface GroupMember {
  userId: number;
  name: string;
  email?: string | null;
  phone?: string | null;
  profilePicture?: string | null;
}

export interface Group {
  groupId: number;
  name: string;
  description?: string | null;
  groupImage?: string | null;
  createdBy?: GroupMember | null;
  createdAt?: string | null;
  updatedAt?: string | null;
  members?: GroupMember[];
}

export type GroupSortField = (typeof GROUP_LIST_SUPPORTED_SORT_FIELDS)[number];
export type SortDirection = (typeof GROUP_LIST_SUPPORTED_SORT_DIRECTIONS)[number];
export type GroupFilterField = (typeof GROUP_LIST_SUPPORTED_FILTERS)[number];

export interface GroupListOptions {
  page?: number;
  size?: number;
  sortBy?: GroupSortField;
  sortDirection?: SortDirection;
  name?: string;
}

export interface ListResponse<T> {
  sort: {
    supported: GroupSortField[];
    field: GroupSortField;
    direction: SortDirection;
  };
  filters: {
    supported: GroupFilterField[];
    applied: Partial<Record<GroupFilterField, string>>;
  };
  statusCode: number;
  data: T[];
  meta: {
    totalElements: number;
    page: number;
    size: number;
    totalPages: number;
  };
}

export interface CreateGroupRequest {
  name: string;
  description?: string;
  groupImage?: string;
}

export interface AddMemberResponse {
  message: string;
  statusCode: number;
  success: boolean;
}