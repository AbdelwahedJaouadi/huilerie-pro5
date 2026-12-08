import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { KeyRound, ShieldAlert, UserPlus, Users, Coins, MessageSquareText, Pencil, Trash2, CalendarRange, LogIn, ClipboardList, Warehouse, Fuel, Eye, Scale, LayoutDashboard, BarChart3 } from "lucide-react";
import SmsSettings from "@/components/SmsSettings";
import LoginImageSettings from "@/components/LoginImageSettings";
import TwilioSettings from "@/components/TwilioSettings";
import TunisieSmsSettings from "@/components/TunisieSmsSettings";
import CampaignSettings from "@/components/CampaignSettings";
import VarietiesSettings from "@/components/VarietiesSettings";
import CommercialTanksSettings from "@/components/CommercialTanksSettings";
import PumpSettings from "@/components/PumpSettings";
import ScaleSettings from "@/components/ScaleSettings";
import CommercialModuleStatus from "@/components/CommercialModuleStatus";
import CommercialOpeningBalanceSettings from "@/components/accounting/CommercialOpeningBalanceSettings";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { apiDelete, apiGet, apiPatch, apiPost, apiPut } from "@/lib/api";
import type { AppSettings, Role, User, UserCreate, UserUpdate } from "@/lib/types";
import { fmtDate, fmtMoney, useI18n } from "@/lib/i18n";
import { useMe } from "@/lib/useMe";
import { PageHeader } from "@/components/shared";
import { cn } from "@/lib/utils";
import Audit from "@/pages/Audit";
import Analytics from "@/pages/Analytics";


function VisualEditorButtonSettings() {
  const { lang } = useI18n();
  const [visible, setVisible] = useState(() => localStorage.getItem("oroverde-visual-editor-button-visible") !== "false");
  const change = (value: boolean) => {
    localStorage.setItem("oroverde-visual-editor-button-visible", String(value));
    setVisible(value);
    window.dispatchEvent(new Event("oroverde-visual-editor-visibility-change"));
  };
  return <section className="rounded-2xl border border-indigo-200 bg-white p-5 shadow-sm" data-testid="visual-editor-button-settings">
    <div className="mb-4 flex items-center gap-3"><span className="grid size-10 place-items-center rounded-xl bg-indigo-100 text-indigo-700"><Pencil className="size-5" /></span><div><h2 className="font-semibold text-stone-900">{lang === "ar" ? "زر تعديل الصفحة" : "Bouton Modifier la page"}</h2><p className="text-sm text-stone-500">{lang === "ar" ? "التحكم في ظهور زر التعديل المرئي على صفحات التطبيق." : "Contrôler l’affichage du bouton d’édition visuelle dans l’application."}</p></div></div>
    <label className="flex cursor-pointer items-center justify-between gap-4 rounded-xl bg-stone-50 p-4"><span className="font-medium text-stone-800">{lang === "ar" ? "إظهار زر Modifier la page" : "Afficher le bouton Modifier la page"}</span><input data-testid="visual-editor-button-toggle" type="checkbox" checked={visible} onChange={(e) => change(e.target.checked)} className="size-5 accent-indigo-700" /></label>
    <p className="mt-3 text-xs text-stone-500">{lang === "ar" ? "عند إخفائه، تبقى التعديلات المرئية المحفوظة كما هي، ويمكن إعادة إظهاره من هذا الإعداد." : "Masquer le bouton ne supprime aucun réglage visuel enregistré. Vous pourrez le réafficher depuis ce paramètre."}</p>
  </section>;
}

function NavigationRevealSettings() {
  const { lang } = useI18n();
  const [enabled, setEnabled] = useState(() => localStorage.getItem("oroverde-nav-reveal") === "true");
  const change = (value: boolean) => { localStorage.setItem("oroverde-nav-reveal", String(value)); setEnabled(value); window.dispatchEvent(new Event("oroverde-nav-reveal-change")); };
  return <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
    <div className="mb-4 flex items-center gap-3"><span className="grid size-10 place-items-center rounded-xl bg-violet-100 text-violet-700"><Eye className="size-5" /></span><div><h2 className="font-semibold text-stone-900">{lang === "ar" ? "إظهار وإخفاء أشرطة التنقل" : "Affichage des barres de navigation"}</h2><p className="text-sm text-stone-500">{lang === "ar" ? "إخفاء تدريجي للشريط العلوي والسفلي، وإظهارهما عند مرور الفأرة فوقهما." : "Masquer progressivement les barres supérieure et inférieure, puis les révéler au survol."}</p></div></div>
    <label className="flex cursor-pointer items-center justify-between gap-4 rounded-xl bg-stone-50 p-4"><span className="font-medium text-stone-800">{lang === "ar" ? "تفعيل الإخفاء التلقائي" : "Activer le masquage automatique"}</span><input data-testid="navigation-reveal-toggle" type="checkbox" checked={enabled} onChange={(e) => change(e.target.checked)} className="size-5 accent-violet-700" /></label>
    <p className="mt-3 text-xs text-stone-500">{lang === "ar" ? "على الأجهزة اللمسية تبقى الأشرطة ظاهرة لتسهيل الاستخدام." : "Sur les appareils tactiles, les barres restent visibles."}</p>
  </section>;
}

function EmployeePermissionsPanel() {
  const { lang, errMsg } = useI18n();
  const queryClient = useQueryClient();
  const [selectedWorkerId, setSelectedWorkerId] = useState("");
  const [assignedPermissions, setAssignedPermissions] = useState<string[]>([]);
  const workers = useQuery({ queryKey: ["commercial", "workers"], queryFn: () => apiGet<Record<string, any>[]>("/users") });
  const targetPermissions = useQuery({
    queryKey: ["commercial", "worker-permissions", selectedWorkerId],
    queryFn: () => apiGet<{ permissions: string[] }>(`/commercial/v1/users/${encodeURIComponent(selectedWorkerId)}/commercial-permissions`),
    enabled: !!selectedWorkerId,
  });
  useEffect(() => {
    setAssignedPermissions(targetPermissions.data?.permissions.filter((permission) => permission !== "commercial.read") ?? []);
  }, [targetPermissions.data, selectedWorkerId]);
  const save = useMutation({
    mutationFn: () => apiPost<Record<string, any>>(`/commercial/v1/users/${encodeURIComponent(selectedWorkerId)}/commercial-permissions`, {
      permissions: ["commercial.read", ...assignedPermissions],
    }),
    onSuccess: async () => {
      toast.success(lang === "ar" ? "تم تحديث الصلاحيات" : "Autorisations mises à jour");
      await queryClient.invalidateQueries({ queryKey: ["commercial", "worker-permissions", selectedWorkerId] });
    },
    onError: (error) => toast.error(errMsg(error)),
  });
  const permissions = [
    ["commercial.edit_records", lang === "ar" ? "تعديل السجلات التجارية" : "Modification des dossiers commerciaux"],
    ["commercial.delete_records", lang === "ar" ? "حذف / إلغاء السجلات التجارية" : "Suppression / annulation des dossiers commerciaux"],
    ["commercial.register_olive_purchase", lang === "ar" ? "تسجيل شراء واستلام الزيتون مباشرة" : "Enregistrer directement les achats et réceptions d’olives"],
    ["commercial.lab_record", lang === "ar" ? "تسجيل التحاليل المخبرية" : "Saisie des analyses laboratoire"],
    ["commercial.manage_preproduction_samples", lang === "ar" ? "إجراء تجارب العصر قبل الإنتاج" : "Gérer les essais de trituration préproduction"],
    ["commercial.quality_release", lang === "ar" ? "المراجعة المستقلة للجودة" : "Validation indépendante de la qualité"],
    ["commercial.view_audit", lang === "ar" ? "الاطلاع على سجل التدقيق" : "Consultation du journal d’audit"],
  ];
  const activeWorkers = (workers.data ?? []).filter((worker) => worker.role === "worker" && worker.active);
  return (
    <div className="rounded-2xl border border-indigo-200 bg-indigo-50/60 p-5">
      <div className="mb-4 flex items-center gap-3 text-indigo-950">
        <div className="grid size-10 place-items-center rounded-xl bg-indigo-600 text-white"><ShieldAlert className="size-5" /></div>
        <div><h2 className="text-lg font-bold">{lang === "ar" ? "صلاحيات العمال" : "Droits des employés"}</h2>
        <p className="text-sm text-indigo-800">{lang === "ar" ? "حدد الصلاحيات الممنوحة لكل عامل" : "Définissez les autorisations accordées à chaque employé"}</p></div>
      </div>
      <label className="grid max-w-xl gap-1 text-sm font-medium">{lang === "ar" ? "اختيار العامل" : "Choisir un employé"}
        <select value={selectedWorkerId} onChange={(event) => setSelectedWorkerId(event.target.value)} className="h-10 rounded-lg border border-indigo-200 bg-white px-3 font-normal">
          <option value="">—</option>
          {activeWorkers.map((worker) => <option key={worker.id} value={worker.id}>{worker.full_name} · {worker.username}</option>)}
        </select>
      </label>
      {activeWorkers.length === 0 && <p className="mt-3 text-sm text-muted-foreground">{lang === "ar" ? "لا توجد حسابات عمال نشطة." : "Aucun compte employé actif."}</p>}
      {selectedWorkerId && <div className="mt-4 space-y-3 rounded-xl border border-indigo-200 bg-white p-4">
        {permissions.map(([key, label]) => <label key={key} className="flex items-center gap-3 text-sm">
          <input type="checkbox" checked={assignedPermissions.includes(key)} onChange={(event) => setAssignedPermissions((current) => event.target.checked ? [...current, key] : current.filter((item) => item !== key))} />
          {label}
        </label>)}
        <Button disabled={save.isPending || targetPermissions.isLoading || targetPermissions.isError} onClick={() => save.mutate()} className="bg-indigo-700 hover:bg-indigo-800">
          {lang === "ar" ? "حفظ الصلاحيات" : "Enregistrer les autorisations"}
        </Button>
      </div>}
    </div>
  );
}

function formatTariffPrice(value: string): string {
  const normalized = value.trim().replace(/[\s\u00A0\u202F]/g, "").replace(",", ".");
  if (!normalized) return "";
  const number = Number(normalized);
  return Number.isFinite(number) ? fmtMoney(number) : value;
}

function parseTariffPrice(value: string): number {
  const normalized = value.trim().replace(/[\\s\\u00A0\\u202F]/g, "").replace(",", ".");
  return normalized === "" ? Number.NaN : Number(normalized);
}

function PriceForm() {
  const { t, errMsg } = useI18n();
  const qc = useQueryClient();
  const s = useQuery({ queryKey: ["settings"], queryFn: () => apiGet<AppSettings>("/settings") });
  const [price, setPrice] = useState<string | null>(null);
  const [isEditingPrice, setIsEditingPrice] = useState(false);
  const rawPrice = price ?? (s.data ? String(s.data.price_per_kg) : "");
  const current = isEditingPrice ? rawPrice : formatTariffPrice(rawPrice);
  const v = parseTariffPrice(current);
  const m = useMutation({
    mutationFn: (price_per_kg: number) => apiPut<AppSettings>("/settings", { ...s.data!, price_per_kg }),
    onSuccess: () => {
      toast.success(t("saved"));
      setPrice(null);
      setIsEditingPrice(false);
      qc.invalidateQueries({ queryKey: ["settings"] });
      qc.invalidateQueries({ queryKey: ["mill"] });
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  return (
    <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
      <form onSubmit={(e) => { e.preventDefault(); if (!isNaN(v) && v >= 0 && s.data) m.mutate(v); }} className="w-full">
        <div className="w-full space-y-4 rounded-2xl border border-violet-200 bg-[#FAF5FF] p-6">
          <div className="flex items-center gap-3 text-violet-900">
            <div className="grid size-10 place-items-center rounded-xl bg-violet-600 text-white"><Coins className="size-5" /></div>
            <h2 className="font-heading text-xl font-bold">{t("tariff")}</h2>
          </div>
          <div className="space-y-2">
            <Label htmlFor="price_per_kg">{t("price_per_kg")}</Label>
            <Input
              id="price_per_kg"
              data-testid="admin-price-per-kg-input"
              inputMode="decimal"
              value={current}
              onFocus={() => { setPrice(current); setIsEditingPrice(true); }}
              onChange={(e) => setPrice(e.target.value)}
              onBlur={() => setIsEditingPrice(false)}
              className="h-11 rounded-xl bg-white text-lg font-semibold"
            />
          </div>
          <Button type="submit" disabled={isNaN(v) || v < 0 || m.isPending || !s.data} data-testid="admin-price-save-button" className="h-11 rounded-xl bg-violet-700 px-8 hover:bg-violet-800">
            {t("save")}
          </Button>
        </div>
      </form>
      <VarietiesSettings />
    </div>
  );
}

function UserDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t, errMsg } = useI18n();
  const qc = useQueryClient();
  const [f, setF] = useState<UserCreate>({ username: "", full_name: "", password: "", role: "worker" });
  const m = useMutation({
    mutationFn: (b: UserCreate) => apiPost<User>("/users", b),
    onSuccess: () => {
      toast.success(t("created"));
      qc.invalidateQueries({ queryKey: ["users"] });
      setF({ username: "", full_name: "", password: "", role: "worker" });
      onClose();
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  const ROLE: Record<string, string> = { worker: t("worker"), admin: t("admin") };
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent data-testid="user-create-dialog">
        <DialogHeader><DialogTitle>{t("new_user")}</DialogTitle></DialogHeader>
        <form onSubmit={(e) => { e.preventDefault(); m.mutate(f); }} className="space-y-4">
          <div className="space-y-2">
            <Label>{t("full_name")}</Label>
            <Input data-testid="user-fullname-input" value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} />
          </div>
          <div className="space-y-2">
            <Label>{t("username")}</Label>
            <Input dir="ltr" data-testid="user-username-input" value={f.username} onChange={(e) => setF({ ...f, username: e.target.value })} />
          </div>
          <div className="space-y-2">
            <Label>{t("password")}</Label>
            <Input type="text" dir="ltr" data-testid="user-password-input" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
          </div>
          <div className="space-y-2">
            <Label>{t("role")}</Label>
            <Select value={f.role} onValueChange={(v: string) => setF({ ...f, role: v as Role })}>
              <SelectTrigger className="w-full" data-testid="user-role-select">
                <SelectValue>{(v) => ROLE[v as string]}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="worker">{t("worker")}</SelectItem>
                <SelectItem value="admin">{t("admin")}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>{t("cancel")}</Button>
            <Button type="submit" data-testid="user-create-submit" disabled={m.isPending || f.username.length < 2 || f.password.length < 4 || !f.full_name} className="bg-lime-700 hover:bg-lime-800">
              {t("create")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function PasswordDialog({ user, onClose }: { user: User | null; onClose: () => void }) {
  const { t, errMsg } = useI18n();
  const [pw, setPw] = useState("");
  const m = useMutation({
    mutationFn: (p: string) => apiPatch<User>(`/users/${user!.id}`, { password: p } satisfies UserUpdate),
    onSuccess: () => {
      toast.success(t("saved"));
      setPw("");
      onClose();
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  return (
    <Dialog open={!!user} onOpenChange={(o) => !o && onClose()}>
      <DialogContent data-testid="password-dialog">
        <DialogHeader><DialogTitle>{t("change_password")} — {user?.full_name}</DialogTitle></DialogHeader>
        <form onSubmit={(e) => { e.preventDefault(); if (pw.length >= 4) m.mutate(pw); }} className="space-y-4">
          <div className="space-y-2">
            <Label>{t("new_password")}</Label>
            <Input dir="ltr" data-testid="new-password-input" value={pw} onChange={(e) => setPw(e.target.value)} />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>{t("cancel")}</Button>
            <Button type="submit" disabled={pw.length < 4 || m.isPending} data-testid="new-password-submit" className="bg-amber-600 hover:bg-amber-700">{t("save")}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function EditUserDialog({ user, onClose }: { user: User | null; onClose: () => void }) {
  const { t, errMsg } = useI18n();
  const qc = useQueryClient();
  const [f, setF] = useState<{ username: string; full_name: string; role: Role }>({ username: "", full_name: "", role: "worker" });
  const [lastId, setLastId] = useState<string | null>(null);
  if (user && user.id !== lastId) {
    setLastId(user.id);
    setF({ username: user.username, full_name: user.full_name, role: user.role });
  }
  const self = useMe().data?.id === user?.id;
  const m = useMutation({
    mutationFn: (b: UserUpdate) => apiPatch<User>(`/users/${user!.id}`, b),
    onSuccess: () => {
      toast.success(t("user_updated"));
      qc.invalidateQueries({ queryKey: ["users"] });
      onClose();
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  const ROLE: Record<string, string> = { worker: t("worker"), admin: t("admin") };
  return (
    <Dialog open={!!user} onOpenChange={(o) => !o && onClose()}>
      <DialogContent data-testid="user-edit-dialog">
        <DialogHeader><DialogTitle>{t("edit_user")}</DialogTitle></DialogHeader>
        <form id="user-edit-form" onSubmit={(e) => { e.preventDefault(); m.mutate(self ? { username: f.username, full_name: f.full_name } : f); }} className="space-y-4">
          <div className="space-y-2"><Label>{t("full_name")}</Label><Input data-testid="user-edit-fullname-input" value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} /></div>
          <div className="space-y-2"><Label>{t("username")}</Label><Input dir="ltr" data-testid="user-edit-username-input" value={f.username} onChange={(e) => setF({ ...f, username: e.target.value })} /></div>
          <div className="space-y-2">
            <Label>{t("role")}</Label>
            <Select value={f.role} disabled={self} onValueChange={(v) => setF({ ...f, role: v as Role })}>
              <SelectTrigger className="w-full" data-testid="user-edit-role-select"><SelectValue>{(v) => ROLE[v as string]}</SelectValue></SelectTrigger>
              <SelectContent>
                <SelectItem value="worker">{t("worker")}</SelectItem>
                <SelectItem value="admin">{t("admin")}</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </form>
        <DialogFooter>
          <Button type="submit" form="user-edit-form" disabled={m.isPending || !f.full_name.trim() || f.username.trim().length < 3} data-testid="user-edit-save-button" className="rounded-xl bg-lime-700 hover:bg-lime-800">{t("save")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function UsersPanel() {
  const { t, errMsg } = useI18n();
  const me = useMe().data;
  const qc = useQueryClient();
  const [creating, setCreating] = useState(false);
  const [pwUser, setPwUser] = useState<User | null>(null);
  const [editUser, setEditUser] = useState<User | null>(null);
  const del = useMutation({
    mutationFn: (id: string) => apiDelete<{ ok: boolean }>(`/users/${id}`),
    onSuccess: () => { toast.success(t("user_deleted")); qc.invalidateQueries({ queryKey: ["users"] }); },
    onError: (e) => toast.error(errMsg(e)),
  });
  const users = useQuery({ queryKey: ["users"], queryFn: () => apiGet<User[]>("/users") });
  const rows = users.isError ? [] : (users.data ?? []);
  const patch = useMutation({
    mutationFn: ({ id, body }: { id: string; body: UserUpdate }) => apiPatch<User>(`/users/${id}`, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["users"] }),
    onError: (e) => toast.error(errMsg(e)),
  });

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Button onClick={() => setCreating(true)} data-testid="admin-user-create-button" className="rounded-xl bg-lime-700 hover:bg-lime-800">
          <UserPlus className="size-4" /> {t("new_user")}
        </Button>
      </div>
      <div className="overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm">
        <Table data-testid="users-table">
          <TableHeader className="bg-stone-50">
            <TableRow>
              <TableHead className="text-start">{t("full_name")}</TableHead>
              <TableHead className="text-start">{t("username")}</TableHead>
              <TableHead className="text-start">{t("role")}</TableHead>
              <TableHead className="text-start">{t("status")}</TableHead>
              <TableHead className="text-start">{t("date")}</TableHead>
              <TableHead className="text-end">{t("actions")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((u) => {
              const self = u.id === me?.id;
              return (
                <TableRow key={u.id} data-testid={`user-row-${u.username}`}>
                  <TableCell className="font-medium">{u.full_name}</TableCell>
                  <TableCell dir="ltr" className="text-start font-mono text-sm">{u.username}</TableCell>
                  <TableCell>
                    <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-semibold", u.role === "admin" ? "bg-violet-100 text-violet-800" : "bg-emerald-100 text-emerald-800")}>
                      {u.role === "admin" ? t("admin") : t("worker")}
                    </span>
                  </TableCell>
                  <TableCell>
                    <button
                      type="button"
                      disabled={self || patch.isPending}
                      onClick={() => patch.mutate({ id: u.id, body: { active: !u.active } })}
                      data-testid={`admin-user-toggle-status-${u.username}`}
                      className="inline-flex items-center gap-2 disabled:opacity-50"
                      title={u.active ? t("deactivate") : t("activate")}
                    >
                      <span className={cn("relative inline-flex h-6 w-11 items-center rounded-full transition-colors duration-200", u.active ? "bg-green-500" : "bg-stone-300")}>
                        <span className={cn("inline-block size-5 rounded-full bg-white shadow transition-transform duration-200", u.active ? "translate-x-5 rtl:-translate-x-5" : "translate-x-0.5 rtl:-translate-x-0.5")} />
                      </span>
                      <span className={cn("text-xs font-semibold", u.active ? "text-green-700" : "text-stone-500")} data-testid={`user-status-${u.username}`}>
                        {u.active ? t("active") : t("inactive")}
                      </span>
                    </button>
                  </TableCell>
                  <TableCell className="text-xs text-stone-500" dir="ltr">{fmtDate(u.created_at)}</TableCell>
                  <TableCell className="text-end">
                    <div className="flex justify-end gap-2">
                    <Button size="sm" variant="outline" onClick={() => setEditUser(u)} data-testid={`admin-user-edit-${u.username}`} className="rounded-lg">
                      <Pencil className="size-4" /> {t("edit_user")}
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => setPwUser(u)} data-testid={`admin-user-password-${u.username}`} className="rounded-lg">
                      <KeyRound className="size-4" /> {t("change_password")}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={self || del.isPending}
                      onClick={() => { if (window.confirm(t("confirm_delete_user"))) del.mutate(u.id); }}
                      data-testid={`admin-user-delete-${u.username}`}
                      className="rounded-lg border-red-200 text-red-600 hover:bg-red-50"
                    >
                      <Trash2 className="size-4" /> {t("delete_user")}
                    </Button>
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
      <UserDialog open={creating} onClose={() => setCreating(false)} />
      <PasswordDialog user={pwUser} onClose={() => setPwUser(null)} />
      <EditUserDialog user={editUser} onClose={() => setEditUser(null)} />
    </div>
  );
}

function NumericConventionsPanel() {
  const { lang, errMsg } = useI18n();
  const ar = lang === "ar";
  const qc = useQueryClient();
  const appSettings = useQuery({ queryKey: ["settings"], queryFn: () => apiGet<AppSettings>("/settings") });
  const standardSample = "1 234,567";
  const currentSample = appSettings.data?.numeric_format_sample ?? standardSample;
  const saveStandard = useMutation({
    mutationFn: () => apiPut<AppSettings>("/settings", { ...appSettings.data!, numeric_format_sample: standardSample }),
    onSuccess: async () => {
      toast.success(ar ? "تم اعتماد معيار الدينار والمليم" : "Norme dinar/millime appliquée");
      await qc.invalidateQueries({ queryKey: ["settings"] });
    },
    onError: (error) => toast.error(errMsg(error)),
  });
  const rows = [
    [ar ? "العملة" : "Devise", "TND", ar ? "الدينار التونسي هو وحدة الحساب." : "Le dinar tunisien est l’unité de compte."],
    [ar ? "قبل الفاصلة" : "Avant la virgule", ar ? "الدينار" : "Dinars", ar ? "كل ما قبل الفاصلة يمثل الدينار." : "Tout ce qui précède la virgule représente les dinars."],
    [ar ? "بعد الفاصلة" : "Après la virgule", "000", ar ? "ثلاث خانات تمثل المليم." : "Trois chiffres représentent les millimes."],
    [ar ? "فاصل الآلاف" : "Séparateur des milliers", "Espace", ar ? "مثال: 1 234,567" : "Exemple : 1 234,567"],
    [ar ? "الفاصل العشري" : "Séparateur décimal", ",", ar ? "الفاصلة تفصل الدينار عن المليم." : "La virgule sépare les dinars des millimes."],
    [ar ? "التحويل" : "Conversion", "1 TND = 1 000 millimes", ar ? "لا يُعامل المليم كأنه دينار." : "Les millimes ne sont jamais interprétés comme des dinars."],
    [ar ? "الحساب والتخزين" : "Calcul et stockage", ar ? "قيمة رقمية" : "Valeur numérique", ar ? "تُجرى الحسابات بالقيم الرقمية، ثم يتم تنسيقها عند العرض فقط." : "Les calculs utilisent les valeurs numériques ; le formatage intervient uniquement à l’affichage."],
  ];
  return (
    <section className="overflow-hidden rounded-2xl border border-emerald-200 bg-white shadow-sm" data-testid="numeric-conventions-panel">
      <div className="border-b border-emerald-100 bg-emerald-50 px-5 py-4">
        <h2 className="text-lg font-bold text-emerald-950">{ar ? "قاعدة العملة والأرقام المعتمدة" : "Règle monétaire et numérique de l’application"}</h2>
        <p className="mt-1 text-sm text-emerald-800">{ar ? "هذه قاعدة موحّدة وثابتة للتطبيق العادي وGestion commerciale والفواتير والتقارير." : "Cette règle unique s’applique à l’application principale, à la Gestion commerciale, aux factures et aux rapports."}</p>
      </div>
      <div className="space-y-3 border-b border-stone-100 p-5">
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-sm text-stone-600">{ar ? "النموذج المعتمد:" : "Format de référence :"}</span>
          <span dir="ltr" className="rounded-lg bg-emerald-50 px-3 py-2 font-mono text-xl font-bold text-emerald-800">{standardSample}</span>
          {appSettings.isLoading ? <span className="text-xs text-stone-500">{ar ? "جارٍ التحقق من الإعدادات…" : "Vérification des paramètres…"}</span> :
            currentSample !== standardSample ? <Button type="button" disabled={saveStandard.isPending || !appSettings.data} onClick={() => saveStandard.mutate()} className="bg-emerald-700 hover:bg-emerald-800">{saveStandard.isPending ? (ar ? "جارٍ الحفظ…" : "Enregistrement…") : (ar ? "اعتماد المعيار في التطبيق" : "Appliquer la norme à l’application")}</Button> :
            <span className="text-xs font-medium text-emerald-700">{ar ? "المعيار محفوظ في الإعدادات" : "Norme enregistrée dans les paramètres"}</span>}
        </div>
        <p className="text-sm text-stone-600">{ar ? "أمثلة: 1,500 = دينار واحد و500 مليم · 12,050 = 12 ديناراً و50 مليماً · 1 200,000 = 1 200 دينار." : "Exemples : 1,500 = 1 dinar et 500 millimes · 12,050 = 12 dinars et 50 millimes · 1 200,000 = 1 200 dinars."}</p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[680px] text-sm">
          <thead className="bg-stone-50 text-start text-stone-600"><tr><th className="px-4 py-3 font-semibold">{ar ? "البند" : "Règle"}</th><th className="px-4 py-3 font-semibold">{ar ? "المعيار" : "Norme"}</th><th className="px-4 py-3 font-semibold">{ar ? "التوضيح" : "Précision"}</th></tr></thead>
          <tbody>{rows.map(([name, value, detail]) => <tr key={name} className="border-t border-stone-100 align-top"><td className="px-4 py-3 font-semibold text-stone-800">{name}</td><td className="px-4 py-3 font-mono font-semibold text-emerald-800" dir="ltr">{value}</td><td className="px-4 py-3 text-stone-600">{detail}</td></tr>)}</tbody>
        </table>
      </div>
      <div className="border-t border-amber-100 bg-amber-50 px-5 py-3 text-sm text-amber-900">{ar ? "هذا معيار عرض موحّد. لا يغيّر الأرصدة أو العمليات أو البيانات التاريخية." : "Cette norme harmonise l’affichage sans modifier les soldes, les opérations ni les données historiques."}</div>
    </section>
  );
}

function FullResetPanel() {
  const { lang, errMsg } = useI18n();
  const ar = lang === "ar";
  const qc = useQueryClient();
  const [confirmation, setConfirmation] = useState("");
  const [selectedCollections, setSelectedCollections] = useState<string[]>([]);
  const [selectionInitialized, setSelectionInitialized] = useState(false);
  const preview = useQuery({
    queryKey: ["admin", "reset-preview"],
    queryFn: () => apiGet<{ collections: Record<string, number>; total_documents: number; preserved: string[] }>("/admin/reset/preview"),
  });
  const names: Record<string, string> = {
    loads: ar ? "الحمولات" : "Chargements",
    lab: ar ? "تحاليل المخبر" : "Analyses laboratoire",
    invoices: ar ? "فواتير التطبيق العادي" : "Factures Oro Verde",
    clients: ar ? "الحرفاء" : "Clients",
    sms_log: ar ? "سجل الرسائل" : "Journal SMS",
    commercial_suppliers: ar ? "المزودون" : "Fournisseurs GS",
    commercial_buyers: ar ? "حرفاء GS" : "Acheteurs GS",
    commercial_custody_owners: ar ? "أصحاب الحمولات المحفوظة" : "Propriétaires en garde",
    commercial_olive_purchases: ar ? "مشتريات الزيتون" : "Achats d’olives",
    commercial_oil_purchase_documents: ar ? "وثائق شراء الزيت" : "Achats d’huile",
    commercial_oil_purchase_payments: ar ? "دفعات المشتريات" : "Paiements des achats",
    commercial_sales: ar ? "المبيعات" : "Ventes",
    commercial_sales_invoices: ar ? "فواتير GS" : "Factures GS",
    commercial_sale_payments: ar ? "دفعات المبيعات" : "Paiements des ventes",
    commercial_production_runs: ar ? "عمليات الإنتاج" : "Productions",
    commercial_lots: ar ? "الدفعات والمخزون" : "Lots et stocks",
    commercial_stock_movements: ar ? "حركات المخزون" : "Mouvements de stock",
    commercial_stock_balances: ar ? "أرصدة المخزون" : "Soldes de stock",
    commercial_internal_movements: ar ? "التحويلات" : "Transferts",
    commercial_quality_assessments: ar ? "تحاليل الجودة" : "Analyses qualité",
    commercial_preproduction_samples: ar ? "عينات ما قبل الإنتاج" : "Échantillons préproduction",
    commercial_customer_custody_receipts: ar ? "استلام حمولات الحرفاء" : "Réceptions en garde",
    commercial_customer_custody_releases: ar ? "إرجاع حمولات الحرفاء" : "Restitutions en garde",
    commercial_sale_returns: ar ? "مرتجعات المبيعات" : "Retours de ventes",
    commercial_sale_return_rejections: ar ? "رفض المرتجعات" : "Rejets de retours",
    commercial_buyer_return_rejections: ar ? "رفض مرتجعات المشترين" : "Rejets retours acheteurs",
    commercial_credit_notes: ar ? "إشعارات الدائن" : "Avoirs",
    commercial_buyer_credit_ledger: ar ? "دفتر أرصدة المشترين" : "Grand livre acheteurs",
    commercial_buyer_credit_applications: ar ? "تسويات الأرصدة" : "Affectations de crédits",
    commercial_payment_reversals: ar ? "عكس الدفعات" : "Annulations de paiements",
    commercial_quality_releases: ar ? "قرارات تحرير الجودة" : "Décisions qualité",
    commercial_pump_runtime: ar ? "حالة المضخات المؤقتة" : "État temporaire des pompes",
    commercial_audit_events: ar ? "سجل التدقيق GS" : "Journal d’audit GS",
    accounting_treasury_movements: ar ? "حركات الخزينة" : "Mouvements de trésorerie",
    accounting_treasury_movement_events: ar ? "أحداث حركات الخزينة" : "Historique des mouvements de trésorerie",
    accounting_treasury_accounts: ar ? "تعريفات الصندوق والبنوك" : "Comptes de caisse et banques",
    accounting_treasury_account_events: ar ? "سجل تغييرات حسابات الخزينة" : "Historique des comptes de trésorerie",
    commercial_supplier_olive_purchase_payments: ar ? "دفعات شراء الزيتون من المزوّدين" : "Paiements des achats d’olives fournisseurs",
    workforce_worker_payments: ar ? "دفعات ورواتب العمال" : "Paiements et salaires des employés",
    workforce_worker_payroll_periods: ar ? "فترات الرواتب" : "Périodes de paie",
    commercial_direct_load_purchases: ar ? "شراءات مباشرة مرتبطة بالحمولات" : "Achats directs liés aux chargements",
    load_intake_idempotency: ar ? "سجلات منع تكرار التحميل" : "Clés anti-doublon des chargements",
    commercial_olive_reception_idempotency: ar ? "سجلات منع تكرار استقبال الزيتون" : "Clés anti-doublon des réceptions d’olives",
    backup_numeric_policy_20261110_invoices: ar ? "نسخ الفواتير التشغيلية" : "Archives opérationnelles des factures",
    backup_numeric_policy_20261110_loads: ar ? "نسخ التحميلات التشغيلية" : "Archives opérationnelles des chargements",
  };
  const collections = Object.keys(preview.data?.collections ?? {});
  const resetGroups = [
    {
      id: "invoices-payments",
      title: ar ? "الفواتير والدفوعات" : "Factures et paiements",
      keys: ["invoices", "commercial_sales_invoices", "commercial_sale_payments", "commercial_oil_purchase_payments", "commercial_supplier_olive_purchase_payments", "workforce_worker_payments", "workforce_worker_payroll_periods", "commercial_payment_reversals", "commercial_credit_notes", "commercial_buyer_credit_ledger", "commercial_buyer_credit_applications"],
    },
    {
      id: "purchases-sales",
      title: ar ? "شراء الزيتون والزيت والمبيعات" : "Achats d’olives, d’huile et ventes",
      keys: ["commercial_olive_purchases", "commercial_oil_purchase_documents", "commercial_sales", "commercial_direct_load_purchases", "commercial_sale_returns", "commercial_sale_return_rejections", "commercial_buyer_return_rejections", "commercial_customer_custody_receipts", "commercial_customer_custody_releases"],
    },
    {
      id: "treasury-movements",
      title: ar ? "حركات الخزينة والصندوق والبنوك" : "Mouvements de trésorerie, caisse et banques",
      keys: ["accounting_treasury_movements", "accounting_treasury_movement_events"],
    },
    {
      id: "treasury-accounts",
      title: ar ? "تعريفات حسابات الخزينة والبنوك نفسها" : "Définitions des comptes de trésorerie et banques",
      keys: ["accounting_treasury_accounts", "accounting_treasury_account_events"],
    },
    {
      id: "production-stock",
      title: ar ? "الإنتاج والعصر والمخزون والتحويلات" : "Production, trituration, stocks et transferts",
      keys: ["loads", "lab", "commercial_production_runs", "commercial_lots", "commercial_stock_movements", "commercial_stock_balances", "commercial_internal_movements", "commercial_quality_assessments", "commercial_preproduction_samples", "commercial_quality_releases", "commercial_pump_runtime"],
    },
    {
      id: "related-records",
      title: ar ? "سجلات العمليات المرتبطة" : "Registres liés aux opérations",
      keys: ["load_intake_idempotency", "commercial_olive_reception_idempotency", "sms_log", "backup_numeric_policy_20261110_invoices", "backup_numeric_policy_20261110_loads"],
    },
  ].map((group) => ({ ...group, keys: group.keys.filter((key) => collections.includes(key)) }));
  const groupedKeys = new Set(resetGroups.flatMap((group) => group.keys));
  const otherKeys = collections.filter((key) => !groupedKeys.has(key));
  const selectedCount = selectedCollections.length;
  const allSelected = collections.length > 0 && collections.every((key) => selectedCollections.includes(key));
  const selectedTotal = selectedCollections.reduce((sum, key) => sum + (preview.data?.collections?.[key] ?? 0), 0);
  const reset = useMutation({
    mutationFn: () => apiPost<{ ok: boolean; deleted: Record<string, number> }>("/admin/reset", {
      confirmation, selected_collections: selectedCollections,
    }),
    onSuccess: async () => {
      toast.success(ar ? "تم حذف العناصر المحددة بنجاح. بقية البيانات والإعدادات محفوظة." : "Les éléments sélectionnés ont été supprimés. Les autres données et paramètres sont conservés.");
      setConfirmation("");
      await qc.invalidateQueries();
      await preview.refetch();
    },
    onError: (error) => toast.error(errMsg(error)),
  });
  useEffect(() => {
    if (preview.data && !selectionInitialized) {
      setSelectedCollections(Object.keys(preview.data.collections).filter((key) => key !== "commercial_audit_events"));
      setSelectionInitialized(true);
    }
  }, [preview.data, selectionInitialized]);
  const toggleCollection = (key: string, checked: boolean) => {
    setSelectedCollections((current) => checked ? [...current.filter((item) => item !== key), key] : current.filter((item) => item !== key));
    setConfirmation("");
  };
  return (
    <section className="space-y-5 rounded-2xl border border-red-200 bg-white p-5 shadow-sm" data-testid="full-reset-panel">
      <div className="flex items-start gap-3">
        <div className="grid size-11 shrink-0 place-items-center rounded-xl bg-red-100 text-red-700"><Trash2 className="size-5" /></div>
        <div>
          <h2 className="text-lg font-bold text-red-900">{ar ? "اختيار البيانات المراد حذفها" : "Sélectionner les données à supprimer"}</h2>
          <p className="mt-1 text-sm text-stone-600">{ar ? "اختر كل عنصر تريد مسحه بشكل مستقل. العناصر غير المحددة ستبقى كما هي." : "Cochez individuellement les éléments à effacer. Tout élément non sélectionné sera conservé."}</p>
        </div>
      </div>
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
        <p className="font-semibold">{ar ? "تبقى محفوظة دائماً" : "Toujours conservés"}</p>
        <p className="mt-1">{ar ? "الإعدادات، المستخدمون وصلاحياتهم، الموسم، الخزانات، المواقع، الأصناف، إعدادات المضخات، ملفات شاشة TV، وعدادات الأكواد والفواتير. لا يتم حذفها بهذا القسم." : "Paramètres, utilisateurs et droits, campagne, cuves, emplacements, variétés, configuration des pompes, médias TV et compteurs de codes/factures ne sont jamais supprimés par cette fonction."}</p>
      </div>
      <div className="rounded-xl border border-stone-200 p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-semibold">{ar ? "حدد العناصر" : "Éléments à supprimer"}</h3>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="outline" size="sm" disabled={!collections.length} onClick={() => { setSelectedCollections(allSelected ? [] : collections); setConfirmation(""); }} data-testid="reset-select-all">
              {allSelected ? (ar ? "إلغاء تحديد الكل" : "Tout désélectionner") : (ar ? "تحديد الكل" : "Tout sélectionner")}
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={() => preview.refetch()} disabled={preview.isFetching}>{ar ? "تحديث المعاينة" : "Actualiser"}</Button>
          </div>
        </div>
        {preview.isLoading ? <p className="text-sm text-stone-500">{ar ? "جارٍ حساب السجلات..." : "Calcul des documents…"}</p> :
          preview.isError ? <p className="text-sm text-red-700">{ar ? "تعذر تحميل المعاينة." : "Impossible de charger l’aperçu."}</p> :
          <div className="space-y-4">
            {resetGroups.filter((group) => group.keys.length > 0).map((group) => (
              <section key={group.id} className="rounded-xl border border-stone-200 p-3" data-testid={`reset-group-${group.id}`}>
                <h4 className="mb-3 font-semibold text-stone-800">{group.title}</h4>
                <div className="grid gap-2 sm:grid-cols-2">
                  {group.keys.map((key) => {
                    const checked = selectedCollections.includes(key);
                    const count = preview.data?.collections[key] ?? 0;
                    return <label key={key} className={cn("flex cursor-pointer items-center justify-between gap-3 rounded-lg border px-3 py-2 text-sm transition-colors", checked ? "border-red-200 bg-red-50" : "border-stone-200 bg-stone-50")}>
                      <span className="flex min-w-0 items-center gap-3"><input type="checkbox" checked={checked} onChange={(e) => toggleCollection(key, e.target.checked)} className="size-4 shrink-0 accent-red-700" /><span>{names[key] ?? key}</span></span>
                      <strong className="font-mono tabular-nums">{count.toLocaleString()}</strong>
                    </label>;
                  })}
                </div>
              </section>
            ))}
            {otherKeys.length > 0 && <section className="rounded-xl border border-stone-200 p-3">
              <h4 className="mb-3 font-semibold text-stone-800">{ar ? "سجلات أخرى" : "Autres registres"}</h4>
              <div className="grid gap-2 sm:grid-cols-2">
                {otherKeys.map((key) => {
                  const checked = selectedCollections.includes(key);
                  const count = preview.data?.collections[key] ?? 0;
                  return <label key={key} className={cn("flex cursor-pointer items-center justify-between gap-3 rounded-lg border px-3 py-2 text-sm transition-colors", checked ? "border-red-200 bg-red-50" : "border-stone-200 bg-stone-50")}>
                    <span className="flex min-w-0 items-center gap-3"><input type="checkbox" checked={checked} onChange={(e) => toggleCollection(key, e.target.checked)} className="size-4 shrink-0 accent-red-700" /><span>{names[key] ?? key}</span></span>
                    <strong className="font-mono tabular-nums">{count.toLocaleString()}</strong>
                  </label>;
                })}
              </div>
            </section>}
            <div className="flex items-center justify-between rounded-lg border border-red-200 bg-red-50 px-3 py-3 text-sm font-bold text-red-900">
              <span>{ar ? `العناصر المحددة: ${selectedCount}` : `Éléments sélectionnés : ${selectedCount}`}</span>
              <span className="font-mono tabular-nums">{selectedTotal.toLocaleString()} {ar ? "سجل" : "documents"}</span>
            </div>
          </div>}
      </div>
      <div className="space-y-2">
        <Label htmlFor="full-reset-confirm">{ar ? "للتأكيد، اكتب RESET" : "Pour confirmer, saisissez RESET"}</Label>
        <Input id="full-reset-confirm" data-testid="full-reset-confirm-input" value={confirmation} onChange={(e) => setConfirmation(e.target.value)} autoComplete="off" className="max-w-sm font-mono" placeholder="RESET" />
      </div>
      <Button type="button" data-testid="full-reset-submit" disabled={confirmation !== "RESET" || selectedCollections.length === 0 || reset.isPending || preview.isLoading || preview.isError} onClick={() => {
        if (window.confirm(ar ? `تأكيد نهائي: سيتم حذف ${selectedCount} عنصر/عناصر محددة فقط، بإجمالي ${selectedTotal} سجل. هل تريد المتابعة؟` : `Confirmation finale : seuls les ${selectedCount} éléments sélectionnés (${selectedTotal} documents) seront supprimés. Continuer ?`)) reset.mutate();
      }} className="bg-red-700 text-white hover:bg-red-800">
        <Trash2 className="me-2 size-4" />{reset.isPending ? (ar ? "جارٍ الحذف..." : "Suppression…") : (ar ? "حذف العناصر المحددة" : "Supprimer les éléments sélectionnés")}
      </Button>
      <p className="text-xs text-stone-500">{ar ? "الحذف نهائي. لن يتم حذف أي عنصر غير محدد، ولا يحدث أي حذف بمجرد فتح الصفحة أو نشر التعديل." : "La suppression est définitive. Aucun élément non coché ne sera supprimé. Aucun effacement ne se produit à l’ouverture de la page ou au déploiement."}</p>
    </section>
  );
}

function CounterResetPanel() {
  const { lang, errMsg } = useI18n();
  const ar = lang === "ar";
  const qc = useQueryClient();
  const [selected, setSelected] = useState<string[]>([]);
  const [initialized, setInitialized] = useState(false);
  const preview = useQuery({
    queryKey: ["admin", "reset-counter-preview"],
    queryFn: () => apiGet<{ counters: Array<{
      key: string; source?: "oroverde" | "gs"; season_code: string; document_type: string;
      current_sequence: number; first_code: string;
      conflict: { collection: string; record_id?: string } | null;
      can_reset: boolean;
    }> }>("/admin/reset/counters/preview"),
  });
  const counters = preview.data?.counters ?? [];
  const selectable = counters.filter((item) => item.can_reset).map((item) => item.key);
  const allSelected = selectable.length > 0 && selectable.every((key) => selected.includes(key));
  useEffect(() => {
    if (preview.data && !initialized) {
      setSelected(preview.data.counters.filter((item) => item.can_reset).map((item) => item.key));
      setInitialized(true);
    }
  }, [preview.data, initialized]);
  const reset = useMutation({
    mutationFn: () => apiPost<{ ok: boolean; reset: Array<{ season_code: string; document_type: string; next_code: string }> }>(
      "/admin/reset/counters", { selected_counters: selected }, 60000,
    ),
    onSuccess: async (result) => {
      toast.success(ar
        ? `تمت إعادة تعيين ${result.reset.length} عداداً. أول كود جديد يبدأ بالرقم 1 (0001 في GS).`
        : `${result.reset.length} compteur(s) réinitialisé(s). Le premier nouveau code commence par 1 (0001 pour GS).`);
      setSelected([]);
      await qc.invalidateQueries();
      await preview.refetch();
    },
    onError: (error) => toast.error(errMsg(error)),
  });
  const toggle = (key: string, checked: boolean) => {
    setSelected((current) => checked ? [...current.filter((item) => item !== key), key] : current.filter((item) => item !== key));
  };
  const labels: Record<string, string> = {
    BATCH: ar ? "كود تتبع الدفعات (A)" : "Traçabilité des lots (A)",
    FAC: ar ? "فواتير GS (F)" : "Factures GS (F)",
    ACH: ar ? "المشتريات" : "Achats",
    MVT: ar ? "الحركات" : "Mouvements",
    PROD: ar ? "الإنتاج" : "Production",
    VTE: ar ? "المبيعات" : "Ventes",
    PAY: ar ? "الدفعات المالية" : "Paiements",
    INT: ar ? "التحويلات الداخلية" : "Transferts internes",
    RET: ar ? "المرتجعات" : "Retours",
  };
  return (
    <section className="space-y-5 rounded-2xl border border-amber-200 bg-white p-5 shadow-sm" data-testid="counter-reset-panel">
      <div className="flex items-start gap-3">
        <div className="grid size-11 shrink-0 place-items-center rounded-xl bg-amber-100 text-amber-800"><CalendarRange className="size-5" /></div>
        <div>
          <h2 className="text-lg font-bold text-amber-950">{ar ? "إعادة تعيين عدادات الأكواد" : "Réinitialisation des compteurs"}</h2>
          <p className="mt-1 text-sm text-stone-600">{ar ? "اختر كل عداد على حدة. لا يتم حذف أي سجل أو تعديل أي كود قديم." : "Sélectionnez chaque compteur indépendamment. Aucun dossier n’est supprimé et aucun ancien code n’est modifié."}</p>
        </div>
      </div>
      <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
        <p className="font-semibold">{ar ? "تنبيه مهم" : "Attention — fonctionnement"}</p>
        <p className="mt-1">{ar
          ? "بعد إعادة التعيين سيكون أول رقم هو 1 (0001 في أكواد GS). إذا كان أول كود موجوداً مسبقاً، يمنع النظام إعادة تعيين ذلك العداد. أكواد Oroverde وGS تظهر هنا، ومعرفات الحرفاء والمزودين UUID ولن تتغير."
          : "Après réinitialisation, le premier numéro sera 1 (0001 pour les codes GS). Si ce premier code existe déjà, le compteur concerné sera bloqué. Les compteurs Oroverde et GS sont affichés ici. Les identifiants clients et fournisseurs sont des UUID et ne changent pas."}</p>
      </div>
      <div className="rounded-xl border border-stone-200 p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-semibold">{ar ? "العدادات المتاحة" : "Compteurs disponibles"}</h3>
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="outline" disabled={!selectable.length} onClick={() => setSelected(allSelected ? [] : selectable)}>
              {allSelected ? (ar ? "إلغاء تحديد الكل" : "Tout désélectionner") : (ar ? "تحديد الكل" : "Tout sélectionner")}
            </Button>
            <Button type="button" size="sm" variant="outline" disabled={preview.isFetching} onClick={() => preview.refetch()}>
              {ar ? "تحديث" : "Actualiser"}
            </Button>
          </div>
        </div>
        {preview.isLoading ? <p className="text-sm text-stone-500">{ar ? "جارٍ تحميل العدادات..." : "Chargement des compteurs…"}</p> :
          preview.isError ? <p className="text-sm text-red-700">{ar ? "تعذر تحميل العدادات." : "Impossible de charger les compteurs."}</p> :
          counters.length === 0 ? <p className="text-sm text-stone-500">{ar ? "لا توجد عدادات تجارية مهيأة." : "Aucun compteur commercial initialisé."}</p> :
          <div className="grid gap-2 sm:grid-cols-2">
            {counters.map((item) => {
              const checked = selected.includes(item.key);
              return <label key={item.key} className={cn("flex items-start justify-between gap-3 rounded-lg border px-3 py-3 text-sm", item.can_reset ? checked ? "cursor-pointer border-amber-300 bg-amber-50" : "cursor-pointer border-stone-200 bg-stone-50" : "cursor-not-allowed border-red-200 bg-red-50 opacity-90")}>
                <span className="flex min-w-0 items-start gap-3">
                  <input type="checkbox" checked={checked} disabled={!item.can_reset} onChange={(e) => toggle(item.key, e.target.checked)} className="mt-1 size-4 shrink-0 accent-amber-700" />
                  <span className="min-w-0">
                    <span className="block font-semibold text-stone-800">{item.source === "oroverde" ? (ar ? "حمولات Oroverde" : "Chargements Oroverde") : (labels[item.document_type] ?? item.document_type)} · {item.season_code}</span>
                    <span className="mt-1 block font-mono text-xs text-amber-900">{item.first_code}</span>
                    {!item.can_reset && <span className="mt-1 block text-xs text-red-700">{ar ? `الكود موجود مسبقاً في ${item.conflict?.collection}` : `Code déjà utilisé dans ${item.conflict?.collection}`}</span>}
                  </span>
                </span>
                <span className="shrink-0 text-right text-xs text-stone-500">
                  <span className="block">{ar ? "القيمة الحالية" : "Valeur actuelle"}</span>
                  <strong className="font-mono text-sm text-stone-800">{item.current_sequence}</strong>
                </span>
              </label>;
            })}
          </div>}
        <p className="mt-3 text-xs text-stone-500">{ar ? `العدادات المحددة: ${selected.length} / ${selectable.length} قابلة لإعادة التعيين` : `Compteurs sélectionnés : ${selected.length} / ${selectable.length} réinitialisables`}</p>
      </div>
      <Button type="button" disabled={!selected.length || reset.isPending || preview.isLoading || preview.isError} onClick={() => {
        const message = ar
          ? `تأكيد إعادة تعيين ${selected.length} عداداً؟ الأكواد القديمة ستبقى كما هي، وأول كود جديد لكل عداد سيبدأ بالرقم 1 (0001 في GS).`
          : `Confirmer la remise à zéro de ${selected.length} compteur(s) ? Les anciens codes resteront inchangés et le premier nouveau code commencera par 1 (0001 pour GS).`;
        if (window.confirm(message)) reset.mutate();
      }} className="bg-amber-700 text-white hover:bg-amber-800">
        {reset.isPending ? (ar ? "جارٍ التصفير..." : "Réinitialisation…") : (ar ? "إعادة تعيين العدادات المحددة" : "Réinitialiser les compteurs sélectionnés")}
      </Button>
    </section>
  );
}

export default function SettingsPage() {
  const { t, lang } = useI18n();
  const [searchParams] = useSearchParams();
  const initialTab = searchParams.get("tab") === "analytics" ? "analytics" : "users";
  const me = useMe();
  if (me.data && me.data.role !== "admin") {
    return (
      <div className="flex items-center gap-3 rounded-2xl border border-red-200 bg-red-50 p-6 text-red-800" data-testid="admin-only-notice">
        <ShieldAlert /> {t("admin_only")}
      </div>
    );
  }
  return (
    <div className="space-y-5">
      <Link to="/manager" data-testid="settings-manager-dashboard-link" className="group flex items-center gap-4 rounded-2xl border border-slate-700 bg-[#101C2B] p-4 text-white shadow-md transition-colors hover:bg-[#17283B]">
        <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-teal-400/15 text-teal-300"><LayoutDashboard className="size-6" /></span>
        <span className="min-w-0 flex-1"><span className="block font-bold">{lang === "ar" ? "لوحة المدير" : "Tableau de bord du directeur"}</span><span className="mt-1 block text-sm text-slate-300">{lang === "ar" ? "مراقبة العمال والإنتاج والمشتريات والمبيعات والمحاسبة من شاشة واحدة" : "Suivi des employés, de la production, des achats, des ventes et de la comptabilité sur un seul écran"}</span></span>
        <span className="text-teal-300 transition-transform group-hover:-translate-x-1">←</span>
      </Link>
      <Tabs defaultValue={initialTab}>
        <PageHeader title={t("settings")} accent="bg-violet-500" right={
          <div className="flex w-full min-w-0 -translate-y-8 justify-end self-start">
        <TabsList className="grid w-1/2 grid-cols-6 gap-2 bg-transparent p-0">
          <TabsTrigger value="users" data-testid="settings-tab-users" aria-label="users" title="users" className="flex min-h-10 min-w-0 flex-col items-center justify-center gap-0 rounded-lg border px-0.5 py-0.5 text-center text-[9px] font-semibold leading-tight shadow-sm transition-all border-sky-200 bg-sky-50 text-sky-800 hover:bg-sky-100 data-[state=active]:border-sky-600 data-[state=active]:bg-sky-600 data-[state=active]:text-white">
            <span className="grid size-4 place-items-center"><Users className="size-3 stroke-[2.2]" /></span><span className="break-words text-[9px] font-semibold">Utilisateurs</span></TabsTrigger>
          <TabsTrigger value="tariff" data-testid="settings-tab-tariff" aria-label="tariff" title="tariff" className="flex min-h-10 min-w-0 flex-col items-center justify-center gap-0 rounded-lg border px-0.5 py-0.5 text-center text-[9px] font-semibold leading-tight shadow-sm transition-all border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 data-[state=active]:border-emerald-600 data-[state=active]:bg-emerald-600 data-[state=active]:text-white">
            <span className="grid size-4 place-items-center"><Coins className="size-3 stroke-[2.2]" /></span><span className="break-words text-[9px] font-semibold">Tarif</span></TabsTrigger>
          <TabsTrigger value="tanks" data-testid="settings-tab-tanks" aria-label="tanks" title="tanks" className="flex min-h-10 min-w-0 flex-col items-center justify-center gap-0 rounded-lg border px-0.5 py-0.5 text-center text-[9px] font-semibold leading-tight shadow-sm transition-all border-cyan-200 bg-cyan-50 text-cyan-800 hover:bg-cyan-100 data-[state=active]:border-cyan-600 data-[state=active]:bg-cyan-600 data-[state=active]:text-white">
            <span className="grid size-4 place-items-center"><Warehouse className="size-3 stroke-[2.2]" /></span><span className="break-words text-[9px] font-semibold">Cuves</span></TabsTrigger>
          <TabsTrigger value="commercial-status" data-testid="settings-tab-commercial-status" aria-label="commercial-status" title="commercial-status" className="flex min-h-10 min-w-0 flex-col items-center justify-center gap-0 rounded-lg border px-0.5 py-0.5 text-center text-[9px] font-semibold leading-tight shadow-sm transition-all border-violet-200 bg-violet-50 text-violet-800 hover:bg-violet-100 data-[state=active]:border-violet-600 data-[state=active]:bg-violet-600 data-[state=active]:text-white">
            <span className="grid size-4 place-items-center"><ShieldAlert className="size-3 stroke-[2.2]" /></span><span className="break-words text-[9px] font-semibold">Module commercial</span></TabsTrigger>
          <TabsTrigger value="scale" data-testid="settings-tab-scale" aria-label="scale" title="scale" className="flex min-h-10 min-w-0 flex-col items-center justify-center gap-0 rounded-lg border px-0.5 py-0.5 text-center text-[9px] font-semibold leading-tight shadow-sm transition-all border-sky-200 bg-sky-50 text-sky-800 hover:bg-sky-100 data-[state=active]:border-sky-600 data-[state=active]:bg-sky-600 data-[state=active]:text-white">
            <span className="grid size-4 place-items-center"><Scale className="size-3 stroke-[2.2]" /></span><span className="break-words text-[9px] font-semibold">Balance</span></TabsTrigger>
          <TabsTrigger value="pumps" data-testid="settings-tab-pumps" aria-label="pumps" title="pumps" className="flex min-h-10 min-w-0 flex-col items-center justify-center gap-0 rounded-lg border px-0.5 py-0.5 text-center text-[9px] font-semibold leading-tight shadow-sm transition-all border-orange-200 bg-orange-50 text-orange-800 hover:bg-orange-100 data-[state=active]:border-orange-600 data-[state=active]:bg-orange-600 data-[state=active]:text-white">
            <span className="grid size-4 place-items-center"><Fuel className="size-3 stroke-[2.2]" /></span><span className="break-words text-[9px] font-semibold">Pompes</span></TabsTrigger>
          <TabsTrigger value="sms" data-testid="settings-tab-sms" aria-label="sms" title="sms" className="flex min-h-10 min-w-0 flex-col items-center justify-center gap-0 rounded-lg border px-0.5 py-0.5 text-center text-[9px] font-semibold leading-tight shadow-sm transition-all border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100 data-[state=active]:border-amber-600 data-[state=active]:bg-amber-600 data-[state=active]:text-white">
            <span className="grid size-4 place-items-center"><MessageSquareText className="size-3 stroke-[2.2]" /></span><span className="break-words text-[9px] font-semibold">SMS</span></TabsTrigger>
          <TabsTrigger value="campaign" data-testid="settings-tab-campaign" aria-label="campaign" title="campaign" className="flex min-h-10 min-w-0 flex-col items-center justify-center gap-0 rounded-lg border px-0.5 py-0.5 text-center text-[9px] font-semibold leading-tight shadow-sm transition-all border-pink-200 bg-pink-50 text-pink-800 hover:bg-pink-100 data-[state=active]:border-pink-600 data-[state=active]:bg-pink-600 data-[state=active]:text-white">
            <span className="grid size-4 place-items-center"><CalendarRange className="size-3 stroke-[2.2]" /></span><span className="break-words text-[9px] font-semibold">Campagne</span></TabsTrigger>
          <TabsTrigger value="audit" data-testid="settings-tab-audit" aria-label="audit" title="audit" className="flex min-h-10 min-w-0 flex-col items-center justify-center gap-0 rounded-lg border px-0.5 py-0.5 text-center text-[9px] font-semibold leading-tight shadow-sm transition-all border-indigo-200 bg-indigo-50 text-indigo-800 hover:bg-indigo-100 data-[state=active]:border-indigo-600 data-[state=active]:bg-indigo-600 data-[state=active]:text-white">
            <span className="grid size-4 place-items-center"><ClipboardList className="size-3 stroke-[2.2]" /></span><span className="break-words text-[9px] font-semibold">Audit</span></TabsTrigger>
          <TabsTrigger value="employee-permissions" data-testid="settings-tab-employee-permissions" aria-label="employee-permissions" title="employee-permissions" className="flex min-h-10 min-w-0 flex-col items-center justify-center gap-0 rounded-lg border px-0.5 py-0.5 text-center text-[9px] font-semibold leading-tight shadow-sm transition-all border-rose-200 bg-rose-50 text-rose-800 hover:bg-rose-100 data-[state=active]:border-rose-600 data-[state=active]:bg-rose-600 data-[state=active]:text-white">
            <span className="grid size-4 place-items-center"><ShieldAlert className="size-3 stroke-[2.2]" /></span><span className="break-words text-[9px] font-semibold">Droits des employés</span></TabsTrigger>
          <TabsTrigger value="full-reset" data-testid="settings-tab-full-reset" aria-label="full-reset" title="full-reset" className="flex min-h-10 min-w-0 flex-col items-center justify-center gap-0 rounded-lg border px-0.5 py-0.5 text-center text-[9px] font-semibold leading-tight shadow-sm transition-all border-red-200 bg-red-50 text-red-800 hover:bg-red-100 data-[state=active]:border-red-600 data-[state=active]:bg-red-600 data-[state=active]:text-white">
            <span className="grid size-4 place-items-center"><Trash2 className="size-3 stroke-[2.2]" /></span><span className="break-words text-[9px] font-semibold">Réinitialisation</span></TabsTrigger>
          <TabsTrigger value="login-image" data-testid="settings-tab-login-image" aria-label="login-image" title="login-image" className="flex min-h-10 min-w-0 flex-col items-center justify-center gap-0 rounded-lg border px-0.5 py-0.5 text-center text-[9px] font-semibold leading-tight shadow-sm transition-all border-teal-200 bg-teal-50 text-teal-800 hover:bg-teal-100 data-[state=active]:border-teal-600 data-[state=active]:bg-teal-600 data-[state=active]:text-white">
            <span className="grid size-4 place-items-center"><LogIn className="size-3 stroke-[2.2]" /></span><span className="break-words text-[9px] font-semibold">Image de connexion</span></TabsTrigger>
          <TabsTrigger value="analytics" data-testid="settings-tab-analytics" aria-label="analytics" title="analytics" className="flex min-h-10 min-w-0 flex-col items-center justify-center gap-0 rounded-lg border px-0.5 py-0.5 text-center text-[9px] font-semibold leading-tight shadow-sm transition-all border-cyan-200 bg-cyan-50 text-cyan-800 hover:bg-cyan-100 data-[state=active]:border-cyan-600 data-[state=active]:bg-cyan-600 data-[state=active]:text-white">
            <span className="grid size-4 place-items-center"><BarChart3 className="size-3 stroke-[2.2]" /></span><span className="break-words text-[9px] font-semibold">Analyse & Intelligence</span></TabsTrigger>
        </TabsList>
          </div>
        } />
        
        <TabsContent value="users">
          <div className="space-y-5"><div className="grid grid-cols-1 gap-5 lg:grid-cols-2"><NavigationRevealSettings /><VisualEditorButtonSettings /></div><UsersPanel /></div>
        </TabsContent>
        <TabsContent value="tariff"><div className="space-y-6"><PriceForm /><NumericConventionsPanel /></div></TabsContent>
        <TabsContent value="commercial-status"><div className="space-y-5"><CommercialModuleStatus /><CommercialOpeningBalanceSettings /></div></TabsContent>
        <TabsContent value="tanks"><CommercialTanksSettings /></TabsContent>
        <TabsContent value="pumps"><PumpSettings /></TabsContent>
        <TabsContent value="scale"><ScaleSettings /></TabsContent>
                <TabsContent value="sms"><div className="space-y-6"><div className="grid grid-cols-1 items-start gap-6 sm:grid-cols-2"><div className="min-w-0 sm:col-start-2 sm:row-start-1"><TwilioSettings /></div><div className="min-w-0 sm:col-start-1 sm:row-start-1"><TunisieSmsSettings /></div></div><SmsSettings /></div></TabsContent>
        <TabsContent value="campaign"><CampaignSettings /></TabsContent>
        <TabsContent value="employee-permissions"><EmployeePermissionsPanel /></TabsContent>
        <TabsContent value="audit"><Audit /></TabsContent>
        <TabsContent value="login-image"><LoginImageSettings /></TabsContent>
        <TabsContent value="full-reset"><div className="space-y-6"><FullResetPanel /><CounterResetPanel /></div></TabsContent>
        <TabsContent value="analytics"><Analytics /></TabsContent>
      </Tabs>
    </div>
  );
}
