import { create } from "zustand";

import { AUTH_STORAGE_KEY, GROUPS_STORAGE_KEY } from "@/constants/config";
import { login as loginUser, register as registerUser } from "@/features/auth/api";
import type { AuthResponse, AuthUser } from "@/features/auth/types";
import { getGroups } from "@/features/groups/api";
import type { Group } from "@/features/groups/types";
import {
    getStoredValue,
    removeStoredValue,
    setStoredValue,
} from "@/lib/session-storage";

export interface AppSession {
  token: string;
  user: AuthUser;
}

interface AppStore {
  loading: boolean;
  session: AppSession | null;
  groups: Group[];
  groupsPage: number;
  groupsTotalPages: number;
  groupsLoading: boolean;
  groupsError: string | null;
  hydrate: () => Promise<void>;
  loadGroups: (page?: number) => Promise<Group[]>;
  login: (email: string, password: string) => Promise<void>;
  register: (values: {
    name: string;
    email: string;
    password: string;
    phone?: string;
  }) => Promise<void>;
  logout: () => Promise<void>;
  rememberGroup: (group: Group) => Promise<void>;
}

let hydration: Promise<void> | null = null;
let groupListRequestId = 0;

function toSession(response: AuthResponse): AppSession {
  return {
    token: response.token,
    user: {
      userId: response.userId,
      email: response.email,
      name: response.name,
      phone: response.phone,
    },
  };
}

function parseSession(value: string | null): AppSession | null {
  if (!value) return null;
  try {
    const candidate = JSON.parse(value) as Partial<AppSession>;
    if (
      typeof candidate.token === "string" &&
      typeof candidate.user?.userId === "number" &&
      typeof candidate.user.email === "string" &&
      typeof candidate.user.name === "string" &&
      (candidate.user.phone === undefined || typeof candidate.user.phone === "string")
    ) {
      return candidate as AppSession;
    }
  } catch {
    return null;
  }
  return null;
}

function parseGroups(value: string | null): Group[] {
  if (!value) return [];
  try {
    const candidate: unknown = JSON.parse(value);
    if (!Array.isArray(candidate)) return [];
    return candidate.filter(
      (group): group is Group =>
        typeof group?.groupId === "number" && typeof group?.name === "string",
    );
  } catch {
    return [];
  }
}

export const useAppStore = create<AppStore>((set, get) => ({
  loading: true,
  session: null,
  groups: [],
  groupsPage: 0,
  groupsTotalPages: 0,
  groupsLoading: false,
  groupsError: null,

  loadGroups: async (page = get().groupsPage) => {
    const session = get().session;
    if (!session) return [];

    const requestId = ++groupListRequestId;
    set({ groupsLoading: true, groupsError: null });
    try {
      const { data: groups, meta } = await getGroups(session.token, { page });
      if (get().session?.token !== session.token || requestId !== groupListRequestId) {
        return get().groups;
      }
      set({ groups, groupsPage: meta.page, groupsTotalPages: meta.totalPages });
      await setStoredValue(GROUPS_STORAGE_KEY, JSON.stringify(groups));
      return groups;
    } catch (cause) {
      if (requestId === groupListRequestId) {
        const message =
          cause instanceof Error ? cause.message : "Could not load your groups.";
        set({ groupsError: message });
      }
      throw cause;
    } finally {
      if (get().session?.token === session.token && requestId === groupListRequestId) {
        set({ groupsLoading: false });
      }
    }
  },

  hydrate: () => {
    if (hydration) return hydration;
    hydration = (async () => {
      try {
        const [storedSession, storedGroups] = await Promise.all([
          getStoredValue(AUTH_STORAGE_KEY),
          getStoredValue(GROUPS_STORAGE_KEY),
        ]);
        const session = parseSession(storedSession);
        set({
          session,
          groups: parseGroups(storedGroups),
          groupsPage: 0,
          groupsTotalPages: 0,
        });
        if (session)
          await get()
            .loadGroups()
            .catch(() => []);
      } catch {
        set({ session: null, groups: [] });
      } finally {
        set({ loading: false });
      }
    })();
    return hydration;
  },

  login: async (email, password) => {
    const response = await loginUser({ email, password });
    const session = toSession(response);
    await setStoredValue(AUTH_STORAGE_KEY, JSON.stringify(session));
    set({
      session,
      groups: [],
      groupsPage: 0,
      groupsTotalPages: 0,
      groupsError: null,
    });
    void get()
      .loadGroups()
      .catch(() => []);
  },

  register: async (values) => {
    const response = await registerUser(values);
    const session = toSession(response);
    await setStoredValue(AUTH_STORAGE_KEY, JSON.stringify(session));
    set({
      session,
      groups: [],
      groupsPage: 0,
      groupsTotalPages: 0,
      groupsError: null,
    });
    void get()
      .loadGroups()
      .catch(() => []);
  },

  logout: async () => {
    await Promise.allSettled([
      removeStoredValue(AUTH_STORAGE_KEY),
      removeStoredValue(GROUPS_STORAGE_KEY),
    ]);
    set({
      session: null,
      groups: [],
      groupsPage: 0,
      groupsTotalPages: 0,
      groupsLoading: false,
      groupsError: null,
    });
  },

  rememberGroup: async (group) => {
    const groups = [
      group,
      ...get().groups.filter((item) => item.groupId !== group.groupId),
    ];
    set({ groups });
    await setStoredValue(GROUPS_STORAGE_KEY, JSON.stringify(groups));
  },
}));
