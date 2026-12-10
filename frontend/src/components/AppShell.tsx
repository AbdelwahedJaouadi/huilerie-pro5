import { useEffect, useState } from "react";
import { Navigate, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  FlaskConical,
  Layers,
  LayoutDashboard,
  PlusCircle,
  Search,
  Settings,
  Droplets,
  Languages,
  BookUser,
  BarChart3,
  MessageSquareText,
  Ban,
  Tv,
  ReceiptText,
  CalendarCheck,
  Warehouse,
  Clock3,
  Volume2,
  VolumeX,
  Menu,
  ChevronDown,
  LogOut,
  Sun,
  Moon,
  Monitor,
  Check,
  ArrowLeft,
  CircleHelp,
  Info,
  X,
} from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { API_ORIGIN, apiGet, apiPut, getDeviceId } from "@/lib/api";
import type { MillInfo, Stats } from "@/lib/types";
import { useI18n } from "@/lib/i18n";
import { useMe } from "@/lib/useMe";
import SeasonSwitcher from "@/components/SeasonSwitcher";
import { cn } from "@/lib/utils";
import { ThemeProvider, useTheme } from "@/lib/theme";
import { endSession } from "@/lib/session";
import VisualEditor from "@/components/VisualEditor";

// Menu-only labels (page titles keep their own wording).
const MENU_LABEL: Partial<Record<string, "menu_dashboard" | "menu_search" | "menu_sms">> = {
  dashboard: "menu_dashboard",
  search: "menu_search",
  sms: "menu_sms",
};

const NAV = [
  { to: "/", key: "dashboard", icon: LayoutDashboard, id: "nav-dashboard", color: "text-lime-300" },
  { to: "/intake", key: "intake", icon: PlusCircle, id: "nav-intake", color: "text-emerald-300" },
  { to: "/search", key: "search", icon: Search, id: "nav-search", color: "text-sky-300" },
  { to: "/loads", key: "loads", icon: Layers, id: "nav-loads", color: "text-amber-300" },
  { to: "/lab", key: "lab", icon: FlaskConical, id: "nav-lab", color: "text-cyan-300" },
  { to: "/clients", key: "clients", icon: BookUser, id: "nav-clients", color: "text-teal-300" },
  { to: "/factures", key: "factures", icon: ReceiptText, id: "nav-factures", color: "text-amber-300" },
  { to: "/reports", key: "reports", icon: BarChart3, id: "nav-reports", color: "text-fuchsia-300", admin: true },
  { to: "/workforce", key: "workforce", icon: CalendarCheck, id: "nav-workforce", color: "text-indigo-300", admin: true },
  { to: "/sms", key: "sms", icon: MessageSquareText, id: "nav-sms", color: "text-pink-300" },
  { to: "/cancellations", key: "cancellations", icon: Ban, id: "nav-cancellations", color: "text-red-300", admin: true },
  { to: "/tv-admin", key: "tv", icon: Tv, id: "nav-tv-screen", color: "text-orange-300" },

  { to: "/settings", key: "settings", icon: Settings, id: "nav-settings", color: "text-violet-300", admin: true },
] as const;

export function LangToggle({ className }: { className?: string }) {
  const { lang, setLang } = useI18n();
  const other = lang === "fr" ? "ar" : "fr";
  return (
    <button
      type="button"
      data-testid={`lang-option-${other}`}
      onClick={() => setLang(other)}
      className={cn("inline-flex h-8 items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 font-semibold text-stone-800 shadow-sm transition-colors duration-200 hover:bg-stone-50", className)}
    >
      <Languages className="size-3.5 text-stone-600" />
      <span lang={other}>{other === "ar" ? "العربية" : "Français"}</span>
    </button>
  );
}

function BottomNav({ isAdmin, revealEnabled, pendingLabCount, premium }: { isAdmin: boolean; revealEnabled: boolean; pendingLabCount: number | undefined; premium: boolean }) {
  const { t, lang } = useI18n();
  return (
    <div className={cn("no-print hidden lg:block group fixed inset-x-0 bottom-0 z-40", revealEnabled ? "h-3" : "")}>
      <nav
        data-testid="bottom-nav"
        className={cn(cn("absolute inset-x-0 bottom-0 translate-y-1 shadow-[0_-8px_24px_rgba(20,35,22,0.20)] backdrop-blur-xl transition-opacity duration-700 ease-in-out motion-reduce:transition-none", premium ? "border-t border-emerald-900/10 bg-[#FFFDF5]/95" : "border-t border-[#CFE3C4]/30 bg-[#1E2B20]/80"), revealEnabled ? "opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto" : "opacity-100")}
      >
        <div
          className="mx-auto flex w-full max-w-none items-stretch justify-between gap-1 overflow-x-auto overscroll-x-contain px-1 py-1 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden"
          style={{ WebkitOverflowScrolling: "touch", touchAction: "pan-x" }}
        >
          {NAV.filter((n) => !("admin" in n) || isAdmin).map((n) => (
            <NavLink
              key={n.to}
              to={n.to}
              end={n.to === "/"}
              data-testid={n.id}
              className={({ isActive }) => cn(
                "group flex min-h-[3.8rem] min-w-[4.75rem] flex-none flex-col items-center justify-center gap-1 rounded-lg border-2 px-1 py-1.5 text-[12px] font-semibold transition-[background-color,border-color,color] duration-200",
                isActive ? (premium ? "border-emerald-700 bg-emerald-800 text-white shadow-md" : "border-[#CFE3C4] bg-[#2C4A30]/95 text-white") : (premium ? "border-transparent text-[#29432A] hover:bg-emerald-50 hover:text-emerald-900" : "border-transparent text-[#C9D4C6] hover:bg-white/10 hover:text-white"),
              )}
            >
              <span className="relative inline-flex">
                <n.icon className={cn("size-6 stroke-[2] transition-all duration-200 group-hover:-translate-y-0.5", n.color)} />
                {n.key === "lab" && (pendingLabCount ?? 0) > 0 && (
                  <span
                    data-testid="nav-lab-pending-count"
                    aria-label={lang === "ar" ? `${pendingLabCount} دفعات في انتظار التحليل` : `${pendingLabCount} lots en attente d’analyse`}
                    className="absolute -right-2 -top-2 inline-flex h-4 min-w-4 items-center justify-center rounded-full border border-[#1E2B20] bg-red-600 px-1 text-[10px] font-bold leading-none text-white shadow-sm"
                  >
                    {pendingLabCount}
                  </span>
                )}
              </span>
              <span className="hidden whitespace-nowrap sm:inline">{n.key === "factures" ? (lang === "ar" ? "الفواتير" : "Factures") : t(MENU_LABEL[n.key] ?? n.key)}</span>
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  );
}

function CommercialHeaderMenu({ lang }: { lang: string }) {
  const ar = lang === "ar";
  const location = useLocation();
  const selectedTab = new URLSearchParams(location.search).get("tab") || "procurement";
  const [open, setOpen] = useState(false);
  const items = [
    { label: ar ? "المشتريات" : "Achats", tab: "procurement" },
    { label: ar ? "الإنتاج" : "Production", tab: "production" },
    { label: ar ? "التحويلات" : "Transferts", tab: "transfers" },
    { label: ar ? "المبيعات" : "Ventes", tab: "sales" },
    { label: ar ? "المحاسبة" : "Comptabilité", tab: "accounting" },
  ];
  return (
    <div className="relative shrink-0" data-testid="commercial-header-menu">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={ar ? "فتح قائمة GS" : "Ouvrir le menu GS"}
        data-testid="commercial-menu-trigger"
        onClick={() => setOpen((value) => !value)}
        className="inline-flex items-center gap-2 rounded-lg border border-emerald-300 bg-emerald-800 px-3 py-2 text-sm font-extrabold tracking-wide text-white shadow-sm transition-colors hover:bg-emerald-900"
      >
        GS
        <ChevronDown className={cn("size-4 transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <>
          <button
            type="button"
            aria-label={ar ? "إغلاق قائمة GS" : "Fermer le menu GS"}
            className="fixed inset-0 z-30 cursor-default"
            onClick={() => setOpen(false)}
          />
          <nav
            role="menu"
            aria-label={ar ? "صفحات الإدارة التجارية" : "Navigation Gestion commerciale"}
            className="absolute left-0 top-full z-40 mt-2 min-w-48 overflow-hidden rounded-xl border border-emerald-200 bg-white p-1.5 shadow-xl shadow-stone-900/15"
          >
            {items.map((item) => (
              <NavLink
                key={item.tab}
                to={`/commercial?tab=${item.tab}`}
                role="menuitem"
                data-testid={`commercial-menu-${item.tab}`}
                onClick={() => setOpen(false)}
                aria-current={selectedTab === item.tab ? "page" : undefined}
                className={cn(
                  "block whitespace-nowrap rounded-lg px-3 py-2.5 text-sm font-semibold transition-colors",
                  selectedTab === item.tab
                    ? "bg-emerald-700 text-white shadow-sm"
                    : "text-stone-800 hover:bg-emerald-50 hover:text-emerald-900"
                )}
              >
                {item.label}
              </NavLink>
            ))}
          </nav>
        </>
      )}
    </div>
  );
}
function MobileNavigation({ isAdmin, lang }: { isAdmin: boolean; lang: string }) {
  const [open, setOpen] = useState(false);
  const [gsOpen, setGsOpen] = useState(true);
  const ar = lang === "ar";
  const { t } = useI18n();
  const gsItems = [
    { label: ar ? "المشتريات" : "Achats", tab: "procurement" },
    { label: ar ? "الإنتاج" : "Production", tab: "production" },
    { label: ar ? "التحويلات" : "Transferts", tab: "transfers" },
    { label: ar ? "المبيعات" : "Ventes", tab: "sales" },
    { label: ar ? "المحاسبة" : "Comptabilité", tab: "accounting" },
  ];
  return (
    <>
      <button type="button" aria-label={ar ? "فتح القائمة الرئيسية" : "Ouvrir le menu principal"} aria-expanded={open} aria-controls="mobile-primary-navigation" data-testid="mobile-navigation-trigger" onClick={() => setOpen(true)} className="grid size-9 shrink-0 place-items-center rounded-lg border border-stone-200 bg-white text-stone-800 shadow-sm md:hidden">
        <Menu className="size-5" />
      </button>
      {open && (
        <div className="fixed inset-0 z-[80] md:hidden" data-testid="mobile-navigation-overlay">
          <button type="button" aria-label={ar ? "إغلاق القائمة" : "Fermer le menu"} className="absolute inset-0 bg-black/45" onClick={() => setOpen(false)} />
          <nav id="mobile-primary-navigation" aria-label={ar ? "القائمة الرئيسية" : "Navigation principale"} dir={ar ? "rtl" : "ltr"} className={cn("absolute inset-y-0 w-[min(86vw,21rem)] overflow-y-auto bg-[#F9F8F3] p-4 shadow-2xl", ar ? "right-0" : "left-0")}>
            <div className="mb-4 flex items-center justify-between border-b border-stone-200 pb-3">
              <span className="text-base font-bold text-stone-900">{ar ? "القائمة الرئيسية" : "Menu principal"}</span>
              <button type="button" aria-label={ar ? "إغلاق" : "Fermer"} onClick={() => setOpen(false)} className="grid size-9 place-items-center rounded-lg text-stone-600 hover:bg-stone-200"><X className="size-5" /></button>
            </div>
            <div className="space-y-1">
              <section className="mb-2 overflow-hidden rounded-xl border border-emerald-200 bg-white" data-testid="mobile-gs-section">
                <button type="button" aria-expanded={gsOpen} data-testid="mobile-gs-toggle" onClick={() => setGsOpen((value) => !value)} className="flex min-h-12 w-full items-center justify-between bg-emerald-800 px-3 py-2 text-sm font-bold text-white">
                  <span>GS</span>
                  <ChevronDown className={cn("size-4 transition-transform", gsOpen && "rotate-180")} />
                </button>
                {gsOpen && (
                  <div className="space-y-0.5 p-1.5">
                    {gsItems.map((item) => (
                      <NavLink key={item.tab} to={`/commercial?tab=${item.tab}`} data-testid={`mobile-gs-${item.tab}`} onClick={() => setOpen(false)} className={({ isActive }) => cn("block rounded-lg px-3 py-2.5 text-sm font-semibold", isActive ? "bg-emerald-700 text-white" : "text-stone-800 hover:bg-emerald-50")}>
                        {item.label}
                      </NavLink>
                    ))}
                  </div>
                )}
              </section>
              {NAV.filter((n) => !("admin" in n) || isAdmin).map((n) => (
                <NavLink key={n.to} to={n.to} end={n.to === "/"} data-testid={`mobile-${n.id}`} onClick={() => setOpen(false)} className={({ isActive }) => cn("flex min-h-12 items-center gap-3 rounded-xl px-3 py-2 text-sm font-semibold transition-colors", isActive ? "bg-[#1F3A24] text-white shadow-sm" : "text-stone-800 hover:bg-emerald-50")}>
                  <n.icon className={cn("size-5 shrink-0", n.color)} />
                  <span>{n.key === "factures" ? (ar ? "الفواتير" : "Factures") : t(MENU_LABEL[n.key] ?? n.key)}</span>
                </NavLink>
              ))}
            </div>
          </nav>
        </div>
      )}
    </>
  );
}

function HeaderAppearanceMenu() {
  const { mode, setMode } = useTheme();
  const { lang } = useI18n();
  const mill = useQuery({ queryKey: ["mill"], queryFn: () => apiGet<MillInfo>("/mill") });
  const millLogo = mill.isError ? undefined : mill.data?.mill_logo;
  const ar = lang === "ar";
  const [open, setOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const options = [
    { value: "light" as const, label: ar ? "الوضع الفاتح" : "Mode clair", Icon: Sun },
    { value: "dark" as const, label: ar ? "الوضع الداكن" : "Mode sombre", Icon: Moon },
    { value: "system" as const, label: ar ? "الوضع التلقائي" : "Mode automatique", Icon: Monitor },
  ];
  return (
    <div className="relative shrink-0" data-testid="header-appearance-menu">
      <button
        type="button"
        aria-label={ar ? "اختيار المظهر" : "Choisir le thème"}
        aria-haspopup="menu"
        aria-expanded={open}
        data-testid="header-appearance-trigger"
        onClick={() => setOpen((value) => !value)}
        className="grid size-8 place-items-center rounded-lg border border-stone-200 bg-white text-stone-700 shadow-sm transition-colors hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-800"
      >
        <Menu className="size-4" />
      </button>
      {open && (
        <>
          <button type="button" aria-label={ar ? "إغلاق القائمة" : "Fermer le menu"} className="fixed inset-0 z-30 cursor-default" onClick={() => setOpen(false)} />
          <div role="menu" aria-label={ar ? "المظهر" : "Apparence"} className="absolute left-0 top-full z-40 mt-2 w-52 rounded-xl border border-stone-200 bg-white p-1.5 shadow-xl shadow-stone-900/10">
            {options.map(({ value, label, Icon }) => (
              <button
                key={value}
                type="button"
                role="menuitemradio"
                aria-checked={mode === value}
                data-testid={`header-theme-${value}`}
                onClick={() => { setMode(value); setOpen(false); }}
                className={cn(
                  "flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-start text-sm transition-colors",
                  mode === value ? "bg-indigo-50 font-semibold text-indigo-900" : "text-stone-700 hover:bg-stone-50"
                )}
              >
                <Icon className="size-4 shrink-0" />
                <span className="flex-1">{label}</span>
                {mode === value && <Check className="size-4 text-indigo-700" />}
              </button>
            ))}
            <div className="my-1 border-t border-stone-100" />
            <button
              type="button"
              role="menuitem"
              data-testid="header-about-menu-item"
              onClick={() => { setOpen(false); setAboutOpen(true); }}
              className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-start text-sm font-medium text-stone-700 transition-colors hover:bg-indigo-50 hover:text-indigo-900"
            >
              <Info className="size-4 shrink-0" />
              <span>{ar ? "حول التطبيق" : "À propos"}</span>
            </button>
          </div>
        </>
      )}
      {aboutOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-stone-950/45 p-4" data-testid="header-about-overlay">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="header-about-title"
            data-testid="header-about-dialog"
            className="w-full max-w-sm rounded-2xl border border-stone-200 bg-white p-6 text-center shadow-2xl"
          >
            <button
              type="button"
              aria-label={ar ? "إغلاق" : "Fermer"}
              data-testid="header-about-close"
              onClick={() => setAboutOpen(false)}
              className="float-end grid size-8 place-items-center rounded-lg text-stone-500 transition-colors hover:bg-stone-100 hover:text-stone-900"
            >
              <X className="size-4" />
            </button>
            <div className="mx-auto mb-3 grid size-16 place-items-center overflow-hidden rounded-2xl border border-stone-200 bg-white">
              {millLogo ? (
                <img src={millLogo} alt={mill.data?.mill_name || "Oro Verde"} data-testid="header-about-company-logo" className="size-full object-contain" />
              ) : (
                <Droplets className="size-7 text-[#1F3A24]" />
              )}
            </div>
            <h2 id="header-about-title" className="text-xl font-bold text-stone-900">{mill.data?.mill_name || "Oro Verde"}</h2>
            <p className="mt-2 text-xs font-semibold tracking-wide text-stone-500" data-testid="header-about-creator">Created by ABDELWAHED JAOUADI</p>
            <p className="mt-1 text-sm font-semibold text-stone-600">{ar ? "إدارة معصرة الزيتون" : "Gestion de l’huilerie"}</p>
            <div className="mt-4 rounded-xl bg-stone-50 px-4 py-3 text-sm text-stone-700">
              <p>{ar ? "الإصدار: Pro5" : "Version : Pro5"}</p>
            </div>
            <p className="mt-4 text-xs text-stone-500">
              © 2026 Oro Verde. {ar ? "جميع الحقوق محفوظة." : "Tous droits réservés."}
            </p>
            <Button type="button" onClick={() => setAboutOpen(false)} className="mt-5 w-full bg-[#1F3A24] text-white hover:bg-[#2C4A30]">
              {ar ? "إغلاق" : "Fermer"}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function Brand({ nonTerminated }: { nonTerminated: number | undefined }) {
  const { t, lang } = useI18n();
  const mill = useQuery({ queryKey: ["mill"], queryFn: () => apiGet<MillInfo>("/mill") });
  const m = mill.isError ? undefined : mill.data;

  // Build a square, safe-area app icon so iOS never crops a non-square campaign logo.
  useEffect(() => {
    const logo = m?.mill_logo;
    const iconLinks = Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel~="icon"]'));
    const appleLink = document.querySelector<HTMLLinkElement>('link[rel="apple-touch-icon"]');
    if (!logo) {
      for (const link of iconLinks) if (link.dataset.defaultHref) link.href = link.dataset.defaultHref;
      if (appleLink?.dataset.defaultHref) appleLink.href = appleLink.dataset.defaultHref;
      return;
    }

    const image = new Image();
    image.onload = () => {
      const size = 512;
      const canvas = document.createElement("canvas");
      canvas.width = size;
      canvas.height = size;
      const context = canvas.getContext("2d");
      if (!context) return;

      // A solid dark olive background plus 14% safe padding keeps the whole logo
      // visible inside iOS's rounded icon mask, even when the uploaded image is rectangular.
      context.fillStyle = "#10180f";
      context.fillRect(0, 0, size, size);
      const safeSize = size * 0.72;
      const scale = Math.min(safeSize / image.naturalWidth, safeSize / image.naturalHeight);
      const width = image.naturalWidth * scale;
      const height = image.naturalHeight * scale;
      context.drawImage(image, (size - width) / 2, (size - height) / 2, width, height);

      const appIcon = canvas.toDataURL("image/png");
      for (const link of iconLinks) link.href = appIcon;
      if (appleLink) appleLink.href = appIcon;
    };
    image.src = logo;
  }, [m?.mill_logo]);

  return (
    <div className="flex items-center gap-2" data-testid="header-brand">
      {m?.mill_logo ? (
        <img src={m.mill_logo} alt="" data-testid="header-brand-logo" className="size-8 rounded-lg bg-white object-contain shadow-md shadow-green-950/10" />
      ) : (
        <div className="grid size-10 place-items-center rounded-xl bg-[#1F3A24] shadow-md shadow-green-950/20">
          <Droplets className="size-5 text-amber-400" />
        </div>
      )}
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <div className="font-heading text-base font-bold leading-tight text-stone-900" data-testid="header-brand-name">{m?.mill_name || t("app_name")}</div>
          <div
            data-testid="header-non-terminated"
            title="كل الحمولات التي لم تنتهِ من العصر"
            className="flex shrink-0 items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-amber-950 shadow-sm"
            aria-live="polite"
          >
            <Clock3 className="size-3.5 text-amber-700" />
            <span className="text-xs font-semibold">{lang === "ar" ? "غير منتهية" : "Non terminé"}</span>
            <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-amber-600 px-1.5 py-0.5 text-[11px] font-bold leading-none text-white">
              {nonTerminated ?? "—"}
            </span>
          </div>
        </div>
        <div className="hidden text-sm text-stone-500 sm:block">{t("app_tagline")}</div>
      </div>
    </div>
  );
}

export default function AppShell() {
  const location = useLocation();
  const isCommercialWorkspace = location.pathname.startsWith("/commercial");
  const me = useMe();
  const { t, lang } = useI18n();
  const [navRevealEnabled, setNavRevealEnabled] = useState(() => localStorage.getItem("oroverde-nav-reveal") === "true");
  const [visualEditorButtonVisible, setVisualEditorButtonVisible] = useState(() => localStorage.getItem("oroverde-visual-editor-button-visible") !== "false");
  const [dashboardPremium, setDashboardPremium] = useState(() => localStorage.getItem("oroverde-dashboard-theme") === "premium");
  useEffect(() => { if (localStorage.getItem("oroverde-theme-default-v1") !== "done") { localStorage.setItem("oroverde-dashboard-theme", "classic"); localStorage.setItem("oroverde-theme-default-v1", "done"); setDashboardPremium(false); window.dispatchEvent(new Event("oroverde-dashboard-theme-change")); } }, []);
  useEffect(() => { const sync = () => setNavRevealEnabled(localStorage.getItem("oroverde-nav-reveal") === "true"); window.addEventListener("oroverde-nav-reveal-change", sync); window.addEventListener("storage", sync); return () => { window.removeEventListener("oroverde-nav-reveal-change", sync); window.removeEventListener("storage", sync); }; }, []);
  useEffect(() => { const sync = () => setVisualEditorButtonVisible(localStorage.getItem("oroverde-visual-editor-button-visible") !== "false"); window.addEventListener("oroverde-visual-editor-visibility-change", sync); window.addEventListener("storage", sync); return () => { window.removeEventListener("oroverde-visual-editor-visibility-change", sync); window.removeEventListener("storage", sync); }; }, []);
  useEffect(() => { const sync = () => setDashboardPremium(localStorage.getItem("oroverde-dashboard-theme") === "premium"); window.addEventListener("oroverde-dashboard-theme-change", sync); window.addEventListener("storage", sync); return () => { window.removeEventListener("oroverde-dashboard-theme-change", sync); window.removeEventListener("storage", sync); }; }, []);
  const queryClient = useQueryClient();
  const tvControl = useQuery({
    queryKey: ["tv-control"],
    queryFn: () => apiGet<{ sound_enabled: boolean }>("/tv/control"),
    refetchInterval: 5_000,
  });
  const tvSoundMutation = useMutation({
    mutationFn: (sound_enabled: boolean) => apiPut<{ sound_enabled: boolean }>("/tv/control", { sound_enabled }),
    onSuccess: (data) => queryClient.setQueryData(["tv-control"], data),
  });
  const todayLoads = useQuery({
    queryKey: ["stats"],
    queryFn: () => apiGet<Stats>("/stats"),
    refetchInterval: 30_000,
  });
  const pendingLabLots = useQuery({
    queryKey: ["header-lab-pending-lots"],
    queryFn: async () => {
      const [lots, assessments, customerLoads, labAnalyses] = await Promise.all([
        apiGet<Array<Record<string, any>>>("/commercial/v1/lots?limit=500"),
        apiGet<Array<Record<string, any>>>("/commercial/v1/quality-assessments?limit=500"),
        apiGet<Array<Record<string, any>>>("/loads?limit=500"),
        apiGet<Array<Record<string, any>>>("/lab"),
      ]);
      const assessedCodes = new Set(assessments.map((assessment) => String(assessment.batch_code || assessment.sample_reference || "").trim().toUpperCase()).filter(Boolean));
      const pendingGsCount = lots.filter((lot) => lot.product_kind === "OLIVE" && lot.status === "OPEN" && lot.batch_code && !assessedCodes.has(String(lot.batch_code).trim().toUpperCase())).length;
      const analysedLoadIds = new Set(labAnalyses.map((analysis) => String(analysis.load_id)));
      const pendingCustomerCount = customerLoads.filter((load) =>
        // Match the laboratory page: finished or delivered customer loads are no longer pending.
        !load.lab && ["pending", "pressing"].includes(String(load.status))
        && !analysedLoadIds.has(String(load.id))
      ).length;
      return pendingGsCount + pendingCustomerCount;
    },
    refetchInterval: 30_000,
    retry: false,
  });

  // Keep every authenticated device in sync, regardless of the page it is viewing.
  useEffect(() => {
    if (!me.data) return;

    let disposed = false;
    let reconnectTimer: number | undefined;
    let heartbeatTimer: number | undefined;
    let retryDelay = 1_000;
    let socket: WebSocket | undefined;

    const connect = () => {
      if (disposed) return;
      const wsOrigin = API_ORIGIN.replace(/^http/, "ws");
      const currentSocket = new WebSocket(`${wsOrigin}/api/realtime?device_id=${encodeURIComponent(getDeviceId())}`);
      socket = currentSocket;

      currentSocket.onopen = () => {
        retryDelay = 1_000;
        // Re-sync after initial connection and every reconnect.
        void queryClient.invalidateQueries();
        heartbeatTimer = window.setInterval(() => {
          if (currentSocket.readyState === WebSocket.OPEN) currentSocket.send("ping");
        }, 25_000);
      };

      currentSocket.onmessage = (event) => {
        try {
          const message = JSON.parse(String(event.data)) as {
            type?: string;
            code?: string;
            olive_kg?: string | number;
            party_type?: string;
            party_name?: string;
          };
          if (message.type === "data_changed") {
            void queryClient.invalidateQueries();
          } else if (message.type === "olive_purchase_created") {
            const weight = Number(message.olive_kg);
            const weightLabel = Number.isFinite(weight) && weight > 0
              ? `${weight.toLocaleString(lang === "ar" ? "ar-TN" : "fr-FR")} kg`
              : "";
            const partyType = message.party_type === "CUSTOMER"
              ? (lang === "ar" ? "حريف" : "client")
              : (lang === "ar" ? "مزوّد" : "fournisseur");
            const partyName = String(message.party_name || "");
            const code = String(message.code || "");
            toast.success(
              lang === "ar" ? `شراء زيتون من ${partyType}: ${partyName}` : `Achat d’olives auprès du ${partyType} : ${partyName}`,
              { description: [code, weightLabel].filter(Boolean).join(" · "), duration: 9000 },
            );
          } else if (message.type === "load_created") {
            const weight = Number(message.olive_kg);
            const details = [
              message.code ? `N° ${message.code}` : "",
              Number.isFinite(weight) && weight > 0 ? `${weight.toLocaleString(lang === "ar" ? "ar-TN" : "fr-FR")} kg` : "",
            ].filter(Boolean).join(" · ");
            toast.success(
              lang === "ar" ? "حمولة زيتون جديدة دخلت المعصرة" : "Nouvelle charge d’olives reçue à l’huilerie",
              { description: details || undefined, duration: 9000 }
            );
          }
        } catch {
          // Ignore malformed or non-event messages.
        }
      };

      currentSocket.onclose = () => {
        if (heartbeatTimer !== undefined) window.clearInterval(heartbeatTimer);
        heartbeatTimer = undefined;
        if (!disposed) {
          reconnectTimer = window.setTimeout(connect, retryDelay);
          retryDelay = Math.min(retryDelay * 2, 30_000);
        }
      };

      currentSocket.onerror = () => currentSocket.close();
    };

    connect();
    return () => {
      disposed = true;
      if (reconnectTimer !== undefined) window.clearTimeout(reconnectTimer);
      if (heartbeatTimer !== undefined) window.clearInterval(heartbeatTimer);
      socket?.close();
    };
  }, [me.data, queryClient]);

  if (me.isPending) {
    return (
      <div className="grid min-h-screen place-items-center bg-[#F9F8F3]" role="status" aria-label={lang === "ar" ? "التحقق من الجلسة" : "Vérification de la session"}>
        <div className="text-center text-stone-600">
          <Droplets className="mx-auto mb-3 size-8 text-lime-700" />
          <p>{lang === "ar" ? "جارٍ التحقق من الجلسة…" : "Vérification de la session…"}</p>
        </div>
      </div>
    );
  }
  if (me.isError || !me.data) return <Navigate to="/login" replace state={{ from: `${location.pathname}${location.search}${location.hash}` }} />;
  const user = me.data;
  const isAdmin = user?.role === "admin";

  return (
    <ThemeProvider userId={user.id}>
    <div className="min-h-screen bg-[#EAF3FF]">
      <div>
        <div className={cn("group fixed inset-x-0 top-0 z-50", navRevealEnabled ? "h-3" : "")}>
        <header className={cn("app-topbar-header border-b border-stone-200/70 bg-[#F9F8F3]/95 shadow-sm backdrop-blur-none transition-opacity duration-700 ease-in-out motion-reduce:transition-none", navRevealEnabled ? "opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto" : "opacity-100")}>
          <div className="relative mx-auto flex max-w-7xl items-center gap-2 px-3 py-1 md:px-6">
            <div dir="ltr" className="flex min-w-0 flex-1 items-center gap-3">
              <div className="flex min-w-0 flex-col items-start gap-0.5" data-testid="commercial-header-section">
                <div className="hidden md:block">
                  <CommercialHeaderMenu lang={lang} />
                </div>
                <div className="md:hidden">
                  <MobileNavigation isAdmin={isAdmin} lang={lang} />
                </div>
              </div>
              <Brand nonTerminated={todayLoads.data?.non_terminated} />
            </div>
<div className="ms-auto flex items-center gap-2">
              {user && <SeasonSwitcher isAdmin={isAdmin} />}
              {user && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={tvSoundMutation.isPending || tvControl.isPending}
                  onClick={() => tvSoundMutation.mutate(!(tvControl.data?.sound_enabled ?? false))}
                  title={lang === "ar" ? (tvControl.data?.sound_enabled ? "إيقاف صوت شاشة التلفاز" : "تشغيل صوت شاشة التلفاز") : (tvControl.data?.sound_enabled ? "Désactiver le son sur l’écran TV" : "Activer le son sur l’écran TV")}
                  aria-label={lang === "ar" ? (tvControl.data?.sound_enabled ? "إيقاف صوت شاشة التلفاز" : "تشغيل صوت شاشة التلفاز") : (tvControl.data?.sound_enabled ? "Désactiver le son sur l’écran TV" : "Activer le son sur l’écran TV")}
                  data-testid="tv-remote-sound-toggle"
                  className={cn("h-8 gap-1 rounded-lg px-2", tvControl.data?.sound_enabled ? "border-emerald-300 bg-emerald-50 text-emerald-800" : "border-stone-200 bg-white text-stone-600")}
                >
                  {tvControl.data?.sound_enabled ? <Volume2 className="size-4" /> : <VolumeX className="size-4" />}
                  <span className="hidden text-xs font-semibold sm:inline">{lang === "ar" ? (tvControl.data?.sound_enabled ? "صوت التلفاز مفعّل" : "تشغيل صوت التلفاز") : (tvControl.data?.sound_enabled ? "Son TV activé" : "Activer le son TV")}</span>
                </Button>
              )}
              <LangToggle />
              <NavLink to="/help" data-testid="header-help" title={lang === "ar" ? "مساعدة" : "Aide"} aria-label={lang === "ar" ? "مساعدة" : "Aide"} className="grid size-8 shrink-0 place-items-center rounded-lg border border-sky-200 bg-sky-50 text-sky-800 shadow-sm transition-colors hover:bg-sky-100"><CircleHelp className="size-4" /></NavLink>
              {user && (
                <div className="hidden text-end leading-tight sm:block" data-testid="user-role-badge">
                  <div className="font-semibold text-stone-900">{user.full_name}</div>
                  <div className="text-sm text-stone-500">{!isAdmin && <>{t("worker")} · </>}<span dir="ltr">@{user.username}</span></div>
                </div>
              )}
              <HeaderAppearanceMenu />
              <Button type="button" variant="outline" size="icon" onClick={() => { void endSession(); }} title={lang === "ar" ? "إنهاء الجلسة" : "Fermer la session"} aria-label={lang === "ar" ? "إنهاء الجلسة" : "Fermer la session"} data-testid="header-logout" className="size-8 shrink-0 rounded-xl border-stone-200 bg-white text-stone-700 shadow-sm hover:border-red-300 hover:bg-red-50 hover:text-red-700"><LogOut className="size-4" /></Button>

            </div>
          </div>
        </header>
        </div>
        <div aria-hidden="true" className="h-12" />
        <main className="min-h-[calc(100vh-3rem)] bg-[#EAF3FF] px-4 pb-32 pt-6 md:px-8 md:pt-8">
          <Outlet />
        </main>
      </div>
      <BottomNav isAdmin={isAdmin} revealEnabled={false} pendingLabCount={pendingLabLots.data} premium={location.pathname === "/" && dashboardPremium} />
      {isAdmin && visualEditorButtonVisible && <VisualEditor />}
    </div>
    </ThemeProvider>
  );
}
