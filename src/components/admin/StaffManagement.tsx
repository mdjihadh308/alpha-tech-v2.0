import React, { useState, useEffect, useCallback } from 'react';
import {
  UserPlus,
  Search,
  Shield,
  ShieldCheck,
  Edit2,
  Eye,
  Power,
  RefreshCw,
  Clock,
  History,
  Lock,
  UserCog,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { useLanguage } from '@/context/LanguageContext';
import { apiFetch } from '@/lib/apiClient';
import { getPrimaryRole, getRoleLabel, isSuperAdmin } from '@/lib/rbac';
import {
  Button,
  IconButton,
  Badge,
  FormInput,
  FormSelect,
  Modal,
  Pagination,
  EmptyState,
  Skeleton,
} from '@/components/ui';

interface StaffAccount {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  avatar_url: string | null;
  status: 'active' | 'inactive' | 'blocked';
  role: 'super_admin' | 'admin' | 'manager' | 'customer';
  roles: string[];
  last_login_at: string | null;
  created_at: string;
  updated_at: string | null;
  assigned_by: string | null;
}

interface StaffAuditLog {
  id: string;
  target_user_id: string | null;
  actor_user_id: string | null;
  actor_role: string;
  action: string;
  previous_role: string | null;
  new_role: string | null;
  previous_status: string | null;
  new_status: string | null;
  details_json: unknown;
  ip_address: string | null;
  created_at: string;
  target_name?: string | null;
  target_email?: string | null;
  actor_name?: string | null;
  actor_email?: string | null;
}

function formatDateTime(value: string | null | undefined, fallback = 'Never'): string {
  if (!value) return fallback;
  const d = new Date(value);
  if (isNaN(d.getTime())) return fallback;
  return d.toLocaleString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getRoleBadgeVariant(role: string): 'primary' | 'info' | 'warning' | 'neutral' {
  if (role === 'super_admin') return 'warning';
  if (role === 'admin') return 'primary';
  if (role === 'manager') return 'info';
  return 'neutral';
}

function getStatusBadgeVariant(status: string): 'success' | 'danger' | 'neutral' {
  if (status === 'active') return 'success';
  if (status === 'blocked') return 'danger';
  return 'neutral';
}

export function StaffManagement({
  askConfirm,
}: {
  askConfirm?: (opts: { title: string; message: string; onConfirm: () => Promise<void> | void }) => void;
}) {
  const { backendUser } = useAuth();
  const { showToast } = useToast();
  const { language } = useLanguage();

  const callerIsSuper = isSuperAdmin(backendUser?.roles);
  const callerRole = getPrimaryRole(backendUser?.roles);

  const [viewMode, setViewMode] = useState<'staff' | 'audit'>('staff');
  const [staff, setStaff] = useState<StaffAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalItems, setTotalItems] = useState(0);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Audit logs state (Super Admin only)
  const [auditLogs, setAuditLogs] = useState<StaffAuditLog[]>([]);
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditPage, setAuditPage] = useState(1);
  const [auditTotalPages, setAuditTotalPages] = useState(1);
  const [auditTotal, setAuditTotal] = useState(0);

  // Modals
  const [createOpen, setCreateOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<StaffAccount | null>(null);
  const [detailTarget, setDetailTarget] = useState<StaffAccount | null>(null);
  const [roleTarget, setRoleTarget] = useState<StaffAccount | null>(null);

  // Create form state
  const [createForm, setCreateForm] = useState({
    name: '',
    email: '',
    phone: '',
    password: '',
    confirmPassword: '',
    role: 'manager' as 'manager' | 'admin',
    status: 'active' as 'active' | 'inactive',
  });
  const [creating, setCreating] = useState(false);

  // Edit form state
  const [editForm, setEditForm] = useState({
    name: '',
    email: '',
    phone: '',
    password: '',
    confirmPassword: '',
  });
  const [savingEdit, setSavingEdit] = useState(false);

  // Role modal state
  const [nextRole, setNextRole] = useState<'manager' | 'admin'>('manager');
  const [savingRole, setSavingRole] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const loadStaff = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        page: String(page),
        limit: '15',
      });
      if (debouncedSearch) qs.set('search', debouncedSearch);
      if (roleFilter !== 'all') qs.set('role', roleFilter);
      if (statusFilter !== 'all') qs.set('status', statusFilter);

      const res = await apiFetch(`/api/admin/staff?${qs.toString()}`);
      if (res?.success && Array.isArray(res.data)) {
        setStaff(res.data);
        setTotalPages(Math.max(1, Number(res.meta?.totalPages || 1)));
        setTotalItems(Number(res.meta?.total ?? res.data.length));
      } else {
        setStaff([]);
      }
    } catch (err: any) {
      showToast(err?.message || 'Failed to load staff directory', 'error');
      setStaff([]);
    } finally {
      setLoading(false);
    }
  }, [page, debouncedSearch, roleFilter, statusFilter, showToast]);

  const loadAuditLogs = useCallback(async () => {
    if (!callerIsSuper) return;
    setAuditLoading(true);
    try {
      const res = await apiFetch(`/api/admin/staff/audit-logs?page=${auditPage}&limit=15`);
      if (res?.success && Array.isArray(res.data)) {
        setAuditLogs(res.data);
        setAuditTotalPages(Math.max(1, Number(res.meta?.totalPages || 1)));
        setAuditTotal(Number(res.meta?.total ?? res.data.length));
      } else {
        setAuditLogs([]);
      }
    } catch (err: any) {
      showToast(err?.message || 'Failed to load staff audit logs', 'error');
      setAuditLogs([]);
    } finally {
      setAuditLoading(false);
    }
  }, [callerIsSuper, auditPage, showToast]);

  useEffect(() => {
    if (viewMode === 'staff') {
      loadStaff();
    } else if (viewMode === 'audit' && callerIsSuper) {
      loadAuditLogs();
    }
  }, [viewMode, loadStaff, loadAuditLogs, callerIsSuper]);

  const resetCreateForm = () => {
    setCreateForm({
      name: '',
      email: '',
      phone: '',
      password: '',
      confirmPassword: '',
      role: 'manager',
      status: 'active',
    });
  };

  const handleCreateStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (createForm.password !== createForm.confirmPassword) {
      showToast('Passwords do not match.', 'error');
      return;
    }
    setCreating(true);
    try {
      const payload = {
        name: createForm.name.trim(),
        email: createForm.email.trim(),
        phone: createForm.phone.trim() || null,
        password: createForm.password,
        confirmPassword: createForm.confirmPassword,
        role: callerIsSuper ? createForm.role : 'manager',
        status: createForm.status,
      };
      const res = await apiFetch('/api/admin/staff', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      if (res?.success) {
        showToast(
          `${getRoleLabel(payload.role)} account created for ${payload.name}.`,
          'success'
        );
        setCreateOpen(false);
        resetCreateForm();
        loadStaff();
      }
    } catch (err: any) {
      showToast(err?.message || 'Failed to create staff account', 'error');
    } finally {
      setCreating(false);
    }
  };

  const openEditModal = (member: StaffAccount) => {
    setEditTarget(member);
    setEditForm({
      name: member.name || '',
      email: member.email || '',
      phone: member.phone || '',
      password: '',
      confirmPassword: '',
    });
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget) return;
    if (editForm.password && editForm.password !== editForm.confirmPassword) {
      showToast('Passwords do not match.', 'error');
      return;
    }
    setSavingEdit(true);
    try {
      const payload: Record<string, unknown> = {
        name: editForm.name.trim(),
        email: editForm.email.trim(),
        phone: editForm.phone.trim() || null,
      };
      if (editForm.password) {
        payload.password = editForm.password;
        payload.confirmPassword = editForm.confirmPassword;
      }
      const res = await apiFetch(`/api/admin/staff/${editTarget.id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      if (res?.success) {
        showToast('Staff details updated.', 'success');
        setEditTarget(null);
        loadStaff();
      }
    } catch (err: any) {
      showToast(err?.message || 'Failed to update staff account', 'error');
    } finally {
      setSavingEdit(false);
    }
  };

  const openDetailsModal = async (member: StaffAccount) => {
    setDetailTarget(member);
    try {
      const res = await apiFetch(`/api/admin/staff/${member.id}`);
      if (res?.success && res.data) {
        setDetailTarget(res.data);
      }
    } catch (err: any) {
      showToast(err?.message || 'Could not refresh staff details', 'error');
    }
  };

  const executeStatusChange = async (member: StaffAccount, nextStatus: 'active' | 'inactive' | 'blocked') => {
    setBusyId(member.id);
    try {
      const res = await apiFetch(`/api/admin/staff/${member.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      if (res?.success) {
        showToast(
          `${member.name} is now ${nextStatus}.`,
          'success'
        );
        loadStaff();
      }
    } catch (err: any) {
      showToast(err?.message || 'Failed to update staff status', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleStatus = (member: StaffAccount) => {
    const nextStatus = member.status === 'active' ? 'inactive' : 'active';
    const actionLabel = nextStatus === 'active' ? 'Activate' : 'Deactivate';
    const message =
      nextStatus === 'inactive'
        ? `Deactivate ${member.name} (${member.email})? Active refresh sessions will be revoked immediately.`
        : `Reactivate ${member.name} (${member.email}) and restore staff access?`;

    if (askConfirm) {
      askConfirm({
        title: `${actionLabel} Staff Account`,
        message,
        onConfirm: () => executeStatusChange(member, nextStatus),
      });
    } else {
      executeStatusChange(member, nextStatus);
    }
  };

  const handleSaveRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!roleTarget) return;
    setSavingRole(true);
    try {
      const res = await apiFetch(`/api/admin/staff/${roleTarget.id}/role`, {
        method: 'PATCH',
        body: JSON.stringify({ role: nextRole }),
      });
      if (res?.success) {
        showToast(
          `${roleTarget.name}'s role updated to ${getRoleLabel(nextRole)}. Existing sessions revoked.`,
          'success'
        );
        setRoleTarget(null);
        loadStaff();
      }
    } catch (err: any) {
      showToast(err?.message || 'Failed to update staff role', 'error');
    } finally {
      setSavingRole(false);
    }
  };

  const canModifyMember = (member: StaffAccount): boolean => {
    if (member.role === 'super_admin') return false;
    if (callerIsSuper) return true;
    if (callerRole === 'admin') return member.role === 'manager';
    return false;
  };

  const canToggleStatus = (member: StaffAccount): boolean => {
    if (member.id === backendUser?.id) return false;
    if (callerIsSuper) return true;
    if (callerRole === 'admin') return member.role === 'manager';
    return false;
  };

  const canChangeRole = (member: StaffAccount): boolean => {
    return callerIsSuper && member.role !== 'super_admin' && member.id !== backendUser?.id;
  };

  return (
    <div className={`space-y-6 font-sans ${language === 'bn' ? 'font-bn' : ''}`}>
      {/* Header Card */}
      <div className="admin-panel-card flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h3 className="font-display text-2xl font-extrabold text-[#0F172A] flex items-center gap-2.5">
              <ShieldCheck className="text-[#2563EB]" size={24} />
              {language === 'en' ? 'Staff Management' : 'স্টাফ ম্যানেজমেন্ট'}
            </h3>
            <Badge variant={getRoleBadgeVariant(callerRole)}>
              {getRoleLabel(callerRole, language as 'en' | 'bn')}
            </Badge>
          </div>
          <p className="text-xs font-semibold text-slate-500 mt-1">
            {callerIsSuper
              ? 'Create Admin and Manager accounts, manage status, assign roles, and review staff audit logs.'
              : 'Create and manage Manager accounts for products, inventory, and order fulfillment.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {callerIsSuper && (
            <div className="inline-flex bg-slate-100 p-1 rounded-xl border border-slate-200/70">
              <Button
                variant={viewMode === 'staff' ? 'primary' : 'ghost'}
                size="sm"
                leftIcon={<UserCog size={14} />}
                onClick={() => setViewMode('staff')}
              >
                Staff ({totalItems})
              </Button>
              <Button
                variant={viewMode === 'audit' ? 'primary' : 'ghost'}
                size="sm"
                leftIcon={<History size={14} />}
                onClick={() => setViewMode('audit')}
              >
                Audit Logs
              </Button>
            </div>
          )}

          {viewMode === 'staff' && (
            <Button
              variant="primary"
              size="md"
              leftIcon={<UserPlus size={16} />}
              onClick={() => {
                resetCreateForm();
                setCreateOpen(true);
              }}
            >
              {callerIsSuper ? 'Create Staff Account' : 'Create Manager'}
            </Button>
          )}
        </div>
      </div>

      {viewMode === 'staff' ? (
        <>
          {/* Filters */}
          <div className="card-surface p-4 flex flex-col md:flex-row items-stretch md:items-center gap-3">
            <FormInput
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search by name, email, or phone..."
              leftAdornment={<Search size={16} />}
              controlSize="sm"
              containerClassName="flex-1"
            />
            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5">
              <FormSelect
                value={roleFilter}
                onChange={(e) => {
                  setRoleFilter(e.target.value);
                  setPage(1);
                }}
                controlSize="sm"
                containerClassName="w-full sm:w-40"
                aria-label="Filter by role"
              >
                <option value="all">All Roles</option>
                <option value="manager">Manager</option>
                <option value="admin">Admin</option>
                {callerIsSuper && <option value="super_admin">Super Admin</option>}
              </FormSelect>

              <FormSelect
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
                controlSize="sm"
                containerClassName="w-full sm:w-40"
                aria-label="Filter by status"
              >
                <option value="all">All Statuses</option>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
                <option value="blocked">Suspended</option>
              </FormSelect>

              <IconButton
                variant="outline"
                size="sm"
                aria-label="Refresh staff list"
                onClick={loadStaff}
              >
                <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
              </IconButton>
            </div>
          </div>

          {/* Staff Table / Cards */}
          {loading ? (
            <div className="card-surface p-5 space-y-3">
              {[...Array(4)].map((_, idx) => (
                <div key={idx}>
                  <Skeleton className="h-14 w-full rounded-xl" />
                </div>
              ))}
            </div>
          ) : staff.length === 0 ? (
            <EmptyState
              icon={<Shield size={26} />}
              title="No Staff Accounts Found"
              description="Adjust your search filters or create a new staff account."
              actionLabel={searchInput || roleFilter !== 'all' || statusFilter !== 'all' ? 'Reset Filters' : undefined}
              onAction={
                searchInput || roleFilter !== 'all' || statusFilter !== 'all'
                  ? () => {
                      setSearchInput('');
                      setRoleFilter('all');
                      setStatusFilter('all');
                      setPage(1);
                    }
                  : undefined
              }
            />
          ) : (
            <div className="card-surface overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200/80 bg-slate-50/80 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      <th className="py-3.5 px-4">Staff Member</th>
                      <th className="py-3.5 px-4">Role</th>
                      <th className="py-3.5 px-4">Status</th>
                      <th className="py-3.5 px-4">Last Login</th>
                      <th className="py-3.5 px-4">Created</th>
                      <th className="py-3.5 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {staff.map((member) => {
                      const isSelf = member.id === backendUser?.id;
                      const editable = canModifyMember(member);
                      const statusEditable = canToggleStatus(member);
                      const roleEditable = canChangeRole(member);
                      return (
                        <tr key={member.id} className="hover:bg-slate-50/60 transition-colors">
                          <td className="py-3.5 px-4">
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <p className="font-bold text-[#0F172A] truncate">{member.name}</p>
                                {isSelf && <Badge variant="neutral">You</Badge>}
                              </div>
                              <p className="text-xs text-slate-500 mt-0.5 tabular-nums truncate">
                                {member.email}
                                {member.phone ? ` · ${member.phone}` : ''}
                              </p>
                            </div>
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <Badge variant={getRoleBadgeVariant(member.role)} pill>
                              {getRoleLabel(member.role)}
                            </Badge>
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <Badge variant={getStatusBadgeVariant(member.status)} pill>
                              {member.status === 'blocked' ? 'Suspended' : member.status}
                            </Badge>
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap text-xs font-medium text-slate-600 tabular-nums">
                            {formatDateTime(member.last_login_at, 'Never')}
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap text-xs font-medium text-slate-500 tabular-nums">
                            {formatDateTime(member.created_at, 'N/A')}
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <div className="flex items-center justify-end gap-1.5">
                              <Button
                                variant="outline"
                                size="sm"
                                leftIcon={<Eye size={13} />}
                                onClick={() => openDetailsModal(member)}
                              >
                                Details
                              </Button>

                              {editable && (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  leftIcon={<Edit2 size={13} />}
                                  onClick={() => openEditModal(member)}
                                >
                                  Edit
                                </Button>
                              )}

                              {roleEditable && (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  leftIcon={<Shield size={13} />}
                                  onClick={() => {
                                    setRoleTarget(member);
                                    setNextRole(member.role === 'admin' ? 'manager' : 'admin');
                                  }}
                                >
                                  Role
                                </Button>
                              )}

                              {statusEditable ? (
                                <Button
                                  variant={member.status === 'active' ? 'danger' : 'success'}
                                  size="sm"
                                  loading={busyId === member.id}
                                  leftIcon={<Power size={13} />}
                                  onClick={() => handleToggleStatus(member)}
                                >
                                  {member.status === 'active' ? 'Deactivate' : 'Activate'}
                                </Button>
                              ) : (
                                member.role === 'admin' &&
                                !callerIsSuper && (
                                  <span
                                    title="Only Super Admin can modify Admin accounts"
                                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-400 px-2"
                                  >
                                    <Lock size={12} /> Read-only
                                  </span>
                                )
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <Pagination
            currentPage={page}
            totalPages={totalPages}
            totalItems={totalItems}
            pageSize={15}
            itemLabel="staff members"
            onPageChange={setPage}
          />
        </>
      ) : (
        /* Audit Logs View (Super Admin only) */
        <>
          <div className="card-surface overflow-hidden">
            {auditLoading ? (
              <div className="p-5 space-y-3">
                {[...Array(5)].map((_, idx) => (
                  <div key={idx}>
                    <Skeleton className="h-12 w-full rounded-xl" />
                  </div>
                ))}
              </div>
            ) : auditLogs.length === 0 ? (
              <EmptyState
                icon={<History size={26} />}
                title="No Staff Audit Logs Yet"
                description="Staff creation, role reassignment, and status changes will appear here."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200/80 bg-slate-50/80 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      <th className="py-3.5 px-4">Timestamp</th>
                      <th className="py-3.5 px-4">Action</th>
                      <th className="py-3.5 px-4">Target Staff</th>
                      <th className="py-3.5 px-4">Performed By</th>
                      <th className="py-3.5 px-4">Change Summary</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {auditLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-slate-50/60">
                        <td className="py-3 px-4 whitespace-nowrap text-slate-500 tabular-nums">
                          {formatDateTime(log.created_at, 'N/A')}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <Badge variant="primary">{log.action}</Badge>
                        </td>
                        <td className="py-3 px-4">
                          <p className="font-bold text-slate-800">{log.target_name || log.target_user_id || 'System'}</p>
                          {log.target_email && <p className="text-slate-400">{log.target_email}</p>}
                        </td>
                        <td className="py-3 px-4">
                          <p className="font-semibold text-slate-700">{log.actor_name || log.actor_user_id || 'CLI'}</p>
                          <p className="text-slate-400">{getRoleLabel(log.actor_role)}</p>
                        </td>
                        <td className="py-3 px-4 text-slate-600">
                          {log.previous_role !== log.new_role && log.new_role && (
                            <span className="block">
                              Role: {log.previous_role || 'none'} → <strong>{log.new_role}</strong>
                            </span>
                          )}
                          {log.previous_status !== log.new_status && log.new_status && (
                            <span className="block">
                              Status: {log.previous_status || 'none'} → <strong>{log.new_status}</strong>
                            </span>
                          )}
                          {log.previous_role === log.new_role && log.previous_status === log.new_status && (
                            <span>Profile / credentials updated</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <Pagination
            currentPage={auditPage}
            totalPages={auditTotalPages}
            totalItems={auditTotal}
            pageSize={15}
            itemLabel="audit entries"
            onPageChange={setAuditPage}
          />
        </>
      )}

      {/* Create Staff Modal */}
      <Modal
        open={createOpen}
        onClose={() => !creating && setCreateOpen(false)}
        title={callerIsSuper ? 'Create Staff Account' : 'Create Manager Account'}
        subtitle="Passwords are hashed securely before storage and require letters plus numbers or symbols."
        icon={<UserPlus size={18} />}
        size="lg"
      >
        <form onSubmit={handleCreateStaff} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormInput
              label="Full Name"
              required
              minLength={2}
              value={createForm.name}
              onChange={(e) => setCreateForm((p) => ({ ...p, name: e.target.value }))}
              placeholder="e.g. Tariq Hasan"
            />
            <FormInput
              label="Email Address"
              type="email"
              required
              value={createForm.email}
              onChange={(e) => setCreateForm((p) => ({ ...p, email: e.target.value }))}
              placeholder="staff@alphatech.com.bd"
            />
            <FormInput
              label="Phone Number (Optional)"
              value={createForm.phone}
              onChange={(e) => setCreateForm((p) => ({ ...p, phone: e.target.value }))}
              placeholder="01XXXXXXXXX"
            />
            <FormSelect
              label="Assigned Role"
              value={callerIsSuper ? createForm.role : 'manager'}
              disabled={!callerIsSuper}
              onChange={(e) => setCreateForm((p) => ({ ...p, role: e.target.value as 'manager' | 'admin' }))}
              hint={callerIsSuper ? 'Super Admin accounts can only be bootstrapped via CLI.' : 'Admins can create Manager accounts.'}
            >
              <option value="manager">Manager</option>
              {callerIsSuper && <option value="admin">Admin</option>}
            </FormSelect>
            <FormInput
              label="Password"
              type="password"
              required
              minLength={8}
              value={createForm.password}
              onChange={(e) => setCreateForm((p) => ({ ...p, password: e.target.value }))}
              placeholder="Minimum 8 chars with letter + number/symbol"
            />
            <FormInput
              label="Confirm Password"
              type="password"
              required
              minLength={8}
              value={createForm.confirmPassword}
              onChange={(e) => setCreateForm((p) => ({ ...p, confirmPassword: e.target.value }))}
              placeholder="Re-enter password"
            />
            <FormSelect
              label="Account Status"
              value={createForm.status}
              onChange={(e) => setCreateForm((p) => ({ ...p, status: e.target.value as 'active' | 'inactive' }))}
              containerClassName="sm:col-span-2"
            >
              <option value="active">Active (can sign in immediately)</option>
              <option value="inactive">Inactive (account disabled until activated)</option>
            </FormSelect>
          </div>

          <div className="flex justify-end gap-2.5 pt-3 border-t border-slate-100">
            <Button type="button" variant="outline" size="md" disabled={creating} onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="md" loading={creating} loadingText="Creating...">
              Create Account
            </Button>
          </div>
        </form>
      </Modal>

      {/* Edit Staff Modal */}
      <Modal
        open={Boolean(editTarget)}
        onClose={() => !savingEdit && setEditTarget(null)}
        title={editTarget ? `Edit Staff: ${editTarget.name}` : 'Edit Staff'}
        subtitle={editTarget ? `${getRoleLabel(editTarget.role)} · ${editTarget.email}` : undefined}
        icon={<Edit2 size={18} />}
        size="lg"
      >
        <form onSubmit={handleSaveEdit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormInput
              label="Full Name"
              required
              minLength={2}
              value={editForm.name}
              onChange={(e) => setEditForm((p) => ({ ...p, name: e.target.value }))}
            />
            <FormInput
              label="Email Address"
              type="email"
              required
              value={editForm.email}
              onChange={(e) => setEditForm((p) => ({ ...p, email: e.target.value }))}
            />
            <FormInput
              label="Phone Number"
              value={editForm.phone}
              onChange={(e) => setEditForm((p) => ({ ...p, phone: e.target.value }))}
              containerClassName="sm:col-span-2"
            />
            <FormInput
              label="New Password (Optional)"
              type="password"
              value={editForm.password}
              onChange={(e) => setEditForm((p) => ({ ...p, password: e.target.value }))}
              placeholder="Leave blank to keep current password"
            />
            <FormInput
              label="Confirm New Password"
              type="password"
              value={editForm.confirmPassword}
              onChange={(e) => setEditForm((p) => ({ ...p, confirmPassword: e.target.value }))}
              placeholder="Confirm if resetting password"
            />
          </div>

          <div className="flex justify-end gap-2.5 pt-3 border-t border-slate-100">
            <Button type="button" variant="outline" size="md" disabled={savingEdit} onClick={() => setEditTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="md" loading={savingEdit} loadingText="Saving...">
              Save Changes
            </Button>
          </div>
        </form>
      </Modal>

      {/* Change Role Modal (Super Admin Only) */}
      <Modal
        open={Boolean(roleTarget)}
        onClose={() => !savingRole && setRoleTarget(null)}
        title={roleTarget ? `Reassign Role: ${roleTarget.name}` : 'Reassign Role'}
        subtitle="Changing a staff role revokes active refresh tokens immediately."
        icon={<Shield size={18} />}
        size="sm"
      >
        {roleTarget && (
          <form onSubmit={handleSaveRole} className="space-y-4">
            <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-3 text-xs space-y-1">
              <p className="text-slate-500">
                Current role: <strong className="text-slate-900">{getRoleLabel(roleTarget.role)}</strong>
              </p>
              <p className="text-slate-500 truncate">{roleTarget.email}</p>
            </div>
            <FormSelect
              label="New Role"
              value={nextRole}
              onChange={(e) => setNextRole(e.target.value as 'manager' | 'admin')}
            >
              <option value="manager">Manager (Products, Orders, Inventory)</option>
              <option value="admin">Admin (Catalog, Orders, Customers, Managers)</option>
            </FormSelect>
            <div className="flex justify-end gap-2.5 pt-2">
              <Button type="button" variant="outline" size="sm" disabled={savingRole} onClick={() => setRoleTarget(null)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" size="sm" loading={savingRole} loadingText="Updating...">
                Update Role
              </Button>
            </div>
          </form>
        )}
      </Modal>

      {/* View Staff Details Modal */}
      <Modal
        open={Boolean(detailTarget)}
        onClose={() => setDetailTarget(null)}
        title={detailTarget?.name || 'Staff Account Details'}
        subtitle={detailTarget?.email}
        icon={<Clock size={18} />}
        size="md"
      >
        {detailTarget && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={getRoleBadgeVariant(detailTarget.role)} pill>
                {getRoleLabel(detailTarget.role)}
              </Badge>
              <Badge variant={getStatusBadgeVariant(detailTarget.status)} pill>
                {detailTarget.status === 'blocked' ? 'Suspended' : detailTarget.status}
              </Badge>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 p-4 rounded-xl border border-slate-200/80 text-xs">
              <div>
                <span className="text-slate-500 block font-semibold">Phone</span>
                <span className="font-bold text-slate-900 tabular-nums">{detailTarget.phone || 'Not provided'}</span>
              </div>
              <div>
                <span className="text-slate-500 block font-semibold">Last Login</span>
                <span className="font-bold text-slate-900 tabular-nums">
                  {formatDateTime(detailTarget.last_login_at, 'Never signed in')}
                </span>
              </div>
              <div>
                <span className="text-slate-500 block font-semibold">Created Date</span>
                <span className="font-bold text-slate-900 tabular-nums">
                  {formatDateTime(detailTarget.created_at, 'N/A')}
                </span>
              </div>
              <div>
                <span className="text-slate-500 block font-semibold">Account ID</span>
                <span className="font-mono font-bold text-slate-700 break-all">{detailTarget.id}</span>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
