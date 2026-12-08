import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Activity, AlertTriangle, BarChart3, CalendarDays, CheckCircle2, Droplets, Factory, RefreshCw, Sprout, TrendingDown, TrendingUp, Wallet } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { apiGet } from "@/lib/api";
import type { Load, RevenueReport, Stats } from "@/lib/types";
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
  const loadsQuery = useQuery({ queryKey: ["analytics-loads"], queryFn: () => apiGet<Load[]>("/loads?limit=1000"), enabled: !!isAdmin, staleTime: 30_000 });
  const statsQuery = useQuery({ queryKey: ["analytics-stats"], queryFn: () => apiGet<Stats>("/stats"), enabled: !!isAdmin, staleTime: 30_000 });
  const reportQuery = useQuery({
    queryKey: ["analytics-revenue", start, end],
    queryFn: () => apiGet<RevenueReport>(`/reports/revenue?period=monthly&start=${start}&end=${end}`),
    enabled: !!isAdmin && !!start && !!end && start <= end,
    retry: false,
  });
  const allLoads = loadsQuery.data ?? [];
  const seasons = [...new Set(allLoads.map((load) => load.season).filter(Boolean))].sort().reverse();
  const varieties = [...new Set(allLoads.map((load) => load.variety?.trim()).filter((value): value is string => !!value))].sort((a, b) => a.localeCompare(b, "fr"));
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
    const groups = new Map<string, Load[]>();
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
  }, [filtered, totalOlives, ar]);
  const revenueRows = reportQuery.data?.rows ?? [];
  const revenue = reportQuery.data?.total?.revenue;
  const revenueAvailable = revenue != null && !reportQuery.isError;
  const averageYieldByVariety = avgYield == null ? [] : varietyRows.filter((row) => row.yield != null && row.name !== (ar ? "غير محدد" : "Non renseignée"));
  const lowYieldRows = averageYieldByVariety.filter((row) => avgYield != null && (row.yield as number) < avgYield * 0.9);
  const missingVarietyKg = filtered.filter((load) => !load.variety?.trim()).reduce((sum, load) => sum + Number(load.olive_kg || 0), 0);
  const overdueLoads = filtered.filter((load) => ["pending", "pressing"].includes(load.status) && load.day < todayIso && (today.getTime() - new Date(load.day + "T12:00:00").getTime()) > 3 * 86400000);
  const refresh = () => { void Promise.all([loadsQuery.refetch(), statsQuery.refetch(), reportQuery.refetch()]); };

  if (me.isPending) return <div className="p-6 text-stone-500">{ar ? "جارٍ التحقق من الصلاحيات…" : "Vérification des autorisations…"}</div>;
  if (!isAdmin) return <div className="rounded-2xl border border-red-200 bg-red-50 p-5 text-red-800">{ar ? "هذه الصفحة متاحة للمدير فقط." : "Cette page est réservée à l’administrateur."}</div>;

  const loading = loadsQuery.isPending || statsQuery.isPending;
  const money = revenueAvailable ? `${fmtMoney(Number(revenue))} TND` : "—";
  const productionRows = varietyRows.filter((row) => row.olives > 0);
  const tabs: { value: Tab; fr: string; ar: string }[] = [
    { value: "overview", fr: "Vue d'ensemble", ar: "نظرة عامة" },
    { value: "commercial", fr: "Commercial", ar: "تجاري" },
    { value: "financial", fr: "Financier", ar: "مالي" },
    { value: "production", fr: "Production", ar: "الإنتاج" },
    { value: "performance", fr: "Performance", ar: "الأداء" },
    { value: "reports", fr: "Rapports", ar: "التقارير" },
  ];

  return <div className="mx-auto max-w-[1600px] space-y-4 pb-6" data-testid="analytics-page">
    <header className="overflow-hidden rounded-2xl border border-slate-800 bg-[#101C2B] text-white shadow-lg">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-gradient-to-r from-[#102B48] via-[#174B55] to-[#365C32] px-5 py-4">
        <div><div className="flex items-center gap-2"><BarChart3 className="size-6 text-lime-300" /><h1 className="text-xl font-bold">{ar ? "التحليل والذكاء" : "Analyse & Intelligence"}</h1></div><p className="mt-1 text-sm text-slate-200">{ar ? "رؤية شاملة لمؤشرات المعصرة واتخاذ القرار" : "Analyse consolidée de l’activité et aide à la décision"}</p></div>
        <Button variant="outline" size="sm" onClick={refresh} className="border-white/30 bg-white/10 text-white hover:bg-white/20"><RefreshCw className="me-2 size-4" />{ar ? "تحديث" : "Actualiser"}</Button>
      </div>
      <div className="flex flex-wrap items-end gap-3 bg-white px-4 py-3 text-slate-800">
        <div className="space-y-1 text-xs font-semibold"><span className="block">{ar ? "من تاريخ" : "Du"}</span><input aria-label={ar ? "من تاريخ" : "Du"} type="date" value={start} max={end || undefined} onChange={(event) => setStart(event.target.value)} className="block h-9 rounded-lg border border-slate-200 bg-white px-2 text-sm" /></div>
        <div className="space-y-1 text-xs font-semibold"><span className="block">{ar ? "إلى تاريخ" : "Au"}</span><input aria-label={ar ? "إلى تاريخ" : "Au"} type="date" value={end} min={start || undefined} onChange={(event) => setEnd(event.target.value)} className="block h-9 rounded-lg border border-slate-200 bg-white px-2 text-sm" /></div>
        <div className="space-y-1 text-xs font-semibold"><span className="block">{ar ? "الموسم" : "Saison"}</span><Select value={season} onValueChange={setSeason}><SelectTrigger className="h-9 w-40 bg-white"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">{ar ? "كل المواسم" : "Toutes les saisons"}</SelectItem>{seasons.map((value) => <SelectItem key={value} value={value}>{value}</SelectItem>)}</SelectContent></Select></div>
        <div className="space-y-1 text-xs font-semibold"><span className="block">{ar ? "نوع الزيتون" : "Variété d'olives"}</span><Select value={variety} onValueChange={setVariety}><SelectTrigger className="h-9 w-48 bg-white"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">{ar ? "كل الأصناف" : "Toutes les variétés"}</SelectItem>{varieties.map((value) => <SelectItem key={value} value={value}>{value}</SelectItem>)}</SelectContent></Select></div>
      </div>
    </header>

    <Tabs value={tab} onValueChange={(value) => setTab(value as Tab)}>
      <TabsList className="flex h-auto w-full flex-wrap justify-start gap-1 rounded-xl border border-slate-200 bg-white p-1 shadow-sm">
        {tabs.map((item) => <TabsTrigger key={item.value} value={item.value} className="rounded-lg px-4 py-2 font-semibold data-[state=active]:bg-blue-700 data-[state=active]:text-white">{ar ? item.ar : item.fr}</TabsTrigger>)}
      </TabsList>

      <TabsContent value="overview" className="mt-4 space-y-4">
        {loadsQuery.isError && <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">{ar ? "تعذر تحميل بيانات الحمولات؛ لا يمكن عرض التحليل." : "Impossible de charger les chargements. L’analyse est indisponible."}</div>}
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Metric title={ar ? "الزيتون المعصور/المسجل" : "Olives enregistrées"} value={loading ? "…" : `${fmtNum(totalOlives)} kg`} hint={ar ? "حسب الفلاتر" : "Selon les filtres"} icon={Sprout} tone="border-emerald-200 bg-emerald-50 text-emerald-950" />
          <Metric title={ar ? "الزيت المستخرج" : "Huile obtenue"} value={loading ? "…" : `${fmtNum(totalOil)} L`} hint={ar ? "اللترات المسجلة" : "Litres enregistrés"} icon={Droplets} tone="border-blue-200 bg-blue-50 text-blue-950" />
          <Metric title={ar ? "متوسط المردودية" : "Rendement moyen"} value={avgYield == null ? "—" : `${fmtNum(avgYield)} %`} hint={ar ? "من الحمولات ذات المردودية المسجلة" : "Chargements avec rendement renseigné"} icon={Activity} tone="border-amber-200 bg-amber-50 text-amber-950" />
          <Metric title={ar ? "مداخيل الفترة" : "Recettes de la période"} value={reportQuery.isPending ? "…" : money} hint={ar ? "حسب تقرير الإيرادات" : "Selon le rapport des recettes"} icon={Wallet} tone="border-violet-200 bg-violet-50 text-violet-950" />
        </div>
        <div className="grid gap-4 xl:grid-cols-2">
          <Panel title={ar ? "تطور المداخيل" : "Évolution des recettes"} icon={TrendingUp}>
            {revenueRows.length ? <div className="h-64" dir="ltr"><ResponsiveContainer width="100%" height="100%"><LineChart data={revenueRows}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="period" fontSize={11} /><YAxis fontSize={11} /><Tooltip formatter={(value) => [`${fmtMoney(Number(value))} TND`, ar ? "المداخيل" : "Recettes"]} /><Line type="monotone" dataKey="revenue" stroke="#2563EB" strokeWidth={3} dot={{ r: 3 }} /></LineChart></ResponsiveContainer></div> : <p className="py-16 text-center text-sm text-slate-500">{reportQuery.isError ? (ar ? "تعذر تحميل تقرير الإيرادات." : "Rapport des recettes indisponible.") : (ar ? "لا توجد بيانات للفترة المحددة." : "Aucune donnée pour cette période.")}</p>}
          </Panel>
          <Panel title={ar ? "توزيع الزيتون حسب الصنف" : "Répartition des olives par variété"} icon={Sprout}>
            {productionRows.length ? <div className="h-64" dir="ltr"><ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={productionRows} dataKey="olives" nameKey="name" innerRadius={58} outerRadius={92} paddingAngle={2}>{productionRows.map((row, index) => <Cell key={row.name} fill={COLORS[index % COLORS.length]} />)}</Pie><Tooltip formatter={(value) => [`${fmtNum(Number(value))} kg`, ar ? "الزيتون" : "Olives"]} /><Legend /></PieChart></ResponsiveContainer></div> : <p className="py-16 text-center text-sm text-slate-500">{ar ? "لا توجد أصناف مسجلة." : "Aucune variété renseignée."}</p>}
          </Panel>
        </div>
      </TabsContent>

      <TabsContent value="commercial" className="mt-4 space-y-4">
        <div className="grid gap-3 sm:grid-cols-3"><Metric title={ar ? "عدد الحمولات" : "Nombre de chargements"} value={fmtNum(filtered.length)} hint={ar ? "بعد تطبيق الفلاتر" : "Après filtrage"} icon={Factory} tone="border-blue-200 bg-blue-50 text-blue-950" /><Metric title={ar ? "حمولات مكتملة" : "Chargements terminés"} value={fmtNum(completed.length)} hint={ar ? "منجزة أو مسلمة" : "Terminés ou livrés"} icon={CheckCircle2} tone="border-emerald-200 bg-emerald-50 text-emerald-950" /><Metric title={ar ? "مداخيل الفترة" : "Recettes"} value={money} hint={ar ? "إن توفر تقرير الإيرادات" : "Si le rapport est disponible"} icon={Wallet} tone="border-violet-200 bg-violet-50 text-violet-950" /></div>
        <Panel title={ar ? "النشاط حسب الفترة" : "Activité par période"} icon={BarChart3}>
          {revenueRows.length ? <div className="h-72" dir="ltr"><ResponsiveContainer width="100%" height="100%"><BarChart data={revenueRows}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="period" fontSize={11} /><YAxis /><Tooltip /><Legend /><Bar dataKey="loads" name={ar ? "الحمولات" : "Chargements"} fill="#16834A" radius={[5,5,0,0]} /><Bar dataKey="revenue" name={ar ? "المداخيل" : "Recettes"} fill="#2563EB" radius={[5,5,0,0]} /></BarChart></ResponsiveContainer></div> : <p className="py-12 text-center text-sm text-slate-500">{ar ? "لا توجد بيانات." : "Aucune donnée."}</p>}
        </Panel>
      </TabsContent>

      <TabsContent value="financial" className="mt-4 space-y-4">
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950"><strong>{ar ? "حدود النسخة الأولى:" : "Périmètre de cette première version :"}</strong> {ar ? "تعرض هذه الصفحة المداخيل المتاحة فقط. لن نسميها أرباحاً أو نتيجة صافية قبل ربط المصاريف وحركات الخزينة والديون والتحقق من عدم التكرار." : "Cette première version affiche les recettes disponibles uniquement. Elles ne sont pas présentées comme un bénéfice net tant que dépenses, trésorerie et dettes ne sont pas rapprochées."}</div>
        <div className="grid gap-3 sm:grid-cols-2"><Metric title={ar ? "إيرادات الفترة" : "Recettes de la période"} value={money} hint={ar ? "من تقرير الإيرادات" : "Rapport des recettes"} icon={Wallet} tone="border-emerald-200 bg-emerald-50 text-emerald-950" /><Metric title={ar ? "مصاريف مؤكدة ضمن هذا التقرير" : "Dépenses consolidées"} value="—" hint={ar ? "تتطلب ربطاً محاسبياً موثقاً" : "Rapprochement comptable requis"} icon={AlertTriangle} tone="border-amber-200 bg-amber-50 text-amber-950" /></div>
      </TabsContent>

      <TabsContent value="production" className="mt-4 space-y-4">
        <div className="grid gap-3 sm:grid-cols-3"><Metric title={ar ? "كمية الزيتون" : "Olives triturées"} value={`${fmtNum(totalOlives)} kg`} hint={ar ? "حسب الحمولات المسجلة" : "Chargements enregistrés"} icon={Sprout} tone="border-emerald-200 bg-emerald-50 text-emerald-950" /><Metric title={ar ? "كمية الزيت" : "Huile obtenue"} value={`${fmtNum(totalOil)} L`} hint={ar ? "اللترات المسجلة" : "Litres enregistrés"} icon={Droplets} tone="border-blue-200 bg-blue-50 text-blue-950" /><Metric title={ar ? "المردودية العامة" : "Rendement global"} value={avgYield == null ? "—" : `${fmtNum(avgYield)} %`} hint={ar ? "متوسط القيم المسجلة" : "Moyenne des rendements saisis"} icon={Activity} tone="border-amber-200 bg-amber-50 text-amber-950" /></div>
        <Panel title={ar ? "تحليل أنواع الزيتون المعصور" : "Analyse par variété d’olives triturées"} icon={Sprout}>
          <div className="overflow-x-auto"><table className="w-full min-w-[650px] text-sm"><thead className="bg-slate-50 text-slate-600"><tr><th className="p-3 text-start">{ar ? "نوع الزيتون" : "Variété"}</th><th className="p-3 text-end">{ar ? "الحمولات" : "Chargements"}</th><th className="p-3 text-end">{ar ? "الكمية (kg)" : "Olives (kg)"}</th><th className="p-3 text-end">{ar ? "الزيت (L)" : "Huile (L)"}</th><th className="p-3 text-end">{ar ? "المردودية" : "Rendement"}</th><th className="p-3 text-end">{ar ? "الحصة" : "Part"}</th></tr></thead><tbody>{varietyRows.map((row) => <tr key={row.name} className="border-b border-slate-100"><td className="p-3 font-semibold">{row.name}</td><td className="p-3 text-end">{fmtNum(row.loads)}</td><td className="p-3 text-end tabular-nums">{fmtNum(row.olives)}</td><td className="p-3 text-end tabular-nums">{fmtNum(row.oil)}</td><td className="p-3 text-end tabular-nums">{row.yield == null ? "—" : `${fmtNum(row.yield)} %`}</td><td className="p-3 text-end tabular-nums">{fmtNum(row.share)} %</td></tr>)}{!varietyRows.length && <tr><td colSpan={6} className="p-8 text-center text-slate-500">{ar ? "لا توجد بيانات للفترة المحددة." : "Aucune donnée pour la période sélectionnée."}</td></tr>}</tbody></table></div>
          <p className="mt-3 text-xs text-slate-500">{ar ? "المردودية حسب الصنف هي متوسط مردوديات الحمولات التي تحمل ذلك الصنف؛ ولا يتم افتراض مردودية لحمولة دون بيانات." : "Le rendement par variété est la moyenne des rendements saisis sur les chargements de cette variété. Aucune valeur n’est inventée."}</p>
        </Panel>
      </TabsContent>

      <TabsContent value="performance" className="mt-4 space-y-4">
        <Panel title={ar ? "مؤشرات الأداء والتنبيهات" : "Indicateurs de performance et alertes"} icon={Activity}>
          <div className="space-y-3">
            {lowYieldRows.map((row) => <div key={row.name} className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3"><TrendingDown className="mt-0.5 size-5 shrink-0 text-amber-700" /><div className="text-sm"><strong>{ar ? `مردودية ${row.name} أقل من المتوسط العام` : `Rendement inférieur à la moyenne : ${row.name}`}</strong><p className="mt-1 text-amber-900">{ar ? `المردودية ${fmtNum(row.yield)}% مقابل متوسط ${fmtNum(avgYield)}%. راجع عينات التحليل وجودة الزيتون وظروف العصر قبل تحديد السبب.` : `Rendement ${fmtNum(row.yield)}% contre ${fmtNum(avgYield)}% en moyenne. Vérifier les analyses, la qualité des olives et les conditions d’extraction avant de conclure.`}</p></div></div>)}
            {overdueLoads.length > 0 && <div className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-3"><AlertTriangle className="mt-0.5 size-5 shrink-0 text-rose-700" /><div className="text-sm"><strong>{ar ? `${overdueLoads.length} حمولة ما زالت قيد الانتظار منذ أكثر من 3 أيام` : `${overdueLoads.length} chargement(s) en attente depuis plus de 3 jours`}</strong><p className="mt-1">{ar ? "راجع حالة العصر والتسليم لهذه الحمولات." : "Vérifier l’état de trituration et de livraison de ces chargements."}</p></div></div>}
            {missingVarietyKg > 0 && <div className="flex items-start gap-3 rounded-xl border border-sky-200 bg-sky-50 p-3"><AlertTriangle className="mt-0.5 size-5 shrink-0 text-sky-700" /><div className="text-sm"><strong>{ar ? "بعض الحمولات دون تحديد نوع الزيتون" : "Variété non renseignée sur certains chargements"}</strong><p className="mt-1">{ar ? `${fmtNum(missingVarietyKg)} kg لا يمكن تصنيفها حسب الصنف. استكمل بيانات النوع لتحسين دقة التحليل.` : `${fmtNum(missingVarietyKg)} kg ne peuvent pas être ventilés par variété. Compléter la saisie pour fiabiliser l’analyse.`}</p></div></div>}
            {!lowYieldRows.length && !overdueLoads.length && !missingVarietyKg && <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900"><CheckCircle2 className="size-5" />{ar ? "لا توجد تنبيهات وفق المؤشرات المتاحة والفلاتر الحالية." : "Aucune alerte selon les indicateurs disponibles et les filtres actuels."}</div>}
          </div>
        </Panel>
        <p className="text-xs text-slate-500">{ar ? "التنبيهات مؤشرات للمراجعة وليست تشخيصاً تلقائياً لسبب المشكلة." : "Les alertes signalent des points à vérifier ; elles ne constituent pas un diagnostic automatique de la cause."}</p>
      </TabsContent>

      <TabsContent value="reports" className="mt-4 space-y-4">
        <Panel title={ar ? "ملخص التقرير" : "Synthèse du rapport"} icon={CalendarDays}>
          <div className="grid gap-3 sm:grid-cols-3"><div className="rounded-xl bg-slate-50 p-3"><p className="text-xs text-slate-500">{ar ? "الفترة" : "Période"}</p><p className="mt-1 font-semibold">{dateText(start)} – {dateText(end)}</p></div><div className="rounded-xl bg-slate-50 p-3"><p className="text-xs text-slate-500">{ar ? "الحمولات" : "Chargements"}</p><p className="mt-1 font-semibold">{fmtNum(filtered.length)}</p></div><div className="rounded-xl bg-slate-50 p-3"><p className="text-xs text-slate-500">{ar ? "المداخيل" : "Recettes"}</p><p className="mt-1 font-semibold">{money}</p></div></div>
          <Button className="mt-4" onClick={() => window.print()}>{ar ? "طباعة التحليل" : "Imprimer l’analyse"}</Button>
        </Panel>
      </TabsContent>
    </Tabs>
    {(loadsQuery.isError || reportQuery.isError) && <p className="text-xs text-amber-700">{ar ? "بعض مصادر البيانات غير متاحة حالياً؛ راجع حالة الاتصال قبل اعتماد التقرير." : "Certaines sources sont indisponibles. Vérifier la connexion avant d’utiliser le rapport."}</p>}
  </div>;
}
