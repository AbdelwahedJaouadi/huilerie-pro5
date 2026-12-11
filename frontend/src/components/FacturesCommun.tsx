import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useNavigate } from "react-router-dom";
import { FileText, Search, Pencil, Printer, Trash2, FileSpreadsheet, BookOpenCheck, Save, X } from "lucide-react";
import { apiGet, apiPost } from "@/lib/api";
import { parseTndInputToMillimes, tndInputToDinars } from "@/lib/commercial-money";
import { fmtDate, fmtMoney, fmtNum, useI18n } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import ClientAccounts from "@/components/ClientAccounts";
import { StatCard } from "@/components/shared";
import { useMe } from "@/lib/useMe";

type AnyRow = Record<string, any>;
type TreasuryAccount = { id: string; name: string; account_type: "CASH" | "BANK"; currency: "TND"; active: boolean };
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
  const [editingInvoiceId, setEditingInvoiceId] = useState("");
  const [printRequestedInvoiceId, setPrintRequestedInvoiceId] = useState("");
  const [paymentAmount, setPaymentAmount] = useState("");
  const [paymentDate, setPaymentDate] = useState(new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Tunis" }));
  const [paymentMethod, setPaymentMethod] = useState<"CASH" | "BANK_TRANSFER" | "CHEQUE">("CASH");
  const [paymentReference, setPaymentReference] = useState("");
  const [paymentTreasuryAccountId, setPaymentTreasuryAccountId] = useState("");
  const qc = useQueryClient();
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
  const treasuryAccountsQuery = useQuery({
    queryKey: ["accounting", "treasury", "accounts"],
    queryFn: () => apiGet<{accounts: TreasuryAccount[]}>("/accounting/treasury/accounts"),
    enabled: admin,
    staleTime: 10000,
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
  const gsInvoiceForEdit = (gsInvoices.data ?? []).find((x: AnyRow) => String(x.id) === editingInvoiceId);
  const gsInvoiceForPrint = (gsInvoices.data ?? []).find((x: AnyRow) => String(x.id) === printRequestedInvoiceId);
  const treasuryAccounts = treasuryAccountsQuery.data?.accounts ?? [];
  const activeTreasuryAccounts = treasuryAccounts.filter(account => account.active);
  const matchingTreasuryAccounts = activeTreasuryAccounts.filter(account => account.account_type === (paymentMethod === "CASH" ? "CASH" : "BANK"));
  const addPayment = useMutation({
    mutationFn: async () => {
      if (!gsInvoiceForEdit) throw new Error("Invoice not found");
      const millimes = parseTndInputToMillimes(paymentAmount);
      if (!Number.isSafeInteger(millimes) || millimes <= 0) throw new Error(ar ? "أدخل مبلغاً بالدينار مع ثلاثة أرقام كحد أقصى بعد الفاصلة" : "Saisissez un montant en TND avec trois décimales au maximum");
      const amount = tndInputToDinars(paymentAmount);
      if (Number(amount) > Number(gsInvoiceForEdit.outstanding_amount_dt ?? 0)) throw new Error(ar ? "المبلغ يتجاوز الرصيد المتبقي" : "Le montant dépasse le reste dû");
      if (treasuryAccountsQuery.isPending || treasuryAccountsQuery.isError) throw new Error(ar ? "تعذر التحقق من حسابات الخزينة" : "Impossible de vérifier les comptes de trésorerie");
      if (treasuryAccounts.length > 0 && !paymentTreasuryAccountId) throw new Error(ar ? "اختر حساب الخزينة" : "Choisissez un compte de trésorerie");
      if (paymentMethod !== "CASH" && !paymentReference.trim()) throw new Error(ar ? "المرجع مطلوب" : "La référence est obligatoire");
      return apiPost<AnyRow>(`/commercial/v1/sales-invoices/${encodeURIComponent(gsInvoiceForEdit.id)}/payments`, {
        payment_date: paymentDate, amount_dt: amount, method: paymentMethod,
        reference: paymentReference.trim() || null, notes: null,
        treasury_account_id: paymentTreasuryAccountId || null,
        expected_invoice_version: Number(gsInvoiceForEdit.version), idempotency_key: crypto.randomUUID(),
      });
    },
    onSuccess: () => {
      toast.success(ar ? "تم تسجيل الدفعة وتحديث الفاتورة" : "Paiement enregistré et facture mise à jour");
      setEditingInvoiceId(""); setPaymentAmount(""); setPaymentReference(""); setPaymentTreasuryAccountId("");
      qc.invalidateQueries({ queryKey: ["commercial", "factures", "invoices"] });
      qc.invalidateQueries({ queryKey: ["commercial", "factures", "invoices", "combined"] });
      qc.invalidateQueries({ queryKey: ["commercial", "factures", "invoice-details"] });
      qc.invalidateQueries({ queryKey: ["accounting", "treasury"] });
    },
    onError: (error: any) => toast.error(error?.message || (ar ? "تعذر تسجيل الدفعة" : "Impossible d’enregistrer le paiement")),
  });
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
    if (row.source === "GS" && action === "edit") {
      setSelectedInvoiceId(row.rawId);
      setEditingInvoiceId(row.rawId);
      setPaymentAmount("");
      setPaymentDate(new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Tunis" }));
      setPaymentMethod("CASH");
      setPaymentReference("");
      setPaymentTreasuryAccountId("");
      return;
    }
    if (action === "view" && row.source === "GS") {
      setSelectedInvoiceId(row.rawId);
      return;
    }
    if (row.source === "GS" && action === "print") {
      // Show the invoice preview in this page, just like an Oro Verde invoice.
      setSelectedInvoiceId("");
      setEditingInvoiceId("");
      setPrintRequestedInvoiceId(row.rawId);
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
    {gsInvoiceForPrint && createPortal(<div className="gs-invoice-preview fixed inset-0 z-[110] overflow-y-auto bg-white p-3 sm:p-6">
      <div className="gs-invoice-preview-controls mx-auto mb-4 flex max-w-3xl justify-end gap-2">
        <Button variant="outline" onClick={() => setPrintRequestedInvoiceId("")}>{ar ? "إغلاق" : "Fermer"}</Button>
        <Button className="bg-emerald-600 text-white hover:bg-emerald-700" onClick={() => window.print()}><Printer className="mr-2 size-4"/>{ar ? "طباعة / حفظ PDF" : "Imprimer / Enregistrer en PDF"}</Button>
      </div>
      <article dir={ar ? "rtl" : "ltr"} className="gs-invoice-print mx-auto max-w-3xl border border-stone-200 bg-white p-8 text-stone-900">
      <header className="flex items-start justify-between gap-5 border-b border-stone-300 pb-5"><div><h1 className="text-2xl font-bold">{gsInvoiceForPrint.mill_name || "Huilerie Oro Verde"}</h1><p>{gsInvoiceForPrint.mill_address || ""}</p><p>{gsInvoiceForPrint.mill_phone || ""}</p></div><div className="text-right"><p>{ar ? "التاريخ" : "Date"}</p><strong>{fmtDate(gsInvoiceForPrint.sale_date ?? gsInvoiceForPrint.created_at)}</strong></div></header>
      <section className="my-5 flex items-start justify-between gap-6"><div><h2 className="text-3xl font-bold">{ar ? "فاتورة" : "FACTURE"}</h2><strong>{gsInvoiceForPrint.document_number}</strong></div><div className="rounded-lg bg-stone-50 p-4"><p>{ar ? "الحريف" : "Facturé à"}</p><h3 className="text-lg font-bold">{(buyersQuery.data ?? []).find((b: AnyRow) => b.id === gsInvoiceForPrint.buyer_id)?.name ?? gsInvoiceForPrint.buyer_name ?? "—"}</h3><p>{(buyersQuery.data ?? []).find((b: AnyRow) => b.id === gsInvoiceForPrint.buyer_id)?.phone ?? ""}</p><p>{(buyersQuery.data ?? []).find((b: AnyRow) => b.id === gsInvoiceForPrint.buyer_id)?.address ?? ""}</p></div></section>
      <table className="w-full border-collapse text-sm"><thead><tr className="border-y bg-blue-100"><th className="p-3 text-left">{ar ? "المنتج" : "Désignation"}</th><th className="p-3 text-right">{ar ? "الكمية" : "Quantité"}</th><th className="p-3 text-right">{ar ? "السعر للوحدة / لتر" : "Prix unitaire / L"}</th><th className="p-3 text-right">Total HT</th></tr></thead><tbody><tr><td className="p-3">{ar ? "زيت زيتون" : "Huile d’olive"}</td><td className="p-3 text-right">{fmtNum(Number(gsInvoiceForPrint.quantity_kg ?? 0))} L</td><td className="p-3 text-right">{money(Number(gsInvoiceForPrint.unit_price_dt ?? 0))}</td><td className="p-3 text-right">{money(Number(gsInvoiceForPrint.subtotal_ht_dt ?? gsInvoiceForPrint.total_amount_dt ?? 0))}</td></tr></tbody></table>
      <div className="mt-8 space-y-3 rounded-xl border border-rose-200 bg-rose-50 p-4"><div className="flex justify-between"><strong>Total HT</strong><strong>{money(Number(gsInvoiceForPrint.subtotal_ht_dt ?? gsInvoiceForPrint.total_amount_dt ?? 0))}</strong></div>{gsInvoiceForPrint.tva_enabled === true && <div className="flex justify-between"><strong>TVA ({Number(gsInvoiceForPrint.tva_rate ?? 0)} %)</strong><strong>{money(Number(gsInvoiceForPrint.tva_amount_dt ?? 0))}</strong></div>}<div className="flex justify-between border-t pt-3"><strong>{ar ? "المجموع TTC" : "Total TTC"}</strong><strong>{money(Number(gsInvoiceForPrint.total_amount_dt ?? 0))}</strong></div><div className="flex justify-between"><strong>{ar ? "المدفوع" : "Payé"}</strong><strong>{money(Number(gsInvoiceForPrint.paid_amount_dt ?? 0))}</strong></div><div className="flex justify-between border-t pt-3 text-lg"><strong>{ar ? "الرصيد المتبقي" : "Reste dû"}</strong><strong>{money(Number(gsInvoiceForPrint.outstanding_amount_dt ?? 0))}</strong></div></div>
      <footer className="mt-16 border-t pt-4 text-center text-xs text-stone-500">{ar ? "شكراً على ثقتكم." : "Merci pour votre confiance."}</footer>
      </article>
    </div>, document.body)}
    {editingInvoiceId && gsInvoiceForEdit && <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4" role="presentation" onMouseDown={e => { if (e.target === e.currentTarget) setEditingInvoiceId(""); }}><section role="dialog" aria-modal="true" aria-labelledby="gs-invoice-edit-title" className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-emerald-200 bg-white p-4 shadow-2xl">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h3 id="gs-invoice-edit-title" className="font-bold">{ar ? "تعديل الفاتورة / تسجيل دفعة" : "Modifier la facture / enregistrer un paiement"} · {gsInvoiceForEdit.document_number}</h3>
        <Button size="icon" variant="ghost" onClick={() => setEditingInvoiceId("")}><X className="size-4"/></Button>
      </div>
      <div className="mb-3 grid gap-3 rounded-xl bg-stone-50 p-3 text-sm sm:grid-cols-3">
        <div>{ar ? "الحريف" : "Client"}<p className="font-semibold">{gsInvoiceForEdit.buyer_name ?? rows.find(r=>r.source==="GS"&&r.rawId===editingInvoiceId)?.client ?? "—"}</p></div>
        <div>{ar ? "الإجمالي" : "Total"}<p className="font-semibold">{money(Number(gsInvoiceForEdit.total_amount_dt ?? 0))}</p></div>
        <div>{ar ? "المتبقي" : "Reste dû"}<p className="font-semibold text-rose-700">{money(Number(gsInvoiceForEdit.outstanding_amount_dt ?? 0))}</p></div>
      </div>
      <p className="mb-3 text-sm text-stone-600">{ar ? "أدخل الدفعة الجديدة فقط؛ سيتم تحديث المدفوع والمتبقي تلقائياً." : "Saisissez uniquement le nouveau paiement ; le payé et le reste dû seront recalculés automatiquement."}</p>
      <div className="grid gap-3 md:grid-cols-2">
        <label className="grid gap-1 text-sm">{ar ? "مبلغ الدفعة الجديدة (د.ت)" : "Nouvelle somme payée (TND)"}<Input value={paymentAmount} onChange={e=>setPaymentAmount(e.target.value)} placeholder="0,000"/></label>
        <label className="grid gap-1 text-sm">{ar ? "تاريخ الدفع" : "Date du paiement"}<Input type="date" value={paymentDate} onChange={e=>setPaymentDate(e.target.value)}/></label>
        <label className="grid gap-1 text-sm">{ar ? "طريقة الدفع" : "Mode de paiement"}<select className="h-10 rounded-md border bg-white px-3" value={paymentMethod} onChange={e=>{setPaymentMethod(e.target.value as "CASH"|"BANK_TRANSFER"|"CHEQUE");setPaymentTreasuryAccountId("");}}><option value="CASH">{ar ? "نقدًا" : "Espèces"}</option><option value="BANK_TRANSFER">{ar ? "تحويل بنكي" : "Virement bancaire"}</option><option value="CHEQUE">{ar ? "صك" : "Chèque"}</option></select></label>
        <label className="grid gap-1 text-sm">{ar ? "حساب الخزينة" : "Compte de trésorerie"}<select className="h-10 rounded-md border bg-white px-3" value={paymentTreasuryAccountId} onChange={e=>setPaymentTreasuryAccountId(e.target.value)} disabled={treasuryAccountsQuery.isPending || treasuryAccountsQuery.isError || matchingTreasuryAccounts.length===0}><option value="">{ar ? "اختر الحساب المناسب" : "Choisir le compte adapté"}</option>{matchingTreasuryAccounts.map(account=><option key={account.id} value={account.id}>{account.name}</option>)}</select></label>
        {paymentMethod !== "CASH" && <label className="grid gap-1 text-sm">{ar ? "المرجع" : "Référence"}<Input value={paymentReference} onChange={e=>setPaymentReference(e.target.value)}/></label>}
      </div>
      <div className="mt-4 flex justify-end gap-2"><Button variant="outline" onClick={()=>setEditingInvoiceId("")}>{ar ? "إلغاء" : "Annuler"}</Button><Button disabled={addPayment.isPending || !paymentAmount.trim() || !paymentDate || gsInvoiceForEdit.version == null || treasuryAccountsQuery.isPending || treasuryAccountsQuery.isError || (treasuryAccounts.length>0 && !paymentTreasuryAccountId)} onClick={()=>addPayment.mutate()}><Save className="mr-2 size-4"/>{addPayment.isPending ? (ar ? "جار الحفظ…" : "Enregistrement…") : (ar ? "حفظ الدفعة" : "Enregistrer le paiement")}</Button></div>
    </section></div>}
    <style>{".gs-invoice-preview { display: block; } @page { size: A4 portrait; margin: 5mm !important; } @media print { body:has(.gs-invoice-preview) > *:not(.gs-invoice-preview) { display: none !important; } .gs-invoice-preview { position: static !important; overflow: visible !important; padding: 0 !important; background: white !important; } .gs-invoice-preview-controls { display: none !important; } .gs-invoice-print, .gs-invoice-print * { visibility: visible !important; } .gs-invoice-print { display: block !important; position: static !important; width: 100% !important; max-width: none !important; margin: 0 !important; padding: 0 !important; border: 0 !important; background: white !important; color: #111 !important; } }</style>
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
