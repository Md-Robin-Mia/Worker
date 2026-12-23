import type { UserRole } from '@newswork/shared';

export type TeamRoleFilter = 'all' | 'WORKER' | 'MANAGER' | 'SUPER_ADMIN';
export type TeamStatusFilter = 'all' | 'active' | 'inactive';
export type TeamSortKey = 'newest' | 'name' | 'role' | 'department';

export interface TeamDepartmentRef {
  id?: string;
  _id?: string;
  name?: string;
}

export interface TeamMemberRecord {
  id: string;
  name: string;
  email: string;
  role: UserRole | string;
  department?: TeamDepartmentRef | null;
  phone?: string | null;
  avatarUrl?: string | null;
  active: boolean;
  offDays?: string[];
  createdAt?: string | null;
}

export interface TeamDirectorySummary {
  totalUsers: number;
  activeUsers: number;
  inactiveUsers: number;
  workerCount: number;
  managerCount: number;
  adminCount: number;
  departmentCount: number;
}

export interface TeamDirectoryFilterOptions {
  searchQuery?: string;
  roleFilter?: TeamRoleFilter;
  departmentFilter?: string;
  statusFilter?: TeamStatusFilter;
  sortKey?: TeamSortKey;
}

const ROLE_ORDER: Record<string, number> = {
  SUPER_ADMIN: 0,
  MANAGER: 1,
  WORKER: 2,
};

export function getMemberDepartmentName(member: TeamMemberRecord): string {
  return member.department?.name?.trim() || 'General Desk';
}

export function getMemberDepartmentId(member: TeamMemberRecord): string {
  return member.department?.id || member.department?._id || '';
}

export function formatTeamRoleLabel(role: string): string {
  if (role === 'SUPER_ADMIN') return 'Super Admin';
  if (role === 'MANAGER') return 'Manager';
  return 'Worker';
}

export function isSuperAdminMember(member: Pick<TeamMemberRecord, 'role'>): boolean {
  return member.role === 'SUPER_ADMIN';
}

export function isMemberEffectivelyActive(member: Pick<TeamMemberRecord, 'role' | 'active'>): boolean {
  return isSuperAdminMember(member) ? true : Boolean(member.active);
}

export function formatDhakaJoinDate(isoDate?: string | null): string {
  if (!isoDate) return '—';
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return '—';
  return parsed.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'Asia/Dhaka',
  });
}

export function getMemberInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'W';
  return parts
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

export function computeTeamDirectorySummary(members: TeamMemberRecord[]): TeamDirectorySummary {
  let activeUsers = 0;
  let inactiveUsers = 0;
  let workerCount = 0;
  let managerCount = 0;
  let adminCount = 0;
  const departments = new Set<string>();

  for (const member of members) {
    if (isMemberEffectivelyActive(member)) {
      activeUsers += 1;
    } else {
      inactiveUsers += 1;
    }

    if (member.role === 'WORKER') {
      workerCount += 1;
    } else if (member.role === 'MANAGER') {
      managerCount += 1;
    } else if (member.role === 'SUPER_ADMIN') {
      adminCount += 1;
    }

    if (member.department?.name?.trim()) {
      departments.add(member.department.name.trim());
    }
  }

  return {
    totalUsers: members.length,
    activeUsers,
    inactiveUsers,
    workerCount,
    managerCount,
    adminCount,
    departmentCount: departments.size,
  };
}

export function filterAndSortTeamMembers(
  members: TeamMemberRecord[],
  options: TeamDirectoryFilterOptions = {},
): TeamMemberRecord[] {
  const query = options.searchQuery?.trim().toLowerCase() ?? '';
  const roleFilter = options.roleFilter ?? 'all';
  const departmentFilter = options.departmentFilter ?? 'all';
  const statusFilter = options.statusFilter ?? 'all';
  const sortKey = options.sortKey ?? 'newest';

  const filtered = members.filter((member) => {
    if (roleFilter !== 'all' && member.role !== roleFilter) {
      return false;
    }

    const isActive = isMemberEffectivelyActive(member);
    if (statusFilter === 'active' && !isActive) {
      return false;
    }
    if (statusFilter === 'inactive' && isActive) {
      return false;
    }

    const deptName = getMemberDepartmentName(member);
    if (departmentFilter !== 'all' && deptName !== departmentFilter) {
      return false;
    }

    if (query) {
      const haystack = [
        member.name,
        member.email,
        member.phone ?? '',
        deptName,
        formatTeamRoleLabel(member.role),
      ]
        .join(' ')
        .toLowerCase();

      if (!haystack.includes(query)) {
        return false;
      }
    }

    return true;
  });

  return filtered.sort((a, b) => {
    if (sortKey === 'name') {
      return a.name.localeCompare(b.name);
    }

    if (sortKey === 'role') {
      const roleDiff = (ROLE_ORDER[a.role] ?? 9) - (ROLE_ORDER[b.role] ?? 9);
      if (roleDiff !== 0) return roleDiff;
      return a.name.localeCompare(b.name);
    }

    if (sortKey === 'department') {
      const deptDiff = getMemberDepartmentName(a).localeCompare(getMemberDepartmentName(b));
      if (deptDiff !== 0) return deptDiff;
      return a.name.localeCompare(b.name);
    }

    // newest first
    const aTime = a.createdAt ? new Date(a.createdAt).getTime() : 0;
    const bTime = b.createdAt ? new Date(b.createdAt).getTime() : 0;
    if (bTime !== aTime) return bTime - aTime;
    return a.name.localeCompare(b.name);
  });
}
