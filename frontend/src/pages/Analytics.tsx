import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Activity, AlertTriangle, BarChart3, CalendarDays, CheckCircle2, Droplets, Factory, RefreshCw, ReceiptText, ShoppingCart, Sprout, TrendingDown, TrendingUp, Users, Wallet } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { apiGet } from "@/lib/api";
import type { Load, RevenueReport, Stats, Varieties } from "@/lib/types";
import { fmtMoney, fmtNum, useI18n } from "@/lib/i18n";
import { useMe } from "@/lib/useMe";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

type Tab = "overview" | "commercial" | "financial" | "production" | "performance" | "reports";
const COLORS = ["#16834A", "#2563EB", "#D97706", "#7C3AED", "#0891B2", "#BE123C", "#64748B"];
const dateText = (value: string) => value ? new Intl.DateTimeFormat("fr-FR").format(new Date(value + "T12:00:00")) : "—";
const average = (values: number[]) => values.length ? values.reduce((sum, n) => sum + n, 0) / values.length : null;

function Panel({ title, icon: Icon, children, className = "" }: { title: string; icon: React.ElementType; children: React.ReactNode; className?: string }) {
  return <section className={`min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm ${className}`}>
    <div className="flex items-center gap-2 border-b border-slate-100 bg-[#12385D] px-4 py-3 text-sm font-bold text-white"><Icon className="size-4" />{title}</div>
    <div className="p-4">{children}</div>
  </section>;
}
function Metric({ title, value, hint, icon: Icon, tone }: { title: string; value: string; hint: string; icon: React.ElementType; tone: string }) {
  return <div className={`rounded-2xl border p-4 shadow-sm ${tone}`}>
    <div className="flex items-center justify-between gap-2 text-sm font-semibold"><span>{title}</span><Icon className="size-5 opacity-80" /></div>
    <div className="mt-2 text-2xl font-extrabold tabular-nums" dir="ltr">{value}</div>
    <div className="mt-1 text-xs opacity-70">{hint}</div>
  </div>;
}

export default function Analytics() {
  const { lang } = useI18n();
  const ar = lang === "ar";
  const me = useMe();
  const isAdmin = me.data?.role === "admin";
  const today = new Date();
  const todayIso = new Date(today.getTime() - today.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const seasonStart = `${today.getMonth() >= 8 ? today.getFullYear() : today.getFullYear() - 1}-09-01`;
  const [start, setStart] = useState(seasonStart);
  const [end, setEnd] = useState(todayIso);
  const [season, setSeason] = useState("all");
  const [variety, setVariety] = useState("all");
  const [tab, setTab] = useState<Tab>("overview");
  const loadsQuery = useQuery({ queryKey: ["analytics-loads-all-seasons"], queryFn: () => apiGet<Load[]>("/loads?season=all&limit=5000"), enabled: !!isAdmin, staleTime: 30_000 });
  const millVarietiesQuery = useQuery({ queryKey: ["analytics-mill-varieties"], queryFn: () => apiGet<Varieties>("/varieties"), enabled: !!isAdmin, staleTime: 60_000 });
  const statsQuery = useQuery({ queryKey: ["analytics-stats"], queryFn: () => apiGet<Stats>("/stats"), enabled: !!isAdmin, staleTime: 30_000 });
  const reportQuery = useQuery({
    queryKey: ["analytics-revenue", start, end],
    queryFn: () => apiGet<RevenueReport>(`/reports/revenue?period=monthly&start=${start}&end=${end}`),
    enabled: !!isAdmin && !!start && !!end && start <= end,
    retry: false,
  });
  const range = new URLSearchParams({ ...(start ? { start_date: start } : {}), ...(end ? { end_date: end } : {}) }).toString();
  const rangeSuffix = range ? `?${range}` : "";
  const accountingQuery = useQuery({ queryKey: ["analytics-accounting", start, end], queryFn: () => apiGet<any>(`/accounting/overview${rangeSuffix}`), enabled: !!isAdmin, retry: false, staleTime: 30_000 });
  const expensesQuery = useQuery({ queryKey: ["analytics-expenses", start, end], queryFn: () => apiGet<any[]>(`/accounting/expenses${rangeSuffix}`), enabled: !!isAdmin, retry: false, staleTime: 30_000 });
  const passiveQuery = useQuery({ queryKey: ["analytics-passive-incomes", start, end], queryFn: () => apiGet<any[]>(`/accounting/passive-incomes${rangeSuffix}`), enabled: !!isAdmin, retry: false, staleTime: 30_000 });
  const treasuryQuery = useQuery({ queryKey: ["analytics-treasury", start, end], queryFn: () => apiGet<any>(`/accounting/treasury/movements?limit=500&offset=0${range ? `&${range}` : ""}`), enabled: !!isAdmin, retry: false, staleTime: 20_000 });
  const workersQuery = useQuery({ queryKey: ["analytics-workers"], queryFn: () => apiGet<any>("/workforce/workers"), enabled: !!isAdmin, retry: false, staleTime: 30_000 });
  const attendanceQuery = useQuery({ queryKey: ["analytics-attendance", start, end], queryFn: () => apiGet<any>(`/workforce/attendance?start_date=${encodeURIComponent(start)}&end_date=${encodeURIComponent(end)}`), enabled: !!isAdmin && !!start && !!end && start <= end, retry: false, staleTime: 30_000 });
  const commercialSalesQuery = useQuery({ queryKey: ["analytics-gs-sales"], queryFn: () => apiGet<any>("/commercial/v1/sales-invoices?limit=500"), enabled: !!isAdmin, retry: false, staleTime: 30_000 });
  const commercialPurchasesQuery = useQuery({ queryKey: ["analytics-olive-purchases"], queryFn: () => apiGet<any>("/commercial/v1/olive-purchases?limit=500"), enabled: !!isAdmin, retry: false, staleTime: 30_000 });
  const productionRunsQuery = useQuery({ queryKey: ["analytics-production-runs"], queryFn: () => apiGet<any>("/commercial/v1/production-runs?limit=500"), enabled: !!isAdmin, retry: false, staleTime: 30_000 });
  const commercialLotsQuery = useQuery({ queryKey: ["analytics-commercial-lots"], queryFn: () => apiGet<any>("/commercial/v1/lots?limit=1000"), enabled: !!isAdmin, retry: false, staleTime: 30_000 });
  const varietyCatalogQuery = useQuery({ queryKey: ["analytics-variety-catalog"], queryFn: () => apiGet<any>("/commercial/v1/varieties?limit=500"), enabled: !!isAdmin, retry: false, staleTime: 30_000 });
  const asRows = (value: any): any[] => Array.isArray(value) ? value : Array.isArray(value?.items) ? value.items : Array.isArray(value?.rows) ? value.rows : Array.isArray(value?.data) ? value.data : Array.isArray(value?.results) ? value.results : [];
  const accounting = accountingQuery.data;
  const accountingSummary = accounting?.summary ?? {};
  const expenses = asRows(expensesQuery.data);
  const passiveIncomes = asRows(passiveQuery.data);
  const treasuryRows = asRows(treasuryQuery.data?.rows ?? treasuryQuery.data);
  const workers = asRows(workersQuery.data?.workers ?? workersQuery.data);
  const attendanceRows = asRows(attendanceQuery.data?.records ?? attendanceQuery.data);
  const gsSales = asRows(commercialSalesQuery.data);
  const olivePurchases = asRows(commercialPurchasesQuery.data);
  const productionRuns = asRows(productionRunsQuery.data);
  const commercialLots = asRows(commercialLotsQuery.data);
  const varietyCatalog = asRows(varietyCatalogQuery.data);
  const commercialVarietyRows = (() => {
    const grouped = new Map<string, { olives: number; oil: number; runs: number }>();
    for (const run of productionRuns) {
      const inputs = Array.isArray(run.inputs) ? run.inputs : [];
      const totalInput = Number(run.total_olive_input_kg ?? inputs.reduce((s: number, input: any) => s + Number(input.quantity_kg ?? 0), 0));
      const output = Number(run.output_quantity_liters ?? run.output_liters ?? run.actual_oil_output_kg ?? 0);
      for (const input of inputs) {
        const lotId = String(input.olive_lot_id ?? input.lot_id ?? "");
        const lot = commercialLots.find(item => String(item.id) === lotId);
        const purchase = olivePurchases.find(item => String(item.id) === String(lot?.source_purchase_id ?? run.purchase_id ?? ""));
        const inputVarietyNames = (purchase?.lines ?? []).filter((line: any) => !line.variety_id || !input.variety_id || String(line.variety_id) === String(input.variety_id)).map((line: any) => line.variety_name ?? varietyCatalog.find(v => String(v.id) === String(line.variety_id))?.name ?? line.variety_id).filter(Boolean);
        const name = String(input.variety_name ?? lot?.variety_name ?? inputVarietyNames[0] ?? purchase?.variety_name ?? (ar ? "غير محدد" : "Non renseignée"));
        const quantity = Number(input.quantity_kg ?? 0);
        const row = grouped.get(name) ?? { olives: 0, oil: 0, runs: 0 };
        row.olives += quantity;
        row.oil += totalInput > 0 ? output * quantity / totalInput : 0;
        row.runs += 1;
        grouped.set(name, row);
      }
    }
    return [...grouped.entries()].map(([name, value]) => ({ name, ...value, yield: value.olives > 0 ? value.oil / value.olives * 100 : null })).sort((a,b) => b.olives-a.olives);
  })();
  const sumField = (rows: any[], fields: string[]) => rows.reduce((total, row) => total + fields.reduce((v, field) => v || Number(row?.[field] ?? 0), 0), 0);
  const expenseTotal = sumField(expenses, ["amount_tnd", "amount"]);
  const passiveTotal = sumField(passiveIncomes, ["amount_tnd", "amount"]);
  const treasuryIn = treasuryRows.filter(row => row.direction === "IN").reduce((s, row) => s + Number(row.amount_tnd ?? 0), 0);
  const treasuryOut = treasuryRows.filter(row => row.direction === "OUT").reduce((s, row) => s + Number(row.amount_tnd ?? 0), 0);
  const collectedPressing = Number(accountingSummary.pressing_collected_total ?? 0);
  const collectedGs = Number(accountingSummary.gs_sales_collected_total ?? 0);
  const supplierOutstanding = Number(accountingSummary.supplier_olive_outstanding_total ?? 0);
  const customerOlivePaid = Number(accountingSummary.customer_olive_paid_total ?? 0);
  const attendanceMinutes = attendanceRows.reduce((s, row) => {
    if (!row.check_in_at || !row.check_out_at) return s;
    const minutes = (new Date(row.check_out_at).getTime() - new Date(row.check_in_at).getTime()) / 60000;
    return s + (Number.isFinite(minutes) && minutes > 0 ? minutes : 0);
  }, 0);
  const workerCount = new Set(attendanceRows.map(row => row.worker_id).filter(Boolean)).size;

  const allLoads = loadsQuery.data ?? [];
  const seasons = [...new Set(allLoads.map((load) => load.season).filter(Boolean))].sort().reverse();
  const registeredVarieties = millVarietiesQuery.data?.varieties ?? [];
  const varieties = [...new Set([...registeredVarieties, ...allLoads.map((load) => load.variety?.trim()).filter((value): value is string => !!value)])].sort((a, b) => a.localeCompare(b, "fr"));
  const filtered = allLoads.filter((load) =>
    (!start || load.day >= start) && (!end || load.day <= end) &&
    (season === "all" || load.season === season) &&
    (variety === "all" || load.variety?.trim() === variety) &&
    load.status !== "cancelled"
  );
  const totalOlives = filtered.reduce((sum, load) => sum + Number(load.olive_kg || 0), 0);
  const totalOil = filtered.reduce((sum, load) => sum + Number(load.oil_liters ?? load.oil_kg ?? 0), 0);
  const yields = filtered.map((load) => Number(load.yield_pct)).filter((value) => Number.isFinite(value) && value > 0);
  const avgYield = average(yields);
  const completed = filtered.filter((load) => ["done", "delivered"].includes(load.status));
  const varietyRows = useMemo(() => {
    const groups = new Map<string, Load[]>(varieties.map((name) => [name, []]));
    filtered.forEach((load) => {
      const name = load.variety?.trim() || (ar ? "غير محدد" : "Non renseignée");
      groups.set(name, [...(groups.get(name) ?? []), load]);
    });
    return [...groups.entries()].map(([name, rows]) => {
      const olives = rows.reduce((sum, row) => sum + Number(row.olive_kg || 0), 0);
      const oil = rows.reduce((sum, row) => sum + Number(row.oil_liters ?? row.oil_kg ?? 0), 0);
      const measuredYields = rows.map((row) => Number(row.yield_pct)).filter((value) => Number.isFinite(value) && value > 0);
      return { name, loads: rows.length, olives, oil, yield: average(measuredYields), share: totalOlives ? olives / totalOlives * 100 : 0 };
    }).sort((a, b) => b.olives - a.olives);
  }, [filtered, totalOlives, ar, varieties]);
  const revenueRows = reportQuery.data?.rows ?? [];
  const revenue = reportQuery.data?.total?.revenue;
  const revenueAvailable = revenue != null && !reportQuery.isError;
  const averageYieldByVariety = avgYield == null ? [] : varietyRows.filter((row) => row.yield != null && row.name !== (ar ? "غير محدد" : "Non renseignée"));
  const lowYieldRows = averageYieldByVariety.filter((row) => avgYield != null && (row.yield as number) < avgYield * 0.9);
  const missingVarietyKg = filtered.filter((load) => !load.variety?.trim()).reduce((sum, load) => sum + Number(load.olive_kg || 0), 0);
  const overdueLoads = filtered.filter((load) => ["pending", "pressing"].includes(load.status) && load.day < todayIso && (today.getTime() - new Date(load.day + "T12:00:00").getTime()) > 3 * 86400000);
  const refresh = () => { void Promise.all([loadsQuery.refetch(), millVarietiesQuery.refetch(), statsQuery.refetch(), reportQuery.refetch(), accountingQuery.refetch(), expensesQuery.refetch(), passiveQuery.refetch(), treasuryQuery.refetch(), workersQuery.refetch(), attendanceQuery.refetch(), commercialSalesQuery.refetch(), commercialPurchasesQuery.refetch(), productionRunsQuery.refetch(), commercialLotsQuery.refetch(), varietyCatalogQuery.refetch()]); };

  if (me.isPending) return <div className="p-6 text-stone-500">{ar ? "جارٍ التحقق من الصلاحيات…" : "Vérification des autorisations…"}</div>;
  if (!isAdmin) return <div className="rounded-2xl border border-red-200 bg-red-50 p-5 text-red-800">{ar ? "هذه الصفحة متاحة للمدير فقط." : "Cette page est réservée à l’administrateur."}</div>;

  const loading = loadsQuery.isPending || statsQuery.isPending;
  const money = revenueAvailable ? `${fmtMoney(Number(revenue))} TND` : "—";
  const productionRows = varietyRows.filter((row) => row.olives > 0);
  const monthlyProductionRows = (() => {
    const grouped = new Map<string, { period: string; olives: number; oil: number }>();
    for (const load of filtered) {
      const period = (load.day || "").slice(0, 7);
      if (!period) continue;
      const row = grouped.get(period) ?? { period, olives: 0, oil: 0 };
      row.olives += Number(load.olive_kg || 0);
      row.oil += Number(load.oil_liters ?? load.oil_kg ?? 0);
      grouped.set(period, row);
    }
    return [...grouped.values()].sort((a, b) => a.period.localeCompare(b.period));
  })();
  const topClientRows = (() => {
    const grouped = new Map<string, { name: string; loads: number; olives: number }>();
    for (const load of filtered) {
      const name = load.client_name?.trim() || (ar ? "عميل غير محدد" : "Client non renseigné");
      const row = grouped.get(name) ?? { name, loads: 0, olives: 0 };
      row.loads += 1;
      row.olives += Number(load.olive_kg || 0);
      grouped.set(name, row);
    }
    return [...grouped.values()].sort((a, b) => b.olives - a.olives).slice(0, 5);
  })();
  const latestLoads = [...filtered].sort((a, b) => (b.day || "").localeCompare(a.day || "") || (b.created_at || "").localeCompare(a.created_at || "")).slice(0, 5);
  const seasonComparisonRows = seasons.slice(0, 2).map((seasonName) => {
    const rows = allLoads.filter((load) => load.season === seasonName && load.status !== "cancelled");
    return { season: seasonName, loads: rows.length, olives: rows.reduce((sum, row) => sum + Number(row.olive_kg || 0), 0), oil: rows.reduce((sum, row) => sum + Number(row.oil_liters ?? row.oil_kg ?? 0), 0) };
  });
  const tabs: { value: Tab; fr: string; ar: string }[] = [
    { value: "overview", fr: "Vue d'ensemble", ar: "نظرة عامة" },
    { value: "commercial", fr: "Commercial", ar: "تجاري" },
    { value: "financial", fr: "Financier", ar: "مالي" },
    { value: "production", fr: "Production", ar: "الإنتاج" },
    { value: "performance", fr: "Performance", ar: "الأداء" },
    { value: "reports", fr: "Rapports", ar: "التقارير" },
  ];

  return <div className="mx-auto max-w-[1600px] space-y-3 pb-6" data-testid="analytics-page">
    <header className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="relative flex h-[82px] items-center justify-between overflow-hidden bg-gradient-to-r from-[#082744] via-[#17485A] to-[#2D613D] px-6 text-white">
        <div className="flex items-center gap-3"><div className="grid size-12 place-items-center rounded-xl bg-white/10"><Sprout className="size-8 text-lime-300" /></div><div><div className="text-lg font-extrabold tracking-wide text-lime-300">Oro Verde Pro5</div><div className="text-xs text-white/80">{ar ? "لوحة التحليل واتخاذ القرار" : "Tableau de pilotage de l’huilerie"}</div></div></div>
        <div className="hidden text-right font-serif text-xl italic text-white sm:block">{ar ? "كنوز تونس الأصيلة" : "Trésors authentiques de Tunisie"}</div>
        <div className="pointer-events-none absolute -right-5 -top-10 size-40 rounded-full border-[18px] border-white/5" />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div className="flex items-center gap-2 text-[#12385D]"><BarChart3 className="size-7 text-blue-700" /><div><h1 className="text-xl font-extrabold">{ar ? "التحليل والذكاء" : "Analyse & Intelligence"}</h1><p className="text-xs text-slate-500">{ar ? "رؤية شاملة لمؤشرات المعصرة واتخاذ القرار" : "Vue consolidée de l’activité et aide à la décision"}</p></div></div>
        <div className="flex flex-wrap items-end gap-2">
          <div className="space-y-1 text-[11px] font-semibold text-slate-600"><span className="block">{ar ? "الموسم" : "Saison"}</span><Select value={season} onValueChange={setSeason}><SelectTrigger className="h-9 w-36 border-slate-200 bg-white"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">{ar ? "كل المواسم" : "Toutes les saisons"}</SelectItem>{seasons.map((value) => <SelectItem key={value} value={value}>{value}</SelectItem>)}</SelectContent></Select></div>
          <div className="space-y-1 text-[11px] font-semibold text-slate-600"><span className="block">{ar ? "من" : "Du"}</span><input aria-label={ar ? "من تاريخ" : "Du"} type="date" value={start} max={end || undefined} onChange={(event) => setStart(event.target.value)} className="h-9 rounded-lg border border-slate-200 bg-white px-2 text-sm" /></div>
          <div className="space-y-1 text-[11px] font-semibold text-slate-600"><span className="block">{ar ? "إلى" : "Au"}</span><input aria-label={ar ? "إلى تاريخ" : "Au"} type="date" value={end} min={start || undefined} onChange={(event) => setEnd(event.target.value)} className="h-9 rounded-lg border border-slate-200 bg-white px-2 text-sm" /></div>
          <div className="space-y-1 text-[11px] font-semibold text-slate-600"><span className="block">{ar ? "الصنف" : "Variété"}</span><Select value={variety} onValueChange={setVariety}><SelectTrigger className="h-9 w-36 border-slate-200 bg-white"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">{ar ? "كل الأصناف" : "Toutes les variétés"}</SelectItem>{varieties.map((value) => <SelectItem key={value} value={value}>{value}</SelectItem>)}</SelectContent></Select></div>
          <Button size="sm" onClick={refresh} className="h-9 bg-blue-700 hover:bg-blue-800"><RefreshCw className="me-2 size-4" />{ar ? "تحديث" : "Actualiser"}</Button>
        </div>
      </div>
    </header>

    <Tabs value={tab} onValueChange={(value) => setTab(value as Tab)}>
      <TabsList className="flex h-auto w-full flex-wrap justify-start gap-1 rounded-xl border border-slate-200 bg-white p-1 shadow-sm">
        {tabs.map((item) => <TabsTrigger key={item.value} value={item.value} className="rounded-lg border border-transparent px-4 py-2 font-semibold text-slate-700 data-[state=active]:border-blue-700 data-[state=active]:bg-blue-700 data-[state=active]:text-white">{ar ? item.ar : item.fr}</TabsTrigger>)}
      </TabsList>

      <TabsContent value="overview" className="mt-4 space-y-4">
        {loadsQuery.isError && <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">{ar ? "تعذر تحميل بيانات الحمولات؛ لا يمكن عرض التحليل." : "Impossible de charger les chargements. L’analyse est indisponible."}</div>}
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Metric title={ar ? "الزيتون المستلم" : "Olives reçues"} value={loading ? "…" : `${fmtNum(totalOlives)} kg`} hint={ar ? "مجموع الحمولات في الفترة" : "Total des chargements sur la période"} icon={ShoppingCart} tone="border-emerald-200 bg-emerald-50 text-emerald-950" />
          <Metric title={ar ? "الزيت المستخرج" : "Huile produite"} value={loading ? "…" : `${fmtNum(totalOil)} L`} hint={ar ? "اللترات المسجلة" : "Litres réellement enregistrés"} icon={Droplets} tone="border-blue-200 bg-blue-50 text-blue-950" />
          <Metric title={ar ? "مردودية الاستخراج" : "Rendement moyen"} value={avgYield == null ? "—" : `${fmtNum(avgYield)} %`} hint={ar ? "من الحمولات ذات المردودية" : "Chargements avec rendement renseigné"} icon={TrendingUp} tone="border-amber-200 bg-amber-50 text-amber-950" />
          <Metric title={ar ? "المداخيل المسجلة" : "Recettes enregistrées"} value={reportQuery.isPending ? "…" : money} hint={ar ? "حسب تقرير المداخيل" : "Selon le rapport des recettes"} icon={Wallet} tone="border-violet-200 bg-violet-50 text-violet-950" />
        </div>
        <div className="grid gap-4 xl:grid-cols-12">
          <Panel title={ar ? "تطور المداخيل" : "Évolution des recettes"} icon={TrendingUp} className="xl:col-span-4">
            {revenueRows.length ? <div className="h-56" dir="ltr"><ResponsiveContainer width="100%" height="100%"><LineChart data={revenueRows}><CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" /><XAxis dataKey="period" fontSize={10} /><YAxis fontSize={10} /><Tooltip formatter={(value) => [`${fmtMoney(Number(value))} TND`, ar ? "المداخيل" : "Recettes"]} /><Line type="monotone" dataKey="revenue" stroke="#2563EB" strokeWidth={3} dot={{ r: 3 }} /></LineChart></ResponsiveContainer></div> : <p className="py-16 text-center text-sm text-slate-500">{reportQuery.isError ? (ar ? "تقرير المداخيل غير متاح." : "Rapport des recettes indisponible.") : (ar ? "لا توجد بيانات للفترة المحددة." : "Aucune donnée pour cette période.")}</p>}
          </Panel>
          <Panel title={ar ? "الإنتاج الشهري للزيتون" : "Apports d’olives par mois"} icon={Factory} className="xl:col-span-5">
            {monthlyProductionRows.length ? <div className="h-56" dir="ltr"><ResponsiveContainer width="100%" height="100%"><BarChart data={monthlyProductionRows}><CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" /><XAxis dataKey="period" fontSize={10} /><YAxis fontSize={10} /><Tooltip formatter={(value) => [`${fmtNum(Number(value))} kg`, ar ? "الزيتون" : "Olives"]} /><Bar dataKey="olives" name={ar ? "الزيتون (kg)" : "Olives (kg)"} fill="#16834A" radius={[5,5,0,0]} /></BarChart></ResponsiveContainer></div> : <p className="py-16 text-center text-sm text-slate-500">{ar ? "لا توجد حمولات في الفترة." : "Aucun chargement sur la période."}</p>}
          </Panel>
          <Panel title={ar ? "توزيع الأصناف" : "Répartition par variété"} icon={Sprout} className="xl:col-span-3">
            {productionRows.length ? <div className="h-56" dir="ltr"><ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={productionRows} dataKey="olives" nameKey="name" innerRadius={48} outerRadius={78} paddingAngle={2}>{productionRows.map((row, index) => <Cell key={row.name} fill={COLORS[index % COLORS.length]} />)}</Pie><Tooltip formatter={(value) => [`${fmtNum(Number(value))} kg`, ar ? "الزيتون" : "Olives"]} /><Legend wrapperStyle={{fontSize: "11px"}} /></PieChart></ResponsiveContainer></div> : <p className="py-16 text-center text-sm text-slate-500">{ar ? "لا توجد كميات أصناف." : "Aucune quantité par variété."}</p>}
          </Panel>
        </div>
        <div className="grid gap-4 xl:grid-cols-12">
          <Panel title={ar ? "المؤشرات الرئيسية" : "Indicateurs clés"} icon={Activity} className="xl:col-span-4">
            <div className="divide-y divide-slate-100 text-sm">
              <div className="flex items-center justify-between gap-3 py-2"><span className="text-slate-600">{ar ? "عدد الحمولات" : "Nombre de chargements"}</span><strong>{fmtNum(filtered.length)}</strong></div>
              <div className="flex items-center justify-between gap-3 py-2"><span className="text-slate-600">{ar ? "الحمولات المكتملة" : "Chargements terminés"}</span><strong>{fmtNum(completed.length)}</strong></div>
              <div className="flex items-center justify-between gap-3 py-2"><span className="text-slate-600">{ar ? "مصاريف الفترة" : "Dépenses enregistrées"}</span><strong className="text-rose-700">{expensesQuery.isError ? "—" : `${fmtMoney(expenseTotal)} TND`}</strong></div>
              <div className="flex items-center justify-between gap-3 py-2"><span className="text-slate-600">{ar ? "ديون المزودين" : "Dettes fournisseurs"}</span><strong className="text-amber-700">{accountingQuery.isError ? "—" : `${fmtMoney(supplierOutstanding)} TND`}</strong></div>
              <div className="flex items-center justify-between gap-3 py-2"><span className="text-slate-600">{ar ? "صافي حركة الخزينة" : "Flux net de trésorerie"}</span><strong>{treasuryQuery.isError ? "—" : `${fmtMoney(treasuryIn - treasuryOut)} TND`}</strong></div>
            </div>
            <p className="mt-3 text-[11px] text-slate-500">{ar ? "صافي الحركة هو المقبوضات ناقص المدفوعات المسجلة، وليس رصيداً بنكياً." : "Flux net = entrées moins sorties enregistrées ; ce n’est pas un solde bancaire."}</p>
          </Panel>
          <Panel title={ar ? "أهم 5 حرفاء حسب كمية الزيتون" : "Top 5 clients par volume d’olives"} icon={Users} className="xl:col-span-4">
            {topClientRows.length ? <div className="overflow-x-auto"><table className="w-full text-sm"><thead className="text-slate-500"><tr><th className="pb-2 text-start">{ar ? "الحريف" : "Client"}</th><th className="pb-2 text-end">{ar ? "الكمية (kg)" : "Olives (kg)"}</th><th className="pb-2 text-end">{ar ? "الحمولات" : "Lots"}</th></tr></thead><tbody>{topClientRows.map((row) => <tr key={row.name} className="border-t border-slate-100"><td className="py-2 font-medium">{row.name}</td><td className="py-2 text-end tabular-nums">{fmtNum(row.olives)}</td><td className="py-2 text-end">{fmtNum(row.loads)}</td></tr>)}</tbody></table></div> : <p className="py-10 text-center text-sm text-slate-500">{ar ? "لا توجد بيانات حرفاء." : "Aucune donnée client."}</p>}
          </Panel>
          <Panel title={ar ? "التحليلات والتوصيات" : "Analyses & recommandations"} icon={AlertTriangle} className="xl:col-span-4">
            <div className="space-y-3 text-sm">
              {lowYieldRows.slice(0, 2).map((row) => <div key={row.name} className="flex gap-2"><AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" /><span>{ar ? `مردودية صنف ${row.name} أقل من المتوسط؛ راجع التحليل وظروف العصر.` : `Le rendement de ${row.name} est inférieur à la moyenne ; vérifier l’analyse et les conditions de trituration.`}</span></div>)}
              {missingVarietyKg > 0 && <div className="flex gap-2"><AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" /><span>{ar ? `هناك ${fmtNum(missingVarietyKg)} kg دون تحديد الصنف.` : `${fmtNum(missingVarietyKg)} kg sans variété renseignée.`}</span></div>}
              {overdueLoads.length > 0 && <div className="flex gap-2"><AlertTriangle className="mt-0.5 size-4 shrink-0 text-rose-600" /><span>{ar ? `عدد الحمولات المتأخرة: ${fmtNum(overdueLoads.length)}.` : `Chargements en retard : ${fmtNum(overdueLoads.length)}.`}</span></div>}
              {(!lowYieldRows.length && !missingVarietyKg && !overdueLoads.length) && <div className="flex gap-2"><CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" /><span>{ar ? "لا توجد تنبيهات وفق البيانات المتاحة." : "Aucune alerte détectée selon les données disponibles."}</span></div>}
            </div>
          </Panel>
        </div>
        <div className="grid gap-4 xl:grid-cols-12">
          <Panel title={ar ? "آخر العمليات" : "Dernières opérations"} icon={CalendarDays} className="xl:col-span-7">
            {latestLoads.length ? <div className="overflow-x-auto"><table className="w-full text-sm"><thead className="bg-slate-50 text-slate-600"><tr><th className="p-2 text-start">{ar ? "التاريخ" : "Date"}</th><th className="p-2 text-start">{ar ? "العملية" : "Opération"}</th><th className="p-2 text-start">{ar ? "المرجع" : "Référence"}</th><th className="p-2 text-end">{ar ? "الكمية" : "Quantité"}</th><th className="p-2 text-end">{ar ? "الحالة" : "Statut"}</th></tr></thead><tbody>{latestLoads.map((load) => <tr key={load.id} className="border-t border-slate-100"><td className="p-2">{dateText(load.day)}</td><td className="p-2">{ar ? "حمولة زيتون" : "Chargement d’olives"}</td><td className="p-2 font-semibold">{load.code}</td><td className="p-2 text-end">{fmtNum(load.olive_kg)} kg</td><td className="p-2 text-end">{load.status === "delivered" ? (ar ? "مسلّمة" : "Livrée") : load.status === "done" ? (ar ? "مكتملة" : "Terminée") : load.status === "pressing" ? (ar ? "قيد العصر" : "En trituration") : (ar ? "في الانتظار" : "En attente")}</td></tr>)}</tbody></table></div> : <p className="py-8 text-center text-sm text-slate-500">{ar ? "لا توجد عمليات." : "Aucune opération."}</p>}
          </Panel>
          <Panel title={ar ? "مقارنة المواسم" : "Comparaison des saisons"} icon={BarChart3} className="xl:col-span-5">
            {seasonComparisonRows.length ? <div className="space-y-3">{seasonComparisonRows.map((row) => <div key={row.season}><div className="mb-1 flex justify-between text-xs"><strong>{row.season}</strong><span>{fmtNum(row.olives)} kg · {fmtNum(row.oil)} L</span></div><div className="h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-blue-600" style={{width:`${Math.min(100, seasonComparisonRows[0]?.olives ? row.olives / seasonComparisonRows[0].olives * 100 : 0)}%`}} /></div></div>)}</div> : <p className="py-8 text-center text-sm text-slate-500">{ar ? "لا توجد مواسم للمقارنة." : "Aucune saison à comparer."}</p>}
          </Panel>
        </div>
      </TabsContent>

      <TabsContent value="commercial" className="mt-4 space-y-4">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"><Metric title={ar ? "فواتير GS" : "Factures GS"} value={commercialSalesQuery.isError ? "—" : fmtNum(gsSales.length)} hint={ar ? "سجلات الفواتير المتاحة" : "Factures chargées"} icon={ReceiptText} tone="border-blue-200 bg-blue-50 text-blue-950" /><Metric title={ar ? "مشتريات الزيتون" : "Achats d’olives"} value={commercialPurchasesQuery.isError ? "—" : fmtNum(olivePurchases.length)} hint={ar ? "سجلات الشراء المتاحة" : "Dossiers d’achat chargés"} icon={Sprout} tone="border-emerald-200 bg-emerald-50 text-emerald-950" /><Metric title={ar ? "الحمولات" : "Chargements"} value={fmtNum(filtered.length)} hint={ar ? "حسب الفترة والفلاتر" : "Selon la période et les filtres"} icon={Factory} tone="border-amber-200 bg-amber-50 text-amber-950" /><Metric title={ar ? "المبلغ المدفوع لشراء زيتون الحرفاء" : "Achats olives clients payés"} value={accountingQuery.isError ? "—" : `${fmtMoney(customerOlivePaid)} TND`} hint={ar ? "من الملخص المحاسبي" : "Résumé comptable"} icon={Wallet} tone="border-violet-200 bg-violet-50 text-violet-950" /></div>
        <div className="grid gap-4 xl:grid-cols-2">
          <Panel title={ar ? "المداخيل حسب الشهر" : "Recettes par mois"} icon={BarChart3}>
            {revenueRows.length ? <div className="h-64" dir="ltr"><ResponsiveContainer width="100%" height="100%"><BarChart data={revenueRows}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="period" fontSize={11} /><YAxis /><Tooltip /><Bar dataKey="revenue" name={ar ? "المداخيل" : "Recettes"} fill="#2563EB" radius={[5,5,0,0]} /></BarChart></ResponsiveContainer></div> : <p className="py-12 text-center text-sm text-slate-500">{reportQuery.isError ? (ar ? "تقرير المداخيل غير متاح." : "Rapport des recettes indisponible.") : (ar ? "لا توجد بيانات للفترة." : "Aucune donnée sur la période.")}</p>}
          </Panel>
          <Panel title={ar ? "حالة مصادر البيانات التجارية" : "Disponibilité des données commerciales"} icon={Activity}>
            <ul className="space-y-2 text-sm">{[[ar?"فواتير GS":"Factures GS",commercialSalesQuery], [ar?"مشتريات الزيتون":"Achats d’olives",commercialPurchasesQuery], [ar?"الإنتاج":"Production",productionRunsQuery], [ar?"المحاسبة":"Comptabilité",accountingQuery]].map(([label,q]: any)=><li key={label} className="flex items-center justify-between border-b border-slate-100 pb-2"><span>{label}</span><span className={q.isError?"text-rose-700":"text-emerald-700"}>{q.isPending?(ar?"تحميل":"Chargement"):q.isError?(ar?"غير متاح":"Indisponible"):(ar?"متاح":"Disponible")}</span></li>)}</ul>
          </Panel>
        </div>
      </TabsContent>

      <TabsContent value="financial" className="mt-4 space-y-4">
        {(accountingQuery.isError || expensesQuery.isError || treasuryQuery.isError) && <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">{ar ? "بعض مصادر البيانات المالية غير متاحة؛ الأرقام الناقصة لا تُقدّر." : "Certaines sources financières sont indisponibles ; les montants manquants ne sont pas estimés."}</div>}
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Metric title={ar ? "مداخيل العصر المقبوضة" : "Encaissements pressage"} value={accountingQuery.isError ? "—" : `${fmtMoney(collectedPressing)} TND`} hint={ar ? "المبالغ المقبوضة فعلياً" : "Montants réellement encaissés"} icon={Wallet} tone="border-emerald-200 bg-emerald-50 text-emerald-950" />
          <Metric title={ar ? "مبيعات GS المقبوضة" : "Encaissements GS"} value={accountingQuery.isError ? "—" : `${fmtMoney(collectedGs)} TND`} hint={ar ? "المبالغ المقبوضة فعلياً" : "Montants réellement encaissés"} icon={TrendingUp} tone="border-blue-200 bg-blue-50 text-blue-950" />
          <Metric title={ar ? "المصاريف المسجلة" : "Dépenses enregistrées"} value={expensesQuery.isError ? "—" : `${fmtMoney(expenseTotal)} TND`} hint={ar ? "من سجل المصاريف" : "Registre des dépenses"} icon={TrendingDown} tone="border-rose-200 bg-rose-50 text-rose-950" />
          <Metric title={ar ? "ديون المزودين المتبقية" : "Dettes fournisseurs"} value={accountingQuery.isError ? "—" : `${fmtMoney(supplierOutstanding)} TND`} hint={ar ? "حسب الملخص المحاسبي" : "Selon le résumé comptable"} icon={AlertTriangle} tone="border-amber-200 bg-amber-50 text-amber-950" />
        </div>
        <div className="grid gap-4 xl:grid-cols-2">
          <Panel title={ar ? "حركة الخزينة الفعلية" : "Flux de trésorerie enregistrés"} icon={Wallet}>
            {treasuryQuery.isError ? <p className="text-sm text-amber-800">{ar ? "تعذر تحميل سجل الخزينة." : "Registre de trésorerie indisponible."}</p> : <div className="grid grid-cols-2 gap-3"><div className="rounded-xl bg-emerald-50 p-4"><p className="text-xs text-emerald-800">{ar ? "المقبوضات" : "Entrées"}</p><p className="mt-1 text-xl font-bold text-emerald-900">{fmtMoney(treasuryIn)} TND</p></div><div className="rounded-xl bg-rose-50 p-4"><p className="text-xs text-rose-800">{ar ? "المدفوعات" : "Sorties"}</p><p className="mt-1 text-xl font-bold text-rose-900">{fmtMoney(treasuryOut)} TND</p></div><p className="col-span-2 text-xs text-slate-500">{ar ? "هذه مجاميع الحركات المسجلة وليست رصيداً بنكياً مصادقاً عليه." : "Totaux des mouvements enregistrés, pas un solde bancaire certifié."}</p></div>}
          </Panel>
          <Panel title={ar ? "إيرادات إضافية" : "Revenus complémentaires"} icon={TrendingUp}>
            <p className="text-2xl font-bold">{passiveQuery.isError ? "—" : `${fmtMoney(passiveTotal)} TND`}</p><p className="mt-1 text-xs text-slate-500">{ar ? "حسب سجل الإيرادات الإضافية" : "Selon le registre des revenus complémentaires"}</p>
            <p className="mt-3 text-sm">{ar ? "لا يتم عرض صافي الربح هنا؛ فتكلفة المخزون وتقييمه وتسويات الديون تحتاج إلى احتساب محاسبي منفصل." : "Le bénéfice net n’est pas calculé ici : coût et valorisation du stock ainsi que règlements des dettes nécessitent une consolidation comptable."}</p>
          </Panel>
        </div>
      </TabsContent>

      <TabsContent value="production" className="mt-4 space-y-4">
        <div className="grid gap-3 sm:grid-cols-3"><Metric title={ar ? "كمية الزيتون" : "Olives triturées"} value={`${fmtNum(totalOlives)} kg`} hint={ar ? "حسب الحمولات المسجلة" : "Chargements enregistrés"} icon={Sprout} tone="border-emerald-200 bg-emerald-50 text-emerald-950" /><Metric title={ar ? "كمية الزيت" : "Huile obtenue"} value={`${fmtNum(totalOil)} L`} hint={ar ? "اللترات المسجلة" : "Litres enregistrés"} icon={Droplets} tone="border-blue-200 bg-blue-50 text-blue-950" /><Metric title={ar ? "المردودية العامة" : "Rendement global"} value={avgYield == null ? "—" : `${fmtNum(avgYield)} %`} hint={ar ? "متوسط القيم المسجلة" : "Moyenne des rendements saisis"} icon={Activity} tone="border-amber-200 bg-amber-50 text-amber-950" /></div>
        <Panel title={ar ? "تحليل أنواع الزيتون المعصور" : "Analyse par variété d’olives triturées"} icon={Sprout}>
          <div className="overflow-x-auto"><table className="w-full min-w-[650px] text-sm"><thead className="bg-slate-50 text-slate-600"><tr><th className="p-3 text-start">{ar ? "نوع الزيتون" : "Variété"}</th><th className="p-3 text-end">{ar ? "الحمولات" : "Chargements"}</th><th className="p-3 text-end">{ar ? "الكمية (kg)" : "Olives (kg)"}</th><th className="p-3 text-end">{ar ? "الزيت (L)" : "Huile (L)"}</th><th className="p-3 text-end">{ar ? "المردودية" : "Rendement"}</th><th className="p-3 text-end">{ar ? "الحصة" : "Part"}</th></tr></thead><tbody>{varietyRows.map((row) => <tr key={row.name} className="border-b border-slate-100"><td className="p-3 font-semibold">{row.name}</td><td className="p-3 text-end">{fmtNum(row.loads)}</td><td className="p-3 text-end tabular-nums">{fmtNum(row.olives)}</td><td className="p-3 text-end tabular-nums">{fmtNum(row.oil)}</td><td className="p-3 text-end tabular-nums">{row.yield == null ? "—" : `${fmtNum(row.yield)} %`}</td><td className="p-3 text-end tabular-nums">{fmtNum(row.share)} %</td></tr>)}{!varietyRows.length && <tr><td colSpan={6} className="p-8 text-center text-slate-500">{ar ? "لا توجد بيانات للفترة المحددة." : "Aucune donnée pour la période sélectionnée."}</td></tr>}</tbody></table></div>
          <p className="mt-3 text-xs text-slate-500">{ar ? "المردودية حسب الصنف هي متوسط مردوديات الحمولات التي تحمل ذلك الصنف؛ ولا يتم افتراض مردودية لحمولة دون بيانات." : "Le rendement par variété est la moyenne des rendements saisis sur les chargements de cette variété. Aucune valeur n’est inventée."}</p>
        </Panel>
        <Panel title={ar ? "تحليل أصناف زيتون الإنتاج التجاري" : "Variétés — production commerciale"} icon={Sprout}>
          {(productionRunsQuery.isError || commercialLotsQuery.isError || varietyCatalogQuery.isError) ? <p className="text-sm text-amber-800">{ar ? "بيانات الإنتاج التجاري أو ربط الدفعات غير مكتمل؛ لا يمكن اعتماد تحليل الأصناف لهذا الجزء." : "Données de production commerciale ou liens des lots incomplets ; analyse des variétés indisponible pour ce périmètre."}</p> : commercialVarietyRows.length ? <div className="overflow-x-auto"><table className="w-full min-w-[560px] text-sm"><thead className="bg-slate-50"><tr><th className="p-3 text-start">{ar ? "الصنف" : "Variété"}</th><th className="p-3 text-end">{ar ? "الزيتون المستعمل (kg)" : "Olives utilisées (kg)"}</th><th className="p-3 text-end">{ar ? "الزيت الموزع تقديرياً (L)" : "Huile répartie (L)"}</th><th className="p-3 text-end">{ar ? "المردودية" : "Rendement"}</th></tr></thead><tbody>{commercialVarietyRows.map(row=><tr key={row.name} className="border-b"><td className="p-3 font-semibold">{row.name}</td><td className="p-3 text-end">{fmtNum(row.olives)}</td><td className="p-3 text-end">{fmtNum(row.oil)}</td><td className="p-3 text-end">{row.yield == null ? "—" : `${fmtNum(row.yield)} %`}</td></tr>)}</tbody></table><p className="mt-2 text-xs text-slate-500">{ar ? "عند استعمال عدة دفعات في عملية إنتاج واحدة، يوزع الزيت الناتج نسبياً حسب وزن مدخلات كل دفعة؛ هذا توزيع حسابي وليس قياساً مخبرياً لكل صنف." : "Si une production mélange plusieurs lots, l’huile est répartie au prorata des poids entrants ; c’est une allocation mathématique, pas une mesure laboratoire par variété."}</p></div> : <p className="text-sm text-slate-500">{ar ? "لا توجد مدخلات إنتاج تجاري مرتبطة بأصناف." : "Aucune entrée de production commerciale liée à une variété."}</p>}
        </Panel>
      </TabsContent>

      <TabsContent value="performance" className="mt-4 space-y-4">
        <div className="grid gap-3 sm:grid-cols-3"><Metric title={ar ? "عدد العمال المسجلين" : "Effectif enregistré"} value={workersQuery.isError ? "—" : fmtNum(workers.length)} hint={ar ? "سجل الموارد البشرية" : "Registre du personnel"} icon={Factory} tone="border-blue-200 bg-blue-50 text-blue-950" /><Metric title={ar ? "العمال الحاضرون خلال الفترة" : "Travailleurs pointés"} value={attendanceQuery.isError ? "—" : fmtNum(workerCount)} hint={ar ? "عمال لديهم سجلات حضور" : "Avec pointage sur la période"} icon={CheckCircle2} tone="border-emerald-200 bg-emerald-50 text-emerald-950" /><Metric title={ar ? "ساعات العمل المكتملة" : "Heures pointées complètes"} value={attendanceQuery.isError ? "—" : `${fmtNum(attendanceMinutes / 60)} h`} hint={ar ? "لا تشمل سجلات الخروج الناقص" : "Hors pointages sans sortie"} icon={Activity} tone="border-amber-200 bg-amber-50 text-amber-950" /></div>
        <Panel title={ar ? "مؤشرات الأداء والتنبيهات" : "Performance et recommandations"} icon={Activity}>
          <div className="space-y-3">
            {lowYieldRows.map((row) => <div key={row.name} className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm"><strong>{ar ? `مردودية ${row.name} أقل من المتوسط` : `Rendement inférieur à la moyenne : ${row.name}`}</strong><p className="mt-1">{ar ? "راجع تحليل العينة ونضج الزيتون وظروف التشغيل قبل اعتماد السبب." : "Vérifier l’analyse d’échantillon, la maturité des olives et les conditions de traitement avant de conclure."}</p></div>)}
            {missingVarietyKg > 0 && <div className="rounded-xl border border-sky-200 bg-sky-50 p-3 text-sm"><strong>{ar ? "بيانات صنف ناقصة" : "Variété non renseignée"}</strong><p className="mt-1">{fmtNum(missingVarietyKg)} kg — {ar ? "استكمل الأصناف حتى لا تختلط نتائج المردودية." : "Compléter les variétés pour fiabiliser les comparaisons."}</p></div>}
            {overdueLoads.length > 0 && <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm"><strong>{ar ? "حمولات متأخرة" : "Chargements en retard"}</strong><p className="mt-1">{fmtNum(overdueLoads.length)} — {ar ? "تحقق من حالة العصر والتسليم." : "Vérifier l’état de trituration et de livraison."}</p></div>}
            {!lowYieldRows.length && !missingVarietyKg && !overdueLoads.length && <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">{ar ? "لا توجد تنبيهات إنتاجية وفق البيانات المتاحة." : "Aucune alerte de production selon les données disponibles."}</div>}
          </div>
        </Panel>
        <Panel title={ar ? "متابعة الموارد البشرية" : "Suivi des ressources humaines"} icon={CalendarDays}>
          {attendanceQuery.isError || workersQuery.isError ? <p className="text-sm text-amber-800">{ar ? "بيانات الحضور أو العمال غير متاحة." : "Données de pointage ou du personnel indisponibles."}</p> : <p className="text-sm text-slate-700">{ar ? `تم تحليل ${fmtNum(attendanceRows.length)} سجل حضور خلال الفترة المحددة.` : `${fmtNum(attendanceRows.length)} pointage(s) analysé(s) sur la période sélectionnée.`}</p>}
        </Panel>
      </TabsContent>

      <TabsContent value="reports" className="mt-4 space-y-4 print-area">
        <Panel title={ar ? "ملخص التقرير" : "Synthèse du rapport"} icon={CalendarDays}>
          <div className="grid gap-3 sm:grid-cols-3"><div className="rounded-xl bg-slate-50 p-3"><p className="text-xs text-slate-500">{ar ? "الفترة" : "Période"}</p><p className="mt-1 font-semibold">{dateText(start)} – {dateText(end)}</p></div><div className="rounded-xl bg-slate-50 p-3"><p className="text-xs text-slate-500">{ar ? "الحمولات" : "Chargements"}</p><p className="mt-1 font-semibold">{fmtNum(filtered.length)}</p></div><div className="rounded-xl bg-slate-50 p-3"><p className="text-xs text-slate-500">{ar ? "المداخيل" : "Recettes"}</p><p className="mt-1 font-semibold">{money}</p></div></div>
          <div className="mt-5 grid gap-4 xl:grid-cols-2">
            <div><h3 className="mb-2 text-sm font-bold">{ar ? "تفصيل المردودية حسب الصنف" : "Rendement par variété"}</h3><div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="border-b"><th className="p-2 text-start">{ar ? "الصنف" : "Variété"}</th><th className="p-2 text-end">kg</th><th className="p-2 text-end">L</th><th className="p-2 text-end">%</th></tr></thead><tbody>{varietyRows.map(row=><tr key={row.name} className="border-b"><td className="p-2">{row.name}</td><td className="p-2 text-end">{fmtNum(row.olives)}</td><td className="p-2 text-end">{fmtNum(row.oil)}</td><td className="p-2 text-end">{row.yield == null ? "—" : fmtNum(row.yield)}</td></tr>)}</tbody></table></div></div>
            <div><h3 className="mb-2 text-sm font-bold">{ar ? "المصاريف حسب النوع" : "Dépenses par catégorie"}</h3><div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="border-b"><th className="p-2 text-start">{ar ? "الوصف" : "Description"}</th><th className="p-2 text-end">{ar ? "المبلغ" : "Montant"}</th></tr></thead><tbody>{expenses.slice(0,20).map((row:any,index:number)=><tr key={row.id ?? index} className="border-b"><td className="p-2">{row.description || row.expense_type || "—"}</td><td className="p-2 text-end">{fmtMoney(Number(row.amount_tnd ?? row.amount ?? 0))} TND</td></tr>)}</tbody></table></div></div>
          </div>
          <Button className="no-print mt-4" onClick={() => window.print()}>{ar ? "طباعة التحليل" : "Imprimer l’analyse"}</Button>
        </Panel>
      </TabsContent>
    </Tabs>
    {(loadsQuery.isError || reportQuery.isError) && <p className="text-xs text-amber-700">{ar ? "بعض مصادر البيانات غير متاحة حالياً؛ راجع حالة الاتصال قبل اعتماد التقرير." : "Certaines sources sont indisponibles. Vérifier la connexion avant d’utiliser le rapport."}</p>}
  </div>;
}
