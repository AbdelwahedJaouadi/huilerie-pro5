import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Printer, FileSpreadsheet, ShieldCheck, AlertTriangle, Package, Factory, ShoppingCart, Wallet } from "lucide-react";
import { apiGet } from "@/lib/api";
import CommercialReports from "@/components/CommercialReports";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatCard } from "@/components/shared";

type Row = Record<string, any>;
const dateOf = (r: Row) => String(r.day || r.purchase_date || r.production_date || r.movement_date || r.sale_date || r.invoice_date || r.payment_date || r.created_at || "").slice(0,10);
const first = (r: Row, keys: string[]) => { for (const k of keys) if (r?.[k] !== undefined && r[k] !== null && r[k] !== "") return r[k]; return "—"; };
const qty = (r: Row, keys: string[]) => { const v=Number(first(r,keys)); return Number.isFinite(v) ? v : 0; };
const fmt = (v: unknown, digits=3) => new Intl.NumberFormat("fr-TN",{maximumFractionDigits:digits}).format(Number(v)||0);
const money = (v: unknown) => fmt(v,3);
const list = async (path: string): Promise<Row[]> => {
  const result: Row[]=[];
  for(let skip=0,page=0;page<101;skip+=500,page++){
    const chunk=await apiGet<Row[]>(`${path}${path.includes("?")?"&":"?"}limit=500&skip=${skip}`);
    result.push(...chunk);
    if(chunk.length<500)return result;
  }
  throw new Error("Extraction trop volumineuse; réduire la période.");
};
function PaymentTable({rows,empty}:{rows:Row[];empty:string}){
 return <Card><CardHeader><CardTitle className="text-base">Paiements, encaissements et règlements</CardTitle></CardHeader><CardContent><div className="overflow-x-auto"><table className="w-full min-w-[720px] text-sm"><thead><tr className="border-b bg-stone-50 text-left text-xs text-stone-600">{["Date","Type","Document","Tiers","Montant (TND)","Mode / état"].map(h=><th key={h} className="px-3 py-2">{h}</th>)}</tr></thead><tbody>{rows.length?rows.map((r,i)=><tr key={String(r.key||i)} className="border-b last:border-0"><td className="px-3 py-2.5">{r.date||"—"}</td><td className="px-3 py-2.5 font-medium">{r.kind}</td><td className="px-3 py-2.5 font-mono text-xs">{r.code}</td><td className="px-3 py-2.5">{r.party}</td><td className="px-3 py-2.5 text-right tabular-nums">{r.amount}</td><td className="px-3 py-2.5">{[r.method,r.status].filter(x=>x&&x!=="—").join(" · ")||"—"}</td></tr>):<tr><td colSpan={6} className="py-8 text-center text-stone-500">{empty}</td></tr>}</tbody></table></div></CardContent></Card>;
}
function DataTable({title,rows,headers,empty}:{title:string;rows:Row[];headers:string[];empty:string}){
 return <Card><CardHeader><CardTitle className="text-base">{title}</CardTitle></CardHeader><CardContent><div className="overflow-x-auto"><table className="w-full min-w-[760px] text-sm"><thead><tr className="border-b bg-stone-50 text-left text-xs text-stone-600">{headers.map(h=><th key={h} className="px-3 py-2">{h}</th>)}</tr></thead><tbody>{rows.length?rows.map((r,i)=><tr key={String(r.key||r.id||i)} className="border-b last:border-0"><td className="px-3 py-2.5">{r.date||"—"}</td><td className="px-3 py-2.5 font-medium">{r.kind||"—"}</td><td className="px-3 py-2.5 font-mono text-xs">{r.code||"—"}</td><td className="px-3 py-2.5">{r.party||"—"}</td><td className="px-3 py-2.5 text-right tabular-nums">{r.quantity??"—"} {r.unit||""}</td><td className="px-3 py-2.5 text-right tabular-nums">{r.amount??"—"}</td><td className="px-3 py-2.5">{r.status||"—"}</td></tr>):<tr><td colSpan={7} className="py-8 text-center text-stone-500">{empty}</td></tr>}</tbody></table></div></CardContent></Card>;
}
export default function TraceabilityAuditReport({lang}:{lang:string}){
 const ar=lang==="ar"; const [start,setStart]=useState(""); const [end,setEnd]=useState("");
 const within=(r:Row)=>{const d=dateOf(r);return (!start||(d&&d>=start))&&(!end||(d&&d<=end));};
 const accountingQuery=useQuery({queryKey:["audit-trace","accounting",start,end],queryFn:()=>{const params=new URLSearchParams({...(start?{start_date:start}:{}),...(end?{end_date:end}:{})});const suffix=start||end?`?${params.toString()}`:"";return apiGet<Row>(`/accounting/overview${suffix}`);},staleTime:30000});
 const loads=useQuery({queryKey:["audit-trace","loads"],queryFn:()=>apiGet<Row[]>("/loads?q=&status="),staleTime:30000});
 const invoices=useQuery({queryKey:["audit-trace","invoices"],queryFn:()=>apiGet<Row[]>("/invoices"),staleTime:30000});
 const purchases=useQuery({queryKey:["audit-trace","purchases"],queryFn:()=>list("/commercial/v1/olive-purchases"),staleTime:30000});
 const production=useQuery({queryKey:["audit-trace","production"],queryFn:()=>list("/commercial/v1/production-runs"),staleTime:30000});
 const transfers=useQuery({queryKey:["audit-trace","transfers"],queryFn:()=>list("/commercial/v1/internal-movements"),staleTime:30000});
 const sales=useQuery({queryKey:["audit-trace","sales"],queryFn:()=>list("/commercial/v1/sales"),staleTime:30000});
 const suppliers=useQuery({queryKey:["audit-trace","suppliers"],queryFn:()=>list("/commercial/v1/suppliers"),staleTime:30000});
 const buyers=useQuery({queryKey:["audit-trace","buyers"],queryFn:()=>list("/commercial/v1/buyers"),staleTime:30000});
 const invoiceByLoad=useMemo(()=>new Map((invoices.data||[]).map(x=>[String(x.load_id),x])),[invoices.data]);
 const supplierById=useMemo(()=>new Map((suppliers.data||[]).map(x=>[String(x.id),x])),[suppliers.data]);
 const buyerById=useMemo(()=>new Map((buyers.data||[]).map(x=>[String(x.id),x])),[buyers.data]);
 const loadRows=useMemo(()=>((loads.data||[]).filter(within).map(x=>{const inv=invoiceByLoad.get(String(x.id));return {date:dateOf(x),kind:ar?"حمولة عصر":"Réception / trituration",code:String(x.code||"—")+(inv?` · Facture ${String(inv.number||inv.invoice_number||"")}`:""),party:String(x.client_name||"—"),quantity:fmt(x.olive_kg,3),unit:"kg",amount:x.amount!=null?money(x.amount):"—",status:String(x.status||"—"),invoice:inv?String(inv.number||inv.invoice_number||"—"):"",key:x.id};})),[loads.data,invoiceByLoad,start,end,ar]);
 const physicalRows=useMemo(()=>{
  const rows:Row[]=[];
  (purchases.data||[]).filter(within).forEach(x=>{const s=supplierById.get(String(x.supplier_id||""));rows.push({date:dateOf(x),kind:ar?"شراء زيتون":"Achat d’olives",code:first(x,["document_number","purchase_number","batch_code"]),party:first(s||{},["name"])!=="—"?first(s||{},["name"]):first(x,["supplier_name","supplier"]),quantity:fmt(qty(x,["total_quantity_kg","quantity_kg","total_olive_kg"]),3),unit:"kg",amount:x.total_amount_dt!=null?money(x.total_amount_dt):x.total_amount!=null?money(x.total_amount):"—",status:first(x,["status","approval_status"]),key:x.id});});
  (production.data||[]).filter(within).forEach(x=>rows.push({date:dateOf(x),kind:ar?"إنتاج":"Production",code:first(x,["document_number","production_number"]),party:first(x,["output_tank_name","output_tank_code"]),quantity:fmt(qty(x,["output_quantity_liters","output_liters","oil_quantity_liters"]),3),unit:"L",amount:"—",status:first(x,["status"]),key:x.id}));
  (transfers.data||[]).filter(within).forEach(x=>rows.push({date:dateOf(x),kind:ar?"تحويل":"Transfert",code:first(x,["document_number","movement_number"]),party:`${first(x,["source_location_name","source_location_code"])} → ${first(x,["destination_location_name","destination_location_code"])}`,quantity:fmt(qty(x,["quantity","quantity_kg","quantity_liters"]),3),unit:x.product_kind==="OIL"?"L":"kg",amount:"—",status:first(x,["status","movement_kind"]),key:x.id}));
  (sales.data||[]).filter(within).forEach(x=>{const b=buyerById.get(String(x.buyer_id||""));rows.push({date:dateOf(x),kind:ar?"بيع":"Vente",code:first(x,["document_number","sale_number","invoice_number"]),party:first(b||{},["name"])!=="—"?first(b||{},["name"]):first(x,["buyer_name","customer_name"]),quantity:fmt(qty(x,["quantity_liters","total_quantity_liters","shipped_quantity_liters"]),3),unit:"L",amount:x.total_amount_dt!=null?money(x.total_amount_dt):x.total_amount!=null?money(x.total_amount):"—",status:first(x,["status"]),key:x.id});});
  return rows.sort((a,b)=>String(b.date).localeCompare(String(a.date)));
 },[purchases.data,production.data,transfers.data,sales.data,supplierById,buyerById,start,end,ar]);
 const paymentRows=useMemo(()=>{
  const d=accountingQuery.data||{}; const rows:Row[]=[];
  const add=(items:Row[],kind:string,partyKeys:string[],refKeys:string[])=>items.filter(within).forEach(x=>rows.push({date:dateOf(x),kind,code:first(x,refKeys),party:first(x,partyKeys),amount:first(x,["amount_tnd","amount_dt","amount","paid_amount"])==="—"?"—":money(first(x,["amount_tnd","amount_dt","amount","paid_amount"])),method:first(x,["payment_method","method"]),status:first(x,["reconciliation_status","settlement_status","status"]),key:x.id||x.payment_id}));
  add(d.traditional_invoice_payments||[],"Encaissement trituration",["client_name","client"],["invoice_number","document_number","number"]);
  add(d.commercial_sale_payments||[],"Encaissement vente GS",["buyer_name","customer_name","client_name"],["invoice_number","document_number","sale_number"]);
  add(d.supplier_olive_purchase_payments||[],"Règlement achat fournisseur",["supplier_name","supplier"],["purchase_number","document_number"]);
  add(d.customer_olive_purchase_payments||[],"Paiement achat olives client",["customer_name","client_name"],["purchase_number","document_number","payment_number"]);
  add(d.customer_oil_purchase_payments||[],"Paiement achat huile client",["customer_name","client_name"],["purchase_number","document_number","payment_number"]);
  return rows.sort((a,b)=>String(b.date).localeCompare(String(a.date)));
 },[accountingQuery.data,start,end]);
 const missingInvoice=loadRows.filter(x=>!x.invoice&&x.status!=="cancelled");
 const loading=[loads,invoices,purchases,production,transfers,sales,suppliers,buyers,accountingQuery].some(x=>x.isLoading);
 const error=[loads,invoices,purchases,production,transfers,sales,suppliers,buyers,accountingQuery].some(x=>x.isError);
 const exportCsv=()=>{const headers=["Date","Opération","Document","Tiers / emplacement","Quantité","Unité","Montant TND","Statut"];const rows=[...loadRows,...physicalRows].map(x=>[x.date,x.kind,x.code,x.party,x.quantity,x.unit,x.amount,x.status]);const csv=[headers,...rows].map(r=>r.map(v=>`"${String(v??"").replace(/"/g,'""')}"`).join(";")).join("\r\n");const blob=new Blob(["\uFEFF",csv],{type:"text/csv;charset=utf-8"});const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download="rapport-general-tracabilite-audit.csv";a.click();URL.revokeObjectURL(url);};
 return <div className="space-y-5" dir={ar?"rtl":"ltr"}>
  <div className="flex flex-wrap items-end justify-between gap-3 rounded-xl border bg-stone-50 p-4 no-print">
   <div className="flex flex-wrap gap-3"><label className="grid gap-1 text-xs font-semibold">{ar?"من":"Du"}<input type="date" value={start} max={end||undefined} onChange={e=>setStart(e.target.value)} className="h-9 rounded-lg border bg-white px-2 text-sm"/></label><label className="grid gap-1 text-xs font-semibold">{ar?"إلى":"Au"}<input type="date" value={end} min={start||undefined} onChange={e=>setEnd(e.target.value)} className="h-9 rounded-lg border bg-white px-2 text-sm"/></label><button onClick={()=>{setStart("");setEnd("");}} className="h-9 rounded-lg border bg-white px-3 text-sm">{ar?"كل الفترة":"Toute la période"}</button></div>
   <div className="flex gap-2"><button onClick={exportCsv} className="inline-flex h-9 items-center gap-2 rounded-lg border bg-white px-3 text-sm"><FileSpreadsheet className="size-4"/>CSV</button><button onClick={()=>window.print()} className="inline-flex h-9 items-center gap-2 rounded-lg bg-emerald-700 px-3 text-sm font-semibold text-white"><Printer className="size-4"/>{ar?"طباعة":"Imprimer / PDF"}</button></div>
  </div>
  {error&&<div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{ar?"تعذر تحميل بعض بيانات التقرير. لا تعتمد على التقرير قبل إعادة المحاولة.":"Certaines sources n’ont pas pu être chargées. Ne validez pas le rapport avant réessai."}</div>}
  <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"><StatCard tone="gold" label={ar?"الحمولات":"Réceptions de trituration"} value={String(loadRows.length)} icon={<Package/>}/><StatCard tone="emerald" label={ar?"شراء الزيتون":"Achats d’olives GS"} value={String(physicalRows.filter(x=>x.kind===(ar?"شراء زيتون":"Achat d’olives")).length)} icon={<ShoppingCart/>}/><StatCard tone="sky" label={ar?"الإنتاج":"Productions"} value={String(physicalRows.filter(x=>x.kind===(ar?"إنتاج":"Production")).length)} icon={<Factory/>}/><StatCard tone="rose" label={ar?"المبيعات":"Ventes GS"} value={String(physicalRows.filter(x=>x.kind===(ar?"بيع":"Vente")).length)} icon={<Wallet/>}/></div>
  {missingInvoice.length>0&&<div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900"><div className="flex items-center gap-2 font-semibold"><AlertTriangle className="size-4"/>{ar?"حمولات بدون فاتورة مرتبطة":"Réceptions sans facture liée"}</div><p className="mt-1">{missingInvoice.length} — {ar?"هذه ملاحظة ربط آلي فقط، تحقق من المستندات قبل اعتبارها خطأ.":"Signal de liaison automatique : vérifier les documents avant de conclure à une anomalie."}</p></div>}
  <DataTable title={ar?"تتبع الحمولات والفواتير":"Traçabilité des réceptions et factures de trituration"} rows={loadRows} headers={[ar?"التاريخ":"Date",ar?"العملية":"Opération",ar?"الكود":"Code",ar?"الحريف":"Client",ar?"الكمية":"Quantité",ar?"المبلغ":"Montant",ar?"الحالة":"Statut"]} empty={loading?(ar?"جار التحميل…":"Chargement…"):(ar?"لا توجد عمليات":"Aucune opération")}/>
  <DataTable title={ar?"شراء الزيتون والإنتاج والتحويلات والبيع":"Achats, production, transferts et ventes GS"} rows={physicalRows} headers={[ar?"التاريخ":"Date",ar?"العملية":"Opération",ar?"المرجع":"Document",ar?"الطرف / الموقع":"Tiers / emplacement",ar?"الكمية":"Quantité",ar?"المبلغ":"Montant",ar?"الحالة":"Statut"]} empty={loading?(ar?"جار التحميل…":"Chargement…"):(ar?"لا توجد عمليات":"Aucune opération")}/>
  <PaymentTable rows={paymentRows} empty={loading?(ar?"جار تحميل المدفوعات…":"Chargement des paiements…"):(ar?"لا توجد دفعات في الفترة":"Aucun paiement sur la période")}/>
  <Card><CardHeader><CardTitle className="text-base">{ar?"تفاصيل تقرير التسيير التجاري":"Détail du rapport de gestion commerciale"}</CardTitle></CardHeader><CardContent><CommercialReports lang={lang}/></CardContent></Card>
  {!(start||end)&&<div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">{ar?"للحصول على استخراج محاسبي كامل للفترة، حدّد تاريخ البداية والنهاية. دون تحديد فترة قد يعرض ملخص المحاسبة أحدث السجلات فقط.":"Pour un extrait comptable complet sur une période, sélectionnez les dates de début et de fin. Sans période, l’aperçu comptable peut être limité aux opérations récentes."}</div>}
  <div className="rounded-lg border bg-slate-50 p-3 text-xs text-slate-600"><ShieldCheck className="mb-1 inline size-4"/> {ar?"تقرير قراءة فقط. يعرض المستندات والحقول التي توفرها المصادر الحالية. لا يُعد إثباتاً للمطابقة المحاسبية النهائية، ويجب مراجعة الروابط الناقصة والمبالغ مقابل المستند الأصلي.":"Rapport en lecture seule. Il restitue les documents et champs disponibles dans les sources. Il ne certifie pas à lui seul le rapprochement comptable final : contrôler les liens manquants et les montants avec les pièces originales."}</div>
 </div>;
}
