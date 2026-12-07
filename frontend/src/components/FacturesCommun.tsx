import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { FileText, Search, Pencil, Printer, Trash2, FileSpreadsheet, BookOpenCheck } from "lucide-react";
import { apiGet } from "@/lib/api";
import { fmtDate, fmtMoney, fmtNum, useI18n } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import ClientAccounts from "@/components/ClientAccounts";
import { StatCard } from "@/components/shared";
import { useMe } from "@/lib/useMe";

type AnyRow = Record<string, any>;
type CombinedRow = {
  id: string; source: "Oro Verde" | "GS"; number: string; date: string;
  client: string; load: string; quantity: number; unitPrice: number;
  total: number; paid: number; settled: number; credits: number; balance: number;
  status: string; rawId: string;
};

export default function FacturesCommun({ initialGsInvoiceId = "" }: { initialGsInvoiceId?: string }) {
  const { lang } = useI18n();
  const ar = lang === "ar";
  const admin = useMe().data?.role === "admin";
  const navigate = useNavigate();
  const [source, setSource] = useState("all");
  const [status, setStatus] = useState("all");
  const [search, setSearch] = useState("");
  const [selectedInvoiceId, setSelectedInvoiceId] = useState(initialGsInvoiceId);
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const traditional = useQuery({
    queryKey: ["invoices", "combined"],
    queryFn: () => apiGet<AnyRow[]>("/invoices"),
  });
  const gsInvoices = useQuery({
    queryKey: ["commercial", "factures", "invoices", "combined"],
    queryFn: async () => {
      const result = await apiGet<AnyRow[]>("/commercial/v1/sales-invoices?limit=500");
      return Array.isArray(result) ? result : [];
    },
  });
  const buyersQuery = useQuery({
    queryKey: ["commercial", "factures", "buyers", "combined"],
    queryFn: async () => {
      const result = await apiGet<AnyRow[]>("/commercial/v1/buyers?limit=500");
      return Array.isArray(result) ? result : [];
    },
  });
  useEffect(() => {
    if (!initialGsInvoiceId || !gsInvoices.data?.length) return;
    const target = gsInvoices.data.find((invoice: AnyRow) => String(invoice.id) === initialGsInvoiceId);
    if (target) setSelectedInvoiceId(String(target.id));
  }, [initialGsInvoiceId, gsInvoices.data]);
  const rows = useMemo<CombinedRow[]>(() => {
    const ov = (traditional.data ?? []).map((x): CombinedRow => ({
      id: "ov:" + x.id, rawId: String(x.id), source: "Oro Verde",
      number: String(x.number ?? "—"), date: String(x.created_at ?? x.day ?? ""),
      client: String(x.client_name ?? "—"), load: String(x.load_code ?? "—"),
      quantity: Number(x.oil_kg ?? 0), unitPrice: Number(x.price_per_kg ?? 0),
      total: Number(x.total ?? 0), paid: Number(x.paid_amount ?? 0), settled: Number(x.paid_amount ?? 0), credits: 0,
      balance: Number(x.balance ?? 0),
      status: Number(x.balance ?? 0) <= 0.005 ? "PAID" : Number(x.paid_amount ?? 0) > 0 ? "PARTIAL" : "UNPAID",
    }));
    const buyers = buyersQuery.data ?? [];
    const gs = (gsInvoices.data ?? []).map((x): CombinedRow => {
      const buyer = buyers.find((b: AnyRow) => b.id === x.buyer_id);
      return {
        id: "gs:" + x.id, rawId: String(x.id), source: "GS",
        number: String(x.document_number ?? "—"), date: String(x.sale_date ?? x.created_at ?? ""),
        client: String(buyer?.name ?? x.buyer_name ?? "—"), load: String(x.batch_code ?? "—"),
        quantity: Number(x.quantity_kg ?? 0), unitPrice: Number(x.unit_price_dt ?? 0),
        total: Number(x.total_amount_dt ?? 0), paid: Number(x.paid_amount_dt ?? 0),
        settled: Number(x.paid_amount_dt ?? 0) + Number(x.applied_credit_amount_dt ?? 0),
        credits: Number(x.credited_amount_dt ?? 0), balance: Number(x.outstanding_amount_dt ?? 0),
        status: String(x.payment_status ?? "UNPAID"),
      };
    });
    return [...ov, ...gs].sort((a, b) => String(b.date).localeCompare(String(a.date)));
  }, [traditional.data, gsInvoices.data, buyersQuery.data]);
  const filtered = useMemo(() => {
    const q = search.trim().toLocaleLowerCase();
    return rows.filter((r) => {
      const d = String(r.date ?? "").slice(0, 10);
      const state = r.status.toUpperCase();
      const statusMatch = status === "all" ||
        (status === "paid" && ["PAID", "SETTLED"].includes(state)) ||
        (status === "partial" && ["PARTIAL", "PARTIALLY_PAID"].includes(state)) ||
        (status === "unpaid" && ["UNPAID", "PENDING"].includes(state)) ||
        (status === "credited" && state === "CREDITED");
      return (source === "all" || r.source === source) && statusMatch &&
        (!start || d >= start) && (!end || d <= end) &&
        (!q || [r.number, r.client, r.load, r.source].join(" ").toLocaleLowerCase().includes(q));
    });
  }, [rows, source, status, start, end, search]);
  const labels = ar ? {
    search: "ابحث عن فاتورة أو حريف أو كود التتبع", source: "المصدر", all: "الكل",
    status: "حالة الدفع", paid: "مدفوعة", partial: "مدفوعة جزئياً", unpaid: "غير مدفوعة",
    credited: "مغطاة بإشعار دائن", from: "من", to: "إلى", number: "رقم الفاتورة",
    date: "التاريخ", client: "الحريف", load: "الحمولة", quantity: "الكمية (kg)",
    unit: "السعر الوحدوي/L", total: "الإجمالي", paidCol: "المدفوع", credits: "Avoirs",
    balance: "المتبقي", state: "الحالة", actions: "الإجراءات", open: "فتح الأصل", view: "عرض الفاتورة", edit: "تعديل الفاتورة", print: "طباعة الفاتورة", remove: "حذف الفاتورة",
    origin: "المصدر", loading: "جار تحميل الفواتير…", none: "لا توجد فواتير مطابقة",
    error: "تعذر تحميل بعض الفواتير. تحقق من الاتصال ثم أعد المحاولة.",
  } : {
    search: "Rechercher facture, client ou code de traçabilité", source: "Origine", all: "Toutes",
    status: "Statut", paid: "Payée", partial: "Partielle", unpaid: "Impayée",
    credited: "Couverte par avoir", from: "Du", to: "Au", number: "N° facture",
    date: "Date", client: "Client", load: "Chargement", quantity: "Quantité (kg)",
    unit: "Prix unitaire/L", total: "Total", paidCol: "Payé", credits: "Avoirs",
    balance: "Reste", state: "Statut", actions: "Actions", open: "Ouvrir l’original", view: "Voir la facture", edit: "Modifier la facture", print: "Imprimer la facture", remove: "Supprimer la facture",
    origin: "Origine", loading: "Chargement des factures…", none: "Aucune facture correspondante",
    error: "Certaines factures n’ont pas pu être chargées. Vérifiez la connexion et actualisez.",
  };
  const loading = traditional.isPending || gsInvoices.isPending || buyersQuery.isPending;
  const failed = traditional.isError || gsInvoices.isError || buyersQuery.isError;
  const money = (v: number) => fmtMoney(v);
  const totalInvoiced = filtered.reduce((sum, row) => sum + row.total, 0);
  const totalPaid = filtered.reduce((sum, row) => sum + row.settled, 0);
  const totalRemaining = filtered.reduce((sum, row) => sum + row.balance, 0);
  const statusLabel = (value: string) => {
    const v = value.toUpperCase();
    if (["PAID", "SETTLED"].includes(v)) return labels.paid;
    if (["PARTIAL", "PARTIALLY_PAID"].includes(v)) return labels.partial;
    if (v === "CREDITED") return labels.credited;
    return labels.unpaid;
  };
  const openOriginal = (row: CombinedRow, action: "view" | "edit" | "print" | "delete" = "view") => {
    if (action === "view" && row.source === "GS") {
      setSelectedInvoiceId(row.rawId);
      return;
    }
    if (row.source === "Oro Verde") navigate("/factures?invoice_id=" + encodeURIComponent(row.rawId) + "&invoice_action=" + action);
    else navigate("/commercial?tab=factures&invoice_id=" + encodeURIComponent(row.rawId) + "&invoice_action=" + action);
  };
  return <div className="space-y-4">
    <ClientAccounts />
    <section className="rounded-2xl border border-blue-200 bg-white p-4 shadow-sm">
      <div className="mb-3 flex items-center gap-2"><FileText className="size-5 text-emerald-700"/><h2 className="text-lg font-bold">{ar ? "الفواتير الموحّدة" : "Factures communes"}</h2></div>
      <div className="grid gap-3 md:grid-cols-4">
        <label className="grid gap-1 text-sm"><span>{labels.source}</span><select className="h-10 rounded-lg border bg-white px-3" value={source} onChange={e=>setSource(e.target.value)}><option value="all">{labels.all}</option><option value="Oro Verde">{ar ? "حمولة" : "Chargement"}</option><option value="GS">{ar ? "بيع" : "Vente"}</option></select></label>
        <label className="grid gap-1 text-sm"><span>{labels.status}</span><select className="h-10 rounded-lg border bg-white px-3" value={status} onChange={e=>setStatus(e.target.value)}><option value="all">{labels.all}</option><option value="unpaid">{labels.unpaid}</option><option value="partial">{labels.partial}</option><option value="paid">{labels.paid}</option><option value="credited">{labels.credited}</option></select></label>
        <label className="grid gap-1 text-sm"><span>{labels.from}</span><Input type="date" value={start} onChange={e=>setStart(e.target.value)}/></label>
        <label className="grid gap-1 text-sm"><span>{labels.to}</span><Input type="date" value={end} onChange={e=>setEnd(e.target.value)}/></label>
        <label className="grid gap-1 text-sm md:col-span-4"><span>{labels.search}</span><div className="relative"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-stone-400"/><Input className="pl-9" value={search} onChange={e=>setSearch(e.target.value)} placeholder={labels.search}/></div></label>
      </div>
    </section>
    {!loading && !failed && <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <StatCard tone="sky" label={ar ? "عدد الفواتير" : "Nombre de factures"} value={filtered.length} icon={<FileText />} />
      <StatCard tone="gold" label={ar ? "إجمالي الفواتير" : "Total facturé"} value={money(totalInvoiced)} icon={<FileSpreadsheet />} />
      <StatCard tone="emerald" label={ar ? "المدفوع" : "Payé"} value={money(totalPaid)} icon={<BookOpenCheck />} />
      <StatCard tone="rose" label={ar ? "إجمالي المتبقي" : "Total restant dû"} value={money(totalRemaining)} icon={<FileText />} />
    </div>}
    {loading && <p className="rounded-xl border bg-white p-5 text-center text-sm text-stone-500">{labels.loading}</p>}
    {failed && <p className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">{labels.error}</p>}
    {!loading && !failed && <div className="overflow-x-auto rounded-2xl border border-blue-200 bg-blue-50 shadow-sm">
      <table className="w-full min-w-[1250px] text-sm"><thead className="bg-blue-200 text-blue-950"><tr>{[labels.origin,labels.number,labels.date,labels.client,labels.load,labels.quantity,labels.unit,labels.total,labels.paidCol,labels.credits,labels.balance,labels.state,labels.actions].map(x=><th key={x} className="whitespace-nowrap p-3 text-left">{x}</th>)}</tr></thead>
      <tbody>{filtered.map(row=><tr key={row.id} className="border-t border-blue-200 hover:bg-blue-100">
        <td className="p-3"><span className={row.source === "GS" ? "rounded-full bg-violet-100 px-2 py-1 text-violet-800" : "rounded-full bg-emerald-100 px-2 py-1 text-emerald-800"}>{row.source === "GS" ? (ar ? "بيع" : "Vente") : (ar ? "حمولة" : "Chargement")}</span></td><td className="whitespace-nowrap p-3 font-semibold">{row.number}</td><td className="whitespace-nowrap p-3">{fmtDate(row.date)}</td><td className="p-3">{row.client}</td><td className="p-3">{row.load}</td><td className="p-3 text-right">{fmtNum(row.quantity)}</td><td className="p-3 text-right">{money(row.unitPrice)}</td><td className="p-3 text-right font-semibold">{money(row.total)}</td><td className="p-3 text-right">{money(row.paid)}</td><td className="p-3 text-right">{row.source === "GS" ? money(row.credits) : "—"}</td><td className="p-3 text-right">{money(row.balance)}</td><td className="p-3">{statusLabel(row.status)}</td><td className="p-3"><div className="flex items-center gap-1 whitespace-nowrap"><Button size="icon" className="border-0 bg-blue-600 text-white hover:bg-blue-700" title={labels.view} aria-label={labels.view} onClick={()=>openOriginal(row,"view")}><FileText className="size-4"/></Button>{admin && <Button size="icon" className="border-0 bg-emerald-600 text-white hover:bg-emerald-700" title={labels.edit} aria-label={labels.edit} onClick={()=>openOriginal(row,"edit")}><Pencil className="size-4"/></Button>}<Button size="icon" className="border-0 bg-amber-600 text-white hover:bg-amber-700" title={labels.print} aria-label={labels.print} onClick={()=>openOriginal(row,"print")}><Printer className="size-4"/></Button>{row.source === "Oro Verde" && admin && <Button size="icon" className="border-0 bg-rose-600 text-white hover:bg-rose-700" title={labels.remove} aria-label={labels.remove} onClick={()=>openOriginal(row,"delete")}><Trash2 className="size-4"/></Button>}</div></td>
      </tr>)}</tbody></table>
      {!filtered.length && <p className="p-8 text-center text-stone-500">{labels.none}</p>}
    </div>}
    {selectedInvoiceId && rows.find(row => row.source === "GS" && row.rawId === selectedInvoiceId) && (() => {
      const invoice = rows.find(row => row.source === "GS" && row.rawId === selectedInvoiceId)!;
      return <section className="rounded-2xl border border-emerald-200 bg-white p-4 shadow-sm">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-bold text-emerald-900">{ar ? "الفاتورة المحددة" : "Facture sélectionnée"} · {invoice.number}</h3>
          <span className="rounded-full bg-violet-100 px-3 py-1 text-sm font-semibold text-violet-800">{ar ? "بيع" : "Vente"}</span>
        </div>
        <div className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <div><span className="text-stone-500">{labels.client}</span><p className="font-semibold">{invoice.client}</p></div>
          <div><span className="text-stone-500">{labels.date}</span><p className="font-semibold">{fmtDate(invoice.date)}</p></div>
          <div><span className="text-stone-500">{labels.load}</span><p className="font-semibold">{invoice.load}</p></div>
          <div><span className="text-stone-500">{labels.quantity}</span><p className="font-semibold">{fmtNum(invoice.quantity)}</p></div>
          <div><span className="text-stone-500">{labels.unit}</span><p className="font-semibold">{money(invoice.unitPrice)}</p></div>
          <div><span className="text-stone-500">{labels.total}</span><p className="font-semibold">{money(invoice.total)}</p></div>
          <div><span className="text-stone-500">{labels.paidCol}</span><p className="font-semibold text-emerald-700">{money(invoice.paid)}</p></div>
          <div><span className="text-stone-500">{labels.balance}</span><p className="font-semibold text-rose-700">{money(invoice.balance)}</p></div>
        </div>
      </section>;
    })()}
  </div>;
}
