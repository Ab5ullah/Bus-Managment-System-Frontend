"use client";

import React, { useState } from "react";
import { useTranslations } from "next-intl";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  UserPlus,
  UserCheck,
  CheckCircle2,
  Search,
  Users,
} from "lucide-react";
import { Gender, UserRole } from "@busms/config/constants";
import { API_ENDPOINTS } from "@busms/config/endpoints";
import { ApiException, getDefaultApiBaseUrl } from "@busms/api-client";
import { useAuth } from "@busms/api-client/auth";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Label,
  Skeleton,
} from "@busms/ui";
import { adminFetch } from "@/lib/admin-api";

interface CreatedStaffUser {
  id: string;
  phone: string;
  email: string | null;
  role: string;
  role_display: string;
  is_verified: boolean;
}

interface StaffAccountItem {
  id: string;
  phone: string;
  email: string | null;
  role: string;
  role_display: string;
  full_name: string | null;
  employee_id: string | null;
  conductor_id: string | null;
  is_active: boolean;
  is_verified: boolean;
  is_staff: boolean;
  is_superuser: boolean;
  created_at: string;
}

type ProvisionMode = "counter_agent" | "conductor";

export function StaffManagementClient() {
  const t = useTranslations();
  const { getValidAccessToken, isAuthenticated } = useAuth();
  const queryClient = useQueryClient();
  const baseUrl = getDefaultApiBaseUrl().replace(/\/$/, "");

  const [mode, setMode] = useState<ProvisionMode>("counter_agent");

  // Counter Agent & shared fields
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [gender, setGender] = useState<Gender>(Gender.MALE);
  const [password, setPassword] = useState("");

  // Conductor-specific fields
  const [employeeId, setEmployeeId] = useState("");
  const [conductorStatus, setConductorStatus] = useState("AVAILABLE");

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [createdList, setCreatedList] = useState<CreatedStaffUser[]>([]);

  // Staff Directory filters
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [activeFilter, setActiveFilter] = useState<"true" | "false">("true");

  const staffQuery = useQuery({
    queryKey: ["admin-staff", search, roleFilter, activeFilter],
    queryFn: async () => {
      const qs = new URLSearchParams({ is_active: activeFilter });
      if (roleFilter) qs.set("role", roleFilter);
      if (search.trim()) qs.set("search", search.trim());

      const raw = await adminFetch<StaffAccountItem[] | { results: StaffAccountItem[] }>(
        `${API_ENDPOINTS.ACCOUNTS.STAFF}?${qs.toString()}`,
        getValidAccessToken
      );
      return Array.isArray(raw) ? raw : (raw?.results ?? []);
    },
    enabled: isAuthenticated,
  });

  const handleCreateCounterAgent = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    setSubmitting(true);
    try {
      const res = await fetch(`${baseUrl}${API_ENDPOINTS.AUTH.REGISTER}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          full_name: fullName.trim(),
          phone: phone.trim(),
          email: email.trim() || null,
          gender,
          password,
          role: UserRole.COUNTER_AGENT,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        const msg =
          json?.error?.message ||
          Object.values(json?.error?.details || {}).flat()[0] ||
          "Failed to create staff account.";
        setError(String(msg));
        return;
      }

      if (json.data?.user) {
        setCreatedList((prev) => [json.data.user as CreatedStaffUser, ...prev]);
      }
      setFullName("");
      setPhone("");
      setEmail("");
      setPassword("");
      setSuccessMsg("Counter Agent account created.");
      await queryClient.invalidateQueries({ queryKey: ["admin-staff"] });
    } catch {
      setError("Unable to reach authentication service.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateConductor = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    setSubmitting(true);
    try {
      const payload: Record<string, string> = {
        full_name: fullName.trim(),
        employee_id: employeeId.trim(),
        phone: phone.trim(),
        password,
        status: conductorStatus,
      };
      if (email.trim()) {
        payload.email = email.trim();
      }
      const created = await adminFetch<{
        id: string;
        phone: string;
        user_email?: string | null;
      }>(API_ENDPOINTS.FLEET.CONDUCTORS, getValidAccessToken, {
        method: "POST",
        body: JSON.stringify(payload),
      });

      setCreatedList((prev) => [
        {
          id: created.id,
          phone: created.phone,
          email: created.user_email ?? (email.trim() || null),
          role: UserRole.CONDUCTOR,
          role_display: "Conductor",
          is_verified: true,
        },
        ...prev,
      ]);
      setFullName("");
      setEmployeeId("");
      setPhone("");
      setEmail("");
      setPassword("");
      setSuccessMsg("Conductor created and verified immediately (no OTP required).");
      await queryClient.invalidateQueries({ queryKey: ["admin-staff"] });
      await queryClient.invalidateQueries({ queryKey: ["admin-conductors"] });
    } catch (err) {
      setError(
        err instanceof ApiException ? err.message : "Failed to create conductor account."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">{t("staff.title")}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{t("staff.subtitle")}</p>
      </div>

      {/* Provisioning Card */}
      <Card>
        <CardHeader className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                {mode === "counter_agent" ? (
                  <UserPlus className="h-4 w-4 text-primary" />
                ) : (
                  <UserCheck className="h-4 w-4 text-primary" />
                )}
                <span>
                  {mode === "counter_agent"
                    ? t("staff.createCounterAgent")
                    : "Provision Conductor Account (No OTP)"}
                </span>
              </CardTitle>
              <CardDescription className="mt-1">
                {mode === "counter_agent"
                  ? t("staff.createCounterAgentDesc")
                  : "Creates a Conductor profile and a verified CONDUCTOR login account in a single step — no OTP verification required."}
              </CardDescription>
            </div>
            <div className="flex gap-1 rounded-lg border bg-muted/40 p-1">
              <Button
                type="button"
                size="sm"
                variant={mode === "counter_agent" ? "default" : "ghost"}
                onClick={() => {
                  setMode("counter_agent");
                  setError(null);
                  setSuccessMsg(null);
                }}
              >
                Counter Agent
              </Button>
              <Button
                type="button"
                size="sm"
                variant={mode === "conductor" ? "default" : "ghost"}
                onClick={() => {
                  setMode("conductor");
                  setError(null);
                  setSuccessMsg(null);
                }}
              >
                Conductor (No OTP)
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {error && <Alert variant="danger">{error}</Alert>}
          {successMsg && <Alert variant="success">{successMsg}</Alert>}

          <form
            onSubmit={mode === "counter_agent" ? handleCreateCounterAgent : handleCreateConductor}
            className="space-y-4"
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="staff-name">{t("staff.fullName")} *</Label>
                <Input
                  id="staff-name"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder={mode === "conductor" ? "Bilal Conductor" : "Hamza Tariq"}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="staff-phone">{t("staff.phone")} *</Label>
                <Input
                  id="staff-phone"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+923005554321"
                />
              </div>
              {mode === "conductor" && (
                <div className="space-y-1.5">
                  <Label htmlFor="staff-employee-id">{t("staff.employeeId")} *</Label>
                  <Input
                    id="staff-employee-id"
                    required
                    value={employeeId}
                    onChange={(e) => setEmployeeId(e.target.value)}
                    placeholder="EMP-CND-002"
                  />
                </div>
              )}
              <div className="space-y-1.5">
                <Label htmlFor="staff-email">{t("staff.email")}</Label>
                <Input
                  id="staff-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={mode === "conductor" ? "bilal.cond@busms.com" : "agent@safarline.pk"}
                />
              </div>
              {mode === "counter_agent" ? (
                <div className="space-y-1.5">
                  <Label htmlFor="staff-gender">{t("staff.gender")}</Label>
                  <select
                    id="staff-gender"
                    value={gender}
                    onChange={(e) => setGender(e.target.value as Gender)}
                    className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                  >
                    <option value={Gender.MALE}>Male</option>
                    <option value={Gender.FEMALE}>Female</option>
                    <option value={Gender.OTHER}>Other</option>
                  </select>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <Label htmlFor="conductor-status">Conductor Status</Label>
                  <select
                    id="conductor-status"
                    value={conductorStatus}
                    onChange={(e) => setConductorStatus(e.target.value)}
                    className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                  >
                    <option value="AVAILABLE">Available</option>
                    <option value="ON_TRIP">On Trip</option>
                    <option value="ON_LEAVE">On Leave</option>
                    <option value="SUSPENDED">Suspended</option>
                  </select>
                </div>
              )}
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="staff-password">{t("staff.password")} *</Label>
                <Input
                  id="staff-password"
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 8 characters"
                />
              </div>
            </div>

            <Button type="submit" disabled={submitting}>
              {mode === "counter_agent" ? (
                <UserPlus className="me-2 h-4 w-4" />
              ) : (
                <UserCheck className="me-2 h-4 w-4" />
              )}
              {submitting
                ? t("common.loading")
                : mode === "counter_agent"
                  ? t("staff.createBtn")
                  : "Create Verified Conductor"}
            </Button>
          </form>

          {createdList.length > 0 && (
            <div className="space-y-2 border-t pt-4">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                {t("staff.recentlyCreated")}
              </h3>
              {createdList.map((u) => (
                <div
                  key={u.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-emerald-50/50 p-3 text-sm dark:bg-emerald-950/20"
                >
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    <span className="font-mono font-medium">{u.phone}</span>
                    {u.email && (
                      <span className="text-xs text-muted-foreground">({u.email})</span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant="info">{u.role_display || u.role}</Badge>
                    <Badge variant={u.is_verified ? "success" : "warning"}>
                      {u.is_verified ? t("staff.verified") : t("staff.otpPending")}
                    </Badge>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Active Staff Directory */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Users className="h-4 w-4 text-primary" />
            <span>{t("staff.directoryTitle")}</span>
          </CardTitle>
          <CardDescription>{t("staff.directoryDesc")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-[1fr_180px_140px]">
            <div className="relative">
              <Search className="pointer-events-none absolute start-3 top-3 h-4 w-4 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t("staff.searchPlaceholder")}
                className="ps-9"
              />
            </div>
            <select
              aria-label="Filter by role"
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
            >
              <option value="">{t("staff.allRoles")}</option>
              <option value={UserRole.CONDUCTOR}>Conductor</option>
              <option value={UserRole.COUNTER_AGENT}>Counter Agent</option>
              <option value={UserRole.OPERATOR}>Operator</option>
              <option value={UserRole.SUPER_ADMIN}>Super Admin</option>
            </select>
            <select
              aria-label="Filter by active status"
              value={activeFilter}
              onChange={(e) => setActiveFilter(e.target.value as "true" | "false")}
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
            >
              <option value="true">{t("staff.activeOnly")}</option>
              <option value="false">{t("staff.inactiveOnly")}</option>
            </select>
          </div>

          {staffQuery.isLoading ? (
            <Skeleton className="h-48" />
          ) : staffQuery.isError ? (
            <Alert variant="danger">
              {staffQuery.error instanceof ApiException
                ? staffQuery.error.message
                : "Failed to load staff directory."}
            </Alert>
          ) : (staffQuery.data?.length ?? 0) === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              {t("staff.noStaffFound")}
            </p>
          ) : (
            <div className="divide-y rounded-md border text-sm">
              {(staffQuery.data ?? []).map((member) => (
                <div
                  key={member.id}
                  className="flex flex-wrap items-center justify-between gap-3 p-3.5"
                >
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold">
                        {member.full_name || member.phone}
                      </span>
                      {member.employee_id && (
                        <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs text-muted-foreground">
                          {member.employee_id}
                        </span>
                      )}
                    </div>
                    <p className="font-mono text-xs text-muted-foreground">
                      {member.phone}
                      {member.email ? ` · ${member.email}` : ""}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="info">{member.role_display || member.role}</Badge>
                    <Badge variant={member.is_verified ? "success" : "warning"}>
                      {member.is_verified ? t("staff.verified") : t("staff.otpPending")}
                    </Badge>
                    <Badge variant={member.is_active ? "success" : "default"}>
                      {member.is_active ? t("staff.active") : t("staff.inactive")}
                    </Badge>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
