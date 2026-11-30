import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Fragment, useState } from "react";
import { apiGet, apiPost } from "@/lib/api";
import { useI18n, fmtMoney } from "@/lib/i18n";
import { AlertTriangle, ArrowDownLeft, ArrowUpRight, CheckCircle2, ChevronDown, ChevronUp, RefreshCw, ShieldCheck } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

type Candidate = {
  candidate_key: string; source_type: string; source_id: string;
  source_document_number?: string | null; business_date?: string | null;
  party_name?: string | null; description?: string | null; external_reference?: string | null;
  reference?: string | null; party_id?: string | null; party_phone?: string | null; party_address?: string | null;
  linked_document_id?: string | null; linked_document_number?: string | null; linked_document_date?: string | null;
  linked_document_total?: string | number | null; linked_document_paid?: string | number | null; linked_document_balance?: string | number | null; load_code?: string | null;
  direction: "IN" | "OUT"; account_id?: string | null; account_name?: string | null;
  payment_method?: string | null; amount?: string | null; currency?: string | null;
  eligibility: "ELIGIBLE_FOR_REVIEW" | "BLOCKED";
  blocking_reasons: string[]; warnings: string[]; proposal_status: "PREVIEW_ONLY";
  recorded_movement_id?: string | null; settlement_status?: string | null; recorded_at?: string | null;
};
type Preview = {
  candidates: Candidate[];
  unresolved_items: Array<{source_type:string;source_id:string;source_document_number?:string;party_name?:string;business_date?:string|null;amount?:string;reason:string;detail:string}>;
  summary: {candidate_count:number;eligible_for_review:number;blocked:number;unresolved_count:number};
  read_only: true; database_writes: false; movement_creation_enabled: true;
  opening_balances_used: false; active_season: string; has_more: Record<string,boolean>;
};
const labels: Record<string,{ar:string;fr:string}> = {
  GS_SALE_PAYMENT:{ar:"قبض من بيع زيت GS",fr:"Encaissement vente GS"},
  GS_SUPPLIER_PAYMENT:{ar:"دفع لمزوّد",fr:"Paiement fournisseur"},
  TRADITIONAL_RECEIPT:{ar:"قبض فاتورة العصر",fr:"Encaissement facture de pressage"},
};
const reasonLabels: Record<string,{ar:string;fr:string}> = {
  TREASURY_ACCOUNT_NOT_ASSIGNED:{ar:"لم يُعيّن حساب خزينة",fr:"Compte de trésorerie non affecté"},
  TREASURY_ACCOUNT_UNKNOWN:{ar:"حساب الخزينة غير موجود",fr:"Compte de trésorerie inconnu"},
  TREASURY_ACCOUNT_INACTIVE:{ar:"حساب الخزينة غير نشط",fr:"Compte de trésorerie inactif"},
  TREASURY_ACCOUNT_CURRENCY_NOT_TND:{ar:"عملة الحساب ليست TND",fr:"Devise du compte différente de TND"},
  TREASURY_ACCOUNT_TYPE_MISMATCH:{ar:"نوع الحساب لا يطابق طريقة الدفع",fr:"Type de compte incompatible avec le paiement"},
  AMOUNT_MISSING_OR_INVALID:{ar:"المبلغ غير صالح",fr:"Montant invalide"},
  PAYMENT_DATE_MISSING_OR_INVALID:{ar:"تاريخ الدفع غير صالح",fr:"Date de paiement invalide"},
  PAYMENT_METHOD_UNSUPPORTED:{ar:"طريقة الدفع غير مدعومة",fr:"Mode de paiement non pris en charge"},
  DUPLICATE_SOURCE_EVENT_IDENTITY:{ar:"تكرار معرّف الحركة المصدر",fr:"Identité de source dupliquée"},
  TREASURY_ALLOCATION_STATUS_INVALID:{ar:"تخصيص الخزينة غير مؤكد",fr:"Affectation de trésorerie non confirmée"},
  PAYMENT_CURRENCY_NOT_TND:{ar:"عملة الدفعة ليست TND",fr:"Devise du paiement différente de TND"},
  BANK_OR_CHEQUE_REFERENCE_MISSING:{ar:"مرجع التحويل أو الشيك مفقود",fr:"Référence de virement ou de chèque manquante"},
  PAYMENT_INVOICE_NOT_FOUND:{ar:"فاتورة البيع الأصلية غير موجودة",fr:"Facture de vente source introuvable"},
  PAYMENT_SALE_LINK_MISMATCH:{ar:"الدفعة لا تطابق عملية البيع",fr:"Le paiement ne correspond pas à la vente"},
  SUPPLIER_PURCHASE_LINK_INVALID:{ar:"شراء المزوّد غير موجود أو غير مصادق عليه",fr:"Achat fournisseur introuvable ou non approuvé"},
  PAYMENT_SUPPLIER_LINK_MISMATCH:{ar:"المزوّد لا يطابق سند الشراء",fr:"Le fournisseur ne correspond pas à l’achat"},
  TRADITIONAL_RECEIPT_POSTING_NOT_SUPPORTED:{ar:"عرض فقط حالياً؛ تسجيل هذا النوع من الدفعات غير مفعّل بعد",fr:"Consultation uniquement : l’enregistrement de ce type de reçu n’est pas encore pris en charge"},
};
const money = (value:string|null|undefined) => fmtMoney(value);
type Movement = {id:string; settlement_status:string; source_type:string; source_id:string};
export default function TreasuryMovementPreview() {
  const {lang}=useI18n(); const ar=lang==="ar"; const qc=useQueryClient();
  const [expandedCandidate,setExpandedCandidate]=useState<string|null>(null);
  const [selectedCheque,setSelectedCheque]=useState<Candidate|null>(null);
  const [encashmentDate,setEncashmentDate]=useState(new Date().toISOString().slice(0,10));
  const [bankReference,setBankReference]=useState("");
  const [statementVerified,setStatementVerified]=useState(false);
  const query=useQuery({queryKey:["accounting-treasury-movement-preview"],queryFn:()=>apiGet<Preview>("/accounting/treasury/movement-preview?limit=200"),staleTime:15000});
  const recordMovement=useMutation({mutationFn:(row:Candidate)=>apiPost<Movement>("/accounting/treasury/movements",{source_type:row.source_type,source_id:row.source_id,confirm:true}),onSuccess:()=>void qc.invalidateQueries({queryKey:["accounting-treasury-movement-preview"]})});
  const confirmCheque=useMutation({mutationFn:()=>apiPost<Movement>(`/accounting/treasury/movements/${encodeURIComponent(selectedCheque!.recorded_movement_id!)}/confirm-encashment`,{encashment_date:encashmentDate,bank_reference:bankReference.trim(),confirm_bank_statement_verified:true}),onSuccess:()=>{void qc.invalidateQueries({queryKey:["accounting-treasury-movement-preview"]});void qc.invalidateQueries({queryKey:["accounting-treasury-movement-register"]});void qc.invalidateQueries({queryKey:["accounting-treasury-accounts"]});setSelectedCheque(null);setBankReference("");setStatementVerified(false);}});
  if(query.isPending) return <p className="p-4 text-sm text-stone-500">{ar?"جارٍ إعداد معاينة حركات الخزينة…":"Préparation de l’aperçu des mouvements…"}</p>;
  if(query.isError||!query.data) return <Card className="border-red-200"><CardContent className="flex items-center gap-3 p-4 text-red-800"><AlertTriangle className="size-5"/>{ar?"تعذّر تحميل المعاينة.":"Impossible de charger l’aperçu."}<button onClick={()=>void query.refetch()} className="ms-auto inline-flex items-center gap-2 rounded-lg border px-3 py-2"><RefreshCw className="size-4"/>{ar?"إعادة المحاولة":"Réessayer"}</button></CardContent></Card>;
  const data=query.data;
  // Totals cover exactly the proposals displayed in this table, including blocked
  // proposals; bank transfers and other payment methods are intentionally excluded.
  const proposalTotals = data.candidates.reduce((totals, row) => {
    const method = (row.payment_method || "").toUpperCase();
    const amount = Number(String(row.amount ?? "0").replace(",", "."));
    if (!Number.isFinite(amount)) return totals;
    const bucket = /CHEQUE|CHÈQUE/.test(method) ? "cheque" : /CASH|ESPECES|ESPÈCES/.test(method) ? "cash" : null;
    if (bucket) totals[bucket][row.direction] += amount;
    return totals;
  }, { cash: { IN: 0, OUT: 0 }, cheque: { IN: 0, OUT: 0 } });
  return <div className="space-y-4" data-testid="treasury-movement-preview">
    <div className="flex items-start gap-3 rounded-xl border border-sky-200 bg-sky-50 p-4 text-sm text-sky-950">
      <ShieldCheck className="mt-0.5 size-5 shrink-0"/>
      <div><strong>{ar?"تُسجَّل الدفعات النقدية المؤهلة تلقائياً عند تسجيلها في مصدرها. الشيكات والتحويلات تبقى بانتظار التسوية البنكية":"Les paiements en espèces éligibles sont enregistrés automatiquement avec leur opération source. Les chèques et virements restent en attente de compensation bancaire"}</strong>
      <p className="mt-1">{ar?"يُنشأ قيد الخزينة تلقائياً للدفعة النقدية المرتبطة بحساب صندوق صحيح، مع منع تكرار القيد لنفس الدفعة. أما الشيك والتحويل فيبقيان بحالة انتظار التسوية ولا يُعدّان نقداً متاحاً في الصندوق.":"Le mouvement de trésorerie est créé automatiquement pour tout paiement en espèces lié à un compte de caisse valide, sans doublon pour une même opération. Les chèques et virements restent en attente de compensation et ne sont pas considérés comme des espèces disponibles."}</p></div>
    </div>
    <div className="grid gap-3 sm:grid-cols-3">
      <Card><CardContent className="p-4"><p className="text-sm text-stone-500">{ar?"المقترحات":"Propositions"}</p><p className="text-2xl font-bold">{data.summary.candidate_count}</p></CardContent></Card>
      <Card><CardContent className="p-4"><p className="text-sm text-stone-500">{ar?"صالحة للمراجعة":"À examiner"}</p><p className="text-2xl font-bold text-emerald-700">{data.summary.eligible_for_review}</p></CardContent></Card>
      <Card><CardContent className="p-4"><p className="text-sm text-stone-500">{ar?"موقوفة":"Bloquées"}</p><p className="text-2xl font-bold text-rose-700">{data.summary.blocked+data.summary.unresolved_count}</p></CardContent></Card>
    </div>
    <Card><CardHeader><CardTitle className="text-base">{ar?"مقترحات حركة الصندوق والبنك":"Propositions de mouvements de caisse et banque"}</CardTitle><CardDescription>{ar?"الموسم النشط":"Saison active"}: {data.active_season}</CardDescription></CardHeader>
      <CardContent className="space-y-3">
      {data.candidates.length===0?<p className="rounded-lg bg-stone-50 p-4 text-sm text-stone-500">{ar?"لا توجد دفعات GS أو قبض فواتير العصر ضمن نطاق المعاينة.":"Aucun paiement GS ou règlement de facture de pressage dans le périmètre de l’aperçu."}</p>:
      <div className="overflow-x-auto"><table className="w-full min-w-[1150px] text-sm"><thead><tr className="border-b text-left text-xs text-stone-500">
        <th className="px-2 py-2">{ar?"التاريخ":"Date"}</th><th className="px-2 py-2">{ar?"الاسم / الطرف":"Nom / tiers"}</th><th className="px-2 py-2">{ar?"المصدر":"Origine"}</th><th className="px-2 py-2">{ar?"المرجع":"Référence"}</th><th className="px-2 py-2">{ar?"طريقة الدفع":"Mode de paiement"}</th><th className="px-2 py-2">{ar?"الحساب":"Compte"}</th><th className="px-2 py-2">{ar?"الاتجاه":"Sens"}</th><th className="px-2 py-2 text-right">{ar?"المبلغ":"Montant"}</th><th className="px-2 py-2">{ar?"النتيجة / الإجراء":"Résultat / action"}</th>
      </tr></thead><tbody>{data.candidates.map((row,index)=><Fragment key={`${row.candidate_key}-${index}`}><tr className="border-b align-top">
        <td className="px-2 py-3">{row.business_date||"—"}</td>
        <td className="px-2 py-3 font-medium">{row.party_name||"—"}{row.description&&<p className="mt-1 text-xs text-stone-500">{row.description}</p>}<button type="button" className="mt-2 inline-flex items-center gap-1 rounded-md border border-sky-300 px-2 py-1 text-xs font-semibold text-sky-800 hover:bg-sky-50" aria-expanded={expandedCandidate===row.candidate_key} onClick={()=>setExpandedCandidate(current=>current===row.candidate_key?null:row.candidate_key)}>{expandedCandidate===row.candidate_key?(ar?"إخفاء التفاصيل":"Masquer les détails"):(ar?"عرض التفاصيل":"Voir les détails")}{expandedCandidate===row.candidate_key?<ChevronUp className="size-3"/>:<ChevronDown className="size-3"/>}</button></td>
        <td className="px-2 py-3">{labels[row.source_type]?.[ar?"ar":"fr"]||row.source_type}</td>
        <td className="px-2 py-3">{row.source_document_number||row.source_id}{row.external_reference&&<p className="mt-1 text-xs text-stone-500">{row.external_reference}</p>}</td>
        <td className="px-2 py-3">{row.payment_method||"—"}{row.reference&&<p className="mt-1 text-xs text-stone-500">{row.reference}</p>}</td>
        <td className="px-2 py-3">{row.account_name||"—"}</td>
        <td className="px-2 py-3"><span className="inline-flex items-center gap-1">{row.direction==="IN"?<ArrowDownLeft className="size-4 text-emerald-700"/>:<ArrowUpRight className="size-4 text-rose-700"/>}{row.direction==="IN"?(ar?"داخل":"Entrée"):(ar?"خارج":"Sortie")}</span></td>
        <td className="px-2 py-3 text-right font-semibold tabular-nums">{money(row.amount)} TND</td>
        <td className="px-2 py-3"><span className={row.eligibility==="ELIGIBLE_FOR_REVIEW"?"font-semibold text-emerald-700":"font-semibold text-rose-700"}>{row.eligibility==="ELIGIBLE_FOR_REVIEW"?(ar?"صالحة للمراجعة":"À examiner"):(ar?"موقوفة":"Bloquée")}</span>
          {row.blocking_reasons.length>0&&<ul className="mt-1 list-disc ps-4 text-xs text-rose-700">{row.blocking_reasons.map(reason=><li key={reason}>{reasonLabels[reason]?.[ar?"ar":"fr"]||reason}</li>)}</ul>}
          {row.warnings.map(w=><p key={w} className="mt-1 text-xs text-amber-700">{w}</p>)}
          {row.recorded_movement_id ? <><p className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-emerald-700"><CheckCircle2 className="size-4"/>{ar?"تم تسجيل الحركة":"Mouvement enregistré"} · {row.settlement_status==="CASH_RECORDED"?(ar?"نقداً مسجّل":"Espèces enregistrées"):row.settlement_status==="PENDING_BANK_CONFIRMATION"?(ar?"بانتظار تأكيد البنك":"Confirmation bancaire en attente"):row.settlement_status==="PENDING_CHEQUE_CLEARANCE"?(ar?"بانتظار خلاص الشيك":"Compensation du chèque en attente"):row.settlement_status}</p>{row.settlement_status==="PENDING_CHEQUE_CLEARANCE"&&row.direction==="IN"&&(row.source_type==="GS_SALE_PAYMENT"||row.source_type==="TRADITIONAL_RECEIPT")&&<button type="button" onClick={()=>{setSelectedCheque(row);setEncashmentDate(new Date().toISOString().slice(0,10));setBankReference("");setStatementVerified(false);}} className="mt-2 rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-800">{ar?"تأكيد تحصيل الشيك":"Confirmer l’encaissement"}</button>}</> :
            row.eligibility==="ELIGIBLE_FOR_REVIEW" ? <button type="button" disabled={recordMovement.isPending} onClick={()=>{
              const message=ar
                ? `تأكيد تسجيل حركة ${row.direction==="IN"?"قبض":"صرف"} بقيمة ${money(row.amount)} TND في حساب ${row.account_name}؟ لن يتغير رصيد الحساب أو الفاتورة.`
                : `Confirmer l’enregistrement du mouvement ${row.direction==="IN"?"entrant":"sortant"} de ${money(row.amount)} TND sur ${row.account_name} ? Aucun solde ni document source ne sera modifié.`;
              if(window.confirm(message)) recordMovement.mutate(row);
            }} className="mt-2 rounded-lg border border-sky-300 bg-sky-50 px-3 py-2 text-xs font-semibold text-sky-900 disabled:opacity-50">{recordMovement.isPending?(ar?"جارٍ التسجيل…":"Enregistrement…"):(ar?"تسجيل الحركة":"Enregistrer le mouvement")}</button> : null}
        </td>
      </tr>{expandedCandidate===row.candidate_key&&<tr className="border-b bg-sky-50/70"><td colSpan={9} className="px-4 py-4"><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 text-sm"><div><p className="font-semibold text-sky-900">{ar?"الفاتورة / المستند المرتبط":"Facture / document lié"}</p><p>{ar?"الرقم":"Numéro"}: {row.linked_document_number||row.source_document_number||"—"}</p><p>{ar?"التاريخ":"Date"}: {row.linked_document_date?String(row.linked_document_date).slice(0,10):"—"}</p><p className="break-all">{ar?"المعرّف":"Identifiant"}: {row.linked_document_id||"—"}</p>{row.load_code&&<p>{ar?"رمز الحمولة":"Code chargement"}: {row.load_code}</p>}</div><div><p className="font-semibold text-sky-900">{ar?"بيانات الطرف المقابل":"Coordonnées du tiers"}</p><p>{ar?"الاسم":"Nom"}: {row.party_name||"—"}</p><p>{ar?"المعرّف":"Identifiant"}: {row.party_id||"—"}</p><p>{ar?"الهاتف":"Téléphone"}: {row.party_phone||"—"}</p><p>{ar?"العنوان":"Adresse"}: {row.party_address||"—"}</p></div><div><p className="font-semibold text-sky-900">{ar?"تفاصيل الدفعة":"Détails du paiement"}</p><p>{ar?"تاريخ الدفع":"Date du paiement"}: {row.business_date||"—"}</p><p>{ar?"المبلغ":"Montant"}: {money(row.amount)} TND</p><p>{ar?"الطريقة":"Mode"}: {row.payment_method||"—"}</p><p>{ar?"مرجع البنك / الشيك":"Référence bancaire / chèque"}: {row.reference||row.external_reference||"—"}</p><p>{ar?"الحساب":"Compte"}: {row.account_name||"—"}</p>{row.linked_document_total!=null&&<p>{ar?"إجمالي الفاتورة":"Total facture"}: {money(String(row.linked_document_total))} TND</p>}{row.linked_document_paid!=null&&<p>{ar?"المدفوع":"Déjà payé"}: {money(String(row.linked_document_paid))} TND</p>}{row.linked_document_balance!=null&&<p>{ar?"المتبقي":"Solde"}: {money(String(row.linked_document_balance))} TND</p>}</div></div></td></tr>}</Fragment>)}</tbody></table></div>}
      <div className="overflow-x-auto rounded-lg border border-stone-200">
        <table className="w-full text-sm">
          <thead><tr className="bg-stone-50 text-left text-xs text-stone-500">
            <th className="px-3 py-2">{ar?"إجمالي المبلغ":"Total montant"}</th>
            <th className="px-3 py-2 text-right">{ar?"دخول":"Entrée"}</th>
            <th className="px-3 py-2 text-right">{ar?"خروج":"Sortie"}</th>
          </tr></thead>
          <tbody>
            <tr className="border-t">
              <th className="px-3 py-3 text-left font-semibold">{ar?"إجمالي مبلغ الصندوق (نقداً)":"Total montant caisse (espèces)"}</th>
              <td className="px-3 py-3 text-right font-semibold tabular-nums text-emerald-700">{money(String(proposalTotals.cash.IN.toFixed(3)))} TND</td>
              <td className="px-3 py-3 text-right font-semibold tabular-nums text-rose-700">{money(String(proposalTotals.cash.OUT.toFixed(3)))} TND</td>
            </tr>
            <tr className="border-t">
              <th className="px-3 py-3 text-left font-semibold">{ar?"إجمالي مبلغ الشيكات":"Total montant chèques"}</th>
              <td className="px-3 py-3 text-right font-semibold tabular-nums text-emerald-700">{money(String(proposalTotals.cheque.IN.toFixed(3)))} TND</td>
              <td className="px-3 py-3 text-right font-semibold tabular-nums text-rose-700">{money(String(proposalTotals.cheque.OUT.toFixed(3)))} TND</td>
            </tr>
          </tbody>
        </table>
        <p className="border-t bg-stone-50 px-3 py-2 text-xs text-stone-500">{ar?"المجاميع تخص المقترحات المعروضة في الجدول، بما فيها المقترحات الموقوفة؛ ولا تشمل التحويلات البنكية.":"Totaux calculés sur les propositions affichées, y compris celles bloquées; les virements bancaires sont exclus."}</p>
      </div>
      {recordMovement.isError&&<p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{ar?"تعذّر تسجيل الحركة: ":"Échec de l’enregistrement : "}{recordMovement.error instanceof Error?recordMovement.error.message:"Erreur inconnue"}</p>}
      {data.unresolved_items.map(item=><div key={item.source_type+item.source_id} className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm"><strong>{ar?"مراجعة مطلوبة":"À vérifier"} · {item.source_document_number||item.source_id}</strong>{item.party_name&&<p>{ar?"الحريف":"Client"}: {item.party_name}</p>}{item.business_date&&<p>{ar?"التاريخ":"Date"}: {item.business_date}</p>}{item.amount&&<p>{ar?"المبلغ":"Montant"}: {money(item.amount)} TND</p>}<p className="text-amber-900">{item.reason==="PAYMENT_CHILD_ID_MISSING"?(ar?"دفعة قديمة دون معرّف مستقل؛ عُرضت للمراجعة دون اختراع معرّف أو إتاحة تسجيلها.":"Ancien paiement sans identifiant propre : affiché pour examen, sans inventer d’identifiant ni autoriser son enregistrement."):(ar?"إلغاء قبض لا يثبت رجوع الأموال فعلياً إلى الصندوق أو البنك.":"L’annulation d’un règlement ne prouve pas le retour effectif des fonds en caisse ou en banque.")}</p></div>)}
      {Object.values(data.has_more).some(Boolean)&&<p className="text-xs text-amber-700">{ar?"تم بلوغ حد المعاينة؛ توجد سجلات إضافية غير معروضة.":"La limite d’aperçu est atteinte; d’autres documents ne sont pas affichés."}</p>}
      </CardContent>
    </Card>
      {selectedCheque&&<div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-labelledby="preview-cheque-confirm-title"><div className="w-full max-w-md space-y-4 rounded-xl bg-white p-5 shadow-xl"><div><h3 id="preview-cheque-confirm-title" className="text-lg font-semibold text-stone-900">{ar?"تأكيد تحصيل الشيك":"Confirmer l’encaissement du chèque"}</h3><p className="mt-1 text-sm text-stone-600">{selectedCheque.source_document_number||selectedCheque.source_id} · {money(selectedCheque.amount)} TND</p></div><label className="grid gap-1 text-sm font-medium text-stone-700"><span>{ar?"تاريخ التحصيل":"Date d’encaissement"}</span><input type="date" value={encashmentDate} onChange={e=>setEncashmentDate(e.target.value)} className="rounded-lg border px-3 py-2" required/></label><label className="grid gap-1 text-sm font-medium text-stone-700"><span>{ar?"مرجع قيد البنك في كشف الحساب":"Référence de l’écriture bancaire sur le relevé"}</span><input value={bankReference} onChange={e=>setBankReference(e.target.value)} maxLength={120} className="rounded-lg border px-3 py-2" placeholder={ar?"مرجع القيد البنكي النهائي":"Référence du crédit bancaire définitif"} required/></label><label className="flex items-start gap-2 text-sm text-stone-700"><input type="checkbox" checked={statementVerified} onChange={e=>setStatementVerified(e.target.checked)} className="mt-1"/><span>{ar?"أؤكد أنني تحققت من ظهور المبلغ كقيد دائن نهائي في كشف الحساب البنكي.":"Je confirme avoir vérifié que le montant apparaît comme un crédit définitif sur le relevé bancaire."}</span></label>{confirmCheque.isError&&<p className="text-sm text-red-700">{confirmCheque.error instanceof Error?confirmCheque.error.message:(ar?"تعذر تأكيد التحصيل":"Échec de la confirmation")}</p>}<div className="flex justify-end gap-2"><button type="button" onClick={()=>setSelectedCheque(null)} className="rounded-lg border px-3 py-2 text-sm">{ar?"إلغاء":"Annuler"}</button><button type="button" disabled={!encashmentDate||!bankReference.trim()||!statementVerified||confirmCheque.isPending} onClick={()=>confirmCheque.mutate()} className="rounded-lg bg-emerald-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">{confirmCheque.isPending?(ar?"جارٍ التأكيد…":"Confirmation…"):(ar?"تأكيد التحصيل":"Confirmer")}</button></div></div></div>}
  </div>;
}
