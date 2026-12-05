import { Fragment, useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiGet, apiPost } from "@/lib/api";
import { fmtMoney, useI18n } from "@/lib/i18n";
import { AlertTriangle, ArrowDownLeft, ArrowUpRight, CheckCircle2, ChevronDown, ChevronUp, RefreshCw } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

type Candidate = {
  candidate_key:string; source_type:string; source_id:string; source_document_number?:string|null;
  business_date?:string|null; party_name?:string|null; description?:string|null; external_reference?:string|null;
  reference?:string|null; party_id?:string|null; party_phone?:string|null; party_address?:string|null;
  linked_document_id?:string|null; linked_document_number?:string|null; linked_document_date?:string|null;
  linked_document_total?:string|number|null; linked_document_paid?:string|number|null; linked_document_balance?:string|number|null;
  load_code?:string|null; direction:"IN"|"OUT"; account_id?:string|null; account_name?:string|null;
  payment_method?:string|null; amount?:string|null; currency?:string|null;
  eligibility:"ELIGIBLE_FOR_REVIEW"|"BLOCKED"; blocking_reasons:string[]; warnings:string[];
  recorded_movement_id?:string|null; settlement_status?:string|null;
};
type Preview={candidates:Candidate[];summary:{candidate_count:number;eligible_for_review:number;blocked:number;unresolved_count:number};active_season:string;has_more:Record<string,boolean>};
type Movement={id:string;source_type:string;source_id:string;source_document_number?:string|null;source_party_name_snapshot?:string|null;source_details?:{label:string;value:string|number|null}[]|null;direction:"IN"|"OUT";account_id:string;account_name_snapshot?:string|null;amount_tnd:string;movement_date:string;payment_method:string;external_reference?:string|null;settlement_status:string;reconciliation_status:string;bank_statement_reference?:string|null;cheque_encashment_date?:string|null};
type RegisterResponse={rows:Movement[];total_count:number;active_season:string;limit:number;offset:number};
type Account={id:string;name:string;account_type:"CASH"|"BANK";active:boolean};
type UnifiedRow={key:string;kind:"PROPOSAL"|"REGISTER";date:string;reference:string;description:string;accountId:string;accountName:string;direction:"IN"|"OUT";method:string;amount:string;status:string;raw:Candidate|Movement};

const methodLabel=(v:string,ar:boolean)=>v==="CASH"?(ar?"نقداً":"Espèces"):v==="BANK_TRANSFER"?(ar?"تحويل بنكي":"Virement bancaire"):v==="CHEQUE"?(ar?"شيك":"Chèque"):v||"—";
const sourceLabel=(v:string,ar:boolean)=>v==="ACCOUNTING_EXPENSE"?(ar?"مصروف محاسبي":"Dépense comptable"):v==="GS_SALE_PAYMENT"?(ar?"قبض مبيعات GS":"Encaissement vente GS"):v==="GS_SUPPLIER_PAYMENT"?(ar?"دفع لمزوّد":"Paiement fournisseur"):v==="TRADITIONAL_RECEIPT"?(ar?"قبض فاتورة العصر":"Encaissement facture de trituration"):v==="WORKER_PAYMENT"?(ar?"دفع أجور العمال":"Paiement des salaires"):v;
const statusLabel=(v:string,ar:boolean)=>v==="CASH_RECORDED"?(ar?"نقداً مسجّل":"Espèces enregistrées"):v==="PENDING_BANK_CONFIRMATION"?(ar?"بانتظار تأكيد البنك":"Virement en attente"):v==="PENDING_CHEQUE_CLEARANCE"?(ar?"بانتظار تحصيل الشيك":"Chèque en attente"):v==="CHEQUE_CLEARED"?(ar?"تمت المطابقة":"Rapproché"):v==="PENDING_REVIEW"?(ar?"قيد المراجعة":"À vérifier"):v==="PROPOSAL_READY"?(ar?"مقترح للتسجيل":"À enregistrer"):v==="PROPOSAL_BLOCKED"?(ar?"مقترح موقوف":"Bloquée"):v;
const money=(v:string)=>fmtMoney(v);

export default function TreasuryMovements(){
  const {lang}=useI18n(); const ar=lang==="ar"; const qc=useQueryClient();
  const [accountId,setAccountId]=useState(""); const [direction,setDirection]=useState(""); const [status,setStatus]=useState("");
  const [startDate,setStartDate]=useState(""); const [endDate,setEndDate]=useState(""); const [expanded,setExpanded]=useState<string|null>(null);
  const [selectedCheque,setSelectedCheque]=useState<Movement|null>(null); const [encashmentDate,setEncashmentDate]=useState(new Date().toISOString().slice(0,10));
  const [bankReference,setBankReference]=useState(""); const [statementVerified,setStatementVerified]=useState(false);
  const accountQuery=useQuery({queryKey:["accounting-treasury-accounts"],queryFn:()=>apiGet<{accounts:Account[]}>("/accounting/treasury/accounts"),staleTime:30000});
  const expenseSyncMutation=useMutation({mutationFn:()=>apiPost<{created:number;unresolved_count:number;unresolved_expense_ids:string[]}>("/accounting/treasury/expenses/sync",{}),onSuccess:()=>{void qc.invalidateQueries({queryKey:["accounting-treasury-movement-register"]});void qc.invalidateQueries({queryKey:["accounting-treasury-accounts"]});}});
  const syncExpenseMovements=expenseSyncMutation.mutate;
  useEffect(()=>{syncExpenseMovements();},[syncExpenseMovements]);
  const unresolvedExpenseCount=expenseSyncMutation.data?.unresolved_count??0;
  const previewQuery=useQuery({queryKey:["accounting-treasury-movement-preview"],queryFn:()=>apiGet<Preview>("/accounting/treasury/movement-preview?limit=200"),staleTime:15000});
  const params=new URLSearchParams({limit:"200",offset:"0"}); if(accountId)params.set("account_id",accountId); if(direction)params.set("direction",direction); if(status&&!status.startsWith("PROPOSAL_"))params.set("settlement_status",status); if(startDate)params.set("start_date",startDate); if(endDate)params.set("end_date",endDate);
  const registerQuery=useQuery({queryKey:["accounting-treasury-movement-register",accountId,direction,status,startDate,endDate],queryFn:()=>apiGet<RegisterResponse>(`/accounting/treasury/movements?${params.toString()}`),staleTime:10000});
  const recordMutation=useMutation({mutationFn:(row:Candidate)=>apiPost<Movement>("/accounting/treasury/movements",{source_type:row.source_type,source_id:row.source_id,confirm:true}),onSuccess:()=>{void qc.invalidateQueries({queryKey:["accounting-treasury-movement-preview"]});void qc.invalidateQueries({queryKey:["accounting-treasury-movement-register"]});void qc.invalidateQueries({queryKey:["accounting-treasury-accounts"]});}});
  const confirmMutation=useMutation({mutationFn:()=>apiPost<Movement>(`/accounting/treasury/movements/${encodeURIComponent(selectedCheque!.id)}/confirm-encashment`,{encashment_date:encashmentDate,bank_reference:bankReference.trim(),confirm_bank_statement_verified:true}),onSuccess:()=>{void qc.invalidateQueries({queryKey:["accounting-treasury-movement-preview"]});void qc.invalidateQueries({queryKey:["accounting-treasury-movement-register"]});void qc.invalidateQueries({queryKey:["accounting-treasury-accounts"]});setSelectedCheque(null);setBankReference("");setStatementVerified(false);}});
  const rows=useMemo<UnifiedRow[]>(()=>{
    const registered=(registerQuery.data?.rows||[]).map((r):UnifiedRow=>({key:"R:"+r.id,kind:"REGISTER",date:r.movement_date||"",reference:r.source_document_number||r.source_id,description:sourceLabel(r.source_type,ar)+(r.source_party_name_snapshot?" · "+r.source_party_name_snapshot:""),accountId:r.account_id,accountName:r.account_name_snapshot||r.account_id,direction:r.direction,method:r.payment_method,amount:r.amount_tnd,status:r.settlement_status,raw:r}));
    const registeredSources=new Set((registerQuery.data?.rows||[]).map(r=>r.source_type+":"+r.source_id));
    const proposals=(previewQuery.data?.candidates||[]).filter(c=>!c.recorded_movement_id&&!registeredSources.has(c.source_type+":"+c.source_id)).map((c):UnifiedRow=>({key:"P:"+c.candidate_key,kind:"PROPOSAL",date:c.business_date||"",reference:c.source_document_number||c.source_id,description:sourceLabel(c.source_type,ar)+(c.party_name?" · "+c.party_name:"")+(c.description?" — "+c.description:""),accountId:c.account_id||"",accountName:c.account_name||"—",direction:c.direction,method:c.payment_method||"",amount:c.amount||"0",status:c.eligibility==="ELIGIBLE_FOR_REVIEW"?"PROPOSAL_READY":"PROPOSAL_BLOCKED",raw:c}));
    return [...registered,...proposals].filter(r=>{
      if(accountId&&r.accountId!==accountId)return false;
      if(direction&&r.direction!==direction)return false;
      if(status&&r.status!==status)return false;
      if(startDate&&r.date<startDate)return false;
      if(endDate&&r.date>endDate)return false;
      return true;
    }).sort((a,b)=>b.date.localeCompare(a.date)||a.reference.localeCompare(b.reference));
  },[registerQuery.data,previewQuery.data,accountId,direction,status,startDate,endDate,ar]);
  const totals=useMemo(()=>{
    const accounts=new Map((accountQuery.data?.accounts||[]).map(a=>[a.id,a.account_type]));
    const result={cashIn:0,cashOut:0,bankIn:0,bankOut:0};
    for(const row of rows){
      const type=accounts.get(row.accountId);
      const amount=Number(String(row.amount||"0").replace(/\\s/g,"").replace(",","."));
      if(!Number.isFinite(amount))continue;
      if(type==="CASH"&&row.direction==="IN")result.cashIn+=amount;
      else if(type==="CASH"&&row.direction==="OUT")result.cashOut+=amount;
      else if(type==="BANK"&&row.direction==="IN")result.bankIn+=amount;
      else if(type==="BANK"&&row.direction==="OUT")result.bankOut+=amount;
    }
    return result;
  },[rows,accountQuery.data]);
  const reset=()=>{setAccountId("");setDirection("");setStatus("");setStartDate("");setEndDate("");};
  if(registerQuery.isPending||previewQuery.isPending)return <p className="p-4 text-sm text-stone-500">{ar?"جارٍ تحميل حركات الخزينة…":"Chargement des mouvements de trésorerie…"}</p>;
  if(registerQuery.isError||previewQuery.isError||!registerQuery.data||!previewQuery.data)return <Card className="border-red-200"><CardContent className="flex items-center gap-3 p-4 text-red-800"><AlertTriangle className="size-5"/>{ar?"تعذّر تحميل الحركات.":"Impossible de charger les mouvements."}<button type="button" onClick={()=>{void registerQuery.refetch();void previewQuery.refetch();}} className="ms-auto inline-flex items-center gap-2 rounded-lg border px-3 py-2"><RefreshCw className="size-4"/>{ar?"إعادة المحاولة":"Réessayer"}</button></CardContent></Card>;
  const preview=previewQuery.data, register=registerQuery.data;
  return <Card data-testid="treasury-movements-unified">
    <CardHeader><CardTitle className="text-base">{ar?"حركات الخزينة":"Mouvements de trésorerie"}</CardTitle><CardDescription>{ar?"المقترحات والحركات المسجّلة في جدول واحد · الموسم":"Propositions et mouvements enregistrés dans un tableau unique · saison"} {register.active_season}</CardDescription></CardHeader>
    <CardContent className="space-y-4">{expenseSyncMutation.isError&&<p className="mb-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{ar?"تعذّرت مزامنة المصاريف القديمة مع الخزينة.":"La synchronisation des anciennes dépenses avec la trésorerie a échoué."}</p>}{unresolvedExpenseCount>0&&<p className="mb-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{ar?`تعذّر ربط ${unresolvedExpenseCount} مصروفاً لعدم تحديد حساب خزينة مناسب.`:`${unresolvedExpenseCount} dépense(s) ancienne(s) restent à associer : compte de trésorerie non déterminé.`}</p>}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <label className="grid gap-1 text-xs font-medium text-stone-600"><span>Compte</span><select value={accountId} onChange={e=>setAccountId(e.target.value)} className="rounded-lg border bg-white px-3 py-2 text-sm"><option value="">{ar?"كل الحسابات":"Tous les comptes"}</option>{(accountQuery.data?.accounts||[]).map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
        <label className="grid gap-1 text-xs font-medium text-stone-600"><span>Sens</span><select value={direction} onChange={e=>setDirection(e.target.value)} className="rounded-lg border bg-white px-3 py-2 text-sm"><option value="">{ar?"الكل":"Tous"}</option><option value="IN">Entrée</option><option value="OUT">Sortie</option></select></label>
        <label className="grid gap-1 text-xs font-medium text-stone-600"><span>État de règlement</span><select value={status} onChange={e=>setStatus(e.target.value)} className="rounded-lg border bg-white px-3 py-2 text-sm"><option value="">{ar?"كل الحالات":"Tous les états"}</option><option value="PROPOSAL_READY">{ar?"مقترح للتسجيل":"À enregistrer"}</option><option value="PROPOSAL_BLOCKED">{ar?"مقترح موقوف":"Bloquée"}</option><option value="CASH_RECORDED">Espèces enregistrées</option><option value="PENDING_BANK_CONFIRMATION">Virement en attente</option><option value="PENDING_CHEQUE_CLEARANCE">Chèque en attente</option><option value="CHEQUE_CLEARED">Chèque encaissé</option><option value="PENDING_REVIEW">{ar?"قيد المراجعة":"À vérifier"}</option></select></label>
        <label className="grid gap-1 text-xs font-medium text-stone-600"><span>{ar?"من تاريخ":"Du"}</span><input type="date" value={startDate} max={endDate||undefined} onChange={e=>setStartDate(e.target.value)} className="rounded-lg border bg-white px-3 py-2 text-sm"/></label>
        <label className="grid gap-1 text-xs font-medium text-stone-600"><span>{ar?"إلى تاريخ":"Au"}</span><input type="date" value={endDate} min={startDate||undefined} onChange={e=>setEndDate(e.target.value)} className="rounded-lg border bg-white px-3 py-2 text-sm"/></label>
      </div>
      <div className="grid grid-cols-2 gap-2 rounded-lg border border-stone-200 bg-gray-100 px-3 py-2 text-xs sm:grid-cols-3 xl:grid-cols-6 sm:text-sm">
        <div className="min-w-0"><p className="truncate text-stone-500">{ar?"دخول الصندوق":"Entrées caisse"}</p><p className="font-bold tabular-nums text-emerald-700">{money(String(totals.cashIn.toFixed(3)))} TND</p></div>
        <div className="min-w-0"><p className="truncate text-stone-500">{ar?"خروج الصندوق":"Sorties caisse"}</p><p className="font-bold tabular-nums text-red-600">{money(String(totals.cashOut.toFixed(3)))} TND</p></div>
        <div className="min-w-0"><p className="truncate text-stone-500">{ar?"دخول البنك":"Entrées banque"}</p><p className="font-bold tabular-nums text-emerald-700">{money(String(totals.bankIn.toFixed(3)))} TND</p></div>
        <div className="min-w-0"><p className="truncate text-stone-500">{ar?"خروج البنك":"Sorties banque"}</p><p className="font-bold tabular-nums text-red-600">{money(String(totals.bankOut.toFixed(3)))} TND</p></div>
        <div className="min-w-0 border-s border-stone-300 ps-2"><p className="truncate font-semibold text-stone-600">{ar?"مجموع المداخيل":"Total Entrées"}</p><p className="font-bold tabular-nums text-emerald-800">{money(String((totals.cashIn+totals.bankIn).toFixed(3)))} TND</p></div>
        <div className="min-w-0 border-s border-stone-300 ps-2"><p className="truncate font-semibold text-stone-600">{ar?"مجموع المصاريف":"Total Sorties"}</p><p className="font-bold tabular-nums text-red-700">{money(String((totals.cashOut+totals.bankOut).toFixed(3)))} TND</p></div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm text-stone-600">{ar?"الحركات المعروضة":"Mouvements affichés"}: <strong>{rows.length}</strong> · {ar?"المسجلة":"Enregistrés"}: {register.total_count} · {ar?"المقترحات":"Propositions"}: {preview.summary.candidate_count}</p><button type="button" onClick={reset} className="rounded-lg border px-3 py-2 text-xs font-semibold text-stone-700">{ar?"إزالة المرشحات":"Effacer les filtres"}</button></div>
      {rows.length===0?<p className="rounded-lg bg-stone-50 p-4 text-sm text-stone-500">{ar?"لا توجد حركات مطابقة للمرشحات.":"Aucun mouvement ne correspond aux filtres."}</p>:
      <div className="overflow-x-auto"><table className="w-full min-w-[1100px] text-sm"><thead><tr className="border-b text-left text-xs text-stone-500">
        <th className="px-2 py-2">Date</th><th className="px-2 py-2">Référence / description</th><th className="px-2 py-2">Compte</th><th className="px-2 py-2">Sens</th><th className="px-2 py-2">Mode</th><th className="px-2 py-2 text-right">Montant</th><th className="px-2 py-2">État de règlement</th><th className="px-2 py-2">Détails / action</th>
      </tr></thead><tbody>{rows.map(row=><Fragment key={row.key}><tr className="border-b align-top">
        <td className="px-2 py-3 tabular-nums">{row.date||"—"}</td><td className="px-2 py-3"><div className="font-semibold">{row.reference}</div><div className="text-xs text-stone-500">{row.description}</div><span className={row.kind==="REGISTER"?"mt-1 inline-block rounded bg-emerald-50 px-2 py-0.5 text-[11px] text-emerald-800":"mt-1 inline-block rounded bg-sky-50 px-2 py-0.5 text-[11px] text-sky-800"}>{row.kind==="REGISTER"?(ar?"مسجّلة":"Registre"):(ar?"مقترح":"Proposition")}</span></td>
        <td className="px-2 py-3">{row.accountName}</td><td className="px-2 py-3"><span style={{color:row.direction==="IN"?"#15803d":"#dc2626",backgroundColor:"transparent"}} className="inline-flex items-center gap-1 bg-transparent font-semibold">{row.direction==="IN"?<ArrowDownLeft className="size-4"/>:<ArrowUpRight className="size-4"/>}{row.direction==="IN"?"Entrée":"Sortie"}</span></td>
        <td className="px-2 py-3">{methodLabel(row.method,ar)}</td><td style={{color:row.direction==="IN"?"#15803d":"#dc2626",backgroundColor:"transparent"}} className="bg-transparent px-2 py-3 text-right font-bold tabular-nums">{money(row.amount)} TND</td>
        <td className="px-2 py-3"><span className={row.status==="PROPOSAL_BLOCKED"||row.status.startsWith("PENDING")?"font-semibold text-amber-800":"font-semibold text-emerald-700"}>{statusLabel(row.status,ar)}</span></td>
        <td className="px-2 py-3"><button type="button" className="inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs font-semibold" aria-expanded={expanded===row.key} onClick={()=>setExpanded(v=>v===row.key?null:row.key)}>{expanded===row.key?(ar?"إخفاء":"Masquer"):(ar?"Voir les détails":"Voir les détails")}{expanded===row.key?<ChevronUp className="size-3"/>:<ChevronDown className="size-3"/>}</button>
          {row.kind==="PROPOSAL"&&row.status==="PROPOSAL_READY"&&<button type="button" disabled={recordMutation.isPending} onClick={()=>{const c=row.raw as Candidate;const msg=ar?`تأكيد تسجيل حركة بقيمة ${money(row.amount)} TND في حساب ${row.accountName}؟`:`Confirmer l’enregistrement de ${money(row.amount)} TND sur ${row.accountName} ?`;if(window.confirm(msg))recordMutation.mutate(c);}} className="mt-2 block rounded-lg border border-sky-300 bg-sky-50 px-2 py-1.5 text-xs font-semibold text-sky-900 disabled:opacity-50">{ar?"تسجيل الحركة":"Enregistrer"}</button>}
          {row.kind==="REGISTER"&&row.status==="PENDING_CHEQUE_CLEARANCE"&&row.direction==="IN"&&["GS_SALE_PAYMENT","TRADITIONAL_RECEIPT"].includes((row.raw as Movement).source_type)&&<button type="button" onClick={()=>{setSelectedCheque(row.raw as Movement);setEncashmentDate(new Date().toISOString().slice(0,10));setBankReference("");setStatementVerified(false);}} className="mt-2 block rounded-lg bg-emerald-700 px-2 py-1.5 text-xs font-semibold text-white">{ar?"تأكيد دفع الشيك":"Confirmer le paiement du chèque"}</button>}
        </td>
      </tr>{expanded===row.key&&<tr className="border-b bg-sky-50/60"><td colSpan={8} className="px-4 py-3"><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 text-sm">
        {row.kind==="PROPOSAL"?(()=>{const c=row.raw as Candidate;return <><div><strong>Document lié</strong><p>{c.linked_document_number||c.source_document_number||"—"}</p><p>Date: {c.linked_document_date||c.business_date||"—"}</p>{c.load_code&&<p>Chargement: {c.load_code}</p>}</div><div><strong>Tiers</strong><p>{c.party_name||"—"}</p><p>{c.party_phone||"—"}</p><p>{c.party_address||"—"}</p></div><div><strong>Paiement</strong><p>Montant: {money(row.amount)} TND</p><p>Mode: {methodLabel(row.method,ar)}</p><p>Référence: {c.reference||c.external_reference||"—"}</p><p>Compte: {row.accountName}</p>{c.blocking_reasons.length>0&&<p className="text-rose-700">Blocages: {c.blocking_reasons.join(", ")}</p>}{c.warnings.map(w=><p className="text-amber-700" key={w}>{w}</p>)}</div></>})():(()=>{const m=row.raw as Movement;return <><div className="col-span-full rounded-lg border bg-white p-3"><h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-stone-500">Informations du document source</h4>{(m.source_details||[]).length>0?<dl className="grid gap-x-5 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">{m.source_details!.map((item,index)=><div key={item.label+"-"+index} className="min-w-0"><dt className="text-xs text-stone-500">{item.label}</dt><dd className="mt-0.5 break-words font-medium">{typeof item.value==="number"?item.value.toLocaleString("fr-FR"):item.value}</dd></div>)}</dl>:<p className="text-sm text-stone-500">Aucune information complémentaire disponible pour ce document.</p>}</div></>})()}
      </div></td></tr>}</Fragment>)}</tbody></table></div>}
      {register.total_count>register.rows.length&&<p className="text-xs text-amber-700">{ar?"تم بلوغ حد عرض الحركات المسجلة (200). استخدم مرشحات الفترة لتضييق النتائج.":"La limite d’affichage des mouvements enregistrés (200) est atteinte. Utilisez le filtre de période pour affiner les résultats."}</p>}
      {Object.values(preview.has_more||{}).some(Boolean)&&<p className="text-xs text-amber-700">{ar?"توجد مقترحات إضافية خارج حد المعاينة.":"D’autres propositions existent au-delà de la limite d’aperçu."}</p>}
      {(recordMutation.isError||confirmMutation.isError)&&<p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{recordMutation.error instanceof Error?recordMutation.error.message:confirmMutation.error instanceof Error?confirmMutation.error.message:"Erreur"}</p>}
    </CardContent>
    {selectedCheque&&<div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true"><div className="w-full max-w-md space-y-4 rounded-xl bg-white p-5 shadow-xl"><h3 className="text-lg font-semibold">{ar?"تأكيد دفع الشيك":"Confirmer le paiement du chèque"}</h3><p>{selectedCheque.source_document_number||selectedCheque.source_id} · {money(selectedCheque.amount_tnd)} TND</p><label className="grid gap-1 text-sm">Date d’encaissement<input type="date" value={encashmentDate} onChange={e=>setEncashmentDate(e.target.value)} className="rounded-lg border px-3 py-2"/></label><label className="grid gap-1 text-sm">Référence bancaire<input value={bankReference} onChange={e=>setBankReference(e.target.value)} className="rounded-lg border px-3 py-2"/></label><label className="flex gap-2 text-sm"><input type="checkbox" checked={statementVerified} onChange={e=>setStatementVerified(e.target.checked)}/>{ar?"تأكدت من ظهور المبلغ في كشف البنك":"Je confirme le crédit définitif sur le relevé bancaire."}</label><div className="flex justify-end gap-2"><button type="button" onClick={()=>setSelectedCheque(null)} className="rounded-lg border px-3 py-2">Annuler</button><button type="button" disabled={!encashmentDate||!bankReference.trim()||!statementVerified||confirmMutation.isPending} onClick={()=>confirmMutation.mutate()} className="rounded-lg bg-emerald-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">Confirmer</button></div></div></div>}
  </Card>;
}
