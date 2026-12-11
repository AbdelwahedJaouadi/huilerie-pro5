import { useQuery } from "@tanstack/react-query";
import { Activity, AlertTriangle, Boxes, CalendarClock, CheckCircle2, ClipboardList, Factory, RefreshCw, ShoppingBasket, ShoppingCart, Sprout, TrendingUp, Users, Wallet, type LucideIcon } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { apiGet } from "@/lib/api";
import { fmtMoney, fmtNum, useI18n } from "@/lib/i18n";
import { useMe } from "@/lib/useMe";
import { Button } from "@/components/ui/button";
import { Link, useNavigate } from "react-router-dom";

type Row = Record<string, any>;
type WorkforceWorkersResponse = { workers: Row[]; total: number };
type WorkforceAttendance = { records: Array<{ worker_id: string; status: string; check_in_at: string | null; check_out_at: string | null; breaks?: Array<{ start_at: string; end_at: string }> }> };
type Overview = {
  active_season: string;
  supplier_olive_purchases: Row[];
  supplier_oil_purchases: Row[];
  customer_olive_purchases: Row[];
  customer_oil_purchases: Row[];
  commercial_sales_invoices: Row[];
  traditional_invoices: Row[];
  summary: {
    supplier_olive_purchase_total: number | string;
    supplier_olive_paid_total: number | string;
    supplier_olive_outstanding_total: number | string;
    supplier_oil_purchase_total: number | string;
    supplier_oil_paid_total: number | string;
    supplier_oil_outstanding_total: number | string;
    customer_olive_purchase_total: number | string;
    customer_olive_paid_total: number | string;
    customer_oil_purchase_total: number | string;
    customer_oil_paid_total: number | string;
    gs_sales_revenue_total: number | string;
    gs_sales_collected_total: number | string;
  };
};
type Stats = {
  today: string;
  season: string;
  loads_today: number;
  loads_total: number;
  pending: number;
  olive_kg_today: number;
  oil_kg_today: number;
  oil_liters_today: number | null;
  olive_kg_total: number;
  oil_kg_total: number;
  revenue_today?: number;
  revenue_total?: number;
};

function Metric({ label, value, detail, icon: Icon, tone, to }: {
  label: string; value: string; detail: string; icon: LucideIcon; tone: string; to: string;
}) {
  return <Link to={to} className="block rounded-2xl outline-none transition hover:-translate-y-0.5 hover:shadow-md focus-visible:ring-2 focus-visible:ring-sky-500">
    <section className={`min-w-0 rounded-2xl border p-4 shadow-sm ${tone}`}>
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm font-semibold opacity-80">{label}</p>
        <Icon className="size-5 shrink-0 opacity-80" />
      </div>
      <p className="mt-3 truncate text-2xl font-bold tabular-nums" dir="ltr">{value}</p>
      <p className="mt-1 text-xs opacity-70">{detail}</p>
    </section>
  </Link>;
}

function SummaryPanel({ title, icon: Icon, total, paid, remaining, labels, tone, to }: {
  title: string; icon: LucideIcon; total: string; paid: string; remaining: string;
  labels: { total: string; paid: string; remaining: string }; tone: string; to: string;
}) {
  return <Link to={to} className="block rounded-2xl outline-none transition hover:-translate-y-0.5 hover:shadow-md focus-visible:ring-2 focus-visible:ring-sky-500">
    <section className={`min-w-0 rounded-2xl border p-4 shadow-sm transition-colors ${tone}`}>
      <div className="mb-3 flex items-center gap-2">
        <span className="grid size-9 place-items-center rounded-xl bg-white/70"><Icon className="size-5" /></span>
        <h2 className="font-bold">{title}</h2>
      </div>
      <div className="grid grid-cols-3 gap-2">
        <div className="min-w-0"><p className="text-xs text-stone-500">{labels.total}</p><p className="mt-1 truncate text-sm font-bold tabular-nums" dir="ltr">{total}</p></div>
        <div className="min-w-0"><p className="text-xs text-stone-500">{labels.paid}</p><p className="mt-1 truncate text-sm font-bold text-emerald-700 tabular-nums" dir="ltr">{paid}</p></div>
        <div className="min-w-0"><p className="text-xs text-stone-500">{labels.remaining}</p><p className="mt-1 truncate text-sm font-bold text-rose-700 tabular-nums" dir="ltr">{remaining}</p></div>
      </div>
    </section>
  </Link>;
}

function tunisDateParts(value: Date) {
  return Object.fromEntries(new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Tunis", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(value).filter((part) => part.type !== "literal").map((part) => [part.type, part.value]));
}
function tunisMonthRange() {
  const parts = tunisDateParts(new Date());
  const first = `${parts.year}-${parts.month}-01`;
  const lastDay = new Date(Date.UTC(Number(parts.year), Number(parts.month), 0)).getUTCDate();
  return { first, last: `${parts.year}-${parts.month}-${String(lastDay).padStart(2, "0")}` };
}
function attendanceWorkedMinutes(record: WorkforceAttendance["records"][number]) {
  if (record.status !== "PRESENT" || !record.check_in_at || !record.check_out_at) return 0;
  const start = new Date(record.check_in_at).getTime();
  const end = new Date(record.check_out_at).getTime();
  const elapsed = end - start;
  if (!Number.isFinite(elapsed) || elapsed <= 0 || elapsed > 24 * 60 * 60 * 1000) return 0;
  const breaks = (record.breaks ?? []).reduce((total, item) => {
    const breakStart = new Date(item.start_at).getTime();
    const breakEnd = new Date(item.end_at).getTime();
    return Number.isFinite(breakStart) && Number.isFinite(breakEnd) && breakEnd > breakStart
      ? total + Math.floor((breakEnd - breakStart) / 60000) : total;
  }, 0);
  return Math.max(0, Math.floor(elapsed / 60000) - breaks);
}
function formatWorkedHours(minutes: number) {
  const hours = minutes / 60;
  return `${new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(hours)} h`;
}

export default function ManagerDashboard() {
  const { lang } = useI18n();
  const ar = lang === "ar";
  const me = useMe();
  const navigate = useNavigate();
  const isAdmin = me.data?.role === "admin";
  const stats = useQuery({ queryKey: ["manager-dashboard", "stats"], queryFn: () => apiGet<Stats>("/stats"), enabled: !!isAdmin, refetchInterval: 15_000 });
  const now = new Date();
  const tunisToday = tunisDateParts(now);
  const todayIso = `${tunisToday.year}-${tunisToday.month}-${tunisToday.day}`;
  const seasonStart = `${Number(tunisToday.month) >= 9 ? tunisToday.year : Number(tunisToday.year)-1}-09-01`;
  const oliveLoads = useQuery<Row[]>({ queryKey:["manager-dashboard","olive-loads",seasonStart,todayIso], queryFn:()=>apiGet<Row[]>("/loads?season=all&limit=5000"), enabled:!!isAdmin, refetchInterval:30_000, retry:false });
  const revenueReport = useQuery<{rows?:Row[];total?:{revenue?:number|string}}>({ queryKey:["manager-dashboard","revenue",seasonStart,todayIso], queryFn:()=>apiGet(`/reports/revenue?period=monthly&start=${seasonStart}&end=${todayIso}`), enabled:!!isAdmin, refetchInterval:30_000, retry:false });
  const accounting = useQuery({ queryKey: ["manager-dashboard", "accounting"], queryFn: () => apiGet<Overview>("/accounting/overview"), enabled: !!isAdmin, refetchInterval: 30_000, retry: false });
  const commercialProductionRuns = useQuery<Row[]>({
    queryKey: ["manager-dashboard", "commercial-production-runs"],
    queryFn: async () => {
      const response = await apiGet<unknown>("/commercial/v1/production-runs?limit=500");
      if (Array.isArray(response)) return response as Row[];
      if (response && typeof response === "object") {
        const payload = response as Record<string, unknown>;
        for (const key of ["items", "data", "results", "rows"]) {
          if (Array.isArray(payload[key])) return payload[key] as Row[];
        }
      }
      return [];
    },
    enabled: !!isAdmin,
    refetchInterval: 30_000,
    retry: false,
  });
  const workers = useQuery({ queryKey: ["manager-dashboard", "workers"], queryFn: () => apiGet<WorkforceWorkersResponse>("/workforce/workers"), enabled: !!isAdmin, refetchInterval: 30_000 });
  const monthRange = tunisMonthRange();
  const attendance = useQuery({
    queryKey: ["manager-dashboard", "workforce-attendance", monthRange.first, monthRange.last],
    queryFn: () => apiGet<WorkforceAttendance>(`/workforce/attendance?start_date=${monthRange.first}&end_date=${monthRange.last}`),
    enabled: !!isAdmin,
    refetchInterval: 30_000,
  });
  const workedMinutesByWorker = new Map<string, number>();
  for (const record of attendance.data?.records ?? []) {
    const minutes = attendanceWorkedMinutes(record);
    if (minutes > 0) workedMinutesByWorker.set(record.worker_id, (workedMinutesByWorker.get(record.worker_id) ?? 0) + minutes);
  }
  const activeLoads=(oliveLoads.data??[]).filter(load=>load.day>=seasonStart&&load.day<=todayIso&&load.status!=="cancelled");
  const varietyTotals=(()=>{
    const grouped=new Map<string,{name:string;olives:number;loads:number;yields:number[]}>();
    for(const load of activeLoads){const name=String(load.variety??"").trim()||(ar?"غير محدد":"Non renseignée");const row=grouped.get(name)??{name,olives:0,loads:0,yields:[]};row.olives+=Number(load.olive_kg??0);row.loads++;const y=Number(load.yield_pct);if(Number.isFinite(y)&&y>0)row.yields.push(y);grouped.set(name,row);}
    const total=[...grouped.values()].reduce((s,r)=>s+r.olives,0);
    return [...grouped.values()].map(row=>({...row,yield:row.yields.length?row.yields.reduce((s,v)=>s+v,0)/row.yields.length:null,share:total?row.olives/total*100:0})).sort((a,b)=>b.olives-a.olives);
  })();
  const monthlyOliveRows=(()=>{
    const grouped=new Map<string,{period:string;olives:number}>();
    for(const load of activeLoads){const period=String(load.day??"").slice(0,7);if(!period)continue;const row=grouped.get(period)??{period,olives:0};row.olives+=Number(load.olive_kg??0);grouped.set(period,row);}
    return [...grouped.values()].sort((a,b)=>a.period.localeCompare(b.period));
  })();
  const topOliveClients=(()=>{
    const grouped=new Map<string,{name:string;olives:number;loads:number}>();
    for(const load of activeLoads){const name=String(load.client_name??"").trim()||(ar?"عميل غير محدد":"Client non renseigné");const row=grouped.get(name)??{name,olives:0,loads:0};row.olives+=Number(load.olive_kg??0);row.loads++;grouped.set(name,row);}
    return [...grouped.values()].sort((a,b)=>b.olives-a.olives).slice(0,5);
  })();
  const validYields=activeLoads.map(load=>Number(load.yield_pct)).filter(v=>Number.isFinite(v)&&v>0);
  const averageYield=validYields.length?validYields.reduce((s,v)=>s+v,0)/validYields.length:null;
  const lowYieldVarieties=varietyTotals.filter(row=>row.yield!=null&&averageYield!=null&&row.name!==(ar?"غير محدد":"Non renseignée")&&row.yield<averageYield*0.9);
  const missingVarietyKg=activeLoads.filter(load=>!String(load.variety??"").trim()).reduce((s,load)=>s+Number(load.olive_kg??0),0);
  const overdueLoads=activeLoads.filter(load=>["pending","pressing"].includes(String(load.status))&&load.day<todayIso&&(now.getTime()-new Date(load.day+"T12:00:00").getTime())>3*86400000);
  const revenueRows=revenueReport.data?.rows??[];


  if (me.isPending) return <div className="p-6 text-stone-500">{ar ? "جارٍ التحقق من الصلاحيات…" : "Vérification des autorisations…"}</div>;
  if (!isAdmin) return <div className="rounded-2xl border border-red-200 bg-red-50 p-5 text-red-800">{ar ? "هذه اللوحة متاحة للمدير فقط." : "Ce tableau de bord est réservé à l’administrateur."}</div>;

  const s = stats.data;
  const summary = accounting.data?.summary;
  const purchaseTotal = summary?.supplier_olive_purchase_total;
  const purchasePaid = summary?.supplier_olive_paid_total;
  const purchaseRemaining = summary?.supplier_olive_outstanding_total
    ?? (purchaseTotal != null && purchasePaid != null ? Number(purchaseTotal) - Number(purchasePaid) : null);
  const supplierOilTotal = summary?.supplier_oil_purchase_total;
  const supplierOilPaid = summary?.supplier_oil_paid_total;
  const supplierOilRemaining = summary?.supplier_oil_outstanding_total
    ?? (supplierOilTotal != null && supplierOilPaid != null ? Number(supplierOilTotal) - Number(supplierOilPaid) : null);
  const customerOliveTotal = summary?.customer_olive_purchase_total;
  const customerOlivePaid = summary?.customer_olive_paid_total;
  const customerOliveRemaining = customerOliveTotal != null && customerOlivePaid != null
    ? Number(customerOliveTotal) - Number(customerOlivePaid) : null;
  const customerOilTotal = summary?.customer_oil_purchase_total;
  const customerOilPaid = summary?.customer_oil_paid_total;
  const customerOilRemaining = customerOilTotal != null && customerOilPaid != null
    ? Number(customerOilTotal) - Number(customerOilPaid) : null;
  const salesTotal = summary?.gs_sales_revenue_total;
  const salesPaid = summary?.gs_sales_collected_total;
  const salesRemaining = salesTotal != null && salesPaid != null
    ? Number(salesTotal) - Number(salesPaid)
    : null;
  const gsChargements = (accounting.data?.supplier_olive_purchases ?? []).filter((purchase) => purchase.purchase_kind !== "OIL");
  const gsChargementCount = (status: string) => gsChargements.filter((purchase) => String(purchase.status ?? "").toUpperCase() === status).length;
  const customerOliveChargements = (accounting.data?.customer_olive_purchases ?? []).filter((purchase) =>
    purchase.document_type === "BAH" && purchase.product_kind === "OLIVE"
  );
  const nonTrituratedCount = customerOliveChargements.filter((purchase) => {
    const lotId = String(purchase.lot_id ?? "");
    if (!lotId) return true;
    const relatedRuns = (commercialProductionRuns.data ?? []).filter((run: Row) => {
      const inputIds = [
        run.source_olive_lot_id, run.input_lot_id, run.source_lot_id,
        ...(Array.isArray(run.input_lot_ids) ? run.input_lot_ids : []),
        ...(Array.isArray(run.consumed_lot_ids) ? run.consumed_lot_ids : []),
        ...(Array.isArray(run.inputs) ? run.inputs.map((input: Row) => input.olive_lot_id ?? input.lot_id) : []),
      ].filter(Boolean).map(String);
      return inputIds.includes(lotId);
    });
    const pressedKg = relatedRuns.reduce((sum: number, run: Row) => sum + (Array.isArray(run.inputs) ? run.inputs
      .filter((input: Row) => String(input.olive_lot_id ?? input.lot_id ?? "") === lotId)
      .reduce((inputSum: number, input: Row) => inputSum + Number(input.quantity_kg ?? 0), 0) : 0), 0);
    return pressedKg <= 0;
  }).length;
  const loading = stats.isPending || accounting.isPending;
  const failed = stats.isError || accounting.isError;
  const money = (v: unknown) => fmtMoney(Number(v ?? 0));
  const moneyOrDash = (v: unknown) => v == null ? "—" : money(v);
  const refresh = () => { void Promise.all([stats.refetch(), accounting.refetch()]); };

  return <div className="mx-auto max-w-[1600px] space-y-4 pb-6" data-testid="manager-dashboard">
    <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-[#101C2B] px-5 py-4 text-white shadow-lg">
      <div>
        <div className="flex items-center gap-2"><Activity className="size-5 text-teal-300" /><h1 className="text-xl font-bold">{ar ? "لوحة المدير" : "Tableau de bord du directeur"}</h1></div>
        <p className="mt-1 text-sm text-slate-300">{ar ? "مراقبة المعصرة والعمليات التجارية في شاشة واحدة" : "Vue consolidée de l’huilerie et des opérations commerciales"}</p>
        <p className="mt-1 text-xs text-slate-400">{ar ? "الموسم الحالي" : "Saison active"}: {accounting.data?.active_season ?? s?.season ?? "—"}</p>
      </div>
      <Button variant="outline" size="sm" onClick={refresh} className="border-slate-600 bg-slate-800 text-white hover:bg-slate-700"><RefreshCw className="me-2 size-4" />{ar ? "تحديث" : "Actualiser"}</Button>
    </header>

    {failed && <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900"><AlertTriangle className="size-4 shrink-0" />{ar ? "تعذر تحميل بعض المؤشرات. الأرقام غير المتاحة لا تُعرض كأنها صفر." : "Certaines données n’ont pas pu être chargées. Les valeurs indisponibles ne sont pas présentées comme zéro."}</div>}

    <section className="space-y-3">
      <div className="flex items-center gap-2 px-1"><Activity className="size-5 text-sky-700" /><h2 className="text-base font-bold text-slate-800">{ar ? "مؤشرات نشاط اليوم" : "Indicateurs du jour"}</h2></div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Link to="/loads" className="block rounded-2xl outline-none transition hover:-translate-y-0.5 hover:shadow-md focus-visible:ring-2 focus-visible:ring-sky-500">
          <section className="h-full rounded-2xl border border-sky-200 bg-sky-50 p-4 text-sky-950 shadow-sm">
            <div className="flex items-center gap-2">
              <Activity className="size-5 text-sky-700" />
              <h3 className="font-bold">{ar ? "نشاط اليوم" : "Activité d’aujourd’hui"}</h3>
            </div>
            <div className="mt-3 grid grid-cols-3 gap-2">
              <div className="min-w-0">
                <p className="text-xl font-bold tabular-nums" dir="ltr">{s ? fmtNum(s.loads_today) : "—"}</p>
                <p className="text-xs opacity-70">{ar ? "عدد الاستقبالات" : "Nombre de réceptions"}</p>
              </div>
              <div className="min-w-0">
                <p className="text-xl font-bold tabular-nums" dir="ltr">{s ? `${fmtNum(s.olive_kg_today)} kg` : "—"}</p>
                <p className="text-xs opacity-70">{ar ? "الزيتون المعالج" : "Olives traitées"}</p>
              </div>
              <div className="min-w-0">
                <p className="text-xl font-bold tabular-nums" dir="ltr">{s?.oil_liters_today != null ? `${fmtNum(s.oil_liters_today)} L` : "—"}</p>
                <p className="text-xs opacity-70">{ar ? "الزيت المستخرج" : "Huile extraite"}</p>
              </div>
            </div>
          </section>
        </Link>
        <Metric label={ar ? "مداخيل العصر اليوم" : "Recettes de pressage aujourd’hui"} value={s ? money(s.revenue_today) : "—"} detail="TND" icon={Wallet} tone="border-violet-200 bg-violet-50 text-violet-950" to="/comptabilite" />
      </div>
    </section>

    <section className="space-y-3">
      <div className="flex items-center gap-2 px-1"><ShoppingBasket className="size-5 text-emerald-700" /><h2 className="text-base font-bold text-slate-800">{ar ? "المشتريات والتزويد" : "Achats et approvisionnements"}</h2></div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <SummaryPanel title={ar ? "شراء الزيتون من المزودين" : "Achats d’olives auprès des fournisseurs"} icon={ShoppingBasket}
          total={moneyOrDash(purchaseTotal)} paid={moneyOrDash(purchasePaid)} remaining={moneyOrDash(purchaseRemaining)}
          labels={{ total: ar ? "إجمالي معتمد" : "Total approuvé", paid: ar ? "المدفوع" : "Payé", remaining: ar ? "غير مدفوع" : "Impayé" }} tone="border-emerald-200 bg-emerald-50 text-emerald-950" to="/commercial?tab=purchases" />
        <SummaryPanel title={ar ? "شراء الزيت من المزودين" : "Achats d’huile auprès des fournisseurs"} icon={ShoppingBasket}
          total={moneyOrDash(supplierOilTotal)} paid={moneyOrDash(supplierOilPaid)} remaining={moneyOrDash(supplierOilRemaining)}
          labels={{ total: ar ? "إجمالي معتمد" : "Total approuvé", paid: ar ? "المدفوع" : "Payé", remaining: ar ? "غير مدفوع" : "Impayé" }} tone="border-amber-200 bg-amber-50 text-amber-950" to="/commercial?tab=supplier-oil-purchases" />
        <SummaryPanel title={ar ? "شراء الزيتون من الحرفاء" : "Achats d’olives auprès des clients"} icon={ShoppingBasket}
          total={moneyOrDash(customerOliveTotal)} paid={moneyOrDash(customerOlivePaid)} remaining={moneyOrDash(customerOliveRemaining)}
          labels={{ total: ar ? "إجمالي الشراء" : "Total achats", paid: ar ? "المدفوع" : "Payé", remaining: ar ? "غير مدفوع" : "Impayé" }} tone="border-cyan-200 bg-cyan-50 text-cyan-950" to="/commercial?tab=customer-purchases" />
        <SummaryPanel title={ar ? "شراء الزيت من الحرفاء" : "Achats d’huile auprès des clients"} icon={ShoppingBasket}
          total={moneyOrDash(customerOilTotal)} paid={moneyOrDash(customerOilPaid)} remaining={moneyOrDash(customerOilRemaining)}
          labels={{ total: ar ? "إجمالي الشراء" : "Total achats", paid: ar ? "المدفوع" : "Payé", remaining: ar ? "غير مدفوع" : "Impayé" }} tone="border-violet-200 bg-violet-50 text-violet-950" to="/commercial?tab=custody" />
      </div>
    </section>

    <section className="space-y-3">
      <div className="flex items-center gap-2 px-1"><ClipboardList className="size-5 text-indigo-700" /><h2 className="text-base font-bold text-slate-800">{ar ? "المبيعات والحمولات والفواتير" : "Ventes, chargements et facturation"}</h2></div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <SummaryPanel title={ar ? "بيع الزيت للحرفاء" : "Ventes d’huile aux clients"} icon={ShoppingCart}
          total={moneyOrDash(salesTotal)} paid={moneyOrDash(salesPaid)} remaining={moneyOrDash(salesRemaining)}
          labels={{ total: ar ? "صافي المبيعات" : "Ventes nettes", paid: ar ? "المقبوض" : "Encaissé", remaining: ar ? "المتبقي" : "À encaisser" }} tone="border-blue-200 bg-blue-50 text-blue-950" to="/commercial?tab=sales" />

        <Link to="/loads" className="block rounded-2xl outline-none transition hover:-translate-y-0.5 hover:shadow-md focus-visible:ring-2 focus-visible:ring-sky-500">
          <section className="h-full rounded-2xl border border-orange-200 bg-orange-50 p-4 text-orange-950 shadow-sm">
            <div className="flex items-center gap-2"><CalendarClock className="size-5 text-orange-700" /><h2 className="font-bold">{ar ? "حالة الحمولات" : "État des chargements"}</h2></div>
            <div className="mt-3 grid grid-cols-2 gap-3"><div><p className="text-2xl font-bold">{s ? fmtNum(s.pending) : "—"}</p><p className="text-xs opacity-70">{ar ? "قيد المعالجة" : "En attente"}</p></div><div><p className="text-2xl font-bold">{s ? fmtNum(s.loads_total - s.pending) : "—"}</p><p className="text-xs opacity-70">{ar ? "اكتملت" : "Terminés"}</p></div></div>
          </section>
        </Link>

        <Link to="/loads?tab=chargement&chargement_section=olive-purchases" className="block rounded-2xl outline-none transition hover:-translate-y-0.5 hover:shadow-md focus-visible:ring-2 focus-visible:ring-sky-500">
          <section className="h-full rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-950 shadow-sm">
            <div className="flex items-center gap-2"><Boxes className="size-5 text-emerald-700" /><h2 className="font-bold">{ar ? "حالة الشحنات – التسيير التجاري" : "État des chargements – Gestion commerciale"}</h2></div>
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-5">
              <div><p className="text-xl font-bold tabular-nums">{accounting.data ? gsChargements.length : "—"}</p><p className="text-xs opacity-70">{ar ? "الإجمالي" : "Total"}</p></div>
              <div><p className="text-xl font-bold text-amber-700 tabular-nums">{accounting.data ? gsChargementCount("DRAFT") : "—"}</p><p className="text-xs opacity-70">{ar ? "مسودة" : "Brouillons"}</p></div>
              <div><p className="text-xl font-bold text-emerald-700 tabular-nums">{accounting.data ? gsChargementCount("APPROVED") : "—"}</p><p className="text-xs opacity-70">{ar ? "معتمد" : "Approuvés"}</p></div>
              <div><p className="text-xl font-bold text-rose-700 tabular-nums">{accounting.data ? gsChargementCount("CANCELLED") : "—"}</p><p className="text-xs opacity-70">{ar ? "ملغى" : "Annulés"}</p></div>
              <div><p className="text-xl font-bold text-sky-700 tabular-nums">{accounting.data && !commercialProductionRuns.isPending && !commercialProductionRuns.isError ? fmtNum(nonTrituratedCount) : "—"}</p><p className="text-xs opacity-70">{ar ? "لم يُعصر بعد" : "Non trituré"}</p></div>
            </div>
          </section>
        </Link>

        <Link to="/factures" className="block rounded-2xl outline-none transition hover:-translate-y-0.5 hover:shadow-md focus-visible:ring-2 focus-visible:ring-sky-500">
          <section className="h-full rounded-2xl border border-indigo-200 bg-indigo-50 p-4 text-indigo-950 shadow-sm">
            <div className="flex items-center gap-2"><ClipboardList className="size-5 text-indigo-700" /><h2 className="font-bold">{ar ? "الفواتير المشتركة" : "Factures communes"}</h2></div>
            <div className="mt-3 grid grid-cols-2 gap-3">
              <div className="min-w-0">
                <p className="text-2xl font-bold tabular-nums">{accounting.data ? fmtNum(accounting.data.traditional_invoices.length) : "—"}</p>
                <p className="mt-1 text-xs opacity-70">{ar ? "فواتير الحمولات" : "Factures de chargement"}</p>
              </div>
              <div className="min-w-0">
                <p className="text-2xl font-bold tabular-nums">{accounting.data ? fmtNum(accounting.data.commercial_sales_invoices.length) : "—"}</p>
                <p className="mt-1 text-xs opacity-70">{ar ? "فواتير البيع" : "Factures de vente GS"}</p>
              </div>
            </div>
          </section>
        </Link>

      </div>
    </section>


    <section className="space-y-4" data-testid="director-analytics">
      <div className="flex flex-wrap items-center justify-between gap-2 px-1"><div className="flex items-center gap-2"><TrendingUp className="size-5 text-sky-700"/><h2 className="text-base font-bold text-slate-800">{ar?"التحليل والإنتاج والمداخيل":"Analyse, production et recettes"}</h2></div><span className="text-xs text-slate-500">{ar?"الموسم الحالي":"Saison en cours"} · {seasonStart} – {todayIso}</span></div>
      {(oliveLoads.isError||revenueReport.isError)&&<div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">{ar?"تعذر تحميل بعض بيانات التحليل؛ لا تُعرض البيانات غير المتاحة كأنها صفر.":"Certaines données analytiques sont indisponibles ; elles ne sont pas assimilées à zéro."}</div>}
      <div className="grid gap-4 xl:grid-cols-12">
        <section className="min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm xl:col-span-4"><div className="flex items-center gap-2 border-b border-slate-100 bg-[#12385D] px-4 py-3 text-sm font-bold text-white"><TrendingUp className="size-4"/>{ar?"تطور المداخيل":"Évolution des recettes"}</div><div className="p-4">{revenueReport.isError?<p className="py-12 text-center text-sm text-amber-800">{ar?"تقرير المداخيل غير متاح.":"Rapport des recettes indisponible."}</p>:revenueRows.length?<div className="h-56" dir="ltr"><ResponsiveContainer width="100%" height="100%"><LineChart data={revenueRows}><CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0"/><XAxis dataKey="period" fontSize={10}/><YAxis fontSize={10}/><Tooltip formatter={(value)=>([`${fmtMoney(Number(value))} TND`,ar?"المداخيل":"Recettes"])}/><Line type="monotone" dataKey="revenue" stroke="#2563EB" strokeWidth={3} dot={{r:3}}/></LineChart></ResponsiveContainer></div>:<p className="py-12 text-center text-sm text-slate-500">{ar?"لا توجد مداخيل مسجلة في هذه الفترة.":"Aucune recette enregistrée sur cette période."}</p>}</div></section>
        <section className="min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm xl:col-span-5"><div className="flex items-center gap-2 border-b border-slate-100 bg-[#12385D] px-4 py-3 text-sm font-bold text-white"><Factory className="size-4"/>{ar?"الإنتاج الشهري للزيتون":"Apports d’olives par mois"}</div><div className="p-4">{oliveLoads.isError?<p className="py-12 text-center text-sm text-amber-800">{ar?"بيانات الحمولات غير متاحة.":"Données des chargements indisponibles."}</p>:monthlyOliveRows.length?<div className="h-56" dir="ltr"><ResponsiveContainer width="100%" height="100%"><BarChart data={monthlyOliveRows}><CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0"/><XAxis dataKey="period" fontSize={10}/><YAxis fontSize={10}/><Tooltip formatter={(value)=>([`${fmtNum(Number(value))} kg`,ar?"الزيتون":"Olives"])}/><Bar dataKey="olives" name={ar?"الزيتون (kg)":"Olives (kg)"} fill="#16834A" radius={[5,5,0,0]}/></BarChart></ResponsiveContainer></div>:<p className="py-12 text-center text-sm text-slate-500">{ar?"لا توجد حمولات في الموسم الحالي.":"Aucun chargement sur la saison en cours."}</p>}</div></section>
        <section className="min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm xl:col-span-3"><div className="flex items-center gap-2 border-b border-slate-100 bg-[#12385D] px-4 py-3 text-sm font-bold text-white"><Sprout className="size-4"/>{ar?"توزيع الأصناف":"Répartition par variété"}</div><div className="p-4">{oliveLoads.isError?<p className="py-12 text-center text-sm text-amber-800">{ar?"بيانات الحمولات غير متاحة.":"Données des chargements indisponibles."}</p>:varietyTotals.some(row=>row.olives>0)?<div className="h-56" dir="ltr"><ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={varietyTotals.filter(row=>row.olives>0)} dataKey="olives" nameKey="name" innerRadius={48} outerRadius={78} paddingAngle={2}>{varietyTotals.filter(row=>row.olives>0).map((row,index)=><Cell key={row.name} fill={["#16834A","#2563EB","#D97706","#7C3AED","#0891B2","#BE123C","#64748B"][index%7]}/>)}</Pie><Tooltip formatter={(value)=>([`${fmtNum(Number(value))} kg`,ar?"الزيتون":"Olives"])}/><Legend wrapperStyle={{fontSize:"11px"}}/></PieChart></ResponsiveContainer></div>:<p className="py-12 text-center text-sm text-slate-500">{ar?"لا توجد كميات أصناف.":"Aucune quantité par variété."}</p>}</div></section>
      </div>
      <div className="grid gap-4 xl:grid-cols-12">
        <section className="min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm xl:col-span-6"><div className="flex items-center gap-2 border-b border-slate-100 bg-[#12385D] px-4 py-3 text-sm font-bold text-white"><Users className="size-4"/>{ar?"أهم 5 حرفاء حسب كمية الزيتون":"Top 5 clients par volume d’olives"}</div><div className="p-4">{oliveLoads.isError?<p className="py-8 text-center text-sm text-amber-800">{ar?"بيانات الحمولات غير متاحة.":"Données des chargements indisponibles."}</p>:topOliveClients.length?<div className="overflow-x-auto"><table className="w-full text-sm"><thead className="text-slate-500"><tr><th className="pb-2 text-start">{ar?"الحريف":"Client"}</th><th className="pb-2 text-end">{ar?"الكمية (kg)":"Olives (kg)"}</th><th className="pb-2 text-end">{ar?"الحمولات":"Lots"}</th></tr></thead><tbody>{topOliveClients.map(row=><tr key={row.name} className="border-t border-slate-100"><td className="py-2 font-medium">{row.name}</td><td className="py-2 text-end tabular-nums">{fmtNum(row.olives)}</td><td className="py-2 text-end">{fmtNum(row.loads)}</td></tr>)}</tbody></table></div>:<p className="py-8 text-center text-sm text-slate-500">{ar?"لا توجد بيانات حرفاء.":"Aucune donnée client."}</p>}</div></section>
        <section className="min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm xl:col-span-6"><div className="flex items-center gap-2 border-b border-slate-100 bg-[#12385D] px-4 py-3 text-sm font-bold text-white"><AlertTriangle className="size-4"/>{ar?"التحليلات والتوصيات":"Analyses & recommandations"}</div><div className="space-y-3 p-4 text-sm">{oliveLoads.isError?<p className="text-amber-800">{ar?"تعذر تحليل بيانات الموسم.":"Impossible d’analyser les données de la saison."}</p>:<>{lowYieldVarieties.slice(0,2).map(row=><div key={row.name} className="flex gap-2"><AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600"/><span>{ar?`مردودية صنف ${row.name} أقل من متوسط الموسم؛ راجع التحليل وظروف العصر.`:`Le rendement de ${row.name} est inférieur à la moyenne ; vérifier l’analyse et les conditions de trituration.`}</span></div>)}{missingVarietyKg>0&&<div className="flex gap-2"><AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600"/><span>{ar?`هناك ${fmtNum(missingVarietyKg)} kg دون تحديد الصنف.`:`${fmtNum(missingVarietyKg)} kg sans variété renseignée.`}</span></div>}{overdueLoads.length>0&&<div className="flex gap-2"><AlertTriangle className="mt-0.5 size-4 shrink-0 text-rose-600"/><span>{ar?`عدد الحمولات المتأخرة: ${fmtNum(overdueLoads.length)}.`:`Chargements en retard : ${fmtNum(overdueLoads.length)}.`}</span></div>}{!lowYieldVarieties.length&&!missingVarietyKg&&!overdueLoads.length&&<div className="flex gap-2"><CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600"/><span>{ar?"لا توجد تنبيهات وفق البيانات المتاحة.":"Aucune alerte détectée selon les données disponibles."}</span></div>}</>}</div></section>
      </div>
    </section>
    <section
      className="rounded-2xl border border-teal-200 bg-teal-50 p-4 shadow-sm md:col-span-3 cursor-pointer outline-none transition hover:shadow-md focus-visible:ring-2 focus-visible:ring-sky-500"
      role="link"
      tabIndex={0}
      aria-label={ar ? "فتح صفحة العمال" : "Ouvrir la page des employés"}
      onClick={() => navigate("/workforce")}
      onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); navigate("/workforce"); } }}
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="font-bold text-teal-950">{ar ? "العمال" : "Employés"}</h2>
        <span className="rounded-full bg-white/80 px-3 py-1 text-sm font-semibold text-teal-800">{workers.data ? workers.data.workers.length : "—"}</span>
      </div>
      {workers.isError || attendance.isError ? <p className="text-sm text-amber-700">{ar ? "تعذر تحميل بيانات العمال أو ساعات العمل." : "Impossible de charger les employés ou leurs heures travaillées."}</p> :
        workers.isPending || attendance.isPending ? <p className="text-sm text-stone-500">{ar ? "جارٍ تحميل العمال وساعات العمل…" : "Chargement des employés et des heures…"}</p> :
        workers.data.workers.length === 0
          ? <p className="text-sm text-stone-500">{ar ? "لا يوجد عمال مسجلون." : "Aucun employé enregistré."}</p>
          : <div className="overflow-x-auto rounded-xl border border-teal-100 bg-white/80">
              <table className="w-full min-w-[360px] text-sm">
                <thead className="bg-teal-100/70 text-teal-950">
                  <tr>
                    <th scope="col" className="px-3 py-2 text-start font-semibold">{ar ? "العامل" : "Employé"}</th>
                    <th scope="col" className="px-3 py-2 text-start font-semibold">{ar ? "الحالة" : "Statut"}</th>
                    <th scope="col" className="px-3 py-2 text-end font-semibold">{ar ? "Total" : "Total"}</th>
                  </tr>
                </thead>
                <tbody>
                  {workers.data.workers.map((worker) => (
                    <tr key={String(worker.id ?? worker._id ?? worker.username)} className="border-t border-teal-100">
                      <td className="px-3 py-2 font-medium text-stone-800">{worker.full_name || worker.username || "—"}</td>
                      <td className="px-3 py-2">
                        <span className={`rounded-full px-2 py-1 text-xs font-semibold ${worker.archived === true ? "bg-stone-100 text-stone-700" : worker.active === true ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-800"}`}>{worker.archived === true ? (ar ? "مؤرشف" : "Archivé") : worker.active === true ? (ar ? "نشط" : "Actif") : (ar ? "غير نشط" : "Inactif")}</span>
                      </td>
                      <td className="px-3 py-2 text-end font-semibold tabular-nums text-teal-900" dir="ltr">{formatWorkedHours(workedMinutesByWorker.get(String(worker.id)) ?? 0)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>}
      <p className="mt-3 text-xs text-teal-900/70">{ar ? `مجموع ساعات العمل خلال الشهر الحالي (${monthRange.first.slice(0, 7)})؛ انقر لفتح صفحة العمال.` : `Total des heures travaillées pendant le mois en cours (${monthRange.first.slice(0, 7)}). Cliquez pour ouvrir la page des employés.`}</p>
    </section>
    {loading && <p className="text-xs text-stone-500">{ar ? "جارٍ تحميل البيانات…" : "Chargement des données…"}</p>}
  </div>;
}
