import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Activity, AlertTriangle, Beaker, Boxes, ClipboardList, Factory, FileText, Calculator,
  RefreshCw, ShieldCheck, Warehouse, ShoppingCart, UserRound, Wallet, Pencil, UserCheck, X, Ban, Trash2, Printer,
  Truck, ShoppingBasket, ArrowLeftRight, Handshake, MapPin, Plus, Search, BookUser, Phone, Sprout, Layers, ScanLine, Droplet,
} from "lucide-react";
import { apiDelete, apiGet, apiPost, apiPut } from "@/lib/api";
import { dinarsToTndInput, parseTndInputToMillimes, tndInputToDinars, unitPriceTndToTotalDinars } from "@/lib/commercial-money";
import { fmtMoney, useI18n } from "@/lib/i18n";
import { useMe } from "@/lib/useMe";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import CommercialFactures from "@/components/CommercialFactures";
import { CodeBadge, StatCard } from "@/components/shared";
import QrScanDialog from "@/components/QrScanDialog";
import Comptabilite from "@/pages/Comptabilite";

import { QRCodeSVG } from "qrcode.react";

type AnyRecord = Record<string, any>;

function CustomerOlivePurchaseTraceability({ purchaseId, traceabilityCode, lang }: { purchaseId: string; traceabilityCode: string; lang: string }) {
  const code = purchaseCodeDisplay(traceabilityCode);
  return (
    <div className="flex flex-col items-center gap-2 rounded-lg bg-emerald-50 p-3 text-center">
      <div className="flex flex-col items-center gap-1 rounded-md bg-white p-2">
        <QRCodeSVG value={window.location.origin + "/search?purchase_id=" + encodeURIComponent(purchaseId) + "&code=" + encodeURIComponent(traceabilityCode)} size={104} level="M" marginSize={1} />
        <span className="text-[10px] font-semibold text-stone-700">{lang === "ar" ? "رمز تتبع الشراء" : "QR de traçabilité"}</span>
      </div>
      <div className="text-xs text-stone-500">Code de traçabilité</div>
      <div className="font-mono text-2xl font-bold text-emerald-900" dir="ltr">{code}</div>
    </div>
  );
}

function parseMillimesInteger(value: string): number {
  const raw = String(value ?? "").trim().replace(/[\s\u00a0\u202f]/g, "");
  if (!/^\d+$/.test(raw)) return Number.NaN;
  const amount = Number(raw);
  return Number.isSafeInteger(amount) ? amount : Number.NaN;
}

function millimesIntegerToTnd(value: string): string {
  const millimes = parseMillimesInteger(value);
  if (!Number.isSafeInteger(millimes) || millimes < 0) throw new Error("Enter the unit price as whole millimes");
  return `${Math.floor(millimes / 1000)}.${String(millimes % 1000).padStart(3, "0")}`;
}
type CommercialStatus = {
  active_season: string;
  season_code: string;
  tanks_provisioned: number;
  active_olive_locations: number;
  season_counters_provisioned: number;
  ready: boolean;
};
type TabKey = "overview" | "customer-purchases" | "factures" | "stock" | "lots" | "movements" | "laboratory" | "procurement" | "suppliers" | "purchases" | "supplier-oil-purchases" | "chargement" | "production" | "custody" | "transfers" | "buyers" | "sales" | "reports" | "accounting";

const labels = {
  fr: {
    permissionsTab: "Droits des employés", editRecordsPermission: "Modification des dossiers commerciaux", deleteRecordsPermission: "Suppression / annulation des dossiers commerciaux", chooseWorker: "Choisir un employé", labPermission: "Saisie des analyses laboratoire", reviewerPermission: "Validation indépendante de la qualité", auditPermission: "Consultation du journal d’audit", savePermissions: "Enregistrer les autorisations", permissionsSaved: "Autorisations mises à jour", noWorkers: "Aucun compte employé actif.",
    labEntry: "Analyse de l’olive", oilAnalysis: "Analyse de l’huile", acidity: "Acidité", peroxide: "Indice de peroxyde", k232: "K232", k270: "K270", oilContent: "Teneur en huile (%)", oliveType: "Type d’olive", classification: "Classification", autoClassification: "Automatique", extraVirgin: "Extra vierge", virgin: "Vierge", lampante: "Lampante", oilType: "Type d’huile", analysisNotes: "Observations", viewCertificate: "Certificat", laboratoryTab: "Laboratoire", sampleReference: "Référence de l’échantillon", sampleDate: "Date de prélèvement", testedDate: "Date d’analyse", laboratory: "Laboratoire", specification: "Référence de la norme", measurementCode: "Paramètre", measurementValue: "Résultat", measurementUnit: "Unité", addMeasurement: "Ajouter un paramètre", submitAssessment: "Soumettre les résultats", assessmentSaved: "Résultats transmis pour revue indépendante", assessmentList: "Analyses enregistrées", reviewerPanel: "Décision indépendante", chooseAssessment: "Analyse à examiner", decision: "Décision", releaseOil: "Accepter le lot", rejectOil: "Refuser le lot", decisionReason: "Justification de la décision (10 caractères minimum)", decisionSaved: "Décision qualité enregistrée", noAssessment: "Aucune analyse en attente de revue", submitCorrection: "Soumettre la correction pour revue", correctedAnalysis: "Corriger l’analyse approuvée", correctionSubmitted: "Correction transmise pour revue", noLabPermission: "Vous ne disposez pas de la permission de saisie laboratoire.", noReviewPermission: "Vous ne disposez pas de la permission de validation qualité.", awaitingReview: "En attente de revue", reviewed: "Examinée", submitter: "Analyste", reviewer: "Réviseur", qualityLot: "Lot d’huile",
    productionTab: "Production", newProduction: "Nouvelle production", productionDate: "Date de production", inputLots: "Lots d’olives consommés", chooseOliveBalance: "Lot · emplacement · propriétaire", inputQuantity: "Quantité consommée (kg)", outputQuantity: "Huile réellement obtenue (L)", outputTank: "Cuve de réception", extractionRate: "Rendement réel", completeProduction: "Enregistrer la production", productionSaved: "Production enregistrée et stock mis à jour", productionHistory: "Historique de production", ownerMill: "Maâsra", ownerCustomer: "Client", addInput: "Ajouter un lot", totalInput: "Total olives consommées (kg)", noOliveStock: "Aucun stock d’olives disponible pour la production.", selectTank: "Sélectionnez une cuve.",
    actions: "Actions",
    title: "Gestion Commerciale",
    subtitle: "Stocks, lots, production et contrôle qualité, indépendamment des opérations de trituration.",
    overview: "Vue générale", facturesTab: "Factures", tanks: "Cuves", lots: "Lots", movements: "Mouvements", quality: "Qualité", audit: "Audit",
    season: "Saison active", tanksCount: "Cuves configurées", locations: "Emplacements actifs",
    counters: "Compteurs de documents", readiness: "État du module", ready: "Prêt après initialisation",
    notReady: "Initialisation requise", bootstrap: "Initialiser le module commercial", bootstrapping: "Initialisation…",
    bootstrapHint: "Cette action crée les neuf cuves et les compteurs de la saison, y compris les essais préproduction ESS. Elle ne crée aucun stock et ne modifie pas les données de trituration.",
    bootstrapSuccess: "Module commercial initialisé", bootstrapError: "Impossible d'initialiser le module commercial",
    tank: "Cuve", capacity: "Capacité max. (L)", flexible: "Flexible — capacité non définie", active: "Active", saveCapacity: "Enregistrer", clearCapacity: "Vide = flexible", capacitySaved: "Capacité de la cuve mise à jour", capacityError: "Impossible de modifier la capacité",
    product: "Produit", document: "Document", purchaseCode: "Code d’achat", purchaseReference: "Réf. achat", owner: "Propriétaire actuel", quantity: "Quantité", currentStock: "Stock actuel",
    status: "État", qualityStatus: "Contrôle qualité", created: "Créé le", location: "Emplacement",
    source: "Origine", destination: "Destination", movement: "Mouvement", internalMovementsTab: "Transferts", internalMovementTitle: "Nouveau transfert interne", movementType: "Type de mouvement", transferType: "Transfert entre emplacements", ownershipTransferType: "Achat / transfert de propriété : client → huilerie", ownershipConsentMethod: "Preuve du consentement", ownershipConsideration: "Nature du transfert", ownershipSale: "Vente à la huilerie", ownershipGift: "Cession sans contrepartie", ownershipAgreedAmount: "Prix unitaire (TND / L ou kg)", ownershipInitialPayment: "Paiement versé immédiatement (TND, facultatif)", ownershipPaymentMethod: "Mode de paiement initial", ownershipPaymentDate: "Date du paiement", ownershipPaymentReference: "Référence du paiement", ownershipPaymentCreditNote: "Laisser le montant à 0 pour enregistrer l’achat à crédit. Un paiement partiel ou total peut être saisi.", ownershipSaleAccountingNote: "Un bon d’achat sera créé. Le solde non payé sera enregistré comme dette de la huilerie envers le client.", oilPurchasesTitle: "Achats d’huile et d’olives aux clients — dettes à régler", oilPurchaseNumber: "Bon d’achat", oilPurchaseCustomer: "Client", oilPurchaseTraceability: "Code de traçabilité", oilPurchaseOilType: "Produit / qualité", oilPurchaseUnitPrice: "Prix unitaire", oilPurchaseAgreed: "Montant convenu", oilPurchasePaid: "Payé", oilPurchaseOutstanding: "Reste dû", oilPurchaseStatus: "État du paiement", oilPurchaseStatusPaid: "Payé", oilPurchaseStatusPartial: "Partiellement payé", oilPurchaseStatusUnpaid: "Non payé", oilPurchasePayments: "Historique des paiements", oilPurchaseRecordPayment: "Enregistrer un paiement", oilPurchaseNoSelection: "Sélectionnez un bon d’achat pour consulter ses paiements.", oilPurchasePaymentSaved: "Paiement enregistré et reçu créé.", printPurchase: "Imprimer le bon d’achat", printPayment: "Imprimer le reçu", ownershipEvidenceHistory: "Preuve / contrepartie", ownershipEvidenceDocument: "Document", ownershipEvidenceApp: "Déclaration dans l’application", ownershipEvidenceSale: "Vente", ownershipEvidenceGift: "Sans contrepartie",  consentDocument: "Document signé", consentInApp: "Déclaration dans l’application", consentDocumentReference: "Référence du document", consentCustomerName: "Nom du responsable déclarant", consentConfirm: "Le client a confirmé son accord devant l’employé", consentEvidenceRequired: "Une preuve de consentement est obligatoire pour changer le propriétaire", productKind: "Produit concerné", sourceBalance: "Stock source disponible", targetLocation: "Emplacement de destination", targetOwner: "Nouveau propriétaire", targetCustomer: "Client propriétaire", movementReason: "Motif du mouvement", postInternalMovement: "Valider le mouvement", internalMovementSaved: "Mouvement interne enregistré", internalMovementHistory: "Historique des transferts internes", noAvailableBalance: "Aucun stock disponible pour ce type de mouvement.", noRows: "Aucune donnée à afficher",
    refresh: "Actualiser", adminOnly: "Initialisation réservée à l'administrateur",
    olive: "Olives", oil: "Huile", mill: "Maâsra", customer: "Client",
    pending: "En attente", released: "Libéré", rejected: "Rejeté", open: "Ouvert", closed: "Fermé",
    awaiting: "En attente de revue", unknown: "—", noPermission: "Accès en lecture seule selon vos autorisations.",
    qualityRule: "Un lot d'huile reste bloqué tant qu'un réviseur indépendant n'a pas approuvé son analyse.", qualityCorrectionNote: "Une correction crée une nouvelle analyse et remet le lot en attente de validation. L’analyse approuvée reste conservée.",
    warning: "Le module commercial n'est pas encore initialisé dans la base de données.",
    varietiesTab: "Variétés d’olives", varietiesManaged: "Les variétés sont gérées dans Paramètres → Tarif. Cette liste est synchronisée automatiquement.", varietyCode: "Code variété", varietyNameFr: "Nom en français", varietyNameAr: "Nom en arabe", addVariety: "Ajouter une variété", varietySaved: "Variété ajoutée",     purchasesTab: "Achats d’olives", newPurchase: "Nouvel achat", editPurchase: "Modifier l’achat", updateDraft: "Enregistrer les modifications", cancelEdit: "Annuler la modification", purchaseDate: "Date d’achat", supplier: "Fournisseur", variety: "Variété", unitPrice: "Prix unitaire / kg (millimes)", addLine: "Ajouter une ligne", removeLine: "Retirer", createDraft: "Créer le brouillon", purchaseCreated: "Brouillon d’achat créé", approve: "Approuver et réceptionner", receivingLocation: "Emplacement de réception", totalAmount: "Montant total", totalQuantity: "Quantité totale (kg)", draft: "Brouillon", approved: "Approuvé", noSuppliers: "Créez d’abord un fournisseur.", noVarieties: "Créez d’abord les variétés commerciales.",     suppliers: "Fournisseurs", locationsTab: "Emplacements", supplierName: "Nom du fournisseur", supplierPhone: "Téléphone", taxId: "Identifiant fiscal", addSupplier: "Ajouter le fournisseur", supplierSaved: "Fournisseur ajouté", editSupplier: "Modifier le fournisseur", saveSupplierChanges: "Enregistrer les modifications", cancelSupplierEdit: "Annuler", supplierUpdated: "Fournisseur modifié", deleteSupplier: "Supprimer", confirmDeleteSupplier: "Confirmer la suppression de ce fournisseur ? Il sera retiré des nouveaux achats, mais ses anciennes opérations seront conservées.", supplierDeleted: "Fournisseur supprimé", locationCode: "Code", locationName: "Nom de l’emplacement", locationType: "Type", oliveStorage: "Stockage olives", staging: "Zone de préparation", addLocation: "Ajouter l’emplacement", locationSaved: "Emplacement ajouté", custodyTab: "Garde des clients", custodyReceiptTitle: "Réception d’olives appartenant au client", custodyReleaseTitle: "Restitution d’huile au propriétaire", custodyCustomer: "Client propriétaire", custodyDate: "Date", custodyVariety: "Variété", custodyQuantity: "Quantité (kg)", custodyLocation: "Emplacement de réception", custodyAck: "Référence de l’accusé client", custodySource: "Référence source (facultative)", custodyReason: "Motif de restitution", receiveCustody: "Enregistrer la réception en garde", releaseCustody: "Restituer l’huile au client", custodyReceipts: "Historique des réceptions en garde", custodyReleases: "Historique des restitutions", custodyOilLot: "Lot d’huile", custodySourceTank: "Cuve de sortie", noCustodyClients: "Aucun client enregistré. Ajoutez d’abord le client dans le carnet.", noCustomerOil: "Aucun lot d’huile de ce client n’est disponible dans une cuve normale après validation qualité.", custodyReceiptNote: "Cette réception enregistre des olives appartenant au client. Elle ne crée ni achat ni dette fournisseur.", custodyReleaseNote: "La restitution n’est pas une vente et ne génère aucune facture.", custodyStatementTitle: "État de garde du client", custodyMovement: "Mouvement", custodyProduct: "Produit", custodyDelta: "Variation", custodyBalance: "Solde après mouvement", custodyRecordedAt: "Date d’enregistrement", selectCustodyOwner: "Choisir le propriétaire pour consulter son état",notes: "Notes",
  },
  ar: {
    permissionsTab: "صلاحيات العمال", editRecordsPermission: "تعديل السجلات التجارية", deleteRecordsPermission: "حذف / إلغاء السجلات التجارية", chooseWorker: "اختيار العامل", labPermission: "تسجيل التحاليل المخبرية", reviewerPermission: "المراجعة المستقلة للجودة", auditPermission: "الاطلاع على سجل التدقيق", savePermissions: "حفظ الصلاحيات", permissionsSaved: "تم تحديث الصلاحيات", noWorkers: "لا توجد حسابات عمال نشطة.",
    labEntry: "تحليل الزيتون", oilAnalysis: "تحليل الزيت", acidity: "الحموضة", peroxide: "مؤشر البيروكسيد", k232: "K232", k270: "K270", oilContent: "نسبة الزيت (%)", oliveType: "نوع الزيتون", classification: "التصنيف", autoClassification: "آلي", extraVirgin: "بكر ممتاز", virgin: "بكر", lampante: "لامبانتي", oilType: "نوع الزيت", analysisNotes: "ملاحظات", viewCertificate: "شهادة التحليل", laboratoryTab: "المخبر", sampleReference: "مرجع العينة", sampleDate: "تاريخ أخذ العينة", testedDate: "تاريخ التحليل", laboratory: "المخبر", specification: "مرجع المواصفة", measurementCode: "المعيار", measurementValue: "النتيجة", measurementUnit: "الوحدة", addMeasurement: "إضافة معيار", submitAssessment: "إرسال النتائج", assessmentSaved: "تم إرسال النتائج للمراجعة المستقلة", assessmentList: "التحاليل المسجلة", reviewerPanel: "قرار الجودة المستقل", chooseAssessment: "التحليل المطلوب مراجعته", decision: "القرار", releaseOil: "قبول الدفعة", rejectOil: "رفض الدفعة", decisionReason: "تعليل القرار (10 أحرف على الأقل)", decisionSaved: "تم تسجيل قرار الجودة", noAssessment: "لا توجد تحاليل تنتظر المراجعة", submitCorrection: "إرسال التصحيح للمراجعة", correctedAnalysis: "تصحيح التحليل المعتمد", correctionSubmitted: "تم إرسال التصحيح للمراجعة", noLabPermission: "ليست لديك صلاحية تسجيل التحاليل.", noReviewPermission: "ليست لديك صلاحية اعتماد الجودة.", awaitingReview: "في انتظار المراجعة", reviewed: "تمت المراجعة", submitter: "المحلل", reviewer: "المراجع", qualityLot: "دفعة الزيت",
    productionTab: "الإنتاج", newProduction: "إنتاج جديد", productionDate: "تاريخ الإنتاج", inputLots: "دفعات الزيتون المستهلكة", chooseOliveBalance: "الدفعة · الموقع · المالك", inputQuantity: "الكمية المستهلكة (كغ)", outputQuantity: "كمية الزيت الفعلية الناتجة (لتر)", outputTank: "خزان الاستلام", extractionRate: "المردودية الفعلية", completeProduction: "تسجيل الإنتاج", productionSaved: "تم تسجيل الإنتاج وتحيين المخزون", productionHistory: "سجل الإنتاج", ownerMill: "المعصرة", ownerCustomer: "الحريف", addInput: "إضافة دفعة", totalInput: "مجموع الزيتون المستهلك (كغ)", noOliveStock: "لا يوجد مخزون زيتون متاح للإنتاج.", selectTank: "يرجى اختيار خزان.",
    actions: "الإجراءات",
    title: "Oro Verde — التسيير التجاري",
    subtitle: "المخزون والدفعات والإنتاج ومراقبة الجودة، بصورة مستقلة عن عمليات العصر.",
    overview: "نظرة عامة", facturesTab: "الفواتير", tanks: "الخزانات", lots: "الدفعات", movements: "الحركات", quality: "الجودة", audit: "التدقيق",
    season: "الموسم الحالي", tanksCount: "الخزانات المهيأة", locations: "المواقع النشطة",
    counters: "عدادات الوثائق", readiness: "حالة الوحدة", ready: "جاهزة بعد التهيئة",
    notReady: "تتطلب التهيئة", bootstrap: "تهيئة الوحدة التجارية", bootstrapping: "جار التهيئة…",
    bootstrapHint: "تنشئ هذه العملية الخزانات التسعة وعدادات الموسم، بما فيها وثائق تجارب ما قبل الإنتاج ESS. لا تضيف أي مخزون ولا تغيّر بيانات العصر.",
    bootstrapSuccess: "تمت تهيئة الوحدة التجارية", bootstrapError: "تعذرت تهيئة الوحدة التجارية",
    tank: "الخزان", capacity: "السعة القصوى (لتر)", flexible: "مرنة — دون سعة محددة", active: "نشط", saveCapacity: "حفظ", clearCapacity: "اتركه فارغاً للسعة المرنة", capacitySaved: "تم تحديث سعة الخزان", capacityError: "تعذر تعديل سعة الخزان",
    product: "المنتج", document: "الوثيقة", purchaseCode: "كود الشراء", purchaseReference: "مرجع الشراء", owner: "المالك الحالي", quantity: "الكمية", currentStock: "الرصيد الحالي",
    status: "الحالة", qualityStatus: "حالة الجودة", created: "تاريخ الإنشاء", location: "الموقع",
    source: "المصدر", destination: "الوجهة", movement: "الحركة", internalMovementsTab: "التحويلات", internalMovementTitle: "تسجيل تحويل داخلي", movementType: "نوع الحركة", transferType: "تحويل بين المواقع", ownershipTransferType: "شراء / تحويل الملكية: من الحريف إلى المعصرة", ownershipConsentMethod: "إثبات موافقة الحريف", ownershipConsideration: "طبيعة تحويل الملكية", ownershipSale: "بيع للمعصرة بمقابل", ownershipGift: "تنازل دون مقابل", ownershipAgreedAmount: "سعر الوحدة (د.ت / لتر أو كغ)", ownershipInitialPayment: "المبلغ المدفوع فوراً (د.ت، اختياري)", ownershipPaymentMethod: "طريقة الدفع الأولي", ownershipPaymentDate: "تاريخ الدفع", ownershipPaymentReference: "مرجع الدفع", ownershipPaymentCreditNote: "اترك المبلغ صفراً لتسجيل الشراء بالدين. يمكنك تسجيل دفع جزئي أو كامل.", ownershipSaleAccountingNote: "سيصدر وصل شراء، ويسجل المبلغ غير المدفوع ديناً على المعصرة للحريف.", oilPurchasesTitle: "مشتريات الزيت والزيتون من الحرفاء — الديون المستحقة", oilPurchaseNumber: "وصل الشراء", oilPurchaseCustomer: "الحريف", oilPurchaseTraceability: "كود التتبع", oilPurchaseOilType: "المنتج / الجودة", oilPurchaseUnitPrice: "سعر الوحدة", oilPurchaseAgreed: "المبلغ المتفق عليه", oilPurchasePaid: "المدفوع", oilPurchaseOutstanding: "المتبقي", oilPurchaseStatus: "حالة الدفع", oilPurchaseStatusPaid: "مدفوع", oilPurchaseStatusPartial: "مدفوع جزئياً", oilPurchaseStatusUnpaid: "غير مدفوع", oilPurchasePayments: "سجل الدفعات", oilPurchaseRecordPayment: "تسجيل دفعة", oilPurchaseNoSelection: "اختر وصل شراء لعرض الدفعات.", oilPurchasePaymentSaved: "تم تسجيل الدفعة وإصدار وصلها.", printPurchase: "طباعة وصل الشراء", printPayment: "طباعة وصل الدفع", ownershipEvidenceHistory: "إثبات الموافقة / المقابل", ownershipEvidenceDocument: "وثيقة", ownershipEvidenceApp: "إقرار داخل التطبيق", ownershipEvidenceSale: "بيع", ownershipEvidenceGift: "دون مقابل",  consentDocument: "وثيقة موقّعة", consentInApp: "إقرار داخل التطبيق", consentDocumentReference: "مرجع الوثيقة", consentCustomerName: "اسم المسؤول المصرّح", consentConfirm: "أكد الحريف موافقته أمام العامل", consentEvidenceRequired: "إثبات موافقة الحريف إلزامي لتغيير الملكية", productKind: "نوع المنتج", sourceBalance: "المخزون المصدر المتاح", targetLocation: "موقع الوجهة", targetOwner: "المالك الجديد", targetCustomer: "الحريف المالك", movementReason: "سبب الحركة", postInternalMovement: "تأكيد الحركة", internalMovementSaved: "تم تسجيل التحويل الداخلي", internalMovementHistory: "سجل التحويلات الداخلية", noAvailableBalance: "لا يوجد مخزون متاح لهذا النوع من الحركات.", noRows: "لا توجد بيانات للعرض",
    refresh: "تحديث", adminOnly: "التهيئة متاحة للمدير فقط",
    olive: "زيتون", oil: "زيت", mill: "المعصرة", customer: "الحريف",
    pending: "في الانتظار", released: "مقبول", rejected: "مرفوض", open: "مفتوح", closed: "مغلق",
    awaiting: "في انتظار المراجعة", unknown: "—", noPermission: "صلاحية العرض فقط حسب أذونات حسابك.",
    qualityRule: "تبقى دفعة الزيت غير متاحة للبيع حتى يعتمد محلل مستقل نتائج التحليل.", qualityCorrectionNote: "ينشئ التصحيح تحليلاً جديدًا ويعيد الدفعة إلى انتظار الاعتماد، مع الاحتفاظ بالتحليل المعتمد السابق.",
    warning: "لم تتم تهيئة الوحدة التجارية في قاعدة البيانات بعد.",
    varietiesTab: "أصناف الزيتون", varietiesManaged: "تتم إدارة الأصناف من الإعدادات ← التعريفة، وتُزامَن هذه القائمة تلقائياً.", varietyCode: "رمز الصنف", varietyNameFr: "الاسم بالفرنسية", varietyNameAr: "الاسم بالعربية", addVariety: "إضافة صنف", varietySaved: "تمت إضافة الصنف",     purchasesTab: "شراء الزيتون والزيت", newPurchase: "شراء جديد", editPurchase: "تعديل الشراء", updateDraft: "حفظ التعديلات", cancelEdit: "إلغاء التعديل", purchaseDate: "تاريخ الشراء", supplier: "المزوّد", variety: "الصنف", unitPrice: "السعر للوحدة / كغ (د.ت)", addLine: "إضافة سطر", removeLine: "حذف السطر", createDraft: "إنشاء مسودة", purchaseCreated: "تم إنشاء مسودة الشراء", approve: "اعتماد واستلام", receivingLocation: "موقع الاستلام", totalAmount: "المبلغ الجملي", totalQuantity: "الكمية الجملية (كغ)", draft: "مسودة", approved: "معتمد", noSuppliers: "أنشئ مزوّداً أولاً.", noVarieties: "أنشئ أصناف الزيتون التجارية أولاً.",     suppliers: "المزوّدون", locationsTab: "مواقع التخزين", supplierName: "اسم المزوّد", supplierPhone: "الهاتف", taxId: "المعرّف الجبائي", addSupplier: "إضافة المزوّد", supplierSaved: "تمت إضافة المزوّد", editSupplier: "تعديل بيانات المزوّد", saveSupplierChanges: "حفظ التعديلات", cancelSupplierEdit: "إلغاء", supplierUpdated: "تم تعديل بيانات المزوّد", deleteSupplier: "حذف", confirmDeleteSupplier: "هل تؤكد حذف هذا المزوّد؟ سيُمنع من عمليات الشراء الجديدة مع الحفاظ على عملياته السابقة.", supplierDeleted: "تم حذف المزوّد", locationCode: "الرمز", locationName: "اسم الموقع", locationType: "النوع", oliveStorage: "مخزن الزيتون", staging: "منطقة التحضير", addLocation: "إضافة الموقع", locationSaved: "تمت إضافة الموقع", custodyTab: "أمانة الحرفاء", custodyReceiptTitle: "استلام زيتون مملوك للحريف", custodyReleaseTitle: "إرجاع الزيت إلى مالكه", custodyCustomer: "الحريف المالك", custodyDate: "التاريخ", custodyVariety: "الصنف", custodyQuantity: "الكمية (كغ)", custodyLocation: "مكان الاستلام", custodyAck: "مرجع وصل إقرار الحريف", custodySource: "مرجع المصدر (اختياري)", custodyReason: "سبب التسليم", receiveCustody: "تسجيل استلام الأمانة", releaseCustody: "تسليم الزيت إلى الحريف", custodyReceipts: "سجل استلام الأمانة", custodyReleases: "سجل تسليم الزيت", custodyOilLot: "دفعة الزيت", custodySourceTank: "الخزان المصدر", noCustodyClients: "لا يوجد حرفاء مسجلون. أضف الحريف أولاً إلى دفتر الحرفاء.", noCustomerOil: "لا توجد دفعة زيت مملوكة لهذا الحريف ومتاحة في خزان عادي بعد المصادقة على الجودة.", custodyReceiptNote: "هذا الإجراء يسجل زيتوناً مملوكاً للحريف ولا ينشئ عملية شراء أو ديناً للمزوّد.", custodyReleaseNote: "تسليم الزيت ليس عملية بيع ولا ينشئ فاتورة.", custodyStatementTitle: "كشف أمانة الحريف", custodyMovement: "الحركة", custodyProduct: "المنتج", custodyDelta: "التغيير", custodyBalance: "الرصيد بعد الحركة", custodyRecordedAt: "تاريخ التسجيل", selectCustodyOwner: "اختر المالك لعرض كشف الأمانة",notes: "ملاحظات",
  },
} as const;

function value(v: unknown, fallback = "—") {
  if (v === null || v === undefined || v === "") return fallback;
  return String(v);
}
function purchaseCodeDisplay(code: unknown, fallback = "—") {
  const text = value(code, fallback);
  return text.split(/(\\s*,\\s*)/).map((part, index) => {
    const normalized = part.trim();
    return normalized && normalized !== "—"
      ? <CodeBadge key={index} code={normalized} />
      : part;
  });
}
function lotCode(lot: AnyRecord | null | undefined, fallback = "—") {
  return purchaseCodeDisplay(lot?.batch_code, fallback);
}
function number(v: unknown) {
  const n = Number(v);
  return Number.isFinite(n) ? n.toLocaleString("fr-FR", { minimumFractionDigits: 0, maximumFractionDigits: 3 }) : "—";
}
function money(v: unknown) {
  return fmtMoney(v == null ? null : String(v));
}
function date(v: unknown) {
  if (!v) return "—";
  const parsed = new Date(String(v));
  return Number.isNaN(parsed.getTime()) ? String(v) : parsed.toLocaleDateString();
}
function ownerLabel(owner: AnyRecord | undefined, l: { mill: string; customer: string; unknown: string }) {
  if (!owner) return l.unknown;
  return owner.kind === "MILL" ? l.mill : owner.kind === "CUSTOMER" ? `${l.customer}: ${value(owner.customer_id)}` : value(owner.kind);
}
function ownerIdentity(owner: AnyRecord | undefined) {
  if (!owner) return "";
  return owner.kind === "CUSTOMER" ? "CUSTOMER:" + String(owner.customer_id ?? "") : String(owner.kind ?? "");
}
async function apiGetAllPages<T>(path: string, pageSize: number): Promise<T[]> {
  const rows: T[] = [];
  for (let skip = 0, page = 0; page <= 100; skip += pageSize, page += 1) {
    const separator = path.includes("?") ? "&" : "?";
    const chunk = await apiGet<T[]>(`${path}${separator}limit=${pageSize}&skip=${skip}`);
    rows.push(...chunk);
    if (chunk.length < pageSize) return rows;
  }
  throw new Error("Commercial list exceeded the safe pagination limit; narrow the list before continuing.");
}

function EmptyRow({ colSpan, text }: { colSpan: number; text: string }) {
  return <TableRow><TableCell colSpan={colSpan} className="py-10 text-center text-muted-foreground">{text}</TableCell></TableRow>;
}

export default function Commercial({ embeddedStockView }: { embeddedStockView?: "chargement" | "lots" | "movements" } = {}) {
  const { lang } = useI18n();
  const l = labels[lang === "ar" ? "ar" : "fr"];
  const salesText = lang === "ar" ? {
    buyers: "الحرفاء التجاريون", account: "الحساب التجاري", accountInvoices: "عدد الفواتير", grossTotal: "إجمالي الفواتير", creditNotesTotal: "الإشعارات الدائنة", netReceivable: "الصافي المستحق", buyerCreditBalance: "رصيد الحريف الدائن", buyerName: "اسم الحريف", buyerContact: "اسم المسؤول",
    buyerPhone: "الهاتف", buyerTax: "المعرّف الجبائي", buyerAddress: "العنوان",
    addBuyer: "إضافة حريف", buyerSaved: "تم تسجيل الحريف", buyerEmail: "البريد الإلكتروني",
    editBuyer: "تعديل الحريف", saveBuyer: "حفظ التعديلات", cancelEdit: "إلغاء",
    activeBuyer: "نشط", inactiveBuyer: "معطّل", deactivateBuyer: "تعطيل", reactivateBuyer: "إعادة التفعيل", deleteBuyer: "حذف الحريف", confirmDeleteBuyer: "سيُحذف الحريف من قائمة البيع مع الاحتفاظ بفواتيره وعملياته السابقة. هل تؤكد؟", buyerDeleted: "تم حذف الحريف من قائمة البيع", buyerReactivated: "تمت إعادة تفعيل الحريف",
    sales: "البيع بالجملة",
    saleDate: "تاريخ البيع", selectBuyer: "اختر الحريف", selectOilLot: "دفعة الزيت",
    selectTank: "الخزان", noSaleTank: "لا يوجد زيت متاح للبيع في الخزانات العادية النشطة.", saleQty: "الكمية المباعة (لتر)", salePrice: "السعر/لتر (مليم)",
    createSale: "إنشاء مسودة بيع", saleSaved: "تم إنشاء مسودة البيع",
    approveSale: "اعتماد البيع وإخراج الكمية", saleApproved: "تم اعتماد البيع وإصدار الفاتورة",
    saleHistory: "سجل عمليات البيع", saleTraceability: "كود الشراء الأصلي / توزيع FIFO", saleTraceabilityEmpty: "لا يوجد توزيع مسجل", saleDetails: "تفاصيل مصدر الزيت", purchaseRef: "رقم الشراء", supplier: "المزوّد", oliveType: "نوع الزيتون", oliveQuantity: "كمية الزيتون", productionDate: "تاريخ العصر", producedOil: "كمية الزيت الناتج", dispatchedOil: "الكمية المباعة من الدفعة", quality: "الجودة", showDetails: "عرض التفاصيل", hideDetails: "إخفاء التفاصيل", invoice: "الفاتورة", invoiceNo: "رقم الفاتورة",
    paymentStatus: "حالة التسوية", unpaid: "غير مسددة", partial: "تسوية جزئية", paid: "مسددة", appliedCredit: "رصيد مطبق", settledAmount: "إجمالي المسدد", applyCredit: "تطبيق رصيد الحريف", creditAvailable: "الرصيد الدائن المتاح", creditAmount: "المبلغ المراد تطبيقه (د.ت)", creditReason: "سبب التطبيق", creditApplied: "تم تطبيق الرصيد الدائن", creditApplicationHistory: "سجل تطبيق الأرصدة الدائنة", creditApplicationNumber: "رقم تطبيق الرصيد", creditApplyConfirm: "هل تؤكد خصم هذا الرصيد الدائن من حساب الحريف وتسوية الفاتورة بهذا المبلغ؟ لن يُسجّل ذلك كخلاص نقدي.", reversePayment: "عكس الخلاص", reverseAmount: "المبلغ المراد عكسه (د.ت)", reverseReason: "سبب عكس الخلاص", reverseConfirm: "هل تؤكد عكس هذا الخلاص؟ سيتم تسجيل وثيقة REV مستقلة ولن يتم حذف وثيقة PAY الأصلية.", reversalHistory: "سجل عمليات عكس الخلاص", reversalNumber: "رقم وثيقة العكس", remainingReversible: "المبلغ القابل للعكس", selectPayment: "اختر عملية الخلاص أولاً", reversalSaved: "تم تسجيل عكس الخلاص", reversalDate: "تاريخ العكس", reversalEvidence: "مرجع إثبات العكس",
    taxNotice: "المعالجة الجبائية غير مضبوطة بعد؛ هذه فاتورة تجارية داخلية وليست فاتورة جبائية جاهزة.",
    chooseInvoice: "اختر الفاتورة", paymentAmount: "مبلغ الخلاص (د.ت)",
    paymentMethod: "طريقة الخلاص", paymentDate: "تاريخ الخلاص", recordPayment: "تسجيل الخلاص",
    paymentSaved: "تم تسجيل الخلاص", cash: "نقداً", bank: "تحويل بنكي", cheque: "صك",
    outstanding: "الباقي", total: "المجموع", paidAmount: "المبلغ المدفوع",
    saleCancelled: "تم إلغاء مسودة البيع", returnIntake: "تسجيل مرتجع زيت", returnWarning: "سيبقى الزيت المرتجع في الحجر وغير قابل للبيع إلى حين إعادة التحليل والاعتماد.", returnConfirm: "تأكيد استلام الكمية في خزان الحجر؟ سيُسجّل ذلك كمرتجع فعلي.", returnSale: "عملية البيع الأصلية", returnQty: "الكمية المرتجعة (لتر)", quarantineTank: "خزان الحجر", returnReason: "سبب الإرجاع", returnSaved: "تم استلام المرتجع في خزان الحجر", returnHistory: "سجل المرتجعات", acceptReturn: "قبول المرتجع وإصدار إشعار دائن", returnAccepted: "تم قبول المرتجع وإصدار الإشعار الدائن", returnAcceptancePrompt: "اذكر سبب القبول التجاري (5 أحرف على الأقل):", returnRejection: "وثيقة رفض المرتجع", rejectReturn: "رفض المرتجع وإعادته للحريف", returnRejected: "تم رفض المرتجع وإرجاع الزيت للحريف", returnRejectionReason: "سبب الرفض (5 أحرف على الأقل):", buyerReceiptReference: "مرجع استلام الحريف", rejectReturnConfirm: "هل تؤكد رفض المرتجع وإخراج كامل الكمية من خزان الحجر؟ لن يصدر إشعار دائن أو استرجاع نقدي.", creditNote: "الإشعار الدائن", netTotal: "الصافي بعد الإشعارات", credited: "مغطاة بإشعار دائن", creditedAmount: "المبلغ الدائن", noQuarantineTank: "يجب تعيين خزان فارغ للحجر أولاً من تبويب الخزانات.", remainingReturnable: "الكمية المتبقية للإرجاع", ackRef: "مرجع إقرار الحريف", cancelSalePrompt: "اذكر سبب إلغاء مسودة البيع (5 أحرف على الأقل):", cancelSale: "إلغاء المسودة",
    noEligibleOil: "لا يوجد مخزون زيت مملوك للمعصرة في خزان نشط عادي.", saleDraftHint: "اختر الخزان فقط؛ سيخصم النظام الكمية تلقائيًا من أقدم الدفعات المتاحة أولًا.",
  } : {
    buyers: "Acheteurs", account: "Compte commercial", accountInvoices: "Nombre de factures", grossTotal: "Total brut facturé", creditNotesTotal: "Avoirs", netReceivable: "Net à recevoir", buyerCreditBalance: "Crédit de l’acheteur", buyerName: "Nom de l’acheteur", buyerContact: "Contact",
    buyerPhone: "Téléphone", buyerTax: "Identifiant fiscal", buyerAddress: "Adresse",
    addBuyer: "Ajouter l’acheteur", buyerSaved: "Acheteur enregistré", buyerEmail: "E-mail",
    editBuyer: "Modifier l’acheteur", saveBuyer: "Enregistrer les modifications", cancelEdit: "Annuler",
    activeBuyer: "Actif", inactiveBuyer: "Désactivé", deactivateBuyer: "Désactiver", reactivateBuyer: "Réactiver", deleteBuyer: "Supprimer l’acheteur", confirmDeleteBuyer: "Cet acheteur sera retiré des nouvelles ventes. Ses factures et opérations passées resteront conservées. Confirmer ?", buyerDeleted: "Acheteur retiré des nouvelles ventes", buyerReactivated: "Acheteur réactivé",
    sales: "Vente",
    saleDate: "Date de vente", selectBuyer: "Choisir l’acheteur", selectOilLot: "Lot d’huile",
    selectTank: "Cuve", noSaleTank: "Aucune huile disponible à la vente dans les cuves normales actives.", saleQty: "Quantité vendue (L)", salePrice: "Prix/L (millimes)",
    createSale: "Créer le brouillon", saleSaved: "Brouillon de vente créé",
    approveSale: "Valider et expédier", saleApproved: "Vente validée et facture créée",
    saleHistory: "Historique des ventes", saleTraceability: "Traçabilité / répartition FIFO", saleTraceabilityEmpty: "Aucune répartition enregistrée", saleDetails: "Détails de l’origine de l’huile", purchaseRef: "N° achat", supplier: "Fournisseur", oliveType: "Type d’olive", oliveQuantity: "Quantité d’olives", productionDate: "Date de trituration", producedOil: "Huile produite", dispatchedOil: "Quantité vendue de ce lot", quality: "Qualité", showDetails: "Voir les détails", hideDetails: "Masquer les détails", invoice: "Facture", invoiceNo: "N° facture",
    paymentStatus: "Statut du règlement", unpaid: "Non réglée", partial: "Partiellement réglée", paid: "Réglée", appliedCredit: "Crédit appliqué", settledAmount: "Total réglé", applyCredit: "Appliquer le crédit acheteur", creditAvailable: "Crédit disponible", creditAmount: "Montant à appliquer (TND)", creditReason: "Motif de l’application", creditApplied: "Crédit acheteur appliqué", creditApplicationHistory: "Historique des applications de crédit", creditApplicationNumber: "N° application de crédit", creditApplyConfirm: "Confirmer l’application de ce crédit au solde de la facture ? Cette opération réduit le crédit disponible et n’est pas un paiement en espèces.", reversePayment: "Contrepasser le paiement", reverseAmount: "Montant à contrepasser (TND)", reverseReason: "Motif de contrepassation", reverseConfirm: "Confirmer la contrepassation ? Un document REV sera créé et le document PAY original restera intact.", reversalHistory: "Historique des contrepassations", reversalNumber: "N° de contrepassation", remainingReversible: "Montant encore réversible", selectPayment: "Sélectionnez d’abord un paiement", reversalSaved: "Contrepassation enregistrée", reversalDate: "Date de contrepassation", reversalEvidence: "Référence justificative",
    taxNotice: "Traitement fiscal non configuré : document commercial interne, pas encore une facture fiscale prête à émettre.",
    chooseInvoice: "Choisir la facture", paymentAmount: "Montant reçu (TND)",
    paymentMethod: "Mode de paiement", paymentDate: "Date du paiement", recordPayment: "Enregistrer le paiement",
    paymentSaved: "Paiement enregistré", cash: "Espèces", bank: "Virement", cheque: "Chèque",
    outstanding: "Solde dû", total: "Total", paidAmount: "Payé",
    saleCancelled: "Brouillon de vente annulé", returnIntake: "Réception d’un retour d’huile", returnWarning: "L’huile retournée reste en quarantaine et ne peut être vendue avant une nouvelle analyse et validation.", returnConfirm: "Confirmer la réception physique du retour dans la cuve de quarantaine ?", returnSale: "Vente d’origine", returnQty: "Quantité retournée (L)", quarantineTank: "Cuve de quarantaine", returnReason: "Motif du retour", returnSaved: "Retour reçu en quarantaine", returnHistory: "Historique des retours", acceptReturn: "Accepter le retour et émettre l’avoir", returnAccepted: "Retour accepté et avoir émis", returnAcceptancePrompt: "Motif de l’acceptation commerciale (5 caractères minimum) :", returnRejection: "Document de rejet", rejectReturn: "Refuser le retour et le réexpédier à l’acheteur", returnRejected: "Retour refusé et huile réexpédiée à l’acheteur", returnRejectionReason: "Motif du rejet (5 caractères minimum) :", buyerReceiptReference: "Référence de réception par l’acheteur", rejectReturnConfirm: "Confirmer le rejet et la sortie de toute la quantité de la cuve de quarantaine ? Aucun avoir ni remboursement ne sera émis.", creditNote: "Avoir", netTotal: "Net après avoirs", credited: "Soldée par avoir", creditedAmount: "Montant crédité", noQuarantineTank: "Désignez d’abord une cuve vide comme quarantaine dans l’onglet Cuves.", remainingReturnable: "Quantité encore retournable", ackRef: "Référence d’accusé de l’acheteur", cancelSalePrompt: "Motif de l’annulation (5 caractères minimum) :", cancelSale: "Annuler le brouillon",
    noEligibleOil: "Aucun stock d’huile de la maâsra dans une cuve normale active.", saleDraftHint: "Choisissez uniquement la cuve ; le système déduira automatiquement la quantité des lots disponibles, du plus ancien au plus récent.",
  };
  const me = useMe();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const qrBatchCode = searchParams.get("batch") || "";
  const requestedTab = searchParams.get("tab") as (TabKey | "quality") | null;
  const validTabs: TabKey[] = ["factures", "procurement", "suppliers", "purchases", "supplier-oil-purchases", "customer-purchases", "production", "stock", "movements", "transfers", "buyers", "sales", "accounting", "chargement"];
  const initialTab: TabKey = requestedTab && validTabs.includes(requestedTab as TabKey) ? (requestedTab === "suppliers" || requestedTab === "purchases" || requestedTab === "supplier-oil-purchases" || requestedTab === "customer-purchases" ? "procurement" : requestedTab === "buyers" || requestedTab === "factures" ? "sales" : requestedTab === "movements" || requestedTab === "chargement" ? "stock" : requestedTab as TabKey) : "procurement";
  const isAdmin = me.data?.role === "admin";
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<TabKey>(embeddedStockView ? "stock" : initialTab);
  const [stockView, setStockView] = useState<"lots" | "movements" | "chargement">(embeddedStockView ?? (requestedTab === "movements" ? "movements" : requestedTab === "chargement" ? "chargement" : "lots"));
  const [procurementView, setProcurementView] = useState<"suppliers" | "purchases" | "supplier-oil-purchases" | "customer-purchases">(requestedTab === "customer-purchases" ? "customer-purchases" : requestedTab === "supplier-oil-purchases" ? "supplier-oil-purchases" : requestedTab === "purchases" ? "purchases" : "suppliers");
  const [salesView, setSalesView] = useState<"buyers" | "sales" | "invoices">(requestedTab === "sales" ? "sales" : requestedTab === "factures" ? "invoices" : "buyers");
  const selectTab = (nextTab: TabKey) => {
    const targetTab = nextTab === "lots" || nextTab === "movements" || nextTab === "chargement" ? "stock" : nextTab === "suppliers" || nextTab === "purchases" || nextTab === "supplier-oil-purchases" || nextTab === "customer-purchases" ? "procurement" : nextTab === "buyers" || nextTab === "factures" ? "sales" : nextTab;
    if (nextTab === "lots" || nextTab === "movements" || nextTab === "chargement") setStockView(nextTab);
    if (nextTab === "suppliers" || nextTab === "purchases" || nextTab === "supplier-oil-purchases" || nextTab === "customer-purchases") setProcurementView(nextTab);
    if (nextTab === "buyers" || nextTab === "sales") setSalesView(nextTab);
    if (nextTab === "factures") setSalesView("invoices");
    setTab(targetTab);
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      next.set("tab", ["suppliers", "purchases", "supplier-oil-purchases", "customer-purchases", "buyers", "factures"].includes(nextTab) ? nextTab : targetTab);
      return next;
    }, { replace: true });
  };
  // The former GS home (overview) is retired. Old links are redirected to Achats.
  useEffect(() => {
    if (embeddedStockView || requestedTab !== "overview") return;
    setTab("procurement");
    setProcurementView("suppliers");
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      next.set("tab", "procurement");
      next.delete("tank");
      return next;
    }, { replace: true });
  }, [requestedTab, embeddedStockView, setSearchParams]);

  // Keep the visible GS page synchronized when the header menu changes only the URL query.
  useEffect(() => {
    if (embeddedStockView) return;
    if (!requestedTab || !validTabs.includes(requestedTab as TabKey)) return;
    const nextTab = requestedTab as TabKey;
    const targetTab: TabKey = ["suppliers", "purchases", "supplier-oil-purchases", "customer-purchases"].includes(nextTab)
      ? "procurement"
      : nextTab === "buyers" || nextTab === "factures"
        ? "sales"
        : nextTab === "movements"
          ? "stock"
          : nextTab;
    if (["suppliers", "purchases", "supplier-oil-purchases", "customer-purchases"].includes(nextTab)) {
      setProcurementView(nextTab as "suppliers" | "purchases" | "supplier-oil-purchases" | "customer-purchases");
    }
    if (nextTab === "movements" || nextTab === "chargement") setStockView(nextTab);
    if (nextTab === "buyers" || nextTab === "sales") setSalesView(nextTab);
    if (nextTab === "factures") setSalesView("invoices");
    setTab(targetTab);
  }, [requestedTab, embeddedStockView]);
  const [showTankLevels, setShowTankLevels] = useState(false);
  const [selectedOverviewTankId, setSelectedOverviewTankId] = useState(() => searchParams.get("tank") || "");
  const [supplierName, setSupplierName] = useState("");
  const [supplierPhone, setSupplierPhone] = useState("");
  const [supplierTaxId, setSupplierTaxId] = useState("");
  const [supplierNotes, setSupplierNotes] = useState("");
  const [editingSupplier, setEditingSupplier] = useState<AnyRecord | null>(null);
  const [selectedSupplierId, setSelectedSupplierId] = useState("");
  const [supplierSearch, setSupplierSearch] = useState("");
  const [showSupplierForm, setShowSupplierForm] = useState(false);
  const [supplierPaymentPurchase, setSupplierPaymentPurchase] = useState<AnyRecord | null>(null);
  const [supplierPaymentAmount, setSupplierPaymentAmount] = useState("");
  const [supplierPaymentDate, setSupplierPaymentDate] = useState(new Date().toISOString().slice(0, 10));
  const [supplierPaymentMethod, setSupplierPaymentMethod] = useState<"CASH" | "BANK_TRANSFER" | "CHEQUE">("CASH");
  const [supplierPaymentTreasuryAccountId, setSupplierPaymentTreasuryAccountId] = useState("");
  const [supplierPaymentReference, setSupplierPaymentReference] = useState("");
  const [supplierPaymentNotes, setSupplierPaymentNotes] = useState("");
  const [selectedBuyerId, setSelectedBuyerId] = useState("");
  const [buyerInvoiceToOpen, setBuyerInvoiceToOpen] = useState("");
  const [buyerSearch, setBuyerSearch] = useState("");
  const [showBuyerForm, setShowBuyerForm] = useState(false);
  const [purchaseSupplierId, setPurchaseSupplierId] = useState("");
  const [editingPurchase, setEditingPurchase] = useState<AnyRecord | null>(null);
  const [selectedPurchaseReceipt, setSelectedPurchaseReceipt] = useState<AnyRecord | null>(null);
  const [printSupplierOliveQrLabel, setPrintSupplierOliveQrLabel] = useState(false);

  const [chargementSearch, setChargementSearch] = useState("");
  const [chargementFilter, setChargementFilter] = useState("ALL");
  const [purchaseDate, setPurchaseDate] = useState(new Date().toISOString().slice(0, 10));
  const [purchaseNotes, setPurchaseNotes] = useState("");
  const [supplierOilPurchaseSupplierId, setSupplierOilPurchaseSupplierId] = useState("");
  const [supplierOilPurchaseDate, setSupplierOilPurchaseDate] = useState(new Date().toISOString().slice(0, 10));
  const [supplierOilType, setSupplierOilType] = useState("");
  const [supplierOilQuantityL, setSupplierOilQuantityL] = useState("");
  const [supplierOilUnitPrice, setSupplierOilUnitPrice] = useState("");
  const [supplierOilNotes, setSupplierOilNotes] = useState("");
  const [supplierOilPurchaseKey, setSupplierOilPurchaseKey] = useState(() => crypto.randomUUID());
  const [supplierOilReceiptPurchase, setSupplierOilReceiptPurchase] = useState<AnyRecord | null>(null);
  const [supplierOilReceiptTankId, setSupplierOilReceiptTankId] = useState("");
  const [supplierOilReceiptQuantityL, setSupplierOilReceiptQuantityL] = useState("");
  const [supplierOilReceiptKey, setSupplierOilReceiptKey] = useState(() => crypto.randomUUID());
  const [purchaseLines, setPurchaseLines] = useState([{ variety_id: "", quantity_kg: "", unit_price_dt: "" }]);
  const [receivingLocationId, setReceivingLocationId] = useState("");
  const [productionDate, setProductionDate] = useState(new Date().toISOString().slice(0, 10));
  const [productionInputs, setProductionInputs] = useState([{ balance_key: "", quantity_kg: "" }]);
  const [productionOutputKg, setProductionOutputKg] = useState("");
  const [productionTankId, setProductionTankId] = useState("");
  const [productionNotes, setProductionNotes] = useState("");
  const [adjustingReadyBalance, setAdjustingReadyBalance] = useState<AnyRecord | null>(null);
  const [readyBalanceTarget, setReadyBalanceTarget] = useState("");
  const [readyBalanceReason, setReadyBalanceReason] = useState("");
  const [trialBalanceKey, setTrialBalanceKey] = useState("");
  const [trialInputKg, setTrialInputKg] = useState("");
  const [trialOilKg, setTrialOilKg] = useState("");
  const [trialDate, setTrialDate] = useState(new Date().toISOString().slice(0, 10));
  const [trialNotes, setTrialNotes] = useState("");
  const [cancelTrialId, setCancelTrialId] = useState("");
  const [qualityLotId, setQualityLotId] = useState("");
  const [editingQualityAssessmentId, setEditingQualityAssessmentId] = useState("");
  const [showNewQualityAssessment, setShowNewQualityAssessment] = useState(false);
  const [correctingQualityAssessmentId, setCorrectingQualityAssessmentId] = useState("");
  const [sampleReference, setSampleReference] = useState("");
  const [sampleDate, setSampleDate] = useState(new Date().toISOString().slice(0, 10));
  const [testedDate, setTestedDate] = useState(new Date().toISOString().slice(0, 10));
  const [laboratoryName, setLaboratoryName] = useState("");
  const [specificationReference, setSpecificationReference] = useState("");
  const [measurements, setMeasurements] = useState([{ code: "", value: "", unit: "" }]);
  const [oilAcidity, setOilAcidity] = useState("");
  const [qualityClassification, setQualityClassification] = useState<"" | "extra_vierge" | "vierge" | "lampante">("");
  const [oilPeroxide, setOilPeroxide] = useState("");
  const [oilK232, setOilK232] = useState("");
  const [oilK270, setOilK270] = useState("");
  const [oilContent, setOilContent] = useState("");
  const [oilType, setOilType] = useState("");
  const [analysisNotes, setAnalysisNotes] = useState("");
  const [reviewAssessmentId, setReviewAssessmentId] = useState("");
  const [qualityQrScanOpen, setQualityQrScanOpen] = useState(false);
  const [reviewDecision, setReviewDecision] = useState<"RELEASED" | "REJECTED">("RELEASED");
  const [reviewReason, setReviewReason] = useState("");
  const [buyerName, setBuyerName] = useState("");
  const [buyerEmail, setBuyerEmail] = useState("");
  const [editingBuyerId, setEditingBuyerId] = useState("");
  const [selectedBuyerAccountId, setSelectedBuyerAccountId] = useState("");
  const [buyerContact, setBuyerContact] = useState("");
  const [buyerPhone, setBuyerPhone] = useState("");
  const [buyerTaxId, setBuyerTaxId] = useState("");
  const [buyerAddress, setBuyerAddress] = useState("");
  const [saleDate, setSaleDate] = useState(new Date().toISOString().slice(0, 10));
  const [saleBuyerId, setSaleBuyerId] = useState("");
  const [saleTankId, setSaleTankId] = useState("");
  const [saleQuantity, setSaleQuantity] = useState("");
  const [saleUnitPrice, setSaleUnitPrice] = useState("");
  const saleQuantityNumber = Number(saleQuantity);
  const salePriceMillimes = parseMillimesInteger(saleUnitPrice);
  const saleTotalTnd = saleQuantityNumber > 0 && Number.isFinite(saleQuantityNumber)
    && Number.isSafeInteger(salePriceMillimes) && salePriceMillimes > 0
    ? Math.round(saleQuantityNumber * salePriceMillimes) / 1000
    : null;
  const saleTotalDisplay = saleTotalTnd === null
    ? null
    : new Intl.NumberFormat(lang === "ar" ? "ar-TN" : "fr-TN", {
        minimumFractionDigits: 3, maximumFractionDigits: 3,
      }).format(saleTotalTnd);
  const [saleNotes, setSaleNotes] = useState("");
  const [saleIdempotencyKey, setSaleIdempotencyKey] = useState(() => crypto.randomUUID());
  const [returnSaleId, setReturnSaleId] = useState("");
  const [returnQuantity, setReturnQuantity] = useState("");
  const [returnTankId, setReturnTankId] = useState("");
  const [returnReason, setReturnReason] = useState("");
  const [returnAcknowledgement, setReturnAcknowledgement] = useState("");
  const [returnIdempotencyKey, setReturnIdempotencyKey] = useState(() => crypto.randomUUID());
  const [returnAcceptanceKeys, setReturnAcceptanceKeys] = useState<Record<string, { key: string; reason: string }>>({});
  const [returnRejectionKeys, setReturnRejectionKeys] = useState<Record<string, { key: string; reason: string; receiptReference: string }>>({});
  const [selectedInvoiceId, setSelectedInvoiceId] = useState("");
  const [expandedSaleTraceabilityId, setExpandedSaleTraceabilityId] = useState("");
  const [paymentDate, setPaymentDate] = useState(new Date().toISOString().slice(0, 10));
  const [paymentAmount, setPaymentAmount] = useState("");
  const [paymentReference, setPaymentReference] = useState("");
  const [creditApplicationAmount, setCreditApplicationAmount] = useState("");
  const [creditApplicationReason, setCreditApplicationReason] = useState("");
  const [creditApplicationKey, setCreditApplicationKey] = useState(() => crypto.randomUUID());
  const [selectedPaymentForReversal, setSelectedPaymentForReversal] = useState("");
  const [reversalAmount, setReversalAmount] = useState("");
  const [reversalReason, setReversalReason] = useState("");
  const [reversalDate, setReversalDate] = useState(new Date().toISOString().slice(0, 10));
  const [reversalEvidenceReference, setReversalEvidenceReference] = useState("");
  const [reversalKey, setReversalKey] = useState(() => crypto.randomUUID());
  useEffect(() => { setCreditApplicationAmount(""); setCreditApplicationReason(""); setCreditApplicationKey(crypto.randomUUID()); setSelectedPaymentForReversal(""); setReversalAmount(""); setReversalReason(""); setReversalDate(new Date().toISOString().slice(0, 10)); setReversalEvidenceReference(""); setReversalKey(crypto.randomUUID()); }, [selectedInvoiceId]);
  const [paymentMethod, setPaymentMethod] = useState<"CASH" | "BANK_TRANSFER" | "CHEQUE">("CASH");
  const [directPurchaseCustomerPhone, setDirectPurchaseCustomerPhone] = useState("");
  const [directPurchaseLoadId, setDirectPurchaseLoadId] = useState("");
  const [directPurchaseLocationId, setDirectPurchaseLocationId] = useState("");
  const [directPurchaseDate, setDirectPurchaseDate] = useState(new Date().toISOString().slice(0, 10));
  const [directPurchaseAck, setDirectPurchaseAck] = useState("");
  const [directPurchaseAmount, setDirectPurchaseAmount] = useState("");
  const [directPurchasePaid, setDirectPurchasePaid] = useState("");
  const [directPurchaseMethod, setDirectPurchaseMethod] = useState<"CASH" | "BANK_TRANSFER" | "CHEQUE">("CASH");
  const [directPurchaseReference, setDirectPurchaseReference] = useState("");
  const [directPurchaseKey, setDirectPurchaseKey] = useState(() => crypto.randomUUID());
  const [custodyCustomerPhone, setCustodyCustomerPhone] = useState("");
  const [custodyReceiptDate, setCustodyReceiptDate] = useState(new Date().toISOString().slice(0, 10));
  const [custodyVarietyId, setCustodyVarietyId] = useState("");
  const [custodyReceiptQuantity, setCustodyReceiptQuantity] = useState("");
  const [custodySelectedLoads, setCustodySelectedLoads] = useState<Record<string, string>>({});
  const [custodyReceivingLocationId, setCustodyReceivingLocationId] = useState("");
  const [custodyReceiptAck, setCustodyReceiptAck] = useState("");
  const [custodySourceReference, setCustodySourceReference] = useState("");
  const [custodyReceiptKey, setCustodyReceiptKey] = useState(() => crypto.randomUUID());
  const [editingCustodyReceipt, setEditingCustodyReceipt] = useState<AnyRecord | null>(null);
  const [pickupCustomerId, setPickupCustomerId] = useState("");
  const [selectedCustodyHistoryPhone, setSelectedCustodyHistoryPhone] = useState("");
  const [selectedCustodyHistoryName, setSelectedCustodyHistoryName] = useState("");
  const [pickupDate, setPickupDate] = useState(new Date().toISOString().slice(0, 10));
  const [pickupBalanceKey, setPickupBalanceKey] = useState("");
  const [pickupQuantity, setPickupQuantity] = useState("");
  const [pickupAck, setPickupAck] = useState("");
  const [pickupReason, setPickupReason] = useState("");
  const [pickupKey, setPickupKey] = useState(() => crypto.randomUUID());
  const [editingCustodyRelease, setEditingCustodyRelease] = useState<AnyRecord | null>(null);
  const [internalMovementKind, setInternalMovementKind] = useState<"TRANSFER" | "OWNERSHIP_TRANSFER">("TRANSFER");
  const [internalProductKind, setInternalProductKind] = useState<"OLIVE" | "OIL">("OIL");
  const [internalSourceBalanceKey, setInternalSourceBalanceKey] = useState("");
  const [internalCustomerId, setInternalCustomerId] = useState("");
  const [internalDestinationLocationId, setInternalDestinationLocationId] = useState("");
  const [internalDestinationOwnerKey, setInternalDestinationOwnerKey] = useState("");
  const [internalMovementQuantity, setInternalMovementQuantity] = useState("");
  const [ownershipConsentMethod, setOwnershipConsentMethod] = useState<"DOCUMENT" | "IN_APP">("DOCUMENT");
  const [ownershipConsentReference, setOwnershipConsentReference] = useState("");
  const [ownershipConsentConfirmed, setOwnershipConsentConfirmed] = useState(false);
  const [ownershipConsiderationType, setOwnershipConsiderationType] = useState<"SALE" | "GIFT">("SALE");
  const [ownershipAgreedAmount, setOwnershipAgreedAmount] = useState("");
  const [ownershipInitialPaymentAmount, setOwnershipInitialPaymentAmount] = useState("");
  const [ownershipInitialPaymentMethod, setOwnershipInitialPaymentMethod] = useState<"CASH" | "BANK_TRANSFER" | "CHEQUE">("CASH");
  const [ownershipInitialPaymentReference, setOwnershipInitialPaymentReference] = useState("");
  const [ownershipInitialPaymentDate, setOwnershipInitialPaymentDate] = useState(new Date().toISOString().slice(0, 10));
  const [selectedOilPurchaseId, setSelectedOilPurchaseId] = useState("");
  const [oilPurchaseStatementCustomerId, setOilPurchaseStatementCustomerId] = useState("");
  const [selectedOilPurchaseReceipt, setSelectedOilPurchaseReceipt] = useState<AnyRecord | null>(null);
  const [printCustomerOliveQrLabel, setPrintCustomerOliveQrLabel] = useState(false);
  const [selectedOilPaymentReceipt, setSelectedOilPaymentReceipt] = useState<AnyRecord | null>(null);
  const [oilPurchasePaymentAmount, setOilPurchasePaymentAmount] = useState("");
  const [oilPurchasePaymentMethod, setOilPurchasePaymentMethod] = useState<"CASH" | "BANK_TRANSFER" | "CHEQUE">("CASH");
  const [oilPurchasePaymentReference, setOilPurchasePaymentReference] = useState("");
  const [oilPurchasePaymentDate, setOilPurchasePaymentDate] = useState(new Date().toISOString().slice(0, 10));
  const [oilPurchasePaymentKey, setOilPurchasePaymentKey] = useState(() => crypto.randomUUID());
  const [internalMovementKey, setInternalMovementKey] = useState(() => crypto.randomUUID());
  const status = useQuery({
    queryKey: ["commercial", "status"],
    queryFn: () => apiGet<CommercialStatus>("/commercial/v1/status"),
    refetchInterval: 30_000,
  });
  const ready = status.data?.ready === true;
  const tanks = useQuery({ queryKey: ["commercial", "tanks"], queryFn: () => apiGet<AnyRecord[]>("/commercial/v1/tanks"), enabled: ready });
  const lots = useQuery({ queryKey: ["commercial", "lots"], queryFn: () => apiGetAllPages<AnyRecord>("/commercial/v1/lots", 500), enabled: ready });
  const balances = useQuery({ queryKey: ["commercial", "balances"], queryFn: () => apiGetAllPages<AnyRecord>("/commercial/v1/stock-balances", 1000), enabled: ready });
  const tankHistoryMovements = useQuery({ queryKey: ["commercial", "tank-history-movements"], queryFn: () => apiGetAllPages<AnyRecord>("/commercial/v1/stock-movements", 500), enabled: ready && tab === "overview" && !!selectedOverviewTankId });
  const tankHistoryTransfers = useQuery({ queryKey: ["commercial", "tank-history-transfers"], queryFn: () => apiGetAllPages<AnyRecord>("/commercial/v1/internal-movements", 500), enabled: ready && tab === "overview" && !!selectedOverviewTankId });
  const tankHistoryProduction = useQuery({ queryKey: ["commercial", "tank-history-production"], queryFn: () => apiGetAllPages<AnyRecord>("/commercial/v1/production-runs", 500), enabled: ready && tab === "overview" && !!selectedOverviewTankId });
  const tankHistorySales = useQuery({ queryKey: ["commercial", "tank-history-sales"], queryFn: () => apiGetAllPages<AnyRecord>("/commercial/v1/sales", 500), enabled: ready && tab === "overview" && !!selectedOverviewTankId });
  const tankHistoryInvoices = useQuery({ queryKey: ["commercial", "tank-history-invoices"], queryFn: () => apiGetAllPages<AnyRecord>("/commercial/v1/sales-invoices", 500), enabled: ready && tab === "overview" && !!selectedOverviewTankId });
  const movements = useQuery({ queryKey: ["commercial", "movements"], queryFn: () => apiGetAllPages<AnyRecord>("/commercial/v1/stock-movements", 500), enabled: ready && tab === "stock" && stockView === "movements" });
  const internalMovementDocuments = useQuery({ queryKey: ["commercial", "internal-movements"], queryFn: () => apiGetAllPages<AnyRecord>("/commercial/v1/internal-movements", 500), enabled: ready && tab === "transfers" });
  const oilPurchases = useQuery({ queryKey: ["commercial", "oil-purchases"], queryFn: () => apiGetAllPages<AnyRecord>("/commercial/v1/oil-purchases", 500), enabled: ready && (tab === "transfers" || (tab === "procurement" && (procurementView === "customer-purchases" || procurementView === "purchases")) || (tab === "stock" && stockView === "chargement")) });
  const oilPurchasePayments = useQuery({ queryKey: ["commercial", "oil-purchase-payments", selectedOilPurchaseId], queryFn: () => apiGetAllPages<AnyRecord>(`/commercial/v1/oil-purchases/${encodeURIComponent(selectedOilPurchaseId)}/payments`, 500), enabled: ready && (tab === "transfers" || (tab === "procurement" && procurementView === "customer-purchases")) && !!selectedOilPurchaseId });
  const oilPurchaseStatement = useQuery({ queryKey: ["commercial", "oil-purchase-statement", oilPurchaseStatementCustomerId], queryFn: () => apiGet<AnyRecord>("/commercial/v1/oil-purchases/customers/" + encodeURIComponent(oilPurchaseStatementCustomerId) + "/statement"), enabled: ready && (tab === "transfers" || (tab === "procurement" && procurementView === "customer-purchases")) && !!oilPurchaseStatementCustomerId });
  const oilPurchaseMill = useQuery({ queryKey: ["mill"], queryFn: () => apiGet<AnyRecord>("/mill"), enabled: ready && (tab === "transfers" || (tab === "procurement" && procurementView === "customer-purchases")) && !!oilPurchaseStatementCustomerId });
  const quality = useQuery({ queryKey: ["commercial", "quality"], queryFn: () => apiGetAllPages<AnyRecord>("/commercial/v1/quality-assessments", 500), enabled: ready && (tab === "laboratory" || (tab === "stock" && stockView === "chargement")) });
  const millSettings = useQuery({ queryKey: ["mill"], queryFn: () => apiGet<AnyRecord>("/mill"), enabled: ready && tab === "laboratory" });
  const purchaseMill = useQuery({ queryKey: ["mill"], queryFn: () => apiGet<AnyRecord>("/mill"), enabled: ready && (tab === "procurement" || (tab === "stock" && stockView === "chargement")) });
  const preproductionSamples = useQuery({ queryKey: ["commercial", "preproduction-samples"], queryFn: () => apiGetAllPages<AnyRecord>("/commercial/v1/preproduction-samples", 500), enabled: ready && (tab === "laboratory" || tab === "production") });
  const permissions = useQuery({ queryKey: ["commercial", "my-permissions"], queryFn: () => apiGet<{ permissions: string[] }>("/commercial/v1/me/permissions"), enabled: ready });
  const canEditRecords = isAdmin || (permissions.data?.permissions ?? []).includes("commercial.edit_records");
  const canDeleteRecords = isAdmin || (permissions.data?.permissions ?? []).includes("commercial.delete_records");
  const suppliers = useQuery({ queryKey: ["commercial", "suppliers"], queryFn: () => apiGetAllPages<AnyRecord>("/commercial/v1/suppliers", 500), enabled: ready && (tab === "overview" || tab === "procurement" || tab === "sales" || (tab === "stock" && stockView === "chargement")) });
  const supplierTreasuryAccounts = useQuery({ queryKey: ["accounting", "treasury-accounts"], queryFn: () => apiGet<{ accounts: AnyRecord[] }>("/accounting/treasury/accounts"), enabled: ready && isAdmin && tab === "procurement" && (procurementView === "suppliers" || procurementView === "supplier-oil-purchases") });
  const supplierTreasuryChoices = (supplierTreasuryAccounts.data?.accounts ?? []).filter((account: AnyRecord) => account.active === true && account.currency === "TND" && account.account_type === (supplierPaymentMethod === "CASH" ? "CASH" : "BANK"));
  const supplierStatement = useQuery({
    queryKey: ["commercial", "supplier-statement", selectedSupplierId],
    queryFn: () => apiGet<AnyRecord>(`/commercial/v1/suppliers/${encodeURIComponent(selectedSupplierId)}/statement`),
    enabled: ready && tab === "procurement" && procurementView === "suppliers" && !!selectedSupplierId,
  });
  const locations = useQuery({ queryKey: ["commercial", "locations"], queryFn: () => apiGetAllPages<AnyRecord>("/commercial/v1/locations", 500), enabled: ready && (tab === "procurement" || tab === "production" || tab === "laboratory" || tab === "custody" || tab === "transfers" || (tab === "stock" && stockView === "movements")) });
  const varieties = useQuery({ queryKey: ["commercial", "varieties"], queryFn: () => apiGetAllPages<AnyRecord>("/commercial/v1/varieties", 500), enabled: ready && (tab === "overview" || tab === "procurement" || tab === "custody" || tab === "laboratory" || tab === "sales" || (tab === "stock" && stockView === "chargement")) });
  const configuredVarieties = useQuery({
    queryKey: ["varieties"],
    queryFn: () => apiGet<{ varieties?: string[] }>("/varieties"),
    enabled: ready && tab === "procurement" && procurementView === "supplier-oil-purchases",
  });
  const purchases = useQuery({ queryKey: ["commercial", "purchases"], queryFn: () => apiGetAllPages<AnyRecord>("/commercial/v1/olive-purchases", 500), enabled: ready && (tab === "overview" || tab === "procurement" || tab === "laboratory" || tab === "stock" || tab === "sales") });
  const productionRuns = useQuery({ queryKey: ["commercial", "production-runs"], queryFn: () => apiGetAllPages<AnyRecord>("/commercial/v1/production-runs", 500), enabled: ready && (tab === "production" || tab === "stock" || tab === "sales") });
  const buyers = useQuery({ queryKey: ["commercial", "buyers"], queryFn: () => apiGetAllPages<AnyRecord>("/commercial/v1/buyers", 500), enabled: ready && (tab === "sales" || tab === "overview") });
  const buyerAccountSummary = useQuery({ queryKey: ["commercial", "buyer-account-summary", selectedBuyerAccountId], queryFn: () => apiGet<AnyRecord>(`/commercial/v1/buyers/${encodeURIComponent(selectedBuyerAccountId)}/account-summary`), enabled: ready && tab === "sales" && salesView === "buyers" && !!selectedBuyerAccountId });
  const pumpSettings = useQuery({ queryKey: ["commercial", "sales", "pumps"], queryFn: () => apiGet<AnyRecord>("/commercial/v1/sales/pumps"), enabled: ready && tab === "sales" && salesView === "sales" });
  const sales = useQuery({ queryKey: ["commercial", "sales"], queryFn: () => apiGetAllPages<AnyRecord>("/commercial/v1/sales", 500), enabled: ready && tab === "sales" && salesView === "sales" });
  const saleCustodyReceipts = useQuery({ queryKey: ["commercial", "sale-trace-custody-receipts"], queryFn: () => apiGetAllPages<AnyRecord>("/commercial/v1/customer-custody/receipts", 500), enabled: ready && tab === "sales" && salesView === "sales" });
  const salesInvoices = useQuery({ queryKey: ["commercial", "sales-invoices"], queryFn: () => apiGetAllPages<AnyRecord>("/commercial/v1/sales-invoices", 500), enabled: ready && tab === "sales" });
  const saleReturns = useQuery({ queryKey: ["commercial", "sale-returns"], queryFn: () => apiGetAllPages<AnyRecord>("/commercial/v1/sale-returns", 500), enabled: ready && tab === "sales" && salesView === "sales" });
  const returnRejections = useQuery({ queryKey: ["commercial", "sale-return-rejections"], queryFn: () => apiGetAllPages<AnyRecord>("/commercial/v1/sale-return-rejections", 500), enabled: ready && tab === "sales" && salesView === "sales" });
  const creditNotes = useQuery({ queryKey: ["commercial", "credit-notes"], queryFn: () => apiGetAllPages<AnyRecord>("/commercial/v1/credit-notes", 500), enabled: ready && tab === "sales" && salesView === "sales" });
  const salePayments = useQuery({ queryKey: ["commercial", "sale-payments", selectedInvoiceId], queryFn: () => apiGetAllPages<AnyRecord>(`/commercial/v1/sales-invoices/${encodeURIComponent(selectedInvoiceId)}/payments`, 500), enabled: ready && tab === "sales" && salesView === "sales" && !!selectedInvoiceId });
  const paymentReversals = useQuery({ queryKey: ["commercial", "payment-reversals", selectedInvoiceId], queryFn: () => apiGetAllPages<AnyRecord>("/commercial/v1/sales-invoices/" + encodeURIComponent(selectedInvoiceId) + "/payment-reversals", 500), enabled: ready && tab === "sales" && !!selectedInvoiceId });
  const selectedOilPurchase = (oilPurchases.data ?? []).find((item) => item.id === selectedOilPurchaseId) ?? null;
  const latestOilPurchaseReceipt = selectedOilPurchaseReceipt ? (oilPurchases.data ?? []).find((item) => item.id === selectedOilPurchaseReceipt.id) ?? selectedOilPurchaseReceipt : null;
  const oilPurchaseStatusLabel = (status: unknown) => status === "PAID" ? l.oilPurchaseStatusPaid : status === "PARTIALLY_PAID" ? l.oilPurchaseStatusPartial : status === "UNPAID" ? l.oilPurchaseStatusUnpaid : value(status);
  const paymentMethodLabel = (method: unknown) => method === "CASH" ? (lang === "ar" ? "نقداً" : "Espèces") : method === "BANK_TRANSFER" ? (lang === "ar" ? "تحويل بنكي" : "Virement bancaire") : method === "CHEQUE" ? (lang === "ar" ? "شيك" : "Chèque") : value(method);
  const supplierRows = suppliers.data ?? [];
  const purchaseRows = purchases.data ?? [];
  // Resolve the canonical GS traceability code from the linked lot. Older
  // purchase documents may not carry batch_code directly on the purchase row.
  const purchaseTraceabilityCodes = (purchase: AnyRecord) => {
    const linkedLotCodes = (lots.data ?? [])
      .filter((lot) => lot.source_purchase_id === purchase.id && lot.batch_code)
      .map((lot) => String(lot.batch_code));
    const storedCodes = [
      ...(Array.isArray(purchase.batch_codes) ? purchase.batch_codes : []),
      purchase.batch_code,
      purchase.traceability_code,
      ...(Array.isArray(purchase.lines) ? purchase.lines.map((line: AnyRecord) => line.batch_code ?? line.traceability_code) : []),
    ].filter(Boolean).map(String);
    return Array.from(new Set([...linkedLotCodes, ...storedCodes])).join(", ");
  };
  const selectedSupplier = supplierRows.find((supplier) => supplier.id === selectedSupplierId) ?? null;
  const selectedSupplierPurchases = purchaseRows.filter((purchase) => purchase.supplier_id === selectedSupplierId)
    .sort((a, b) => String(b.purchase_date ?? b.created_at ?? "").localeCompare(String(a.purchase_date ?? a.created_at ?? "")));
  const supplierPurchaseCount = selectedSupplierPurchases.length;
  const supplierApprovedPurchases = selectedSupplierPurchases.filter((purchase) => purchase.status === "APPROVED");
  const supplierDraftPurchases = selectedSupplierPurchases.filter((purchase) => purchase.status === "DRAFT");
  const supplierTotalKg = selectedSupplierPurchases.reduce((sum, purchase) => sum + Number(purchase.total_quantity_kg ?? 0), 0);
  const supplierTotalAmount = selectedSupplierPurchases.reduce((sum, purchase) => sum + Number(purchase.total_amount_dt ?? 0), 0);
  const allSupplierPurchaseCount = purchaseRows.length;
  const allSupplierPurchaseKg = purchaseRows.reduce((sum, purchase) => sum + Number(purchase.total_quantity_kg ?? 0), 0);
  const allSupplierPurchaseAmount = purchaseRows.reduce((sum, purchase) => sum + Number(purchase.total_amount_dt ?? 0), 0);
  const buyerRows = buyers.data ?? [];
  const invoiceRows = salesInvoices.data ?? [];
  const selectedBuyer = buyerRows.find((buyer) => buyer.id === selectedBuyerId) ?? null;
  const selectedBuyerInvoices = invoiceRows.filter((invoice) => invoice.buyer_id === selectedBuyerId)
    .sort((a, b) => String(b.sale_date ?? b.created_at ?? "").localeCompare(String(a.sale_date ?? a.created_at ?? "")));
  const buyerInvoiceCount = selectedBuyerInvoices.length;
  const buyerGrossAmount = selectedBuyerInvoices.reduce((sum, invoice) => sum + Number(invoice.total_amount_dt ?? 0), 0);
  const buyerPaidAmount = selectedBuyerInvoices.reduce((sum, invoice) => sum + Number(invoice.paid_amount_dt ?? 0), 0);
  const buyerOutstandingAmount = selectedBuyerInvoices.reduce((sum, invoice) => sum + Number(invoice.outstanding_amount_dt ?? 0), 0);
  const buyerCreditedAmount = selectedBuyerInvoices.reduce((sum, invoice) => sum + Number(invoice.credited_amount_dt ?? 0), 0);
  const allBuyerInvoiceCount = invoiceRows.length;
  const allBuyerGrossAmount = invoiceRows.reduce((sum, invoice) => sum + Number(invoice.total_amount_dt ?? 0), 0);
  const allBuyerOutstandingAmount = invoiceRows.reduce((sum, invoice) => sum + Number(invoice.outstanding_amount_dt ?? 0), 0);
  const filteredBuyerRows = buyerRows.filter((buyer) =>
    String(buyer.name ?? "").toLowerCase().includes(buyerSearch.toLowerCase()) ||
    String(buyer.phone ?? "").toLowerCase().includes(buyerSearch.toLowerCase()) ||
    String(buyer.contact_name ?? "").toLowerCase().includes(buyerSearch.toLowerCase()) ||
    String(buyer.tax_identifier ?? "").toLowerCase().includes(buyerSearch.toLowerCase())
  );
  useEffect(() => {
    if (!selectedBuyerId && buyerRows.length) setSelectedBuyerId(buyerRows[0].id);
    if (selectedBuyerId && !buyerRows.some((buyer) => buyer.id === selectedBuyerId)) setSelectedBuyerId(buyerRows[0]?.id ?? "");
  }, [selectedBuyerId, buyerRows]);
  useEffect(() => {
    if (!selectedSupplierId && supplierRows.length) setSelectedSupplierId(supplierRows[0].id);
    if (selectedSupplierId && !supplierRows.some((supplier) => supplier.id === selectedSupplierId)) setSelectedSupplierId(supplierRows[0]?.id ?? "");
  }, [selectedSupplierId, supplierRows]);
  const selectedPayment = (salePayments.data ?? []).find((payment) => payment.id === selectedPaymentForReversal);
  const selectedSalesInvoice = (salesInvoices.data ?? []).find((invoice) => invoice.id === selectedInvoiceId);
  const invoiceBuyerSummary = useQuery({
    queryKey: ["commercial", "invoice-buyer-summary", selectedInvoiceId],
    queryFn: () => apiGet<AnyRecord>("/commercial/v1/buyers/" + encodeURIComponent(selectedSalesInvoice!.buyer_id) + "/account-summary"),
    enabled: ready && tab === "sales" && salesView === "sales" && !!selectedSalesInvoice,
  });
  const creditApplications = useQuery({
    queryKey: ["commercial", "credit-applications", selectedInvoiceId],
    queryFn: () => apiGetAllPages<AnyRecord>("/commercial/v1/sales-invoices/" + encodeURIComponent(selectedInvoiceId) + "/credit-applications", 500),
    enabled: ready && tab === "sales" && salesView === "sales" && !!selectedInvoiceId,
  });
  const custodyClients = useQuery({ queryKey: ["commercial", "custody-clients"], queryFn: () => apiGetAllPages<AnyRecord>("/clients/options", 500), enabled: ready && (tab === "custody" || tab === "transfers" || tab === "laboratory" || (tab === "procurement" && procurementView === "customer-purchases")) });
  const custodyOwners = useQuery({ queryKey: ["commercial", "custody-owners"], queryFn: () => apiGetAllPages<AnyRecord>("/commercial/v1/customer-custody/owners", 500), enabled: ready && (tab === "custody" || tab === "transfers" || tab === "stock" || tab === "production" || tab === "sales") });
  const custodyReceipts = useQuery({ queryKey: ["commercial", "custody-receipts"], queryFn: () => apiGetAllPages<AnyRecord>("/commercial/v1/customer-custody/receipts", 500), enabled: ready && (tab === "custody" || (tab === "procurement" && procurementView === "customer-purchases")) });
  const custodyReleases = useQuery({ queryKey: ["commercial", "custody-releases"], queryFn: () => apiGetAllPages<AnyRecord>("/commercial/v1/customer-custody/releases", 500), enabled: ready && tab === "custody" });
  const selectedCustodyOwner = (custodyOwners.data ?? []).find((owner) => owner.id === pickupCustomerId) ?? null;
  const custodyClientHistory = useQuery({
    queryKey: ["commercial", "custody-client-history", selectedCustodyHistoryPhone],
    queryFn: async (): Promise<AnyRecord> => {
      // Primary source: complete history across all seasons and statuses.
      let history: AnyRecord = { phone: selectedCustodyHistoryPhone, loads: [] };
      try {
        history = await apiGet<AnyRecord>("/clients/" + encodeURIComponent(selectedCustodyHistoryPhone) + "/all-loads");
      } catch {
        // Fall back to the traditional loads endpoint instead of hiding the source list.
      }
      const historicalLoads = Array.isArray(history?.loads) ? history.loads : [];
      let activeLoads: AnyRecord[] = [];
      try {
        activeLoads = await apiGet<AnyRecord[]>("/loads?q=" + encodeURIComponent(selectedCustodyHistoryPhone));
      } catch {
        // Keep the complete-history response if the fallback is unavailable.
      }
      const byId = new Map<string, AnyRecord>();
      [...historicalLoads, ...(Array.isArray(activeLoads) ? activeLoads : [])].forEach((load) => {
        if (load?.id) byId.set(String(load.id), load);
      });
      return { ...history, phone: selectedCustodyHistoryPhone, loads: [...byId.values()] };
    },
    enabled: ready && (tab === "custody" || (tab === "procurement" && procurementView === "customer-purchases")) && !!selectedCustodyHistoryPhone,
    // A customer may add a new traditional load while this GS form stays open.
    // Refresh the selected customer's source-load history while direct purchases are active.
    refetchInterval: tab === "procurement" && procurementView === "customer-purchases" && !!selectedCustodyHistoryPhone ? 15000 : false,
    refetchOnWindowFocus: "always",
    refetchOnMount: "always",
    retry: false,
  });
  // Keep the complete customer history visible in Charge d’origine.
  // Eligibility is separate: only a pending, unprocessed, customer-owned load
  // with no prior custody receipt can be purchased directly.
  const custodySourceLoads: AnyRecord[] = (custodyClientHistory.data?.loads ?? [])
    .map((load: AnyRecord) => {
      const previouslyReceived = (custodyReceipts.data ?? [])
        .filter((receipt: AnyRecord) => receipt.source_load_id === load.id && receipt.status !== "CANCELLED")
        .reduce((sum: number, receipt: AnyRecord) => sum + Number(receipt.quantity_kg || 0), 0);
      const remaining = Math.max(0, Number(load.olive_kg || 0) - previouslyReceived);
      const directPurchaseEligible =
        (load.status == null || load.status === "pending") &&
        load.ownership_transferred !== true &&
        load.oil_kg == null &&
        Number(load.available_olive_kg ?? load.olive_kg ?? 0) > 0 &&
        previouslyReceived === 0 &&
        remaining > 0;
      return { ...load, previously_received_kg: previouslyReceived, remaining_kg: remaining, direct_purchase_eligible: directPurchaseEligible };
    });
  const directPurchaseSourceLoads: AnyRecord[] = custodySourceLoads.filter((load: AnyRecord) => load.direct_purchase_eligible);
  const custodySelectedTotal = Object.entries(custodySelectedLoads)
    .reduce((sum, [loadId, quantity]) => {
      const load = custodySourceLoads.find((item: AnyRecord) => item.id === loadId);
      return sum + (load && Number(quantity) > 0 && Number(quantity) <= load.remaining_kg ? Number(quantity) : 0);
    }, 0);
  const custodyStatement = useQuery({ queryKey: ["commercial", "custody-statement", pickupCustomerId], queryFn: () => apiGet<AnyRecord>("/commercial/v1/customer-custody/owners/" + encodeURIComponent(pickupCustomerId) + "/statement"), enabled: ready && tab === "custody" && !!pickupCustomerId });
  const addSupplier = useMutation({
    mutationFn: () => apiPost<AnyRecord>("/commercial/v1/suppliers", {
      name: supplierName.trim(), phone: supplierPhone.trim() || null,
      tax_identifier: supplierTaxId.trim() || null, notes: supplierNotes.trim() || null,
    }),
    onSuccess: async () => {
      toast.success(l.supplierSaved);
      setSupplierName(""); setSupplierPhone(""); setSupplierTaxId(""); setSupplierNotes("");
      setShowSupplierForm(false);
      await queryClient.invalidateQueries({ queryKey: ["commercial", "suppliers"] });
    },
    onError: () => toast.error(l.warning),
  });
  const updateSupplier = useMutation({
    mutationFn: () => {
      if (!editingSupplier) throw new Error("No supplier selected");
      return apiPut<AnyRecord>(`/commercial/v1/suppliers/${encodeURIComponent(editingSupplier.id)}`, {
        expected_version: editingSupplier.version ?? 1,
        name: supplierName.trim(),
        phone: supplierPhone.trim() || null,
        tax_identifier: supplierTaxId.trim() || null,
        notes: supplierNotes.trim() || null,
      });
    },
    onSuccess: async () => {
      toast.success(l.supplierUpdated);
      setEditingSupplier(null);
      setSupplierName(""); setSupplierPhone(""); setSupplierTaxId(""); setSupplierNotes("");
      await queryClient.invalidateQueries({ queryKey: ["commercial", "suppliers"] });
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : l.warning),
  });
  const recordSupplierPayment = useMutation({
    mutationFn: () => {
      if (!supplierPaymentPurchase) throw new Error(lang === "ar" ? "لم يتم اختيار شراء المزوّد." : "Achat fournisseur non sélectionné");
      return apiPost<AnyRecord>(`/commercial/v1/olive-purchases/${encodeURIComponent(supplierPaymentPurchase.id)}/supplier-payments`, {
        payment_date: supplierPaymentDate,
        amount_tnd: tndInputToDinars(supplierPaymentAmount),
        method: supplierPaymentMethod,
        treasury_account_id: supplierPaymentTreasuryAccountId || null,
        reference: supplierPaymentReference.trim() || null,
        notes: supplierPaymentNotes.trim() || null,
        expected_purchase_version: supplierPaymentPurchase.version ?? 1,
        idempotency_key: crypto.randomUUID(),
      });
    },
    onSuccess: async () => {
      toast.success(lang === "ar" ? "تم تسجيل خلاص المزوّد وإنشاء وصل" : "Paiement fournisseur enregistré et reçu créé");
      setSupplierPaymentPurchase(null);
      setSupplierPaymentAmount("");
      setSupplierPaymentReference("");
      setSupplierPaymentNotes("");
      setSupplierPaymentTreasuryAccountId("");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["commercial", "purchases"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "supplier-statement"] }),
      ]);
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : l.warning),
  });
  const deleteSupplier = useMutation({
    mutationFn: (supplier: AnyRecord) => apiDelete<{ id: string; active: boolean }>(`/commercial/v1/suppliers/${encodeURIComponent(supplier.id)}`),
    onSuccess: async (_result, supplier) => {
      toast.success(l.supplierDeleted);
      if (editingSupplier?.id === supplier.id) cancelSupplierEdit();
      await queryClient.invalidateQueries({ queryKey: ["commercial", "suppliers"] });
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : l.warning),
  });
  const beginSupplierEdit = (supplier: AnyRecord) => {
    setEditingSupplier(supplier);
    setSupplierName(supplier.name ?? "");
    setSupplierPhone(supplier.phone ?? "");
    setSupplierTaxId(supplier.tax_identifier ?? "");
    setSupplierNotes(supplier.notes ?? "");
  };
  const cancelSupplierEdit = () => {
    setEditingSupplier(null);
    setSupplierName(""); setSupplierPhone(""); setSupplierTaxId(""); setSupplierNotes("");
  };
  const cancelPurchase = useMutation({
    mutationFn: ({ purchase, reason }: { purchase: AnyRecord; reason: string }) =>
      apiPost<AnyRecord>(`/commercial/v1/olive-purchases/${encodeURIComponent(purchase.id)}/cancel`, {
        expected_version: purchase.version ?? 1,
        reason,
      }),
    onSuccess: async (_result, { purchase }) => {
      toast.success(lang === "ar" ? "أُلغيت مسودة الشراء مع الاحتفاظ بسجل التدقيق" : "Brouillon d’achat annulé; l’audit est conservé");
      if (editingPurchase?.id === purchase.id) cancelPurchaseEdit();
      await queryClient.invalidateQueries({ queryKey: ["commercial", "purchases"] });
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : l.warning),
  });
  const createPurchase = useMutation({
    mutationFn: () => apiPost<AnyRecord>("/commercial/v1/olive-purchases", {
      supplier_id: purchaseSupplierId,
      purchase_date: purchaseDate,
      lines: purchaseLines.map((line) => ({
        variety_id: line.variety_id,
        quantity_kg: line.quantity_kg,
        unit_price_dt: line.unit_price_dt === "" ? "0.000" : millimesIntegerToTnd(line.unit_price_dt),
      })),
      notes: purchaseNotes.trim() || null,
      idempotency_key: crypto.randomUUID(),
    }),
    onSuccess: async () => {
      toast.success(l.purchaseCreated);
      setPurchaseNotes("");
      setPurchaseLines([{ variety_id: "", quantity_kg: "", unit_price_dt: "" }]);
      await queryClient.invalidateQueries({ queryKey: ["commercial", "purchases"] });
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : l.warning),
  });
  const createSupplierOilPurchase = useMutation({
    mutationFn: () => apiPost<AnyRecord>("/commercial/v1/supplier-oil-purchases", {
      supplier_id: supplierOilPurchaseSupplierId,
      purchase_date: supplierOilPurchaseDate,
      oil_type: supplierOilType.trim(),
      quantity_l: supplierOilQuantityL,
      unit_price_tnd_per_l: millimesIntegerToTnd(supplierOilUnitPrice),
      notes: supplierOilNotes.trim() || null,
      idempotency_key: supplierOilPurchaseKey,
    }),
    onSuccess: async () => {
      toast.success(lang === "ar" ? "تم تسجيل شراء الزيت، دون إدخاله إلى الخزان" : "Achat d’huile enregistré; aucune entrée en cuve n’a été créée");
      setSupplierOilQuantityL("");
      setSupplierOilUnitPrice("");
      setSupplierOilNotes("");
      setSupplierOilPurchaseKey(crypto.randomUUID());
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["commercial", "purchases"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "supplier-statement", selectedSupplierId] }),
      ]);
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : l.warning),
  });
  const receiveSupplierOilPurchase = useMutation({
    mutationFn: () => {
      if (!supplierOilReceiptPurchase) throw new Error("Select a supplier oil purchase first");
      return apiPost<AnyRecord>(`/commercial/v1/supplier-oil-purchases/${encodeURIComponent(supplierOilReceiptPurchase.id)}/receive`, {
        tank_id: supplierOilReceiptTankId,
        quantity_l: supplierOilReceiptQuantityL,
        expected_purchase_version: supplierOilReceiptPurchase.version ?? 1,
        idempotency_key: supplierOilReceiptKey,
      });
    },
    onSuccess: async () => {
      toast.success(lang === "ar" ? "تم تسجيل إدخال الزيت إلى الخزان" : "Entrée d’huile en cuve enregistrée");
      setSupplierOilReceiptPurchase(null);
      setSupplierOilReceiptTankId("");
      setSupplierOilReceiptQuantityL("");
      setSupplierOilReceiptKey(crypto.randomUUID());
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["commercial", "purchases"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "lots"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "balances"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "movements"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "tank-history-movements"] }),
      ]);
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : l.warning),
  });
  const updatePurchase = useMutation({
    mutationFn: () => {
      if (!editingPurchase) throw new Error("No purchase selected for editing");
      return apiPut<AnyRecord>(`/commercial/v1/olive-purchases/${encodeURIComponent(editingPurchase.id)}`, {
        expected_version: editingPurchase.version,
        supplier_id: purchaseSupplierId,
        purchase_date: purchaseDate,
        lines: purchaseLines.map((line) => ({
          variety_id: line.variety_id,
          quantity_kg: line.quantity_kg,
          unit_price_dt: line.unit_price_dt === "" ? "0.000" : millimesIntegerToTnd(line.unit_price_dt),
        })),
        notes: purchaseNotes.trim() || null,
      });
    },
    onSuccess: async () => {
      toast.success(l.updateDraft);
      setEditingPurchase(null);
      setPurchaseSupplierId("");
      setPurchaseDate(new Date().toISOString().slice(0, 10));
      setPurchaseNotes("");
      setPurchaseLines([{ variety_id: "", quantity_kg: "", unit_price_dt: "" }]);
      await queryClient.invalidateQueries({ queryKey: ["commercial", "purchases"] });
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : l.warning),
  });
  const startPurchaseEdit = (purchase: AnyRecord) => {
    if (purchase.status !== "DRAFT") return;
    setEditingPurchase(purchase);
    setPurchaseSupplierId(purchase.supplier_id);
    setPurchaseDate(String(purchase.purchase_date).slice(0, 10));
    setPurchaseNotes(purchase.notes ?? "");
    setPurchaseLines((purchase.lines ?? []).map((line: AnyRecord) => ({
      variety_id: line.variety_id,
      quantity_kg: String(line.quantity_kg?.$numberDecimal ?? line.quantity_kg),
      unit_price_dt: String(parseTndInputToMillimes(dinarsToTndInput(line.unit_price_dt?.$numberDecimal ?? line.unit_price_dt))),
    })));
  };
  const cancelPurchaseEdit = () => {
    setEditingPurchase(null);
    setPurchaseSupplierId("");
    setPurchaseDate(new Date().toISOString().slice(0, 10));
    setPurchaseNotes("");
    setPurchaseLines([{ variety_id: "", quantity_kg: "", unit_price_dt: "" }]);
  };
  useEffect(() => {
    const purchaseId = searchParams.get("purchase_id");
    const action = searchParams.get("purchase_action");
    if (!purchaseId || !action || !purchases.data) return;
    const purchase = purchases.data.find((item: AnyRecord) => String(item.id) === purchaseId);
    if (!purchase) return;
    setProcurementView("purchases");
    if (action === "edit" && purchase.status === "DRAFT" && canEditRecords) {
      setSelectedPurchaseReceipt(null);
      startPurchaseEdit(purchase);
    } else if (action === "receipt" && purchase.status === "APPROVED") {
      setEditingPurchase(null);
      setSelectedPurchaseReceipt(purchase);
    } else if (action === "view") {
      setEditingPurchase(null);
      setSelectedPurchaseReceipt(purchase);
    }
    const next = new URLSearchParams(searchParams);
    next.delete("purchase_id");
    next.delete("purchase_action");
    setSearchParams(next, { replace: true });
  }, [searchParams, purchases.data, canEditRecords]);
  const approvePurchase = useMutation({
    mutationFn: (purchase: AnyRecord) => apiPost<AnyRecord>(`/commercial/v1/olive-purchases/${encodeURIComponent(purchase.id)}/approve`, {
      expected_version: purchase.version,
      receiving_location_id: receivingLocationId,
      idempotency_key: crypto.randomUUID(),
    }),
    onSuccess: async (approvedPurchase) => {
      setSelectedPurchaseReceipt(approvedPurchase);
      toast.success(l.approved);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["commercial", "purchases"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "lots"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "balances"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "movements"] }),
      ]);
    },
    onError: () => toast.error(l.warning),
  });
  const completeProduction = useMutation({
    mutationFn: () => {
      const inputLines = productionInputs.map((line) => {
        const balance = (balances.data ?? []).find((b) => [b.lot_id, b.location_id, ownerIdentity(b.owner)].join("::") === line.balance_key);
        const lot = (lots.data ?? []).find((item) => item.id === balance?.lot_id);
        if (!balance || !lot) throw new Error("Selected olive balance is no longer available");
        return {
          olive_lot_id: lot.id,
          source_location_id: balance.location_id,
          owner: balance.owner,
          quantity_kg: line.quantity_kg,
        };
      });
      return apiPost<AnyRecord>("/commercial/v1/production-runs", {
        production_date: productionDate,
        inputs: inputLines,
        actual_oil_output_kg: productionOutputKg,
        output_tank_id: productionTankId,
        notes: productionNotes.trim() || null,
        idempotency_key: crypto.randomUUID(),
      });
    },
    onSuccess: async () => {
      toast.success(l.productionSaved);
      setProductionInputs([{ balance_key: "", quantity_kg: "" }]);
      setProductionOutputKg(""); setProductionNotes("");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["commercial", "production-runs"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "lots"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "balances"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "movements"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "audit"] }),
      ]);
    },
    onError: (error) => toast.error(`${l.warning} ${error instanceof Error ? error.message : ""}`),
  });
  const createPreproductionSample = useMutation({
    mutationFn: () => {
      const balance = (balances.data ?? []).find((item) => [item.lot_id, item.location_id, ownerIdentity(item.owner)].join("::") === trialBalanceKey && item.product_kind === "OLIVE");
      const lot = (lots.data ?? []).find((item) => item.id === balance?.lot_id);
      if (!balance || !lot) throw new Error("Selected olive balance is no longer available");
      return apiPost<AnyRecord>("/commercial/v1/preproduction-samples", {
        source_olive_lot_id: lot.id, source_location_id: balance.location_id, owner: balance.owner,
        input_olive_quantity_kg: trialInputKg, sample_oil_quantity_kg: trialOilKg,
        trial_date: trialDate, notes: trialNotes.trim(), idempotency_key: crypto.randomUUID(),
      });
    },
    onSuccess: async () => {
      toast.success(lang === "ar" ? "تم تسجيل تجربة العصر وخصم كمية الزيتون" : "Essai enregistré; la quantité d’olives a été déduite");
      setTrialBalanceKey(""); setTrialInputKg(""); setTrialOilKg(""); setTrialNotes("");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["commercial", "preproduction-samples"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "lots"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "balances"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "movements"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "audit"] }),
      ]);
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : l.warning),
  });
  const adjustReadyLotBalance = useMutation({
    mutationFn: ({ balance, lot, target, reason }: { balance: AnyRecord; lot: AnyRecord; target: string; reason: string }) =>
      apiPost<AnyRecord>(`/commercial/v1/lots/${encodeURIComponent(lot.id)}/adjust-balance`, {
        expected_version: lot.version ?? 1,
        location_id: balance.location_id,
        target_quantity_kg: target,
        reason: reason.trim(),
      }),
    onSuccess: async () => {
      toast.success(lang === "ar" ? "تم تعديل رصيد الدفعة وتسجيل الحركة" : "Stock du lot corrigé et mouvement enregistré");
      setAdjustingReadyBalance(null);
      setReadyBalanceTarget("");
      setReadyBalanceReason("");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["commercial", "lots"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "balances"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "movements"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "internal-movements"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "oil-purchases"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "audit"] }),
      ]);
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : l.warning),
  });
  const cancelPreproductionSample = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      apiPost<AnyRecord>(`/commercial/v1/preproduction-samples/${encodeURIComponent(id)}/cancel`, { reason }),
    onSuccess: async () => {
      toast.success(lang === "ar" ? "تم إلغاء التجربة مع الاحتفاظ بسجل التدقيق" : "Essai annulé; l’audit est conservé");
      setCancelTrialId("");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["commercial", "preproduction-samples"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "lots"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "audit"] }),
      ]);
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : l.warning),
  });
  const resolveCustodyStatementOwner = useMutation({
    mutationFn: (phone: string) => apiPost<AnyRecord>("/commercial/v1/customer-custody/owners/resolve", { customer_phone: phone }),
    onSuccess: async (owner) => {
      setPickupCustomerId(owner.id);
      setPickupBalanceKey("");
      setPickupQuantity("");
      await queryClient.invalidateQueries({ queryKey: ["commercial", "custody-owners"] });
      document.getElementById("custody-customer-statement")?.scrollIntoView({ behavior: "smooth", block: "start" });
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : l.warning),
  });
  const resolveInternalDestinationOwner = useMutation({
    mutationFn: (phone: string) => apiPost<AnyRecord>("/commercial/v1/customer-custody/owners/resolve", { customer_phone: phone }),
    onSuccess: async (owner) => {
      setInternalDestinationOwnerKey("CUSTOMER:" + owner.id);
      await queryClient.invalidateQueries({ queryKey: ["commercial", "custody-owners"] });
    },
    onError: (error) => {
      setInternalDestinationOwnerKey("");
      toast.error(error instanceof Error ? error.message : l.warning);
    },
  });
  const postInternalMovement = useMutation({
    mutationFn: () => {
      const balance = (balances.data ?? []).find((item) =>
        [item.product_kind, item.lot_id, item.location_id, ownerIdentity(item.owner)].join("::") === internalSourceBalanceKey
      );
      if (!balance) throw new Error("The selected source balance is no longer available");
      const quantity = Number(internalMovementQuantity);
      if (!Number.isFinite(quantity) || quantity <= 0 || quantity > Number(balance.quantity_kg)) {
        throw new Error("Movement quantity exceeds the available source balance");
      }
      if (internalMovementKind === "OWNERSHIP_TRANSFER" && quantity !== Number(balance.quantity_kg)) {
        throw new Error(lang === "ar" ? "يجب أن يشمل نقل الملكية كامل المخزون المتاح." : "Le transfert de propriété doit porter sur la totalité du stock disponible");
      }
      const agreedAmount = unitPriceTndToTotalDinars(ownershipAgreedAmount, internalMovementQuantity);
      const destinationOwner = internalMovementKind === "TRANSFER"
        ? balance.owner
        : internalDestinationOwnerKey === "MILL"
          ? { kind: "MILL" }
          : { kind: "CUSTOMER", customer_id: internalDestinationOwnerKey.slice("CUSTOMER:".length) };
      return apiPost<AnyRecord>("/commercial/v1/internal-movements", {
        movement_kind: internalMovementKind,
        product_kind: balance.product_kind,
        lot_id: balance.lot_id,
        quantity_kg: internalMovementQuantity,
        source_location_id: balance.location_id,
        destination_location_id: internalMovementKind === "TRANSFER" ? internalDestinationLocationId : balance.location_id,
        source_owner: balance.owner,
        destination_owner: destinationOwner,
        idempotency_key: internalMovementKey,
        reason: "Transfert interne",
        ...(internalMovementKind === "OWNERSHIP_TRANSFER" ? {
          consent_method: ownershipConsentMethod,
          consent_reference: ownershipConsentMethod === "DOCUMENT" ? ownershipConsentReference.trim() : null,
          consent_customer_name: ownershipConsentMethod === "IN_APP" ? (me.data?.full_name ?? "").trim() : null,
          consent_confirmed: ownershipConsentMethod === "IN_APP" ? ownershipConsentConfirmed : false,
          consideration_type: ownershipConsiderationType,
          consideration_amount: ownershipConsiderationType === "SALE" ? agreedAmount : null,
          initial_payment_amount: ownershipConsiderationType === "SALE" && parseTndInputToMillimes(ownershipInitialPaymentAmount) > 0 ? tndInputToDinars(ownershipInitialPaymentAmount) : null,
          initial_payment_method: ownershipConsiderationType === "SALE" && parseTndInputToMillimes(ownershipInitialPaymentAmount) > 0 ? ownershipInitialPaymentMethod : null,
          initial_payment_reference: ownershipConsiderationType === "SALE" && parseTndInputToMillimes(ownershipInitialPaymentAmount) > 0 && ownershipInitialPaymentMethod !== "CASH" ? ownershipInitialPaymentReference.trim() : null,
          initial_payment_date: ownershipConsiderationType === "SALE" && parseTndInputToMillimes(ownershipInitialPaymentAmount) > 0 ? ownershipInitialPaymentDate : null,
        } : {}),
      });
    },
    onSuccess: async () => {
      toast.success(l.internalMovementSaved);
      setInternalSourceBalanceKey("");
      setInternalCustomerId("");
      setInternalDestinationLocationId("");
      setInternalDestinationOwnerKey("");
      setInternalMovementQuantity("");
      setOwnershipConsentMethod("DOCUMENT"); setOwnershipConsentReference(""); setOwnershipConsentConfirmed(false); setOwnershipConsiderationType("SALE"); setOwnershipAgreedAmount(""); setOwnershipInitialPaymentAmount(""); setOwnershipInitialPaymentMethod("CASH"); setOwnershipInitialPaymentReference(""); setOwnershipInitialPaymentDate(new Date().toISOString().slice(0, 10));
      setInternalMovementKey(crypto.randomUUID());
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["commercial", "balances"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "lots"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "movements"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "internal-movements"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "oil-purchases"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "oil-purchase-statement"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "audit"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "custody-statement"] }),
        // A full customer-to-mill ownership transfer closes the source Oro Verde load.
        // Refresh the laboratory pending queue so its old customer code disappears;
        // the new GS batch code remains pending under its own traceability code.
        queryClient.invalidateQueries({ queryKey: ["loads"] }),
        queryClient.invalidateQueries({ queryKey: ["lab-pending-load-codes"] }),
        queryClient.invalidateQueries({ queryKey: ["lab"] }),
      ]);
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : l.warning),
  });
  const recordOilPurchasePayment = useMutation({
    mutationFn: () => {
      const purchase = (oilPurchases.data ?? []).find((item) => item.id === selectedOilPurchaseId);
      if (!purchase) throw new Error("Select an oil purchase document first");
      const amountMillimes = parseTndInputToMillimes(oilPurchasePaymentAmount);
      const outstandingMillimes = parseTndInputToMillimes(String(purchase.outstanding_amount_tnd ?? 0));
      if (!Number.isSafeInteger(amountMillimes) || amountMillimes <= 0 || amountMillimes > outstandingMillimes) throw new Error("Payment must be positive and cannot exceed the amount owed");
      if (oilPurchasePaymentMethod !== "CASH" && !oilPurchasePaymentReference.trim()) throw new Error("A payment reference is required");
      return apiPost<AnyRecord>(`/commercial/v1/oil-purchases/${encodeURIComponent(purchase.id)}/payments`, {
        payment_date: oilPurchasePaymentDate,
        amount_tnd: tndInputToDinars(oilPurchasePaymentAmount),
        method: oilPurchasePaymentMethod,
        reference: oilPurchasePaymentMethod === "CASH" ? null : oilPurchasePaymentReference.trim(),
        expected_purchase_version: purchase.version,
        idempotency_key: oilPurchasePaymentKey,
      });
    },
    onSuccess: async () => {
      toast.success(l.oilPurchasePaymentSaved);
      setOilPurchasePaymentAmount("");
      setOilPurchasePaymentReference("");
      setOilPurchasePaymentDate(new Date().toISOString().slice(0, 10));
      setOilPurchasePaymentKey(crypto.randomUUID());
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["commercial", "oil-purchases"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "oil-purchase-payments", selectedOilPurchaseId] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "internal-movements"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "audit"] }),
      ]);
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : l.warning),
  });
  const submitQualityAssessment = useMutation({
    mutationFn: () => {
      const lot = (lots.data ?? []).find((item) => item.id === qualityLotId);
      if (!lot) throw new Error("Oil lot is no longer available");
      const payload = {
        oil_lot_id: qualityLotId,
        expected_lot_version: lot.version ?? 1,
        sample_reference: String(qualitySampleReference ?? "").trim(),
        sample_date: sampleDate,
        tested_date: testedDate,
        laboratory_name: configuredLaboratoryName,
        specification_reference: specificationReference.trim(),
        measurements: [],
        acidity: oilAcidity,
        peroxide: oilPeroxide === "" ? null : oilPeroxide,
        k232: oilK232 === "" ? null : oilK232,
        k270: oilK270 === "" ? null : oilK270,
        oil_content_pct: oilContent === "" ? null : oilContent,
        classification: qualityClassification || liveOilClassification,
        oil_type: oilType.trim() || null,
        notes: analysisNotes.trim(),
        idempotency_key: crypto.randomUUID(),
      };
      return correctingQualityAssessmentId
        ? apiPost<AnyRecord>(`/commercial/v1/quality-assessments/${encodeURIComponent(correctingQualityAssessmentId)}/corrections`, payload)
        : editingQualityAssessmentId
          ? apiPut<AnyRecord>(`/commercial/v1/quality-assessments/${encodeURIComponent(editingQualityAssessmentId)}`, payload)
          : apiPost<AnyRecord>("/commercial/v1/quality-assessments", payload);
    },
    onSuccess: async () => {
      toast.success(correctingQualityAssessmentId ? l.correctionSubmitted : editingQualityAssessmentId ? (lang === "ar" ? "تم تحديث التحليل" : "Analyse mise à jour") : l.assessmentSaved);
      setEditingQualityAssessmentId(""); setShowNewQualityAssessment(false); setCorrectingQualityAssessmentId(""); setQualityLotId("");
      setSampleReference(""); setLaboratoryName(""); setSpecificationReference("");
      setMeasurements([{ code: "", value: "", unit: "" }]);
      setOilAcidity(""); setQualityClassification(""); setOilPeroxide(""); setOilK232(""); setOilK270(""); setOilContent("");
      setOilType(""); setAnalysisNotes("");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["commercial", "quality"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "lots"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "audit"] }),
      ]);
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : l.warning),
  });
  const deleteQualityAssessment = useMutation({
    mutationFn: (assessment: AnyRecord) => apiDelete<AnyRecord>(`/commercial/v1/quality-assessments/${encodeURIComponent(assessment.id)}`),
    onSuccess: async () => {
      toast.success(lang === "ar" ? "تم حذف التحليل" : "Analyse supprimée");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["commercial", "quality"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "lots"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "audit"] }),
      ]);
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : l.warning),
  });
  const releaseQualityAssessment = useMutation({
    mutationFn: () => {
      const assessment = (quality.data ?? []).find((item) => item.id === reviewAssessmentId);
      if (!assessment) throw new Error("Quality assessment is no longer available");
      const lot = (lots.data ?? []).find((item) => item.id === assessment.oil_lot_id);
      if (!lot) throw new Error(lang === "ar" ? "تعذّر العثور على دفعة الزيت المرتبطة بهذا التحليل. حدّث الصفحة." : "Le lot d’huile lié à cette analyse est introuvable. Actualisez la page.");
      return apiPost<AnyRecord>("/commercial/v1/quality-assessments/release", {
        assessment_id: assessment.id,
        expected_lot_version: lot.version ?? 1,
        decision: reviewDecision,
        decision_reason: reviewReason.trim(),
        idempotency_key: crypto.randomUUID(),
      });
    },
    onSuccess: async () => {
      toast.success(l.decisionSaved);
      setReviewAssessmentId(""); setReviewReason("");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["commercial", "quality"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "lots"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "audit"] }),
      ]);
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : l.warning),
  });
  const saveBuyer = useMutation({
    mutationFn: () => {
      const payload = {
        name: buyerName.trim(), contact_name: buyerContact.trim() || null,
        phone: buyerPhone.trim() || null, email: buyerEmail.trim() || null,
        tax_identifier: buyerTaxId.trim() || null, address: buyerAddress.trim() || null,
      };
      if (editingBuyerId) {
        const buyer = (buyers.data ?? []).find((item) => item.id === editingBuyerId);
        if (!buyer) throw new Error(lang === "ar" ? "المشتري غير موجود أو تم تحديث بياناته." : "Acheteur introuvable ou actualisé");
        return apiPut<AnyRecord>(`/commercial/v1/buyers/${encodeURIComponent(editingBuyerId)}`, {
          ...payload, expected_version: buyer.version ?? 1,
        });
      }
      return apiPost<AnyRecord>("/commercial/v1/buyers", payload);
    },
    onSuccess: async () => {
      toast.success(salesText.buyerSaved);
      setBuyerName(""); setBuyerContact(""); setBuyerPhone(""); setBuyerEmail("");
      setBuyerTaxId(""); setBuyerAddress(""); setEditingBuyerId(""); setShowBuyerForm(false);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["commercial", "buyers"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "buyer-account-summary"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "audit"] }),
      ]);
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : l.warning),
  });
  const resetBuyerEditor = () => {
    setEditingBuyerId(""); setBuyerName(""); setBuyerContact(""); setBuyerPhone("");
    setBuyerEmail(""); setBuyerTaxId(""); setBuyerAddress("");
  };
  const startBuyerEdit = (buyer: AnyRecord) => {
    setEditingBuyerId(buyer.id); setBuyerName(buyer.name ?? "");
    setBuyerContact(buyer.contact_name ?? ""); setBuyerPhone(buyer.phone ?? "");
    setBuyerEmail(buyer.email ?? ""); setBuyerTaxId(buyer.tax_identifier ?? "");
    setBuyerAddress(buyer.address ?? "");
  };
  const changeBuyerStatus = useMutation({
    mutationFn: (buyer: AnyRecord) => apiPost<AnyRecord>(
      `/commercial/v1/buyers/${encodeURIComponent(buyer.id)}/status`,
      { expected_version: buyer.version ?? 1, active: !buyer.active },
    ),
    onSuccess: async (_result, buyer) => {
      if (buyer.active) {
        toast.success(salesText.buyerDeleted);
        if (editingBuyerId === buyer.id) resetBuyerEditor();
      } else {
        toast.success(salesText.buyerReactivated);
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["commercial", "buyers"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "buyer-account-summary"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "audit"] }),
      ]);
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : l.warning),
  });
  const createSale = useMutation({
    mutationFn: () => apiPost<AnyRecord>("/commercial/v1/sales", {
      sale_date: saleDate, buyer_id: saleBuyerId,
      source_tank_id: saleTankId, quantity_kg: saleQuantity,
      unit_price_dt: millimesIntegerToTnd(saleUnitPrice), notes: saleNotes.trim() || null,
      idempotency_key: saleIdempotencyKey,
    }),
    onSuccess: async () => {
      toast.success(salesText.saleSaved);
      setSaleQuantity(""); setSaleUnitPrice(""); setSaleNotes("");
      setSaleIdempotencyKey(crypto.randomUUID());
      await queryClient.invalidateQueries({ queryKey: ["commercial", "sales"] });
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : l.warning),
  });
  const cancelSale = useMutation({
    mutationFn: ({ sale, reason }: { sale: AnyRecord; reason: string }) =>
      apiPost<AnyRecord>(`/commercial/v1/sales/${encodeURIComponent(sale.id)}/cancel`, {
        expected_version: sale.version, reason, idempotency_key: crypto.randomUUID(),
      }),
    onSuccess: async () => {
      toast.success(salesText.saleCancelled);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["commercial", "sales"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "audit"] }),
      ]);
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : l.warning),
  });
  const receiveSaleReturn = useMutation({
    mutationFn: () => {
      const sale = (sales.data ?? []).find((item) => item.id === returnSaleId);
      if (!sale) throw new Error("Sale is no longer available");
      return apiPost<AnyRecord>(`/commercial/v1/sales/${encodeURIComponent(sale.id)}/returns`, {
        expected_sale_version: sale.version,
        quantity_kg: returnQuantity,
        quarantine_tank_id: returnTankId,
        reason: returnReason.trim(),
        buyer_acknowledgement_reference: returnAcknowledgement.trim() || null,
        idempotency_key: returnIdempotencyKey,
      });
    },
    onSuccess: async () => {
      toast.success(salesText.returnSaved);
      setReturnIdempotencyKey(crypto.randomUUID());
      setReturnQuantity(""); setReturnReason(""); setReturnAcknowledgement("");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["commercial", "sales"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "sale-returns"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "lots"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "balances"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "movements"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "audit"] }),
      ]);
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : l.warning),
  });
  const acceptSaleReturn = useMutation({
    mutationFn: ({ item, reason, idempotencyKey }: { item: AnyRecord; reason: string; idempotencyKey: string }) =>
      apiPost<AnyRecord>(`/commercial/v1/sale-returns/${encodeURIComponent(item.id)}/accept`, {
        expected_return_version: item.version ?? 1,
        reason,
        idempotency_key: idempotencyKey,
      }),
    onSuccess: async (_result, variables) => {
      toast.success(salesText.returnAccepted);
      setReturnAcceptanceKeys((current) => { const next = { ...current }; delete next[variables.item.id]; return next; });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["commercial", "sale-returns"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "credit-notes"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "sales-invoices"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "buyers"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "buyer-account-summary"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "invoice-buyer-summary"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "audit"] }),
      ]);
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : l.warning),
  });
  const rejectSaleReturn = useMutation({
    mutationFn: ({ item, reason, receiptReference, idempotencyKey }: { item: AnyRecord; reason: string; receiptReference: string; idempotencyKey: string }) =>
      apiPost<AnyRecord>(`/commercial/v1/sale-returns/${encodeURIComponent(item.id)}/reject`, {
        rejection_date: new Date().toISOString().slice(0, 10),
        expected_return_version: item.version ?? 1,
        reason,
        buyer_receipt_reference: receiptReference,
        idempotency_key: idempotencyKey,
      }),
    onSuccess: async (_result, variables) => {
      toast.success(salesText.returnRejected);
      setReturnRejectionKeys((current) => { const next = { ...current }; delete next[variables.item.id]; return next; });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["commercial", "sale-returns"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "sale-return-rejections"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "sales"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "lots"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "balances"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "movements"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "audit"] }),
      ]);
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : l.warning),
  });
  const selectFillingPump = useMutation({
    mutationFn: ({ sale, pump }: { sale: AnyRecord; pump: AnyRecord }) =>
      apiPost<AnyRecord>(`/commercial/v1/sales/${encodeURIComponent(sale.id)}/pump-selection`, { pump_id: pump.id }),
    onSuccess: async () => {
      toast.success(lang === "ar" ? "تم تسجيل المضخّة المختارة" : "Pompe sélectionnée et enregistrée");
      await queryClient.invalidateQueries({ queryKey: ["commercial", "sales"] });
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : l.warning),
  });
  const updateFillingStatus = useMutation({
    mutationFn: ({ sale, status, reason }: { sale: AnyRecord; status: "IN_PROGRESS" | "COMPLETED" | "INTERRUPTED"; reason?: string }) =>
      apiPost<AnyRecord>(`/commercial/v1/sales/${encodeURIComponent(sale.id)}/pump-status`, { status, reason }),
    onSuccess: async () => {
      toast.success(lang === "ar" ? "تم تحديث حالة التعبئة" : "État du remplissage mis à jour");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["commercial", "sales"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "sales", "pumps"] }),
      ]);
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : l.warning),
  });
  const approveSale = useMutation({
    mutationFn: (sale: AnyRecord) => apiPost<AnyRecord>(`/commercial/v1/sales/${encodeURIComponent(sale.id)}/approve`, {
      expected_version: sale.version, idempotency_key: crypto.randomUUID(),
    }),
    onSuccess: async () => {
      toast.success(salesText.saleApproved);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["commercial", "sales"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "sales-invoices"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "buyer-account-summary"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "invoice-buyer-summary"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "balances"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "movements"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "lots"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "audit"] }),
      ]);
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : l.warning),
  });
  const recordPayment = useMutation({
    mutationFn: () => {
      const invoice = (salesInvoices.data ?? []).find((item) => item.id === selectedInvoiceId);
      if (!invoice) throw new Error("Invoice is no longer available");
      return apiPost<AnyRecord>(`/commercial/v1/sales-invoices/${encodeURIComponent(selectedInvoiceId)}/payments`, {
        payment_date: paymentDate, amount_dt: tndInputToDinars(paymentAmount), method: paymentMethod,
        reference: paymentReference.trim() || null,
        expected_invoice_version: invoice.version, idempotency_key: crypto.randomUUID(),
      });
    },
    onSuccess: async () => {
      toast.success(salesText.paymentSaved);
      setPaymentAmount(""); setPaymentReference("");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["commercial", "sales-invoices"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "buyer-account-summary"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "invoice-buyer-summary"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "sale-payments", selectedInvoiceId] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "audit"] }),
      ]);
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : l.warning),
  });

  const applyBuyerCredit = useMutation({
    mutationFn: () => {
      if (!selectedSalesInvoice) throw new Error("Invoice is no longer available");
      return apiPost<AnyRecord>(
        "/commercial/v1/sales-invoices/" + encodeURIComponent(selectedInvoiceId) + "/credit-applications",
        {
          amount_dt: tndInputToDinars(creditApplicationAmount),
          expected_invoice_version: selectedSalesInvoice.version,
          reason: creditApplicationReason.trim(),
          idempotency_key: creditApplicationKey,
        },
      );
    },
    onSuccess: async () => {
      toast.success(salesText.creditApplied);
      setCreditApplicationAmount(""); setCreditApplicationReason("");
      setCreditApplicationKey(crypto.randomUUID());
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["commercial", "sales-invoices"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "buyers"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "buyer-account-summary"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "invoice-buyer-summary"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "credit-applications", selectedInvoiceId] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "audit"] }),
      ]);
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : l.warning),
  });
  const reversePayment = useMutation({
    mutationFn: () => {
      if (!selectedPayment || !selectedSalesInvoice) throw new Error("Select a valid original payment");
      return apiPost<AnyRecord>(
        "/commercial/v1/sale-payments/" + encodeURIComponent(selectedPayment.id) + "/reversals",
        {
          amount_dt: tndInputToDinars(reversalAmount),
          expected_invoice_version: selectedSalesInvoice.version,
          reversal_date: reversalDate,
          reason: reversalReason.trim(),
          evidence_reference: reversalEvidenceReference.trim() || null,
          idempotency_key: reversalKey,
        },
      );
    },
    onSuccess: async () => {
      toast.success(salesText.reversalSaved);
      setSelectedPaymentForReversal(""); setReversalAmount(""); setReversalReason(""); setReversalEvidenceReference("");
      setReversalKey(crypto.randomUUID());
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["commercial", "sales-invoices"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "buyers"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "buyer-account-summary"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "sale-payments", selectedInvoiceId] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "payment-reversals", selectedInvoiceId] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "invoice-buyer-summary", selectedInvoiceId] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "audit"] }),
      ]);
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : l.warning),
  });
  const receiveCustomerCustody = useMutation({
    mutationFn: (correctionReason?: string) => {
      const payload = {
        customer_phone: custodyCustomerPhone,
        receipt_date: custodyReceiptDate,
        variety_id: custodyVarietyId,
        quantity_kg: custodyReceiptQuantity,
        source_load_id: editingCustodyReceipt?.source_load_id ?? null,
        receiving_location_id: custodyReceivingLocationId,
        customer_acknowledgement_reference: custodyReceiptAck.trim(),
        source_reference: custodySourceReference.trim() || null,
        idempotency_key: custodyReceiptKey,
      };
      if (editingCustodyReceipt) {
        if (!correctionReason) throw new Error("A reason is required to correct a posted custody receipt");
        return apiPost<AnyRecord>(`/commercial/v1/customer-custody/receipts/${encodeURIComponent(editingCustodyReceipt.id)}/correct`, {
          expected_version: editingCustodyReceipt.version ?? 1,
          reason: correctionReason,
          replacement: payload,
        });
      }
      const items = Object.entries(custodySelectedLoads)
        .filter(([loadId, quantity]) => custodySourceLoads.some((load: AnyRecord) => load.id === loadId && Number(quantity) > 0 && Number(quantity) <= load.remaining_kg))
        .map(([source_load_id, quantity_kg]) => ({ source_load_id, quantity_kg }));
      if (!items.length) throw new Error(lang === "ar" ? "اختر حمولة واحدة على الأقل وأدخل كمية صحيحة" : "Sélectionnez au moins une charge et saisissez une quantité valide");
      return apiPost<AnyRecord[]>("/commercial/v1/customer-custody/receipts/batch", {
        customer_phone: custodyCustomerPhone,
        receipt_date: custodyReceiptDate,
        receiving_location_id: custodyReceivingLocationId,
        customer_acknowledgement_reference: custodyReceiptAck.trim(),
        source_reference: custodySourceReference.trim() || null,
        idempotency_key: custodyReceiptKey,
        items,
      });
    },
    onSuccess: async () => {
      toast.success(editingCustodyReceipt
        ? (lang === "ar" ? "تم حفظ التصحيح مع الاحتفاظ بالمستند السابق" : "Correction enregistrée; le document précédent est conservé")
        : (lang === "ar" ? "تم استلام زيتون الحريف وتسجيله كأمانة" : "Olives du client reçues en garde"));
      setEditingCustodyReceipt(null);
      setCustodyReceiptQuantity(""); setCustodySelectedLoads({}); setCustodyReceiptAck(""); setCustodySourceReference("");
      setCustodyReceiptKey(crypto.randomUUID());
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["commercial", "custody-receipts"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "custody-owners"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "custody-statement"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "lots"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "balances"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "movements"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "internal-movements"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "audit"] }),
      ]);
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : l.warning),
  });
  const directPurchaseLoad = useMutation({
    mutationFn: () => {
      const selected = directPurchaseSourceLoads.find((load: AnyRecord) => load.id === directPurchaseLoadId);
      if (!selected) throw new Error("Selected source load is no longer available");
      const amount = tndInputToDinars(directPurchaseAmount);
      const paid = parseTndInputToMillimes(directPurchasePaid) > 0 ? tndInputToDinars(directPurchasePaid) : null;
      return apiPost<AnyRecord>("/commercial/v1/customer-purchases/loads", {
        source_load_id: selected.id,
        receiving_location_id: directPurchaseLocationId,
        purchase_date: directPurchaseDate,
        customer_acknowledgement_reference: directPurchaseAck.trim(),
        agreed_amount: amount,
        initial_payment_amount: paid,
        initial_payment_method: paid ? directPurchaseMethod : null,
        initial_payment_reference: paid && directPurchaseMethod !== "CASH" ? directPurchaseReference.trim() : null,
        initial_payment_date: paid ? directPurchaseDate : null,
        idempotency_key: directPurchaseKey,
      });
    },
    onSuccess: async (result) => {
      toast.success((lang === "ar" ? "تم شراء الحمولة " : "Charge achetée : ") + result.source_load_code + " → " + result.gs_traceability_code + " · " + value(result.purchase_document_number));
      setDirectPurchaseLoadId(""); setDirectPurchaseAck(""); setDirectPurchaseAmount(""); setDirectPurchasePaid(""); setDirectPurchaseReference(""); setDirectPurchaseKey(crypto.randomUUID());
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["loads"] }),
        queryClient.invalidateQueries({ queryKey: ["clients"] }),
        queryClient.invalidateQueries({ queryKey: ["client"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "lots"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "balances"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "movements"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "internal-movements"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "oil-purchases"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "custody-receipts"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "audit"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "custody-client-history", directPurchaseCustomerPhone] }),
      ]);
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : l.warning),
  });
  const cancelCustodyReceipt = useMutation({
    mutationFn: ({ item, reason }: { item: AnyRecord; reason: string }) =>
      apiPost<AnyRecord>(`/commercial/v1/customer-custody/receipts/${encodeURIComponent(item.id)}/cancel`, {
        expected_version: item.version ?? 1,
        reason,
      }),
    onSuccess: async () => {
      toast.success(lang === "ar" ? "أُلغي الاستلام بقيد عكسي محفوظ في سجل المخزون" : "Réception annulée par une écriture compensatoire conservée");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["commercial", "custody-receipts"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "custody-statement"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "lots"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "balances"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "movements"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "internal-movements"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "audit"] }),
      ]);
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : l.warning),
  });
  const releaseCustomerCustody = useMutation({
    mutationFn: (correctionReason?: string) => {
      const selectedOwner = (custodyOwners.data ?? []).find((item) => item.id === pickupCustomerId);
      if (!selectedOwner) throw new Error("Customer is no longer available");
      const balance = (balances.data ?? []).find((item) => item.lot_id + "::" + item.location_id === pickupBalanceKey);
      const payload = editingCustodyRelease
        ? {
            customer_id: editingCustodyRelease.customer_id,
            release_date: pickupDate,
            oil_lot_id: editingCustodyRelease.oil_lot_id,
            source_tank_id: editingCustodyRelease.source_tank_id,
            quantity_kg: pickupQuantity,
            customer_acknowledgement_reference: pickupAck.trim(),
            reason: pickupReason.trim(),
            idempotency_key: pickupKey,
          }
        : balance ? {
            customer_id: selectedOwner.id,
            release_date: pickupDate,
            oil_lot_id: balance.lot_id,
            source_tank_id: balance.location_id,
            quantity_kg: pickupQuantity,
            customer_acknowledgement_reference: pickupAck.trim(),
            reason: pickupReason.trim(),
            idempotency_key: pickupKey,
          } : null;
      if (!payload) throw new Error("Customer stock balance is no longer available");
      if (editingCustodyRelease) {
        if (!correctionReason) throw new Error("A reason is required to correct a posted custody release");
        return apiPost<AnyRecord>(`/commercial/v1/customer-custody/releases/${encodeURIComponent(editingCustodyRelease.id)}/correct`, {
          expected_version: editingCustodyRelease.version ?? 1,
          reason: correctionReason,
          replacement: payload,
        });
      }
      return apiPost<AnyRecord>("/commercial/v1/customer-custody/releases", payload);
    },
    onSuccess: async () => {
      toast.success(editingCustodyRelease
        ? (lang === "ar" ? "تم حفظ تصحيح التسليم مع الاحتفاظ بالمستند السابق" : "Correction enregistrée; le document précédent est conservé")
        : (lang === "ar" ? "تم تسليم زيت الحريف وتخفيض المخزون" : "Huile du client restituée et stock débité"));
      setEditingCustodyRelease(null);
      setPickupQuantity(""); setPickupAck(""); setPickupReason(""); setPickupBalanceKey("");
      setPickupKey(crypto.randomUUID());
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["commercial", "custody-releases"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "custody-statement"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "balances"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "movements"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "lots"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "internal-movements"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "audit"] }),
      ]);
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : l.warning),
  });
  const cancelCustodyRelease = useMutation({
    mutationFn: ({ item, reason }: { item: AnyRecord; reason: string }) =>
      apiPost<AnyRecord>(`/commercial/v1/customer-custody/releases/${encodeURIComponent(item.id)}/cancel`, {
        expected_version: item.version ?? 1,
        reason,
      }),
    onSuccess: async () => {
      toast.success(lang === "ar" ? "أُلغي التسليم بقيد عكسي محفوظ في سجل المخزون" : "Restitution annulée par une écriture compensatoire conservée");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["commercial", "custody-releases"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "custody-statement"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "balances"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "movements"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "lots"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "internal-movements"] }),
        queryClient.invalidateQueries({ queryKey: ["commercial", "audit"] }),
      ]);
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : l.warning),
  });
  const beginCustodyReceiptEdit = (item: AnyRecord) => {
    setEditingCustodyReceipt(item);
    setCustodyCustomerPhone(item.customer_phone ?? "");
    setCustodyReceiptDate(String(item.receipt_date ?? "").slice(0, 10));
    setCustodyVarietyId(item.variety_id ?? "");
    setCustodyReceiptQuantity(String(item.quantity_kg?.$numberDecimal ?? item.quantity_kg ?? ""));
    setCustodyReceivingLocationId(item.receiving_location_id ?? "");
    setCustodyReceiptAck(item.customer_acknowledgement_reference ?? "");
    setCustodySourceReference(item.source_reference ?? "");
    setCustodyReceiptKey(crypto.randomUUID());
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const beginCustodyReleaseEdit = (item: AnyRecord) => {
    setEditingCustodyRelease(item);
    setPickupCustomerId(item.customer_id ?? "");
    setPickupDate(String(item.release_date ?? "").slice(0, 10));
    setPickupBalanceKey(item.oil_lot_id + "::" + item.source_tank_id);
    setPickupQuantity(String(item.quantity_kg?.$numberDecimal ?? item.quantity_kg ?? ""));
    setPickupAck(item.customer_acknowledgement_reference ?? "");
    setPickupReason(item.reason ?? "");
    setPickupKey(crypto.randomUUID());
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const bootstrap = useMutation({
    mutationFn: () => apiPost<CommercialStatus>("/commercial/v1/bootstrap"),
    onSuccess: async () => {
      toast.success(l.bootstrapSuccess);
      await queryClient.invalidateQueries({ queryKey: ["commercial"] });
    },
    onError: () => toast.error(l.bootstrapError),
  });

  const totalOlives = useMemo(() => (balances.data ?? []).filter((b) => b.product_kind === "OLIVE").reduce((sum, b) => sum + Number(b.quantity_kg ?? 0), 0), [balances.data]);
  const totalOil = useMemo(() => (balances.data ?? []).filter((b) => b.product_kind === "OIL").reduce((sum, b) => sum + Number(b.quantity_kg ?? 0), 0), [balances.data]);
  const qualityPending = (lots.data ?? []).filter((lot) => lot.product_kind === "OIL" && lot.quality_status !== "RELEASED").length;
  const canPostStock = permissions.data?.permissions.includes("commercial.post_stock") === true;
  const canRecordLab = permissions.data?.permissions.includes("commercial.lab_record") === true;
  const canCreatePreproductionSample = permissions.data?.permissions.includes("commercial.manage_preproduction_samples") === true;
  const canReviewQuality = permissions.data?.permissions.includes("commercial.quality_release") === true;
  // Laboratory analyses are restricted to preproduction samples only.
  const qualityOilLots = (lots.data ?? []).filter((lot) =>
    lot.product_kind === "OIL" && lot.status === "OPEN"
    && lot.lot_purpose === "PREPRODUCTION_SAMPLE"
    && ["PENDING", "REJECTED"].includes(String(lot.quality_status))
    && (lots.data ?? []).some((source) => source.id === lot.source_olive_lot_id
      && source.latest_preproduction_sample_id === lot.source_preproduction_sample_id)
  );
  const selectedQualityLot = qualityOilLots.find((lot) => lot.id === qualityLotId);
  const selectedQualitySourceLot = selectedQualityLot?.lot_purpose === "PREPRODUCTION_SAMPLE" && selectedQualityLot?.source_olive_lot_id
    ? (lots.data ?? []).find((lot) => lot.id === selectedQualityLot.source_olive_lot_id)
    : undefined;
  const qualitySampleReference = selectedQualitySourceLot?.batch_code ?? selectedQualityLot?.batch_code ?? sampleReference;
  const selectedOliveVariety = (varieties.data ?? []).find((variety) =>
    variety.id === (selectedQualitySourceLot?.variety_id ?? selectedQualityLot?.variety_id)
  );
  const selectedOliveType = selectedOliveVariety
    ? (lang === "ar" ? (selectedOliveVariety.name_ar || selectedOliveVariety.name_fr) : selectedOliveVariety.name_fr || selectedOliveVariety.name_ar)
    : (lang === "ar"
      ? (selectedQualitySourceLot?.variety_name_ar || selectedQualitySourceLot?.variety_name || selectedQualitySourceLot?.variety_name_fr || selectedQualityLot?.variety_name_ar || selectedQualityLot?.variety_name || selectedQualityLot?.variety_name_fr || "")
      : (selectedQualitySourceLot?.variety_name_fr || selectedQualitySourceLot?.variety_name || selectedQualitySourceLot?.variety_name_ar || selectedQualityLot?.variety_name_fr || selectedQualityLot?.variety_name || selectedQualityLot?.variety_name_ar || ""));
  const liveOilClassification = oilAcidity.trim() === "" || !Number.isFinite(Number(oilAcidity))
    ? ""
    : Number(oilAcidity) <= 0.8
      && (oilPeroxide === "" || (Number.isFinite(Number(oilPeroxide)) && Number(oilPeroxide) <= 20))
      && (oilK232 === "" || (Number.isFinite(Number(oilK232)) && Number(oilK232) <= 2.5))
      && (oilK270 === "" || (Number.isFinite(Number(oilK270)) && Number(oilK270) <= 0.22))
        ? "extra_vierge"
        : Number(oilAcidity) <= 2
          && (oilPeroxide === "" || (Number.isFinite(Number(oilPeroxide)) && Number(oilPeroxide) <= 20))
          && (oilK232 === "" || (Number.isFinite(Number(oilK232)) && Number(oilK232) <= 2.6))
          && (oilK270 === "" || (Number.isFinite(Number(oilK270)) && Number(oilK270) <= 0.25))
            ? "vierge" : "lampante";
  const liveOilClassificationLabel = liveOilClassification === "extra_vierge" ? l.extraVirgin
    : liveOilClassification === "vierge" ? l.virgin
      : liveOilClassification === "lampante" ? l.lampante : (lang === "ar" ? "بانتظار النتائج" : "En attente des résultats");

  const configuredMillName = String(millSettings.data?.mill_name ?? laboratoryName ?? "").trim();
  const configuredLaboratoryName = configuredMillName
    ? (/^labo\b/i.test(configuredMillName) ? configuredMillName : `Labo ${configuredMillName}`)
    : "Labo Oroverde";
  const canOpenQualityAssessment = (assessment: AnyRecord) => {
    const lot = (lots.data ?? []).find((item) => item.id === assessment.oil_lot_id);
    // Once an independent quality decision has been recorded, the assessment is immutable in the UI.
    return Boolean(canRecordLab && lot && lot.last_quality_assessment_id === assessment.id
      && assessment.status === "AWAITING_INDEPENDENT_REVIEW"
      && (assessment.created_by === me.data?.id || isAdmin));
  };
  const reviewableAssessments = (quality.data ?? []).filter((assessment) => {
    const lot = (lots.data ?? []).find((item) => item.id === assessment.oil_lot_id);
    return assessment.status === "AWAITING_INDEPENDENT_REVIEW"
      && lot?.status === "OPEN"
      && lot?.last_quality_assessment_id === assessment.id
      && ["PENDING", "REJECTED"].includes(String(lot?.quality_status));
  });
  const selectedReviewAssessment = (quality.data ?? []).find((assessment) => assessment.id === reviewAssessmentId);
  const selectedReviewLot = selectedReviewAssessment ? (lots.data ?? []).find((lot) => lot.id === selectedReviewAssessment.oil_lot_id) : undefined;
  const selectedReviewSourceLot = selectedReviewLot?.source_olive_lot_id
    ? (lots.data ?? []).find((lot) => lot.id === selectedReviewLot.source_olive_lot_id)
    : undefined;
  const selectedReviewOwner = selectedReviewSourceLot?.owner
    ?? (balances.data ?? []).find((balance) => balance.lot_id === selectedReviewSourceLot?.id && Number(balance.quantity_kg) > 0)?.owner;
  const selectedReviewCustomer = selectedReviewOwner?.kind === "CUSTOMER"
    ? ((custodyClients.data ?? []).find((client) => client.id === selectedReviewOwner.customer_id)?.client_name
      ?? (custodyClients.data ?? []).find((client) => client.id === selectedReviewOwner.customer_id)?.name
      ?? (custodyOwners.data ?? []).find((customer) => customer.id === selectedReviewOwner.customer_id)?.client_name
      ?? (custodyOwners.data ?? []).find((customer) => customer.id === selectedReviewOwner.customer_id)?.name
      ?? selectedReviewOwner.customer_name
      ?? selectedReviewOwner.customer_id)
    : (selectedReviewSourceLot?.customer_name ?? selectedReviewSourceLot?.client_name);
  const reviewCustomerName = selectedReviewCustomer || "—";
  const handleQualityQrScan = useCallback((scannedValue: string) => {
    const scanned = scannedValue.trim();
    let certificateId = "";
    let purchaseCode = scanned;
    try {
      const parsed = new URL(scanned);
      const certificateMatch = parsed.pathname.match(/\/commercial\/certificate\/([^/]+)/i);
      if (certificateMatch) certificateId = decodeURIComponent(certificateMatch[1]);
      purchaseCode = parsed.searchParams.get("code")?.trim() || purchaseCode;
    } catch {
      // A printed QR may contain the raw purchase traceability code instead of a URL.
    }
    const match = reviewableAssessments.find((assessment) =>
      (certificateId && assessment.id === certificateId)
      || String(assessment.sample_reference ?? "").trim().toLowerCase() === purchaseCode.toLowerCase()
      || String(assessment.batch_code ?? "").trim().toLowerCase() === purchaseCode.toLowerCase()
      || String((lots.data ?? []).find((lot) => lot.id === assessment.oil_lot_id)?.batch_code ?? "").trim().toLowerCase() === purchaseCode.toLowerCase()
    );
    if (!match) {
      toast.error(lang === "ar" ? "لم يتم العثور على تحليل ينتظر قرار الجودة لهذا الرمز. تأكد من أن الشهادة تخص دفعة تنتظر المراجعة." : "Aucune analyse en attente de décision qualité ne correspond à ce QR code.");
      return;
    }
    setReviewAssessmentId(match.id);
    toast.success(lang === "ar" ? "تم العثور على التحليل واختياره للمراجعة." : "Analyse trouvée et sélectionnée pour la revue.");
  }, [reviewableAssessments, lots.data, lang]);

  const displayOwnerLabel = (owner: AnyRecord | undefined) => {
    if (owner?.kind !== "CUSTOMER") return ownerLabel(owner, l);
    const custodyOwner = (custodyOwners.data ?? []).find((item) => item.id === owner.customer_id);
    return `${l.customer}: ${custodyOwner?.client_name ?? owner.customer_id}`;
  };
  const currentOwnersForLot = (lot: AnyRecord) => {
    const owners = Array.from(new Map<string, string>((balances.data ?? [])
      .filter((balance) => balance.lot_id === lot.id && Number(balance.quantity_kg) > 0)
      .map((balance): [string, string] => [ownerIdentity(balance.owner), displayOwnerLabel(balance.owner)])).values());
    return owners.length ? owners.join(" / ") : "—";
  };
  const currentStockQuantityForLot = (lot: AnyRecord) => (balances.data ?? [])
    .filter((balance) => balance.lot_id === lot.id)
    .reduce((total, balance) => total + Number(balance.quantity_kg ?? 0), 0);

  const tankOilStocks = (tanks.data ?? []).filter((tank) => tank.active !== false).map((tank, index) => {
    const quantity = (balances.data ?? [])
      .filter((balance) => balance.product_kind === "OIL" && balance.location_id === tank.id)
      .reduce((sum, balance) => sum + Number(balance.quantity_kg ?? 0), 0);
    return { tank, index, quantity };
  });
  const maxFlexibleTankStock = Math.max(1, ...tankOilStocks.map((item) => item.quantity));

  const activeSaleTankIds = new Set((tanks.data ?? [])
    .filter((tank) => tank.active && (tank.role ?? "NORMAL") === "NORMAL")
    .map((tank) => tank.id));
  // Sale stock is based on every positive mill-owned oil balance in an
  // active normal tank. Lot status/purpose/quality restrictions are not applied.
  const saleTankBalances = (balances.data ?? []).filter((balance) =>
    balance.product_kind === "OIL" && balance.owner?.kind === "MILL"
    && Number(balance.quantity_kg) > 0 && activeSaleTankIds.has(balance.location_id)
  );
  const saleTankOptions = Array.from(new Set(saleTankBalances.map((balance) => balance.location_id)))
    .map((locationId) => ({
      locationId,
      tank: (tanks.data ?? []).find((item) => item.id === locationId),
      quantity: saleTankBalances.filter((balance) => balance.location_id === locationId)
        .reduce((sum, balance) => sum + Number(balance.quantity_kg ?? 0), 0),
    }))
    .filter((option) => option.tank);

  const availableOliveBalances: AnyRecord[] = (balances.data ?? []).filter((balance: AnyRecord) =>
    balance.product_kind === "OLIVE" && Number(balance.quantity_kg) > 0
    && (lots.data ?? []).some((lot: AnyRecord) => lot.id === balance.lot_id && lot.status === "OPEN")
  );
  const availableTrialBalances = availableOliveBalances.filter((balance) =>
    (locations.data ?? []).some((location) => location.id === balance.location_id && location.active && ["OLIVE_STORAGE", "STAGING"].includes(location.kind))
  );
  const eligibleProductionBalances = availableOliveBalances.filter((balance) =>
    (lots.data ?? []).some((lot) => lot.id === balance.lot_id && lot.preproduction_quality_status === "RELEASED"
      && !!lot.preproduction_sample_id && !!lot.preproduction_quality_assessment_id && lot.latest_preproduction_sample_id === lot.preproduction_sample_id)
  );

  const isCustomerOilPurchaseEligible = (oilLot: AnyRecord) => {
    if (!oilLot.source_production_id) return oilLot.quality_status === "RELEASED";
    const sourceOliveLot = (lots.data ?? []).find((item) => item.id === oilLot.source_olive_lot_id);
    return !!sourceOliveLot
      && sourceOliveLot.preproduction_quality_status === "RELEASED"
      && !!sourceOliveLot.preproduction_sample_id
      && !!sourceOliveLot.preproduction_quality_assessment_id;
  };
  const internalPurchaseCustomers = (custodyOwners.data ?? []).filter((owner) =>
    owner.active !== false && (balances.data ?? []).some((balance) => {
      if (balance.product_kind !== internalProductKind || Number(balance.quantity_kg) <= 0
        || balance.owner?.kind !== "CUSTOMER" || balance.owner.customer_id !== owner.id) return false;
      const lot = (lots.data ?? []).find((item) => item.id === balance.lot_id && item.status === "OPEN");
      if (!lot) return false;
      if (internalProductKind === "OIL") {
        const tank = (tanks.data ?? []).find((item) => item.id === balance.location_id && item.active);
        return lot.lot_purpose !== "PREPRODUCTION_SAMPLE" && !!tank
          && (tank.role ?? "NORMAL") === "NORMAL" && isCustomerOilPurchaseEligible(lot);
      }
      return (locations.data ?? []).some((item) => item.id === balance.location_id
        && item.active && ["OLIVE_STORAGE", "STAGING"].includes(item.kind));
    })
  );
  const availableInternalBalances = (balances.data ?? []).filter((balance) => {
    if (balance.product_kind !== internalProductKind || Number(balance.quantity_kg) <= 0) return false;
    if (internalMovementKind === "OWNERSHIP_TRANSFER") {
      if (!internalCustomerId || balance.owner?.kind !== "CUSTOMER" || balance.owner.customer_id !== internalCustomerId) return false;
    } else if (internalCustomerId && (balance.owner?.kind !== "CUSTOMER" || balance.owner.customer_id !== internalCustomerId)) return false;
    const lot = (lots.data ?? []).find((item) => item.id === balance.lot_id && item.status === "OPEN");
    if (!lot) return false;
    if (internalProductKind === "OIL") {
      if (lot.lot_purpose === "PREPRODUCTION_SAMPLE") return false;
      const tank = (tanks.data ?? []).find((item) => item.id === balance.location_id && item.active);
      if (!tank) return false;
      if (internalMovementKind === "OWNERSHIP_TRANSFER" && (tank.role ?? "NORMAL") !== "NORMAL") return false;
      if (tank.role === "QUARANTINE" && (internalMovementKind !== "TRANSFER" || lot.quality_status !== "RELEASED")) return false;
      if (internalMovementKind === "OWNERSHIP_TRANSFER" && balance.owner?.kind === "CUSTOMER" && !isCustomerOilPurchaseEligible(lot)) return false;
    } else if (!(locations.data ?? []).some((item) => item.id === balance.location_id
      && item.active && ["OLIVE_STORAGE", "STAGING"].includes(item.kind))) {
      return false;
    }
    return true;
  });
  const selectedInternalBalance = availableInternalBalances.find((balance) =>
    [balance.product_kind, balance.lot_id, balance.location_id, ownerIdentity(balance.owner)].join("::") === internalSourceBalanceKey
  );
  const internalDestinationLocations = internalProductKind === "OIL"
    ? (tanks.data ?? []).filter((item) => item.active && (item.role ?? "NORMAL") === "NORMAL")
    : (locations.data ?? []).filter((item) => item.active);
  const internalDestinationOwnerOptions = selectedInternalBalance?.owner?.kind === "CUSTOMER"
    ? [{ key: "MILL", label: l.mill }]
    : (custodyClients.data ?? []).flatMap((client) => {
        const existingOwner = (custodyOwners.data ?? []).find((owner) => owner.client_phone === client.phone);
        if (existingOwner && existingOwner.active === false) return [];
        return [{
          key: existingOwner ? "CUSTOMER:" + existingOwner.id : "CLIENT:" + client.phone,
          label: l.customer + ": " + client.client_name + " · " + client.phone,
        }];
      });

  const availableCustomerOilBalances = (balances.data ?? []).filter((balance) =>
    balance.product_kind === "OIL" && Number(balance.quantity_kg) > 0
    && balance.owner?.kind === "CUSTOMER" && balance.owner?.customer_id === pickupCustomerId
    && (tanks.data ?? []).some((tank) => tank.id === balance.location_id && tank.active && (tank.role ?? "NORMAL") === "NORMAL")
    && (lots.data ?? []).some((lot) => lot.id === balance.lot_id && lot.status === "OPEN" && lot.quality_status === "RELEASED")
  );
  const selectedPickupBalance = availableCustomerOilBalances.find((balance) => balance.lot_id + "::" + balance.location_id === pickupBalanceKey);
  const productionInputTotal = productionInputs.reduce((sum, line) => {
    const rawQuantity = String(line.quantity_kg ?? "").trim().replace(",", ".");
    const quantity = rawQuantity === "" ? 0 : Number(rawQuantity);
    return sum + (Number.isFinite(quantity) && quantity > 0 ? quantity : 0);
  }, 0);
  const productionRate = productionInputTotal > 0 && Number(productionOutputKg) >= 0
    ? (Number(productionOutputKg) / productionInputTotal) * 100 : 0;


  // Operational sequence: supplier → olive intake/purchase → lot tracking → pressing → oil storage → quality → movements → delivery/sale.
  const tabs: { id: TabKey; label: string; icon: typeof Warehouse }[] = [
    { id: "procurement", label: lang === "ar" ? "المشتريات" : "Achats", icon: ShoppingBasket },

    { id: "production", label: l.productionTab, icon: Factory },
    { id: "transfers", label: l.internalMovementsTab, icon: RefreshCw },
    { id: "sales", label: lang === "ar" ? "المبيعات والفواتير" : "Ventes/Factures", icon: ShoppingCart },
    
    { id: "accounting", label: lang === "ar" ? "المحاسبة" : "Comptabilité", icon: Calculator },
    // Supporting/setup sections are grouped after the operational flow.
  ];

  const printOilPurchaseStatement = () => {
    const statement = document.querySelector<HTMLElement>(".oil-purchase-statement-print");
    if (!statement) {
      window.alert(lang === "ar" ? "لا يوجد كشف حساب جاهز للطباعة." : "Aucun relevé n’est prêt à être imprimé.");
      return;
    }

    const printWindow = window.open("", "_blank");
    if (!printWindow) {
      window.alert(lang === "ar" ? "يرجى السماح بفتح النوافذ المنبثقة لإتمام الطباعة." : "Autorisez les fenêtres contextuelles pour imprimer le relevé.");
      return;
    }

    // Build a self-contained print document: do not depend on app CSS assets
    // or on visibility/overflow rules inherited from the full application.
    const clone = statement.cloneNode(true) as HTMLElement;
    const sourceNodes = [statement, ...Array.from(statement.querySelectorAll<HTMLElement>("*"))];
    const cloneNodes = [clone, ...Array.from(clone.querySelectorAll<HTMLElement>("*"))];
    sourceNodes.forEach((sourceNode, index) => {
      const targetNode = cloneNodes[index];
      if (!targetNode) return;
      const computed = window.getComputedStyle(sourceNode);
      const inlineStyles = Array.from(computed)
        .map((property) => `${property}:${computed.getPropertyValue(property)}`)
        .join(";");
      targetNode.setAttribute("style", inlineStyles);
      targetNode.removeAttribute("class");
    });

    clone.querySelectorAll("img").forEach((img) => {
      img.style.maxWidth = "100%";
      img.style.objectFit = "contain";
    });

    printWindow.document.open();
    printWindow.document.write(`<!doctype html>
      <html lang="${lang === "ar" ? "ar" : "fr"}">
        <head>
          <meta charset="utf-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1" />
          <title>${lang === "ar" ? "كشف حساب الحريف" : "Relevé de compte client"}</title>
          <style>
            @page { size: A4 portrait; margin: 5mm 5mm 5mm 5mm !important; }
            html, body { margin: 0; padding: 0; background: #fff; color: #111; font-family: Arial, sans-serif; }
            body { width: 100%; }
            .print-document { display: block; width: 100%; }
            table { width: 100% !important; min-width: 0 !important; table-layout: fixed; border-collapse: collapse; }
            th, td { border: 1px solid #d6d3d1 !important; padding: 5px !important; color: #111 !important; overflow-wrap: anywhere; }
            tr { break-inside: avoid; }
            img { max-height: 64px; }
          </style>
        </head>
        <body><main class="print-document"></main></body>
      </html>`);
    printWindow.document.querySelector("main")?.appendChild(clone);
    printWindow.document.close();

    const printWhenReady = async () => {
      try {
        await printWindow.document.fonts.ready;
        const images = Array.from(printWindow.document.images);
        await Promise.all(images.map((image) => {
          if (image.complete) return Promise.resolve();
          return new Promise<void>((resolve) => {
            image.addEventListener("load", () => resolve(), { once: true });
            image.addEventListener("error", () => resolve(), { once: true });
          });
        }));
      } catch {
        // Printing should still proceed if a font or image cannot be loaded.
      }
      printWindow.focus();
      printWindow.print();
    };
    void printWhenReady();
  };

  const printSupplierStatement = () => {
    const statement = document.querySelector<HTMLElement>(".supplier-statement-print");
    if (!statement || !supplierStatement.data) {
      window.alert(lang === "ar" ? "لا يوجد كشف حساب جاهز للطباعة." : "Aucun relevé fournisseur n’est prêt à être imprimé.");
      return;
    }

    const printWindow = window.open("", "_blank");
    if (!printWindow) {
      window.alert(lang === "ar" ? "يرجى السماح بفتح النوافذ المنبثقة لإتمام الطباعة." : "Autorisez les fenêtres contextuelles pour imprimer le relevé.");
      return;
    }

    // Print only the supplier statement in a self-contained document.
    const clone = statement.cloneNode(true) as HTMLElement;
    const sourceNodes = [statement, ...Array.from(statement.querySelectorAll<HTMLElement>("*"))];
    const cloneNodes = [clone, ...Array.from(clone.querySelectorAll<HTMLElement>("*"))];
    sourceNodes.forEach((sourceNode, index) => {
      const targetNode = cloneNodes[index];
      if (!targetNode) return;
      const computed = window.getComputedStyle(sourceNode);
      const inlineStyles = Array.from(computed)
        .map((property) => `${property}:${computed.getPropertyValue(property)}`)
        .join(";");
      targetNode.setAttribute("style", inlineStyles);
      targetNode.removeAttribute("class");
    });

    printWindow.document.open();
    printWindow.document.write(`<!doctype html>
      <html lang="${lang === "ar" ? "ar" : "fr"}">
        <head>
          <meta charset="utf-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1" />
          <title>${lang === "ar" ? "كشف حساب المزوّد" : "Relevé de compte fournisseur"}</title>
          <style>
            @page { size: A4 portrait; margin: 8mm; }
            html, body { margin: 0; padding: 0; background: #fff; color: #111; font-family: Arial, sans-serif; }
            body { width: 100%; }
            main { display: block; width: 100%; }
            table { width: 100% !important; min-width: 0 !important; table-layout: fixed; border-collapse: collapse; }
            th, td { border: 1px solid #d6d3d1 !important; padding: 5px !important; color: #111 !important; overflow-wrap: anywhere; }
            tr { break-inside: avoid; }
          </style>
        </head>
        <body><main></main></body>
      </html>`);
    printWindow.document.querySelector("main")?.appendChild(clone);
    printWindow.document.close();

    const printWhenReady = async () => {
      try {
        await printWindow.document.fonts.ready;
      } catch {
        // Continue even if a font cannot be loaded.
      }
      printWindow.focus();
      printWindow.print();
    };
    void printWhenReady();
  };

  return (
    <div className={`commercial-workspace mx-auto max-w-7xl space-y-6 ${embeddedStockView ? "commercial-embedded-stock" : ""}`} dir={lang === "ar" ? "rtl" : "ltr"}>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-heading text-3xl font-bold tracking-tight text-stone-900 md:text-4xl">{tab === "overview" ? l.title : tab === "procurement" && procurementView === "purchases" ? (lang === "ar" ? "شراء الزيتون من المزوّدين" : "Achat d’olives auprès des fournisseurs") : tab === "procurement" && procurementView === "customer-purchases" ? (lang === "ar" ? "شراء الزيتون من الحرفاء" : "Achat d’olives auprès des Clients") : tab === "procurement" && procurementView === "supplier-oil-purchases" ? (lang === "ar" ? "شراء زيت من المزوّدين" : "Achat d’huile auprès des fournisseurs") : (tabs.find((item) => item.id === tab)?.label ?? l.title)}</h1>
          {tab === "overview" && <p className="mt-2 max-w-3xl text-sm text-stone-500 md:text-base">{l.subtitle}</p>}
        </div>
        <div className="flex items-center gap-2">
          

        </div>
      </div>

      {tab === "procurement" && <div className="sticky top-0 z-40 -mx-1 flex flex-wrap gap-2 rounded-xl border border-stone-200 bg-white/95 p-2 shadow-md backdrop-blur supports-[backdrop-filter]:bg-white/90" role="tablist" aria-label={lang === "ar" ? "أقسام المشتريات" : "Sections des achats"}>
        <Button type="button" size="sm" variant={procurementView === "suppliers" ? "default" : "outline"} role="tab" aria-selected={procurementView === "suppliers"} onClick={() => selectTab("suppliers")}><Truck className="mr-2 size-4" />{l.suppliers}</Button>
        <Button type="button" size="sm" variant={procurementView === "purchases" ? "default" : "outline"} role="tab" aria-selected={procurementView === "purchases"} onClick={() => selectTab("purchases")}><ShoppingBasket className="mr-2 size-4" />{l.purchasesTab}</Button>
        {isAdmin && <Button type="button" size="sm" variant={procurementView === "supplier-oil-purchases" ? "default" : "outline"} role="tab" aria-selected={procurementView === "supplier-oil-purchases"} onClick={() => selectTab("supplier-oil-purchases")}><Droplet className="mr-2 size-4" />{lang === "ar" ? "شراء زيت" : "Achat d’huile"}</Button>}
        <Button type="button" size="sm" variant={procurementView === "customer-purchases" ? "default" : "outline"} role="tab" aria-selected={procurementView === "customer-purchases"} onClick={() => selectTab("customer-purchases")}><ShoppingCart className="mr-2 size-4" />{lang === "ar" ? "شراء من الحرفاء" : "Achat auprès des Clients"}</Button>
      </div>}

      {status.isError && (
        <div className="flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-950">
          <AlertTriangle className="mt-0.5 size-5 shrink-0" />
          <div className="text-sm">{l.warning} {String((status.error as Error)?.message ?? "")}</div>
        </div>
      )}

      {tab === "overview" && <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Card className="commercial-card commercial-card--green"><CardHeader className="pb-1"><div className="flex items-center justify-between gap-2"><CardDescription>{l.season}</CardDescription><Activity className="commercial-card-icon size-6" /></div><CardTitle className="text-2xl" dir="ltr">{value(status.data?.season_code)}</CardTitle></CardHeader></Card>
        <button type="button" onClick={() => setShowTankLevels((open) => !open)} aria-expanded={showTankLevels} aria-controls="commercial-tank-levels" className="w-full rounded-xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:ring-offset-2"><Card className="commercial-card commercial-card--blue transition-shadow hover:shadow-md"><CardHeader className="pb-1"><div className="flex items-center justify-between gap-2"><CardDescription>{l.tanksCount}</CardDescription><Warehouse className="commercial-card-icon size-6" /></div><CardTitle className="text-2xl">{status.data?.tanks_provisioned ?? "—"}/9</CardTitle><CardDescription className="text-xs">{showTankLevels ? (lang === "ar" ? "انقر لإخفاء مستويات الزيت" : "Cliquer pour masquer les niveaux") : (lang === "ar" ? "انقر لعرض مستويات الزيت" : "Cliquer pour afficher les niveaux")}</CardDescription></CardHeader></Card></button>
        <Card className="commercial-card commercial-card--teal"><CardHeader className="pb-1"><div className="flex items-center justify-between gap-2"><CardDescription>{l.locations}</CardDescription><MapPin className="commercial-card-icon size-6" /></div><CardTitle className="text-2xl">{status.data?.active_olive_locations ?? "—"}</CardTitle></CardHeader></Card>
        <Card className="commercial-card commercial-card--amber"><CardHeader className="pb-1"><div className="flex items-center justify-between gap-2"><CardDescription>{l.counters}</CardDescription><ClipboardList className="commercial-card-icon size-6" /></div><CardTitle className="text-2xl">{status.data?.season_counters_provisioned ?? "—"}/18</CardTitle></CardHeader></Card>
      </div>}

      {tab === "overview" && ready && showTankLevels && <div id="commercial-tank-levels"><Card className="commercial-card commercial-card--blue">
        <CardHeader className="pb-2">
          <CardTitle>{lang === "ar" ? "مستوى الزيت في الخزانات" : "Niveau d’huile dans les cuves"}</CardTitle>
          <CardDescription>{lang === "ar" ? "كمية الزيت الحالية في كل خزان" : "Quantité d’huile actuellement stockée dans chaque cuve"}</CardDescription>
        </CardHeader>
        <CardContent>
          {tanks.isLoading || balances.isLoading ? (
            <p className="py-6 text-center text-sm text-muted-foreground">{lang === "ar" ? "جار تحميل مستويات الخزانات…" : "Chargement des niveaux des cuves…"}</p>
          ) : tankOilStocks.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">{l.noRows}</p>
          ) : (
            <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-9">
              {tankOilStocks.map(({ tank, index, quantity }) => {
                const capacity = Number(tank.capacity_kg ?? 0);
                const fillPercent = Math.max(0, Math.min(100, capacity > 0 ? quantity / capacity * 100 : quantity / maxFlexibleTankStock * 100));
                const tankLabel = String(tank.code ?? tank.name ?? (index + 1));
                return (
                  <button type="button" key={tank.id} onClick={() => setSelectedOverviewTankId((current) => current === tank.id ? "" : tank.id)} aria-pressed={selectedOverviewTankId === tank.id} className={`flex min-w-0 flex-col items-center gap-2 rounded-xl border px-2 pt-3 pb-2 text-left transition-all ${selectedOverviewTankId === tank.id ? "border-green-500 bg-green-100 shadow-md ring-2 ring-green-300 dark:border-green-400 dark:bg-green-950/40" : "border-sky-100 bg-sky-50/70 hover:border-sky-300 dark:border-sky-900/60 dark:bg-slate-900/50"}` } title={`${tankLabel}: ${number(quantity)} L${capacity > 0 ? ` / ${number(capacity)} L` : ""}`}>
                    <div className="flex h-36 w-full max-w-16 items-end overflow-hidden rounded-t-lg rounded-b-md border border-sky-200 bg-white shadow-inner dark:border-slate-700 dark:bg-slate-950">
                      <div className={`w-full rounded-t-sm ${selectedOverviewTankId === tank.id ? "bg-gradient-to-t from-green-700 via-green-500 to-lime-300" : "bg-gradient-to-t from-sky-700 via-cyan-500 to-cyan-300"} transition-[height] duration-700 ease-out`} style={{ height: `${fillPercent}%`, minHeight: quantity > 0 ? "4px" : "0" }} />
                    </div>
                    <span className="w-full truncate text-center text-sm font-bold text-slate-800 dark:text-slate-100">{lang === "ar" ? "خزان" : "Cuve"} {tankLabel}</span>
                    <span className="text-xs font-semibold tabular-nums text-sky-800 dark:text-sky-300">{number(quantity)} L</span>
                    {capacity > 0 && <span className="text-[10px] tabular-nums text-muted-foreground">{Math.round(fillPercent)}%</span>}
                  </button>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card></div>}


      {tab === "overview" && ready && selectedOverviewTankId && (() => {
        const tank = (tanks.data ?? []).find((item) => item.id === selectedOverviewTankId);
        if (!tank) return null;
        const purchaseForLot = (lot: AnyRecord | undefined) => lot ? purchaseRows.find((purchase) => purchase.id === lot.source_purchase_id || (purchase.batch_code && purchase.batch_code === lot.batch_code) || (purchase.batch_codes ?? []).includes(lot.batch_code)) : undefined;
        const purchaseForOilLot = (oilLot: AnyRecord | undefined) => {
          if (!oilLot) return undefined;
          const direct = purchaseForLot(oilLot);
          if (direct) return direct;
          const production = (tankHistoryProduction.data ?? []).find((run) => run.id === oilLot.source_production_id);
          const oliveLot = (lots.data ?? []).find((lot) => lot.id === production?.source_olive_lot_id || lot.id === production?.source_lot_id);
          return purchaseForLot(oliveLot);
        };
        const supplierRecordForPurchase = (purchase: AnyRecord | undefined) => purchase ? supplierRows.find((supplier) => supplier.id === purchase.supplier_id) : undefined;
        const supplierNameForPurchase = (purchase: AnyRecord | undefined) => supplierRecordForPurchase(purchase)?.name ?? purchase?.supplier_name ?? "—";
        const supplierPhoneForPurchase = (purchase: AnyRecord | undefined) => supplierRecordForPurchase(purchase)?.phone ?? purchase?.supplier_phone ?? "—";
        const joinUnique = (items: unknown[]) => [...new Set(items.map((item) => String(item ?? "").trim()).filter((item) => item && item !== "—"))].join(", ") || "—";
        const productionRows = (tankHistoryProduction.data ?? []).filter((run) => run.output_tank_id === tank.id).map((run) => {
          const inputLotIds = [run.input_lot_id, run.source_lot_id, ...(Array.isArray(run.input_lot_ids) ? run.input_lot_ids : []), ...(Array.isArray(run.consumed_lot_ids) ? run.consumed_lot_ids : []), ...(Array.isArray(run.inputs) ? run.inputs.map((input: AnyRecord) => input.lot_id ?? input.olive_lot_id) : [])].filter(Boolean);
          const sourceLots = (lots.data ?? []).filter((lot) => inputLotIds.includes(lot.id));
          const sourcePurchases = sourceLots.map(purchaseForLot).filter(Boolean) as AnyRecord[];
          const fallbackPurchase = purchaseRows.find((purchase) => purchase.batch_code === run.batch_code || (purchase.batch_codes ?? []).includes(run.batch_code));
          const linkedPurchases = sourcePurchases.length ? sourcePurchases : (fallbackPurchase ? [fallbackPurchase] : []);
          const purchaseCodes = linkedPurchases.map((purchase) => purchase.batch_codes?.join(", ") || purchase.batch_code || purchase.document_number).filter(Boolean).join(", ") || sourceLots.map((lot) => lot.batch_code).filter(Boolean).join(", ");
          const supplierNames = joinUnique(linkedPurchases.map(supplierNameForPurchase));
          const supplierPhones = joinUnique(linkedPurchases.map(supplierPhoneForPurchase));
          return { id: "production-" + run.id, date: run.production_date ?? run.created_at, type: lang === "ar" ? "إنتاج" : "Production", reference: run.document_number ?? run.batch_code, purchase: purchaseCodes, supplier: supplierNames, supplierPhone: supplierPhones, buyer: "—", olives: Number(run.total_olive_input_kg ?? run.input_quantity_kg ?? run.total_input_kg ?? 0), oil: Number(run.output_quantity_liters ?? run.actual_oil_output_kg ?? run.output_quantity_kg ?? 0), detail: run.status };
        });
        const salesRows = (tankHistorySales.data ?? []).filter((sale) => sale.source_tank_id === tank.id).map((sale) => {
          const allocations = Array.isArray(sale.dispatch_allocations) ? sale.dispatch_allocations : [];
          const allocatedOilLots = allocations.map((allocation: AnyRecord) => (lots.data ?? []).find((item) => item.id === allocation.lot_id || item.batch_code === allocation.batch_code)).filter(Boolean) as AnyRecord[];
          const fallbackOilLot = (lots.data ?? []).find((item) => item.batch_code === sale.batch_code || item.id === sale.oil_lot_id || item.id === sale.lot_id);
          const sourcePurchases = (allocatedOilLots.length ? allocatedOilLots : (fallbackOilLot ? [fallbackOilLot] : [])).map(purchaseForOilLot).filter(Boolean) as AnyRecord[];
          const buyer = (buyers.data ?? []).find((item) => item.id === sale.buyer_id);
          return { id: "sale-" + sale.id, date: sale.sale_date ?? sale.created_at, type: lang === "ar" ? "بيع" : "Vente", reference: (tankHistoryInvoices.data ?? []).find((invoice) => invoice.id === sale.invoice_id)?.document_number ?? sale.document_number ?? sale.batch_code, purchase: joinUnique(allocations.map((allocation: AnyRecord) => allocation.batch_code).length ? allocations.map((allocation: AnyRecord) => allocation.batch_code) : [sale.batch_code]), supplier: joinUnique(sourcePurchases.map(supplierNameForPurchase)), supplierPhone: joinUnique(sourcePurchases.map(supplierPhoneForPurchase)), buyer: buyer?.name ?? sale.buyer_name ?? "—", olives: 0, oil: -Number(sale.quantity_kg ?? sale.quantity_liters ?? 0), detail: sale.status };
        });
        const transferRows = (tankHistoryTransfers.data ?? []).filter((move) => move.product_kind === "OIL" && (move.source_location_id === tank.id || move.destination_location_id === tank.id)).map((move) => {
          const lot = (lots.data ?? []).find((item) => item.id === move.lot_id);
          const purchase = purchaseForOilLot(lot);
          return { id: "transfer-" + move.id, date: move.created_at, type: lang === "ar" ? "تحويل" : "Transfert", reference: move.document_number, purchase: lot?.batch_code, supplier: supplierNameForPurchase(purchase), supplierPhone: supplierPhoneForPurchase(purchase), buyer: "—", olives: 0, oil: move.destination_location_id === tank.id ? Number(move.quantity_kg ?? 0) : -Number(move.quantity_kg ?? 0), detail: move.source_location_id === tank.id ? (lang === "ar" ? "خروج" : "Sortie") : (lang === "ar" ? "دخول" : "Entrée") };
        });
        const stockRows = (tankHistoryMovements.data ?? []).filter((move) => move.product_kind === "OIL" && (move.source_location_id === tank.id || move.destination_location_id === tank.id)).map((move) => {
          const lot = (lots.data ?? []).find((item) => item.id === move.lot_id);
          const purchase = purchaseForOilLot(lot);
          return { id: "stock-" + move.id, date: move.created_at, type: lang === "ar" ? "حركة مخزون" : "Mouvement de stock", reference: move.document_number, purchase: lot?.batch_code, supplier: supplierNameForPurchase(purchase), supplierPhone: supplierPhoneForPurchase(purchase), buyer: "—", olives: 0, oil: move.destination_location_id === tank.id ? Number(move.quantity_kg ?? 0) : -Number(move.quantity_kg ?? 0), detail: move.movement_kind };
        });
        const rows = [...productionRows, ...salesRows, ...transferRows, ...stockRows].sort((x, y) => String(y.date ?? "").localeCompare(String(x.date ?? "")));
        const loading = tankHistoryMovements.isLoading || tankHistoryTransfers.isLoading || tankHistoryProduction.isLoading || tankHistorySales.isLoading || tankHistoryInvoices.isLoading || purchases.isLoading || suppliers.isLoading;
        return <Card className="border-sky-200 shadow-sm">
          <CardHeader className="flex flex-row items-start justify-between gap-3"><div><CardTitle>{lang === "ar" ? "سجل عمليات الخزان " : "Historique de la cuve "}{tank.code ?? tank.name}</CardTitle><CardDescription>{lang === "ar" ? "الإنتاج والشراء المرتبط والمزوّد والبيع والتحويلات وحركات المخزون" : "Production, achats d’origine, fournisseur, ventes, transferts et mouvements de stock"}</CardDescription></div><Button type="button" size="sm" variant="outline" onClick={() => setSelectedOverviewTankId("")}>{lang === "ar" ? "إغلاق" : "Fermer"}</Button></CardHeader>
          <CardContent><div className="overflow-x-auto"><Table><TableHeader><TableRow>
            <TableHead>{lang === "ar" ? "التاريخ" : "Date"}</TableHead><TableHead>{lang === "ar" ? "العملية" : "Opération"}</TableHead><TableHead>{lang === "ar" ? "رقم العملية / الفاتورة" : "N° opération / facture"}</TableHead><TableHead>{lang === "ar" ? "رقم الشراء / الدفعة" : "N° achat / lot"}</TableHead><TableHead>{lang === "ar" ? "المزوّد" : "Fournisseur"}</TableHead><TableHead>{lang === "ar" ? "هاتف المزوّد" : "Téléphone fournisseur"}</TableHead><TableHead>{lang === "ar" ? "الحريف المشتري" : "Acheteur"}</TableHead><TableHead>{lang === "ar" ? "زيتون مستهلك" : "Olives consommées"}</TableHead><TableHead>{lang === "ar" ? "الزيت (+ دخول / − خروج)" : "Huile (+ entrée / − sortie)"}</TableHead><TableHead>{lang === "ar" ? "الحالة / التفاصيل" : "Statut / détails"}</TableHead>
          </TableRow></TableHeader><TableBody>
            {loading ? <EmptyRow colSpan={10} text={lang === "ar" ? "جار تحميل العمليات…" : "Chargement des opérations…"} /> : rows.map((row) => <TableRow key={row.id}>
              <TableCell className="whitespace-nowrap">{date(row.date)}</TableCell><TableCell className="font-semibold">{row.type}</TableCell><TableCell className="font-mono font-bold text-stone-900">{value(row.reference)}</TableCell><TableCell className="font-mono font-bold text-stone-900">{value(row.purchase)}</TableCell><TableCell>{value(row.supplier)}</TableCell><TableCell dir="ltr" className="whitespace-nowrap">{value(row.supplierPhone)}</TableCell><TableCell>{value(row.buyer)}</TableCell><TableCell>{row.olives > 0 ? number(row.olives) + " kg" : "—"}</TableCell><TableCell className={row.oil < 0 ? "font-semibold text-rose-700" : "font-semibold text-emerald-700"}>{row.oil ? (row.oil > 0 ? "+" : "") + number(row.oil) + " L" : "—"}</TableCell><TableCell>{value(row.detail)}</TableCell>
            </TableRow>)}
            {!loading && !rows.length && <EmptyRow colSpan={10} text={l.noRows} />}
          </TableBody></Table></div><p className="mt-3 text-xs text-muted-foreground">{lang === "ar" ? "الكميات السالبة خروج من الخزان والموجبة دخول إليه. يظهر المزوّد ورقم الشراء عندما يكون مصدر دفعة الزيت مرتبطًا بعملية شراء." : "Les valeurs négatives indiquent une sortie et les positives une entrée. Le fournisseur et le numéro d’achat sont affichés lorsque le lot d’huile est relié à son achat d’origine."}</p></CardContent>
        </Card>;
      })()}

      {!ready && (
        <Card data-embedded-stock-section className="border-amber-300 bg-amber-50/70">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-amber-950"><AlertTriangle className="size-5" />{l.notReady}</CardTitle>
            <CardDescription className="text-amber-900">{l.bootstrapHint}</CardDescription>
          </CardHeader>
          {isAdmin ? (
            <CardContent><Button disabled={bootstrap.isPending || status.isLoading} onClick={() => bootstrap.mutate()}>
              <Factory className="size-4" /> {bootstrap.isPending ? l.bootstrapping : l.bootstrap}
            </Button></CardContent>
          ) : (
            <CardContent className="text-sm text-amber-900">{l.adminOnly}</CardContent>
          )}
        </Card>
      )}

      


      {tab === "accounting" && <Comptabilite />}

      {tab === "overview" && (
        <div className="space-y-4">
          <div className="grid gap-4 md:grid-cols-3">
            <Card className="commercial-card commercial-card--olive"><CardHeader><div className="flex items-center justify-between gap-2"><CardDescription>{l.olive}</CardDescription><ShoppingBasket className="commercial-card-icon size-7" /></div><CardTitle className="text-3xl">{number(totalOlives)} kg</CardTitle></CardHeader></Card>
            <Card className="commercial-card commercial-card--violet"><CardHeader><div className="flex items-center justify-between gap-2"><CardDescription>{l.oil}</CardDescription><Beaker className="commercial-card-icon size-7" /></div><CardTitle className="text-3xl">{number(totalOil)} L</CardTitle></CardHeader></Card>
            <Card className="commercial-card commercial-card--rose"><CardHeader><div className="flex items-center justify-between gap-2"><CardDescription>{l.quality}</CardDescription><ShieldCheck className="commercial-card-icon size-7" /></div><CardTitle className="text-3xl">{ready ? qualityPending : "—"}</CardTitle><CardDescription>{l.qualityRule}</CardDescription></CardHeader></Card>
          </div>
        </div>
      )}

      {tab === "stock" && (!embeddedStockView || embeddedStockView === "lots") && <div data-embedded-stock-section className="space-y-4">
        {!embeddedStockView && <div role="tablist" aria-label={lang === "ar" ? "أقسام المخزون" : "Sections du stock"} className="inline-flex flex-wrap gap-2 rounded-xl border bg-muted/40 p-1">
          
          <Button type="button" size="sm" variant={stockView === "lots" ? "default" : "ghost"} role="tab" aria-selected={stockView === "lots"} onClick={() => setStockView("lots")}>{l.lots}</Button>
          <Button type="button" size="sm" variant={stockView === "movements" ? "default" : "ghost"} role="tab" aria-selected={stockView === "movements"} onClick={() => setStockView("movements")}>{l.movements}</Button>
        </div>}
        {stockView === "lots" && <Card><CardHeader><CardTitle>{l.lots}</CardTitle><CardDescription>{l.owner}: MILL / CUSTOMER</CardDescription></CardHeader><CardContent><Table><TableHeader><TableRow><TableHead>{l.document}</TableHead><TableHead>{l.product}</TableHead><TableHead>{lang === "ar" ? "أصل الدفعة" : "Origine du lot"}</TableHead><TableHead>{l.owner}</TableHead><TableHead>{l.currentStock}</TableHead><TableHead>{l.qualityStatus}</TableHead><TableHead>{l.status}</TableHead></TableRow></TableHeader><TableBody>{(lots.data ?? []).map((lot) => { const sourcePurchase = (purchaseRows).find((purchase) => purchase.id === lot.source_purchase_id); const sourceProduction = (productionRuns.data ?? []).find((run) => run.id === lot.source_production_id); const isAnalysisSample = lot.product_kind === "OIL" && lot.lot_purpose === "PREPRODUCTION_SAMPLE"; const originLabel = lot.product_kind === "OLIVE" ? (lang === "ar" ? "شراء زيتون" : "Achat d’olives") : isAnalysisSample ? (lang === "ar" ? "عينة تحليلية" : "Échantillon d’analyse") : sourcePurchase?.purchase_kind === "OIL" ? (lang === "ar" ? "شراء زيت من مزوّد" : "Achat d’huile fournisseur") : sourceProduction ? `${lang === "ar" ? "إنتاج" : "Production"} · ${sourceProduction.document_number ?? "—"}` : (lang === "ar" ? "زيت — مصدر غير محدد" : "Huile — origine non précisée"); return <TableRow key={lot.id} className={qrBatchCode && lot.batch_code === qrBatchCode ? "bg-amber-100 ring-2 ring-inset ring-amber-500" : undefined}><TableCell className="font-mono font-bold text-stone-900">{lotCode(lot)}</TableCell><TableCell>{lot.product_kind === "OLIVE" ? l.olive : l.oil}</TableCell><TableCell><div className="flex flex-col gap-1"><span className={`inline-flex w-fit rounded-md px-2 py-1 text-xs font-semibold ${isAnalysisSample ? "bg-violet-100 text-violet-800" : lot.product_kind === "OLIVE" ? "bg-amber-100 text-amber-800" : "bg-emerald-100 text-emerald-800"}`}>{originLabel}</span>{sourcePurchase?.document_number && <span className="text-xs text-muted-foreground">{sourcePurchase.document_number}</span>}</div></TableCell><TableCell>{currentOwnersForLot(lot)}</TableCell><TableCell>{number(currentStockQuantityForLot(lot))} {lot.product_kind === "OIL" ? "L" : "kg"}</TableCell><TableCell>{lot.product_kind === "OIL" ? value(lot.quality_status, l.pending) : "—"}</TableCell><TableCell>{value(lot.status)}</TableCell></TableRow>; })}{(!lots.isLoading && !(lots.data?.length)) && <EmptyRow colSpan={7} text={l.noRows} />}</TableBody></Table></CardContent></Card>}
      </div>}

      {tab === "procurement" && procurementView === "customer-purchases" && <div className="space-y-4">
        <Card>
          <CardHeader>
            <CardTitle>{lang === "ar" ? "شراء حمولة مباشرة من Oro Verde" : "Achat direct d’une charge Oro Verde"}</CardTitle>
            <CardDescription>{lang === "ar" ? "نقل كامل الحمولة وملكيتها إلى المعصرة في عملية واحدة، دون تسجيلها في Garde des clients. ستُنقل الحمولة الأصلية إلى Annuler مع السبب Vendu à Huilerie." : "Transfert intégral de la charge et de sa propriété au moulin en une seule opération, sans passage par Garde des clients. La charge d’origine sera classée dans Annuler avec le motif Vendu à Huilerie."}</CardDescription>
          </CardHeader>
          <CardContent>
            {canPostStock && <form className="grid gap-3 md:grid-cols-3" onSubmit={(event) => {
              event.preventDefault();
              const selected = directPurchaseSourceLoads.find((load: AnyRecord) => load.id === directPurchaseLoadId);
              if (!selected) { toast.error(lang === "ar" ? "اختر حمولة متاحة" : "Sélectionnez une charge disponible"); return; }
              if (parseTndInputToMillimes(directPurchaseAmount) <= 0) { toast.error(lang === "ar" ? "أدخل ثمن الشراء الجملي" : "Saisissez le montant total d’achat"); return; }
              if (directPurchasePaid.trim() && parseTndInputToMillimes(directPurchasePaid) > parseTndInputToMillimes(directPurchaseAmount)) { toast.error(lang === "ar" ? "المبلغ المدفوع أكبر من ثمن الشراء" : "Le montant payé dépasse le prix d’achat"); return; }
              if (!window.confirm(lang === "ar" ? "تأكيد شراء الحمولة كاملة ونقل ملكيتها إلى المعصرة؟ ستصبح الحمولة الأصلية Annuler ولن يمكن تحويلها مرة ثانية." : "Confirmer l’achat de toute la charge et le transfert de propriété au moulin ? La charge d’origine passera dans Annuler et ne pourra plus être transférée.")) return;
              directPurchaseLoad.mutate();
            }}>
              <label className="grid gap-1 text-sm font-medium">{lang === "ar" ? "الحريف" : "Client"}
                <select required value={directPurchaseCustomerPhone} onChange={(e) => { const phone=e.target.value; setDirectPurchaseCustomerPhone(phone); setDirectPurchaseLoadId(""); setSelectedCustodyHistoryPhone(phone); setDirectPurchaseKey(crypto.randomUUID()); }} className="h-8 rounded-lg border bg-background px-2 text-sm font-normal">
                  <option value="">—</option>{(custodyClients.data ?? []).map((client: AnyRecord) => <option key={client.phone} value={client.phone}>{client.client_name} · {client.phone}</option>)}
                </select>
              </label>
              <label className="grid gap-1 text-sm font-medium">{lang === "ar" ? "الحمولة الأصلية" : "Charge d’origine"}
                <select required value={directPurchaseLoadId} onChange={(e) => { setDirectPurchaseLoadId(e.target.value); setDirectPurchaseKey(crypto.randomUUID()); }} className="h-10 rounded-lg border bg-background px-3 font-normal">
                  <option value="">—</option>{custodySourceLoads.map((load: AnyRecord) => <option key={load.id} value={load.id} disabled={!load.direct_purchase_eligible}>{load.code} · {number(load.olive_kg)} kg · {load.variety || "—"} · {load.status === "pending" ? (lang === "ar" ? "قابلة للتحويل" : "Disponible") : (lang === "ar" ? "غير قابلة للتحويل" : "Non disponible")}</option>)}
                </select>
              </label>
              <label className="grid gap-1 text-sm font-medium">{lang === "ar" ? "مكان استلام الزيتون" : "Emplacement de réception"}
                <select required value={directPurchaseLocationId} onChange={(e) => { setDirectPurchaseLocationId(e.target.value); setDirectPurchaseKey(crypto.randomUUID()); }} className="h-10 rounded-lg border bg-background px-3 font-normal">
                  <option value="">—</option>{(locations.data ?? []).filter((location: AnyRecord) => location.active && ["OLIVE_STORAGE", "STAGING"].includes(location.kind)).map((location: AnyRecord) => <option key={location.id} value={location.id}>{location.code} · {location.name}</option>)}
                </select>
              </label>
              <label className="grid gap-1 text-sm font-medium">{lang === "ar" ? "تاريخ الشراء" : "Date d’achat"}
                <input required type="date" value={directPurchaseDate} onChange={(e) => { setDirectPurchaseDate(e.target.value); setDirectPurchaseKey(crypto.randomUUID()); }} className="h-10 rounded-lg border bg-background px-3 font-normal" />
              </label>
              <label className="grid gap-1 text-sm font-medium">{lang === "ar" ? "ثمن الشراء الجملي (TND)" : "Prix total d’achat (TND)"}
                <input required inputMode="decimal" placeholder="0,000" value={directPurchaseAmount} onChange={(e) => { setDirectPurchaseAmount(e.target.value); setDirectPurchaseKey(crypto.randomUUID()); }} className="h-10 rounded-lg border bg-background px-3 font-normal" />
              </label>
              <label className="grid gap-1 text-sm font-medium">{lang === "ar" ? "المبلغ المدفوع الآن (اختياري)" : "Montant payé maintenant (facultatif)"}
                <input inputMode="decimal" placeholder="0,000" value={directPurchasePaid} onChange={(e) => { setDirectPurchasePaid(e.target.value); setDirectPurchaseKey(crypto.randomUUID()); }} className="h-10 rounded-lg border bg-background px-3 font-normal" />
              </label>
              {parseTndInputToMillimes(directPurchasePaid) > 0 && <>
                <label className="grid gap-1 text-sm font-medium">{lang === "ar" ? "طريقة الدفع" : "Mode de paiement"}
                  <select value={directPurchaseMethod} onChange={(e) => { setDirectPurchaseMethod(e.target.value as "CASH" | "BANK_TRANSFER" | "CHEQUE"); setDirectPurchaseKey(crypto.randomUUID()); }} className="h-10 rounded-lg border bg-background px-3 font-normal">
                    <option value="CASH">{lang === "ar" ? "نقداً" : "Espèces"}</option><option value="BANK_TRANSFER">{lang === "ar" ? "تحويل بنكي" : "Virement bancaire"}</option><option value="CHEQUE">{lang === "ar" ? "شيك" : "Chèque"}</option>
                  </select>
                </label>
                {directPurchaseMethod !== "CASH" && <label className="grid gap-1 text-sm font-medium">{lang === "ar" ? "مرجع الدفع" : "Référence de paiement"}
                  <input required value={directPurchaseReference} onChange={(e) => { setDirectPurchaseReference(e.target.value); setDirectPurchaseKey(crypto.randomUUID()); }} className="h-10 rounded-lg border bg-background px-3 font-normal" />
                </label>}
              </>}
              <label className="grid gap-1 text-sm font-medium md:col-span-2">{lang === "ar" ? "مرجع موافقة / وصل الحريف" : "Référence de l’accord / reçu client"}
                <input required minLength={3} maxLength={120} value={directPurchaseAck} onChange={(e) => { setDirectPurchaseAck(e.target.value); setDirectPurchaseKey(crypto.randomUUID()); }} className="h-10 rounded-lg border bg-background px-3 font-normal" />
              </label>
              {directPurchaseLoadId && <div className="rounded-lg bg-muted/40 p-3 text-sm md:col-span-3">
                <span className="text-muted-foreground">{lang === "ar" ? "الكمية:" : "Quantité :"} {number(directPurchaseSourceLoads.find((load: AnyRecord) => String(load.id) === String(directPurchaseLoadId))?.olive_kg)} kg</span>
                {Number.isSafeInteger(parseTndInputToMillimes(directPurchaseAmount)) && parseTndInputToMillimes(directPurchaseAmount) >= 0 && <span className="ms-3">{lang === "ar" ? "المبلغ المتبقي للحريف:" : "Reste dû au client :"} <strong>{(Math.max(0, parseTndInputToMillimes(directPurchaseAmount) - (Number.isSafeInteger(parseTndInputToMillimes(directPurchasePaid || "0")) ? parseTndInputToMillimes(directPurchasePaid || "0") : 0)) / 1000).toLocaleString("fr-FR", { minimumFractionDigits: 3, maximumFractionDigits: 3 })} TND</strong></span>}
              </div>}
              <div className="md:col-span-3"><Button type="submit" disabled={directPurchaseLoad.isPending || !directPurchaseCustomerPhone || !directPurchaseLoadId || !directPurchaseLocationId || directPurchaseAck.trim().length < 3 || !(parseTndInputToMillimes(directPurchaseAmount) > 0)}>{directPurchaseLoad.isPending ? (lang === "ar" ? "جار تنفيذ الشراء…" : "Achat en cours…") : (lang === "ar" ? "شراء الحمولة وتحويل ملكيتها إلى المعصرة" : "Acheter la charge et transférer la propriété au moulin")}</Button></div>
            </form>}
            {!canPostStock && <p className="text-sm text-amber-700">{lang === "ar" ? "ليست لديك صلاحية تسجيل تحويل الملكية." : "Vous n’avez pas l’autorisation de transférer la propriété."}</p>}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>{l.oilPurchasesTitle}</CardTitle><CardDescription>{lang === "ar" ? "كل وصل شراء للزيت أو الزيتون مرتبط بتحويل الملكية إلى المعصرة، مع الحفاظ على كود التتبع الأصلي." : "Chaque bon d’achat d’huile ou d’olives est lié au transfert de propriété vers la huilerie et conserve le code de traçabilité d’origine."}</CardDescription></CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
              <Table><TableHeader><TableRow><TableHead>{l.oilPurchaseNumber}</TableHead><TableHead>{l.oilPurchaseCustomer}</TableHead><TableHead>{l.oilPurchaseTraceability}</TableHead><TableHead>{l.oilPurchaseOilType}</TableHead><TableHead>{lang === "ar" ? "الكمية (كغ / لتر)" : "Quantité (kg / L)"}</TableHead><TableHead>{lang === "ar" ? "سعر الوحدة/لتر" : "Prix unitaire/L"}</TableHead><TableHead>{l.oilPurchaseAgreed}</TableHead><TableHead>{l.oilPurchasePaid}</TableHead><TableHead>{l.oilPurchaseOutstanding}</TableHead><TableHead>{l.oilPurchaseStatus}</TableHead><TableHead>{l.actions}</TableHead></TableRow></TableHeader>
                <TableBody>{(oilPurchases.data ?? []).map((purchase) => <TableRow key={purchase.id} tabIndex={0} onClick={() => { setSelectedOilPurchaseId(purchase.id); setOilPurchasePaymentAmount(""); setOilPurchasePaymentReference(""); setOilPurchasePaymentDate(new Date().toISOString().slice(0, 10)); setOilPurchasePaymentKey(crypto.randomUUID()); }} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setSelectedOilPurchaseId(purchase.id); setOilPurchasePaymentAmount(""); setOilPurchasePaymentReference(""); setOilPurchasePaymentDate(new Date().toISOString().slice(0, 10)); setOilPurchasePaymentKey(crypto.randomUUID()); } }} className={`cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-inset ${purchase.payment_status === "PARTIALLY_PAID" ? "bg-amber-300 text-amber-950 hover:bg-amber-400 dark:bg-amber-900 dark:text-amber-100 dark:hover:bg-amber-800" : selectedOilPurchaseId === purchase.id ? "bg-muted/50 hover:bg-muted" : "hover:bg-muted/40"}`}>
                  <TableCell><button type="button" className="font-mono text-xs font-semibold text-primary underline underline-offset-4" onClick={() => { setSelectedOilPurchaseId(purchase.id); setOilPurchasePaymentAmount(""); setOilPurchasePaymentReference(""); setOilPurchasePaymentDate(new Date().toISOString().slice(0, 10)); setOilPurchasePaymentKey(crypto.randomUUID()); }}>{purchaseCodeDisplay(purchase.document_number)}</button></TableCell>
                  <TableCell>{value(purchase.customer_name)}</TableCell>
                  <TableCell className="font-mono font-bold text-stone-900">{purchaseCodeDisplay(purchase.traceability_code)}</TableCell>
                  <TableCell>{purchase.product_kind === "OLIVE" ? l.olive : l.oil}{purchase.product_kind === "OIL" ? ` · ${value(purchase.oil_type, value(purchase.quality_classification))}` : ""}</TableCell>
                  <TableCell>{number(purchase.product_kind === "OLIVE" ? purchase.quantity_kg : purchase.quantity_l)}</TableCell>
                  <TableCell>{money(purchase.product_kind === "OLIVE" ? purchase.unit_price_tnd_per_kg : purchase.unit_price_tnd_per_l)}</TableCell>
                  <TableCell>{money(purchase.agreed_amount_tnd)}</TableCell>
                  <TableCell>{money(purchase.paid_amount_tnd)}</TableCell>
                  <TableCell className="font-semibold">{money(purchase.outstanding_amount_tnd)}</TableCell>
                  <TableCell>{oilPurchaseStatusLabel(purchase.payment_status)}</TableCell>
                  <TableCell><Button type="button" size="sm" variant="outline" onClick={(event) => { event.stopPropagation(); setSelectedOilPurchaseReceipt(purchase); setSelectedOilPaymentReceipt(null); }}><Printer className="mr-1 size-4" />{l.printPurchase}</Button></TableCell>
                </TableRow>)}{(!oilPurchases.isLoading && !(oilPurchases.data?.length)) && <EmptyRow colSpan={11} text={l.noRows} />}</TableBody>
              </Table>
            </div>
          <div className="mt-5 rounded-xl border p-4 space-y-3">
            <div className="oil-purchase-statement-no-print flex flex-wrap items-center justify-between gap-3">
              <h3 className="font-semibold">{lang === "ar" ? "كشف حساب مستحقات الحريف" : "Relevé des dettes envers le client"}</h3>
              <div className="flex flex-wrap items-center gap-2">
                <select value={oilPurchaseStatementCustomerId} onChange={(e) => setOilPurchaseStatementCustomerId(e.target.value)} className="h-10 min-w-64 rounded-lg border bg-background px-3">
                  <option value="">{lang === "ar" ? "اختر الحريف" : "Choisir un client"}</option>
                  {Array.from(new Map((oilPurchases.data ?? []).map((p) => [p.customer_id, p.customer_name])).entries()).map(([id, name]) => <option key={id} value={String(id)}>{value(name, String(id))}</option>)}
                </select>
                {oilPurchaseStatementCustomerId && oilPurchaseStatement.data && <Button type="button" size="sm" onClick={printOilPurchaseStatement}><Printer className="mr-2 size-4" />{lang === "ar" ? "طباعة / PDF" : "Imprimer / PDF"}</Button>}
              </div>
            </div>
            {oilPurchaseStatementCustomerId && oilPurchaseStatement.data && <div className="oil-purchase-statement-print print-area space-y-3" dir={lang === "ar" ? "rtl" : "ltr"}>
              <header className="flex items-start justify-between gap-4 border-b border-stone-200 pb-4 text-stone-900">
                <div className="flex min-w-0 items-start gap-3">
                  {oilPurchaseMill.data?.mill_logo && <img src={oilPurchaseMill.data.mill_logo} alt="Logo" className="max-h-16 max-w-24 object-contain" />}
                  <div><h2 className="text-xl font-bold">{oilPurchaseMill.data?.mill_name || "Oro Verde"}</h2><p className="text-sm text-stone-500">{oilPurchaseMill.data?.mill_address}</p><p className="text-sm text-stone-500">{oilPurchaseMill.data?.mill_phone}</p></div>
                </div>
                <div className="shrink-0 text-right text-sm">
                  <h3 className="text-lg font-bold">{lang === "ar" ? "كشف حساب مستحقات الحريف" : "Relevé des dettes envers le client"}</h3>
                  <p className="font-semibold">{value(oilPurchaseStatement.data.customer_name)}</p>
                  <p className="text-xs text-stone-500" dir="ltr">{value(oilPurchaseStatement.data.customer_phone)}</p>
                  <p className="text-xs text-stone-500">{lang === "ar" ? "تاريخ الكشف" : "Date du relevé"}: {new Date().toLocaleDateString(lang === "ar" ? "ar-TN" : "fr-FR", { timeZone: "Africa/Tunis", day: "2-digit", month: "2-digit", year: "numeric" })}</p>
                </div>
              </header>
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="rounded-lg bg-muted/40 p-3"><div className="text-xs text-muted-foreground">{lang === "ar" ? "إجمالي المشتريات" : "Total des achats"}</div><div className="text-lg font-semibold">{money(oilPurchaseStatement.data.total_purchases_tnd)}</div></div>
                <div className="rounded-lg bg-muted/40 p-3"><div className="text-xs text-muted-foreground">{lang === "ar" ? "إجمالي المدفوع" : "Total payé"}</div><div className="text-lg font-semibold">{money(oilPurchaseStatement.data.total_paid_tnd)}</div></div>
                <div className="rounded-lg bg-amber-50 p-3"><div className="text-xs text-amber-800">{lang === "ar" ? "المتبقي على المعصرة" : "Reste dû par la huilerie"}</div><div className="text-lg font-semibold text-amber-900">{money(oilPurchaseStatement.data.outstanding_tnd)}</div></div>
              </div>
              <div className="overflow-x-auto"><Table><TableHeader><TableRow><TableHead>{l.ownershipPaymentDate}</TableHead><TableHead>{l.document}</TableHead><TableHead>{l.oilPurchaseTraceability}</TableHead><TableHead>{lang === "ar" ? "الكمية/كغ" : "Quantité/kg"}</TableHead><TableHead>{lang === "ar" ? "العملية" : "Opération"}</TableHead><TableHead>{lang === "ar" ? "المبلغ (د.ت)" : "Montant (TND)"}</TableHead><TableHead>{lang === "ar" ? "الرصيد" : "Solde"}</TableHead></TableRow></TableHeader>
                <TableBody>{(oilPurchaseStatement.data.entries ?? []).map((entry: AnyRecord) => <TableRow key={String(entry.document_number)}><TableCell>{date(entry.date)}</TableCell><TableCell className="font-mono font-bold text-stone-900">{purchaseCodeDisplay(entry.document_number)}</TableCell><TableCell className="font-mono font-bold text-stone-900">{purchaseCodeDisplay(entry.traceability_code)}</TableCell><TableCell>{(() => { const quantity = entry.product_kind === "OLIVE" ? entry.quantity_kg : entry.quantity_l; return quantity == null ? "—" : new Intl.NumberFormat("fr-FR", { useGrouping: false, maximumFractionDigits: 3 }).format(Number(quantity)); })()}</TableCell><TableCell>{entry.entry_type === "PURCHASE" ? (entry.product_kind === "OLIVE" ? (lang === "ar" ? "شراء زيتون" : "Achat d’olives") : (lang === "ar" ? "شراء زيت" : "Achat d’huile")) : (lang === "ar" ? "دفع للحريف" : "Paiement au client")}</TableCell><TableCell className={Number(entry.amount_tnd) < 0 ? "text-emerald-700" : "font-semibold"}>{money(entry.amount_tnd)}</TableCell><TableCell className="font-semibold">{money(entry.balance_tnd)}</TableCell></TableRow>)}{!oilPurchaseStatement.data.entries?.length && <EmptyRow colSpan={7} text={l.noRows} />}</TableBody>
              </Table></div>
            </div>}
          </div>
            {selectedOilPurchase && <div className="mt-5 space-y-4 rounded-xl border p-4">
              <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">{l.oilPurchasePayments} · {purchaseCodeDisplay(selectedOilPurchase.document_number)}</h3><span className="text-sm text-muted-foreground">{l.oilPurchaseOutstanding}: <strong>{money(selectedOilPurchase.outstanding_amount_tnd)}</strong></span></div>
              {isAdmin && Number(selectedOilPurchase.outstanding_amount_tnd ?? 0) > 0 && <form className="grid gap-3 md:grid-cols-5" onSubmit={(event) => { event.preventDefault(); recordOilPurchasePayment.mutate(); }}>
                <label className="grid gap-1 text-sm font-medium">{l.ownershipPaymentDate}<input required type="date" value={oilPurchasePaymentDate} onChange={(e) => { setOilPurchasePaymentDate(e.target.value); setOilPurchasePaymentKey(crypto.randomUUID()); }} className="h-10 rounded-lg border bg-background px-3 font-normal" /></label>
                <label className="grid gap-1 text-sm font-medium">{lang === "ar" ? "مبلغ الدفعة (د.ت)" : "Montant payé (TND)"}<input required type="text" inputMode="decimal" placeholder="0,000" value={oilPurchasePaymentAmount} onChange={(e) => { setOilPurchasePaymentAmount(e.target.value); setOilPurchasePaymentKey(crypto.randomUUID()); }} className="h-10 rounded-lg border bg-background px-3 font-normal" /></label>
                <label className="grid gap-1 text-sm font-medium">{l.ownershipPaymentMethod}<select value={oilPurchasePaymentMethod} onChange={(e) => { setOilPurchasePaymentMethod(e.target.value as "CASH" | "BANK_TRANSFER" | "CHEQUE"); setOilPurchasePaymentReference(""); setOilPurchasePaymentKey(crypto.randomUUID()); }} className="h-10 rounded-lg border bg-background px-3 font-normal"><option value="CASH">{lang === "ar" ? "نقداً" : "Espèces"}</option><option value="BANK_TRANSFER">{lang === "ar" ? "تحويل بنكي" : "Virement bancaire"}</option><option value="CHEQUE">{lang === "ar" ? "شيك" : "Chèque"}</option></select></label>
                <label className="grid gap-1 text-sm font-medium">{l.ownershipPaymentReference}<input maxLength={120} required={oilPurchasePaymentMethod !== "CASH"} value={oilPurchasePaymentReference} onChange={(e) => { setOilPurchasePaymentReference(e.target.value); setOilPurchasePaymentKey(crypto.randomUUID()); }} disabled={oilPurchasePaymentMethod === "CASH"} className="h-10 rounded-lg border bg-background px-3 font-normal" /></label>
                <div className="flex items-end"><Button type="submit" disabled={recordOilPurchasePayment.isPending || !(parseTndInputToMillimes(oilPurchasePaymentAmount) > 0) || parseTndInputToMillimes(oilPurchasePaymentAmount) > parseTndInputToMillimes(String(selectedOilPurchase.outstanding_amount_tnd ?? 0)) || (oilPurchasePaymentMethod !== "CASH" && !oilPurchasePaymentReference.trim())}>{l.oilPurchaseRecordPayment}</Button></div>
              </form>}
              <div className="overflow-x-auto"><Table><TableHeader><TableRow><TableHead>{l.document}</TableHead><TableHead>{l.ownershipPaymentDate}</TableHead><TableHead>{l.oilPurchasePaid}</TableHead><TableHead>{l.ownershipPaymentMethod}</TableHead><TableHead>{l.ownershipPaymentReference}</TableHead><TableHead>{l.actions}</TableHead></TableRow></TableHeader>
                <TableBody>{(oilPurchasePayments.data ?? []).map((payment) => <TableRow key={payment.id}><TableCell className="font-mono font-bold text-stone-900">{purchaseCodeDisplay(payment.document_number)}</TableCell><TableCell>{date(payment.payment_date)}</TableCell><TableCell>{money(payment.amount_tnd)}</TableCell><TableCell>{paymentMethodLabel(payment.method)}</TableCell><TableCell>{value(payment.reference)}</TableCell><TableCell><Button type="button" size="sm" variant="outline" onClick={() => { setSelectedOilPaymentReceipt(payment); setSelectedOilPurchaseReceipt(null); }}><Printer className="mr-1 size-4" />{l.printPayment}</Button></TableCell></TableRow>)}{(!oilPurchasePayments.isLoading && !(oilPurchasePayments.data?.length)) && <EmptyRow colSpan={6} text={l.noRows} />}</TableBody>
              </Table></div>
            </div>}
            {!selectedOilPurchaseId && <p className="mt-3 text-sm text-muted-foreground">{l.oilPurchaseNoSelection}</p>}
          </CardContent>
        </Card>
        {printCustomerOliveQrLabel && selectedOilPurchaseReceipt?.product_kind === "OLIVE" && <div className="supplier-olive-qr-label-print"><QRCodeSVG className="supplier-olive-qr-label-code" value={window.location.origin + "/search?purchase_id=" + encodeURIComponent(selectedOilPurchaseReceipt.id ?? "") + "&code=" + encodeURIComponent(selectedOilPurchaseReceipt.traceability_code || selectedOilPurchaseReceipt.document_number || "")} size={152} level="M" marginSize={1} /><span>{purchaseCodeDisplay(selectedOilPurchaseReceipt.traceability_code || selectedOilPurchaseReceipt.document_number)}</span></div>}
        {selectedOilPurchaseReceipt && <Card className="oil-purchase-receipt-print code-reveal rounded-2xl border-2 border-dashed border-emerald-300 bg-white p-8 text-stone-900 shadow-sm">
          <CardHeader className="no-print flex-row items-center justify-between p-0 pb-4"><CardTitle>{selectedOilPurchaseReceipt.product_kind === "OLIVE" ? (lang === "ar" ? "وصل شراء الزيتون من الحريف" : "Bon d’achat d’olives au client") : (lang === "ar" ? "وصل شراء الزيت من الحريف" : "Bon d’achat d’huile au client")}</CardTitle><div className="flex flex-wrap gap-2"><Button type="button" variant="outline" onClick={() => setSelectedOilPurchaseReceipt(null)}>{lang === "ar" ? "إغلاق" : "Fermer"}</Button>{selectedOilPurchaseReceipt.product_kind === "OLIVE" && <Button type="button" variant="outline" onClick={() => { setPrintCustomerOliveQrLabel(true); window.onafterprint = () => setPrintCustomerOliveQrLabel(false); window.setTimeout(() => window.print(), 250); }}><Printer className="mr-2 size-4" />{lang === "ar" ? "طباعة ملصق QR 5×5 سم" : "Imprimer l’étiquette QR 5×5 cm"}</Button>}<Button type="button" onClick={() => window.print()}><Printer className="mr-2 size-4" />{lang === "ar" ? "طباعة الوصل" : "Imprimer le bon"}</Button></div></CardHeader>
          <CardContent className="space-y-4 p-0">
            <div className="flex items-start justify-between gap-4 border-b border-stone-200 pb-4"><div><div className="font-heading text-lg font-bold">{value(purchaseMill.data?.mill_name, "Oro Verde")}</div><div className="text-xs text-stone-500">{selectedOilPurchaseReceipt.product_kind === "OLIVE" ? (lang === "ar" ? "وثيقة شراء زيتون من حريف" : "Achat d’olives auprès d’un client") : (lang === "ar" ? "وثيقة شراء زيت من حريف" : "Achat d’huile auprès d’un client")}</div></div><div className="text-end"><div className="text-xs font-semibold uppercase tracking-wider text-emerald-700">{lang === "ar" ? "رقم وصل الشراء" : "N° du bon d’achat"}</div><div className="font-mono text-lg font-bold text-emerald-900" dir="ltr">{purchaseCodeDisplay(selectedOilPurchaseReceipt.document_number)}</div><div className="mt-1 text-xs text-stone-500">{date(selectedOilPurchaseReceipt.purchase_date)}</div></div></div>
            {selectedOilPurchaseReceipt.product_kind === "OLIVE" ? <CustomerOlivePurchaseTraceability purchaseId={String(selectedOilPurchaseReceipt.id ?? "")} traceabilityCode={String(selectedOilPurchaseReceipt.traceability_code || selectedOilPurchaseReceipt.document_number || "")} lang={lang} /> : <div className="rounded-lg bg-emerald-50 p-4 text-center"><div className="text-xs text-stone-500">{l.oilPurchaseTraceability}</div><div className="font-mono text-2xl font-bold text-emerald-900" dir="ltr">{purchaseCodeDisplay(selectedOilPurchaseReceipt.traceability_code)}</div></div>}
            <div className="grid gap-3 sm:grid-cols-2 text-sm"><div><span className="text-stone-500">{l.oilPurchaseCustomer}: </span><strong>{value(selectedOilPurchaseReceipt.customer_name)}</strong></div><div><span className="text-stone-500">{lang === "ar" ? "الهاتف" : "Téléphone"}: </span><strong>{value(selectedOilPurchaseReceipt.customer_phone)}</strong></div><div><span className="text-stone-500">{l.quantity}: </span><strong>{selectedOilPurchaseReceipt.product_kind === "OLIVE" ? `${number(selectedOilPurchaseReceipt.quantity_kg)} kg` : `${number(selectedOilPurchaseReceipt.quantity_l)} L`}</strong></div><div><span className="text-stone-500">{l.oilPurchaseOilType}: </span><strong>{selectedOilPurchaseReceipt.product_kind === "OLIVE" ? l.olive : value(selectedOilPurchaseReceipt.oil_type, value(selectedOilPurchaseReceipt.quality_classification))}</strong></div><div><span className="text-stone-500">{l.oilPurchaseUnitPrice}: </span><strong>{money(selectedOilPurchaseReceipt.product_kind === "OLIVE" ? selectedOilPurchaseReceipt.unit_price_tnd_per_kg : selectedOilPurchaseReceipt.unit_price_tnd_per_l)} / {selectedOilPurchaseReceipt.product_kind === "OLIVE" ? "kg" : "L"}</strong></div><div><span className="text-stone-500">{lang === "ar" ? (selectedOilPurchaseReceipt.product_kind === "OLIVE" ? "الموقع" : "الخزان") : (selectedOilPurchaseReceipt.product_kind === "OLIVE" ? "Emplacement" : "Cuve")}: </span><strong>{value(selectedOilPurchaseReceipt.product_kind === "OLIVE" ? selectedOilPurchaseReceipt.location_code : selectedOilPurchaseReceipt.tank_code)}</strong></div></div>
            <div className="grid gap-3 border-t border-stone-200 pt-4 sm:grid-cols-3"><div><div className="text-xs text-stone-500">{l.oilPurchaseAgreed}</div><div className="text-lg font-bold">{money(latestOilPurchaseReceipt?.agreed_amount_tnd ?? selectedOilPurchaseReceipt.agreed_amount_tnd)}</div></div><div><div className="text-xs text-stone-500">{l.oilPurchasePaid}</div><div className="text-lg font-bold">{money(latestOilPurchaseReceipt?.paid_amount_tnd ?? selectedOilPurchaseReceipt.initial_paid_amount_tnd)}</div></div><div><div className="text-xs text-stone-500">{l.oilPurchaseOutstanding}</div><div className="text-lg font-bold text-amber-700">{money(latestOilPurchaseReceipt?.outstanding_amount_tnd ?? selectedOilPurchaseReceipt.initial_outstanding_amount_tnd)}</div></div></div>
            {Number(selectedOilPurchaseReceipt.initial_paid_amount_tnd ?? 0) > 0 && <div className="grid gap-2 border-t border-stone-200 pt-4 text-sm sm:grid-cols-3"><div><span className="text-stone-500">{l.ownershipPaymentDate}: </span><strong>{date(selectedOilPurchaseReceipt.initial_payment_date)}</strong></div><div><span className="text-stone-500">{l.ownershipPaymentMethod}: </span><strong>{paymentMethodLabel(selectedOilPurchaseReceipt.initial_payment_method)}</strong></div>{selectedOilPurchaseReceipt.initial_payment_reference && <div><span className="text-stone-500">{l.ownershipPaymentReference}: </span><strong>{value(selectedOilPurchaseReceipt.initial_payment_reference)}</strong></div>}</div>}
            <div className="border-t border-stone-200 pt-4 text-sm"><span className="text-stone-500">{l.oilPurchaseStatus}: </span><strong>{oilPurchaseStatusLabel(latestOilPurchaseReceipt?.payment_status ?? selectedOilPurchaseReceipt.initial_payment_status)}</strong></div>
            <div className="grid grid-cols-2 gap-8 pt-8 text-center text-xs text-stone-500"><div className="border-t border-stone-300 pt-2">{lang === "ar" ? "إمضاء الحريف" : "Signature du client"}</div><div className="border-t border-stone-300 pt-2">{lang === "ar" ? "إمضاء المعصرة" : "Signature de la huilerie"}</div></div>
          </CardContent>
        </Card>}
        {selectedOilPaymentReceipt && <Card className="oil-purchase-receipt-print code-reveal rounded-2xl border-2 border-dashed border-sky-300 bg-white p-8 text-stone-900 shadow-sm">
          <CardHeader className="no-print flex-row items-center justify-between p-0 pb-4"><CardTitle>{lang === "ar" ? "وصل دفع مستحقات الحريف" : "Reçu de paiement au client"}</CardTitle><div className="flex gap-2"><Button type="button" variant="outline" onClick={() => setSelectedOilPaymentReceipt(null)}>{lang === "ar" ? "إغلاق" : "Fermer"}</Button><Button type="button" onClick={() => window.print()}><Printer className="mr-2 size-4" />{lang === "ar" ? "طباعة الوصل" : "Imprimer le reçu"}</Button></div></CardHeader>
          <CardContent className="space-y-4 p-0"><div className="flex items-start justify-between gap-4 border-b border-stone-200 pb-4"><div><div className="font-heading text-lg font-bold">Oro Verde</div><div className="text-xs text-stone-500">{lang === "ar" ? "إثبات دفع للحريف" : "Justificatif de paiement au client"}</div></div><div className="text-end"><div className="text-xs font-semibold uppercase tracking-wider text-sky-700">{purchaseCodeDisplay(selectedOilPaymentReceipt.document_number)}</div><div className="mt-1 text-xs text-stone-500">{date(selectedOilPaymentReceipt.payment_date)}</div></div></div>
            <div className="space-y-2 text-sm"><div><span className="text-stone-500">{l.oilPurchaseCustomer}: </span><strong>{value(selectedOilPaymentReceipt.customer_name)}</strong></div><div><span className="text-stone-500">{l.oilPurchaseNumber}: </span><strong>{purchaseCodeDisplay(selectedOilPurchase?.document_number ?? selectedOilPaymentReceipt.purchase_document_id)}</strong></div><div><span className="text-stone-500">{l.ownershipPaymentMethod}: </span><strong>{paymentMethodLabel(selectedOilPaymentReceipt.method)}</strong></div><div><span className="text-stone-500">{l.ownershipPaymentReference}: </span><strong>{value(selectedOilPaymentReceipt.reference)}</strong></div></div>
            <div className="rounded-lg bg-sky-50 p-5 text-center"><div className="text-xs text-stone-500">{lang === "ar" ? "المبلغ المدفوع" : "Montant payé"}</div><div className="mt-1 text-3xl font-bold text-sky-900">{money(selectedOilPaymentReceipt.amount_tnd)}</div></div>
            <div className="border-t border-stone-200 pt-4 text-xs text-stone-500">{lang === "ar" ? "هذا الوصل يثبت تسجيل دفعة من مستحقات الحريف لدى المعصرة." : "Ce reçu atteste l’enregistrement d’un paiement dû au client par la huilerie."}</div>
          </CardContent>
        </Card>}
      </div>}

      {tab === "transfers" && <div className="space-y-4">
        <Card>
          <CardHeader><CardTitle>{l.internalMovementTitle}</CardTitle><CardDescription>{l.qualityRule}</CardDescription></CardHeader>
          <CardContent>
            {canPostStock && <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); postInternalMovement.mutate(); }}>
              <div className="grid gap-3 md:grid-cols-2">
                <label className="grid gap-1 text-sm font-medium">{l.movementType}
                  <select value={internalMovementKind} onChange={(e) => { setInternalMovementKind(e.target.value as "TRANSFER" | "OWNERSHIP_TRANSFER"); setInternalCustomerId(""); setInternalDestinationLocationId(""); setInternalDestinationOwnerKey(""); setOwnershipConsiderationType("GIFT"); setOwnershipAgreedAmount(""); setOwnershipInitialPaymentAmount(""); setOwnershipInitialPaymentReference(""); setInternalMovementKey(crypto.randomUUID()); }} className="h-10 rounded-lg border bg-background px-3 font-normal">
                    <option value="TRANSFER">{l.transferType}</option>
                    <option value="OWNERSHIP_TRANSFER">{l.ownershipTransferType}</option>
                  </select>
                </label>
                <label className="grid gap-1 text-sm font-medium">{l.productKind}
                  <select value={internalProductKind} onChange={(e) => { setInternalProductKind(e.target.value as "OLIVE" | "OIL"); setInternalCustomerId(""); setInternalSourceBalanceKey(""); setInternalDestinationLocationId(""); setInternalDestinationOwnerKey(""); setInternalMovementKey(crypto.randomUUID()); }} className="h-10 rounded-lg border bg-background px-3 font-normal">
                    <option value="OIL">{l.oil}</option><option value="OLIVE">{l.olive}</option>
                  </select>
                </label>
              </div>
              {internalMovementKind === "OWNERSHIP_TRANSFER" && <label className="grid max-w-2xl gap-1 text-sm font-medium">{lang === "ar" ? "الحريف البائع" : "Client vendeur"}
                <select value={internalCustomerId} onChange={(e) => { setInternalCustomerId(e.target.value); setInternalSourceBalanceKey(""); setInternalDestinationOwnerKey(e.target.value ? "MILL" : ""); setOwnershipConsiderationType(e.target.value ? "SALE" : "GIFT"); setOwnershipAgreedAmount(""); setOwnershipInitialPaymentAmount(""); setInternalMovementKey(crypto.randomUUID()); }} className="h-10 rounded-lg border bg-background px-3 font-normal">
                  <option value="">{lang === "ar" ? "اختر الحريف البائع" : "Sélectionner le client vendeur"}</option>
                  {internalPurchaseCustomers.map((owner) => <option key={owner.id} value={owner.id}>{owner.client_name} · {owner.client_phone}</option>)}
                </select>
              </label>}
              <label className="grid max-w-2xl gap-1 text-sm font-medium">{l.sourceBalance}
                <select required value={internalSourceBalanceKey} onChange={(e) => { const selectedKey = e.target.value; const selected = availableInternalBalances.find((balance) => [balance.product_kind, balance.lot_id, balance.location_id, ownerIdentity(balance.owner)].join("::") === selectedKey); setInternalSourceBalanceKey(selectedKey); setInternalDestinationLocationId(""); setInternalDestinationOwnerKey(selected?.owner?.kind === "CUSTOMER" ? "MILL" : ""); setOwnershipConsiderationType(selected?.owner?.kind === "CUSTOMER" ? "SALE" : "GIFT"); setOwnershipAgreedAmount(""); setOwnershipInitialPaymentAmount(""); setOwnershipInitialPaymentReference(""); setInternalMovementQuantity(internalMovementKind === "OWNERSHIP_TRANSFER" ? String(selected?.quantity_kg ?? "") : ""); setInternalMovementKey(crypto.randomUUID()); }} className="h-10 rounded-lg border bg-background px-3 font-normal">
                  <option value="">—</option>
                  {availableInternalBalances.map((balance) => {
                    const lot = (lots.data ?? []).find((item) => item.id === balance.lot_id);
                    const location = internalProductKind === "OIL"
                      ? (tanks.data ?? []).find((item) => item.id === balance.location_id)
                      : (locations.data ?? []).find((item) => item.id === balance.location_id);
                    const key = [balance.product_kind, balance.lot_id, balance.location_id, ownerIdentity(balance.owner)].join("::");
                    const linkedOilPurchase = (oilPurchases.data ?? []).find((purchase) => purchase.traceability_code === lot?.batch_code); const transferOwnerLabel = balance.owner?.kind === "CUSTOMER" ? (linkedOilPurchase?.document_number ? `${l.oilPurchaseNumber}: ${linkedOilPurchase.document_number}` : l.customer) : displayOwnerLabel(balance.owner); return <option key={key} value={key}>{lot?.batch_code ?? "—"} · {location?.code ?? balance.location_id} · {transferOwnerLabel} · {number(balance.quantity_kg)} {internalProductKind === "OIL" ? "L" : "kg"}</option>;
                  })}
                </select>
              </label>
              <div className="grid gap-3 md:grid-cols-2">
                {internalMovementKind === "TRANSFER" ? <label className="grid gap-1 text-sm font-medium">{l.targetLocation}
                  <select required value={internalDestinationLocationId} onChange={(e) => { setInternalDestinationLocationId(e.target.value); setInternalMovementKey(crypto.randomUUID()); }} disabled={!selectedInternalBalance} className="h-10 rounded-lg border bg-background px-3 font-normal">
                    <option value="">—</option>
                    {internalDestinationLocations.filter((item) => item.id !== selectedInternalBalance?.location_id).map((item) => <option key={item.id} value={item.id}>{item.code} · {item.name ?? item.code}</option>)}
                  </select>
                </label> : <label className="grid gap-1 text-sm font-medium">{l.targetOwner}
                  <select required value={internalDestinationOwnerKey} onChange={(e) => { const selectedKey = e.target.value; setInternalDestinationOwnerKey(selectedKey); setOwnershipConsiderationType(selectedInternalBalance?.owner?.kind === "CUSTOMER" && selectedKey === "MILL" ? "SALE" : "GIFT"); setOwnershipAgreedAmount(""); setOwnershipInitialPaymentAmount(""); setOwnershipInitialPaymentReference(""); setInternalMovementKey(crypto.randomUUID()); if (selectedKey.startsWith("CLIENT:")) resolveInternalDestinationOwner.mutate(selectedKey.slice("CLIENT:".length)); }} disabled={!selectedInternalBalance || resolveInternalDestinationOwner.isPending} className="h-10 rounded-lg border bg-background px-3 font-normal">
                    <option value="">—</option>
                    {internalDestinationOwnerOptions.map((item) => <option key={item.key} value={item.key}>{item.label}</option>)}
                  </select>
                </label>}
                <label className="grid gap-1 text-xs font-medium">{l.quantity}
                  <input required type="number" min="0.001" step="0.001" max={selectedInternalBalance?.quantity_kg ?? undefined} value={internalMovementQuantity} onChange={(e) => { setInternalMovementQuantity(e.target.value); setInternalMovementKey(crypto.randomUUID()); }} disabled={!selectedInternalBalance || internalMovementKind === "OWNERSHIP_TRANSFER"} className="h-10 rounded-lg border bg-background px-3 font-normal" />
                  {selectedInternalBalance && <span className="text-xs text-muted-foreground">{l.quantity}: {number(selectedInternalBalance.quantity_kg)} {internalProductKind === "OIL" ? "L" : "kg"}</span>}
                </label>
              </div>
              {internalMovementKind === "OWNERSHIP_TRANSFER" && <div className="space-y-3 rounded-xl border p-4">
                <label className="grid max-w-2xl gap-1 text-sm font-medium">{l.ownershipConsentMethod}
                  <select required value={ownershipConsentMethod} onChange={(e) => { setOwnershipConsentMethod(e.target.value as "DOCUMENT" | "IN_APP"); setOwnershipConsentReference(""); setOwnershipConsentConfirmed(false); setInternalMovementKey(crypto.randomUUID()); }} className="h-10 rounded-lg border bg-background px-3 font-normal">
                    <option value="DOCUMENT">{l.consentDocument}</option><option value="IN_APP">{l.consentInApp}</option>
                  </select>
                </label>
                {ownershipConsentMethod === "DOCUMENT" ? <label className="grid max-w-2xl gap-1 text-sm font-medium">{l.consentDocumentReference}
                  <input required minLength={1} maxLength={120} value={ownershipConsentReference} onChange={(e) => { setOwnershipConsentReference(e.target.value); setInternalMovementKey(crypto.randomUUID()); }} className="h-10 rounded-lg border bg-background px-3 font-normal" />
                </label> : <div className="space-y-2">
                  <label className="grid max-w-2xl gap-1 text-sm font-medium">{l.consentCustomerName}
                    <input required minLength={2} maxLength={120} value={me.data?.full_name ?? ""} readOnly aria-readonly="true" className="h-10 rounded-lg border bg-background px-3 font-normal" />
                  </label>
                  <label className="flex items-start gap-2 text-sm font-normal"><input type="checkbox" required checked={ownershipConsentConfirmed} onChange={(e) => { setOwnershipConsentConfirmed(e.target.checked); setInternalMovementKey(crypto.randomUUID()); }} className="mt-1" />{l.consentConfirm}</label>
                </div>}
                <p className="text-xs text-muted-foreground">{l.consentEvidenceRequired}</p>
              </div>}
              {internalMovementKind === "OWNERSHIP_TRANSFER" && <div className="space-y-3 rounded-xl border p-4">
                <label className="grid max-w-2xl gap-1 text-sm font-medium">{l.ownershipConsideration}
                  <select value={ownershipConsiderationType} onChange={(e) => { setOwnershipConsiderationType(e.target.value as "SALE" | "GIFT"); setOwnershipAgreedAmount(""); setOwnershipInitialPaymentAmount(""); setOwnershipInitialPaymentReference(""); setInternalMovementKey(crypto.randomUUID()); }} className="h-10 rounded-lg border bg-background px-3 font-normal">
                    <option value="SALE" disabled={selectedInternalBalance?.owner?.kind !== "CUSTOMER" || internalDestinationOwnerKey !== "MILL"}>{l.ownershipSale}</option><option value="GIFT">{l.ownershipGift}</option>
                  </select>
                </label>
                {ownershipConsiderationType === "SALE" && <label className="grid max-w-2xl gap-1 text-sm font-medium">{l.ownershipAgreedAmount} ({internalProductKind === "OIL" ? "TND/L" : "TND/kg"})
                  <input required type="text" inputMode="decimal" placeholder="0,000" value={ownershipAgreedAmount} onChange={(e) => { setOwnershipAgreedAmount(e.target.value); setInternalMovementKey(crypto.randomUUID()); }} className="h-10 rounded-lg border bg-background px-3 font-normal" />
                  <span className="text-sm font-semibold text-emerald-700">{lang === "ar" ? "المبلغ الجملي:" : "Total calculé:"} {parseTndInputToMillimes(ownershipAgreedAmount) > 0 && Number(internalMovementQuantity) > 0 ? money(unitPriceTndToTotalDinars(ownershipAgreedAmount, internalMovementQuantity)) : "—"} TND</span>
                  <span className="text-xs text-muted-foreground">{l.ownershipSaleAccountingNote}</span>
                </label>}
                {ownershipConsiderationType === "SALE" && <div className="grid gap-3 rounded-lg bg-muted/30 p-3 md:grid-cols-2">
                  <label className="grid gap-1 text-sm font-medium">{l.ownershipInitialPayment}
                    <input type="text" inputMode="decimal" placeholder="0,000" value={ownershipInitialPaymentAmount} onChange={(e) => { setOwnershipInitialPaymentAmount(e.target.value); setInternalMovementKey(crypto.randomUUID()); }} className="h-10 rounded-lg border bg-background px-3 font-normal" />
                  </label>
                  <label className="grid gap-1 text-sm font-medium">{l.ownershipPaymentDate}
                    <input type="date" value={ownershipInitialPaymentDate} onChange={(e) => { setOwnershipInitialPaymentDate(e.target.value); setInternalMovementKey(crypto.randomUUID()); }} disabled={!(parseTndInputToMillimes(ownershipInitialPaymentAmount) > 0)} className="h-10 rounded-lg border bg-background px-3 font-normal" />
                  </label>
                  <label className="grid gap-1 text-sm font-medium">{l.ownershipPaymentMethod}
                    <select value={ownershipInitialPaymentMethod} onChange={(e) => { setOwnershipInitialPaymentMethod(e.target.value as "CASH" | "BANK_TRANSFER" | "CHEQUE"); setOwnershipInitialPaymentReference(""); setInternalMovementKey(crypto.randomUUID()); }} disabled={!(parseTndInputToMillimes(ownershipInitialPaymentAmount) > 0)} className="h-10 rounded-lg border bg-background px-3 font-normal">
                      <option value="CASH">{lang === "ar" ? "نقداً" : "Espèces"}</option><option value="BANK_TRANSFER">{lang === "ar" ? "تحويل بنكي" : "Virement bancaire"}</option><option value="CHEQUE">{lang === "ar" ? "شيك" : "Chèque"}</option>
                    </select>
                  </label>
                  {ownershipInitialPaymentMethod !== "CASH" && <label className="grid gap-1 text-sm font-medium">{l.ownershipPaymentReference}
                    <input required={parseTndInputToMillimes(ownershipInitialPaymentAmount) > 0} maxLength={120} value={ownershipInitialPaymentReference} onChange={(e) => { setOwnershipInitialPaymentReference(e.target.value); setInternalMovementKey(crypto.randomUUID()); }} disabled={!(parseTndInputToMillimes(ownershipInitialPaymentAmount) > 0)} className="h-10 rounded-lg border bg-background px-3 font-normal" />
                  </label>}
                  <p className="text-xs text-muted-foreground md:col-span-2">{l.ownershipPaymentCreditNote}</p>
                </div>}
              </div>}

              {availableInternalBalances.length === 0 && <p className="text-sm text-amber-700">{l.noAvailableBalance}</p>}
              <div className="flex justify-end">
                <Button type="submit" disabled={postInternalMovement.isPending || resolveInternalDestinationOwner.isPending || !selectedInternalBalance || !(Number(internalMovementQuantity) > 0) || Number(internalMovementQuantity) > Number(selectedInternalBalance?.quantity_kg ?? 0) || (internalMovementKind === "TRANSFER" ? !internalDestinationLocationId : !internalDestinationOwnerKey || !internalDestinationOwnerOptions.some((item) => item.key === internalDestinationOwnerKey) || (ownershipConsentMethod === "DOCUMENT" ? !ownershipConsentReference.trim() : !(me.data?.full_name ?? "").trim() || !ownershipConsentConfirmed) || (ownershipConsiderationType === "SALE" && (!(parseTndInputToMillimes(ownershipAgreedAmount) > 0) || parseTndInputToMillimes(ownershipInitialPaymentAmount) > Math.round(parseTndInputToMillimes(ownershipAgreedAmount) * Number(internalMovementQuantity)) || (parseTndInputToMillimes(ownershipInitialPaymentAmount) > 0 && ownershipInitialPaymentMethod !== "CASH" && !ownershipInitialPaymentReference.trim()))))}>
                  {l.postInternalMovement}
                </Button>
              </div>
            </form>}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>{l.internalMovementHistory}</CardTitle></CardHeader>
          <CardContent><Table><TableHeader><TableRow><TableHead>{l.document}</TableHead><TableHead>{l.movement}</TableHead><TableHead>{l.product}</TableHead><TableHead>{lang === "ar" ? "الكمية (كغ / لتر)" : "Quantité (kg / L)"}</TableHead><TableHead>{l.source}</TableHead><TableHead>{l.destination}</TableHead><TableHead>{l.owner}</TableHead><TableHead>{l.ownershipEvidenceHistory}</TableHead><TableHead>{l.created}</TableHead></TableRow></TableHeader>
            <TableBody>{(internalMovementDocuments.data ?? []).map((movement) => {
              const movementLot = (lots.data ?? []).find((lot) => lot.id === movement.lot_id);
              const evidence = movement.consent_evidence;
              const consideration = movement.consideration;
              return <TableRow key={movement.id} className={qrBatchCode && movementLot?.batch_code === qrBatchCode ? "bg-amber-100 ring-2 ring-inset ring-amber-500" : undefined}>
                <TableCell className="font-mono font-bold text-stone-900">{lotCode(movementLot, movement.document_number)}</TableCell>
                <TableCell>{value(movement.movement_kind)}</TableCell>
                <TableCell>{movement.product_kind === "OLIVE" ? l.olive : l.oil}</TableCell>
                <TableCell>{number(movement.quantity_kg)}</TableCell>
                <TableCell>{value((movement.product_kind === "OIL" ? (tanks.data ?? []) : (locations.data ?? [])).find((item) => item.id === movement.source_location_id)?.code ?? movement.source_location_id)}</TableCell>
                <TableCell>{value((movement.product_kind === "OIL" ? (tanks.data ?? []) : (locations.data ?? [])).find((item) => item.id === movement.destination_location_id)?.code ?? movement.destination_location_id)}</TableCell>
                <TableCell>{(() => { const movementLot = (lots.data ?? []).find((lot) => lot.id === movement.lot_id); const linkedOilPurchase = (oilPurchases.data ?? []).find((purchase) => purchase.traceability_code === movementLot?.batch_code); const labelOwner = (owner: AnyRecord | undefined) => owner?.kind === "CUSTOMER" ? (linkedOilPurchase?.document_number ? `${l.oilPurchaseNumber}: ${linkedOilPurchase.document_number}` : l.customer) : displayOwnerLabel(owner); return <>{labelOwner(movement.source_owner)} → {labelOwner(movement.destination_owner)}</>; })()}</TableCell>
                <TableCell className="text-xs">{movement.movement_kind === "OWNERSHIP_TRANSFER" ? <div className="space-y-1"><div>{evidence?.method === "DOCUMENT" ? l.ownershipEvidenceDocument : l.ownershipEvidenceApp}: {value(evidence?.document_reference ?? evidence?.customer_name)}</div><div>{consideration?.type === "SALE" ? `${l.ownershipEvidenceSale} · ${money(consideration?.agreed_amount)}` : l.ownershipEvidenceGift}</div>{(movement.customer_purchase_document_number ?? movement.oil_purchase_document_number) && <div>{l.oilPurchaseNumber}: <span className="font-mono">{value(movement.customer_purchase_document_number ?? movement.oil_purchase_document_number)}</span></div>}{(movement.customer_purchase_document_number ?? movement.oil_purchase_document_number) && <div>{l.oilPurchasePaid}: {money(consideration?.paid_amount)} · {l.oilPurchaseOutstanding}: {money(consideration?.outstanding_amount)}</div>}</div> : "—"}</TableCell>
                <TableCell>{date(movement.created_at)}</TableCell>
              </TableRow>;
            })}{(!internalMovementDocuments.isLoading && !(internalMovementDocuments.data?.length)) && <EmptyRow colSpan={8} text={l.noRows} />}</TableBody>
          </Table></CardContent>
        </Card>

      </div>}

      {tab === "stock" && stockView === "movements" && (!embeddedStockView || embeddedStockView === "movements") && <Card data-embedded-stock-section><CardHeader><CardTitle>{l.movements}</CardTitle></CardHeader><CardContent><Table><TableHeader><TableRow><TableHead>{l.document}</TableHead><TableHead>{l.movement}</TableHead><TableHead>{l.product}</TableHead><TableHead>{l.quantity}</TableHead><TableHead>{l.source}</TableHead><TableHead>{l.destination}</TableHead><TableHead>{l.created}</TableHead></TableRow></TableHeader><TableBody>{(movements.data ?? []).map((m) => <TableRow key={m.id} className={qrBatchCode && (lots.data ?? []).find((lot) => lot.id === m.lot_id)?.batch_code === qrBatchCode ? "bg-amber-100 ring-2 ring-inset ring-amber-500" : undefined}><TableCell className="font-mono font-bold text-stone-900">{lotCode((lots.data ?? []).find((lot) => lot.id === m.lot_id), m.document_number)}</TableCell><TableCell>{value(m.movement_kind)}</TableCell><TableCell>{m.product_kind === "OLIVE" ? l.olive : l.oil}</TableCell><TableCell>{number(m.quantity_kg)} {m.product_kind === "OIL" ? "L" : "kg"}</TableCell><TableCell>{value((m.product_kind === "OIL" ? (tanks.data ?? []) : (locations.data ?? [])).find((item) => item.id === m.source_location_id)?.code ?? (m.product_kind === "OIL" ? (tanks.data ?? []) : (locations.data ?? [])).find((item) => item.id === m.source_location_id)?.name, "—")}</TableCell><TableCell>{value((m.product_kind === "OIL" ? (tanks.data ?? []) : (locations.data ?? [])).find((item) => item.id === m.destination_location_id)?.code ?? (m.product_kind === "OIL" ? (tanks.data ?? []) : (locations.data ?? [])).find((item) => item.id === m.destination_location_id)?.name, "—")}</TableCell><TableCell>{date(m.created_at)}</TableCell></TableRow>)}{(!movements.isLoading && !(movements.data?.length)) && <EmptyRow colSpan={7} text={l.noRows} />}</TableBody></Table></CardContent></Card>}


      {tab === "laboratory" && <div className="space-y-4">
        <Card>
          <CardHeader><CardTitle>{lang === "ar" ? "متابعة الجودة" : "Suivi qualité"}</CardTitle>
            <CardDescription>{lang === "ar" ? "هذه الصفحة للمتابعة فقط. إجراء التحاليل وتسجيل النتائج واتخاذ قرار الاعتماد يتم حصرياً من صفحة Laboratoire، ولعيّنة ما قبل الإنتاج فقط." : "Consultation uniquement. Les analyses, la saisie des résultats et la décision de libération sont effectuées exclusivement dans Laboratoire, sur l’échantillon préproduction."}</CardDescription>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            {lang === "ar" ? "لا يُجرى أي تحليل للزيت بعد العصر. ينتقل اعتماد عيّنة ما قبل الإنتاج إلى دفعة الزيت الناتجة مع الاحتفاظ برابط التتبّع." : "Aucune analyse de l’huile après trituration. La libération de l’échantillon préproduction est conservée pour l’huile produite avec le même lien de traçabilité."}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>{lang === "ar" ? "سجل تجارب العصر قبل الإنتاج" : "Historique des essais de trituration"}</CardTitle>
            <CardDescription>{lang === "ar" ? "سجل التجارب الفعلية فقط؛ عينات تحليل الشراء الآلية لا تظهر هنا لأنها لا تستهلك زيتونًا ولا تمثل عملية عصر." : "Essais physiques uniquement. Les échantillons automatiques d’analyse d’achat sont exclus car ils ne consomment pas d’olives et ne constituent pas un essai réel."}</CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader><TableRow>
                <TableHead>{lang === "ar" ? "رقم التجربة" : "N° essai"}</TableHead>
                <TableHead>{lang === "ar" ? "كود الشراء" : "Code achat"}</TableHead>
                <TableHead>{lang === "ar" ? "دفعة الزيتون" : "Lot d’olives"}</TableHead>
                <TableHead>{lang === "ar" ? "تاريخ التجربة" : "Date de l’essai"}</TableHead>
                <TableHead>{lang === "ar" ? "كمية الزيتون المستهلكة (كغ)" : "Olives consommées (kg)"}</TableHead>
                <TableHead>{lang === "ar" ? "كمية عينة الزيت (لتر)" : "Huile échantillon (L)"}</TableHead>
                <TableHead>{lang === "ar" ? "الحالة" : "Statut"}</TableHead>
                <TableHead>{lang === "ar" ? "ملاحظات" : "Notes"}</TableHead>
              </TableRow></TableHeader>
              <TableBody>
                {(preproductionSamples.data ?? []).filter((sample) => !sample.auto_generated_for_purchase_analysis).map((sample) => {
                  const sourceLot = (lots.data ?? []).find((item) => item.id === sample.source_olive_lot_id);
                  return <TableRow key={sample.id}>
                    <TableCell className="font-mono font-bold text-stone-900">{purchaseCodeDisplay(sample.document_number)}</TableCell>
                    <TableCell className="font-mono font-bold text-stone-900">{purchaseCodeDisplay(sample.batch_code)}</TableCell>
                    <TableCell className="font-mono font-bold text-stone-900">{lotCode(sourceLot, sample.source_olive_lot_id)}</TableCell>
                    <TableCell>{date(sample.trial_date)}</TableCell>
                    <TableCell>{number(sample.input_olive_quantity_kg)}</TableCell>
                    <TableCell>{number(sample.sample_oil_quantity_kg)}</TableCell>
                    <TableCell><span className={`inline-flex rounded-full px-2 py-1 text-xs font-semibold ${sample.status === "COMPLETED" ? "bg-emerald-100 text-emerald-800" : "bg-stone-100 text-stone-700"}`}>{sample.status === "COMPLETED" ? (lang === "ar" ? "مكتملة" : "Terminée") : sample.status === "CANCELLED" ? (lang === "ar" ? "ملغاة" : "Annulée") : value(sample.status)}</span></TableCell>
                    <TableCell className="max-w-xs whitespace-normal text-xs">{value(sample.notes)}</TableCell>
                  </TableRow>;
                })}
                {(!preproductionSamples.isLoading && !(preproductionSamples.data ?? []).some((sample) => !sample.auto_generated_for_purchase_analysis)) && <EmptyRow colSpan={8} text={l.noRows} />}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
        <Card><CardHeader><CardTitle>{l.assessmentList}</CardTitle></CardHeader><CardContent>
          <Table><TableHeader><TableRow><TableHead>{l.qualityLot}</TableHead><TableHead>{l.sampleReference}</TableHead><TableHead>{l.laboratory}</TableHead><TableHead>{l.submitter}</TableHead><TableHead>{l.status}</TableHead><TableHead>{l.created}</TableHead>{pumpSettings.data?.pump_system_enabled && <TableHead>{lang === "ar" ? "مضخّة التعبئة" : "Pompe de remplissage"}</TableHead>}<TableHead>{l.actions}</TableHead></TableRow></TableHeader>
            <TableBody>{(quality.data ?? []).map((assessment) => <TableRow key={assessment.id}>
              <TableCell className="font-mono font-bold text-stone-900"><span className="font-mono font-bold text-stone-900">{lotCode((lots.data ?? []).find((lot) => lot.id === assessment.oil_lot_id), assessment.oil_lot_id)}</span></TableCell>
              <TableCell>{purchaseCodeDisplay(assessment.sample_reference)}</TableCell>
              <TableCell>{value(assessment.laboratory_name)}</TableCell>
              <TableCell>{value(assessment.created_by_name)}</TableCell>
              <TableCell>{assessment.status === "AWAITING_INDEPENDENT_REVIEW" ? l.awaitingReview : l.reviewed + " · " + value(assessment.decision)}</TableCell>
              <TableCell>{date(assessment.created_at)}</TableCell><TableCell><div className="flex flex-wrap items-center gap-2"><a href={`/commercial/certificate/${encodeURIComponent(assessment.id)}?from=quality`} className="text-sm font-medium text-emerald-700 underline">{l.viewCertificate}</a></div></TableCell>
            </TableRow>)}{(!quality.isLoading && !(quality.data?.length)) && <EmptyRow colSpan={7} text={l.noRows} />}</TableBody>
          </Table>
        </CardContent></Card>
      </div>}

      {tab === "procurement" && procurementView === "suppliers" && <div className="gs-suppliers-compact space-y-3 text-sm">
        <div className="grid gap-3 xl:grid-cols-[280px_minmax(0,1fr)]">
          <div className="rounded-2xl border border-teal-200 bg-white p-4 shadow-sm">
            {isAdmin && <Button type="button" className="mb-3 w-full rounded-xl bg-teal-600 hover:bg-teal-700" onClick={() => { cancelSupplierEdit(); setShowSupplierForm((v) => !v); }}>
              <Plus className="mr-2 size-4"/>{lang === "ar" ? "إضافة مزوّد جديد" : "Nouveau fournisseur"}
            </Button>}
            {showSupplierForm && <form className="mb-4 space-y-3 rounded-xl border border-teal-200 bg-teal-50/60 p-3" onSubmit={(event) => { event.preventDefault(); if (supplierName.trim().length >= 2) editingSupplier ? updateSupplier.mutate() : addSupplier.mutate(); }}>
              <div className="font-semibold text-teal-900">{editingSupplier ? l.editSupplier : l.addSupplier}</div>
              <label className="grid gap-1 text-sm font-medium">{l.supplierName}<input required minLength={2} maxLength={160} value={supplierName} onChange={(e) => setSupplierName(e.target.value)} className="h-10 rounded-xl border bg-white px-3 font-normal"/></label>
              <label className="grid gap-1 text-sm font-medium">{l.supplierPhone}<input maxLength={40} value={supplierPhone} onChange={(e) => setSupplierPhone(e.target.value)} className="h-10 rounded-xl border bg-white px-3 font-normal"/></label>
              <label className="grid gap-1 text-sm font-medium">{l.taxId}<input maxLength={80} value={supplierTaxId} onChange={(e) => setSupplierTaxId(e.target.value)} className="h-10 rounded-xl border bg-white px-3 font-normal"/></label>
              <label className="grid gap-1 text-sm font-medium">{l.notes}<input maxLength={1000} value={supplierNotes} onChange={(e) => setSupplierNotes(e.target.value)} className="h-10 rounded-xl border bg-white px-3 font-normal"/></label>
              <div className="flex gap-2"><Button type="submit" disabled={addSupplier.isPending || updateSupplier.isPending || supplierName.trim().length < 2} className="rounded-xl bg-teal-600 hover:bg-teal-700">{editingSupplier ? l.saveSupplierChanges : l.addSupplier}</Button><Button type="button" variant="outline" className="rounded-xl" onClick={() => { cancelSupplierEdit(); setShowSupplierForm(false); }}>{l.cancelSupplierEdit}</Button></div>
            </form>}
            <div className="relative mb-3"><Search className="absolute left-3 top-3 size-4 text-stone-400"/><input value={supplierSearch} onChange={(e) => setSupplierSearch(e.target.value)} placeholder={lang === "ar" ? "البحث عن مزوّد..." : "Rechercher un fournisseur..."} className="h-10 w-full rounded-xl border bg-white pl-9 pr-3 text-sm"/></div>
            {supplierRows.filter((supplier) => String(supplier.name ?? "").toLowerCase().includes(supplierSearch.toLowerCase()) || String(supplier.phone ?? "").includes(supplierSearch)).length === 0 && <p className="py-10 text-center text-sm text-stone-500">{l.noRows}</p>}
            <ul className="max-h-[65vh] space-y-1 overflow-y-auto">
              {supplierRows.filter((supplier) => String(supplier.name ?? "").toLowerCase().includes(supplierSearch.toLowerCase()) || String(supplier.phone ?? "").includes(supplierSearch)).map((supplier) => {
                const count = purchaseRows.filter((purchase) => purchase.supplier_id === supplier.id).length;
                const kg = purchaseRows.filter((purchase) => purchase.supplier_id === supplier.id && purchase.purchase_kind !== "OIL").reduce((sum, purchase) => sum + Number(purchase.total_quantity_kg ?? 0), 0);
                const litres = purchaseRows.filter((purchase) => purchase.supplier_id === supplier.id && purchase.purchase_kind === "OIL").reduce((sum, purchase) => sum + Number(purchase.total_quantity_l ?? purchase.quantity_l ?? 0), 0);
                return <li key={supplier.id}><button type="button" onClick={() => { setSelectedSupplierId(supplier.id); setShowSupplierForm(false); cancelSupplierEdit(); }} className={`w-full rounded-xl px-3 py-2.5 text-start transition-colors duration-200 ${supplier.id === selectedSupplierId ? "bg-teal-50 ring-1 ring-teal-300" : "hover:bg-stone-50"}`}>
                  <div className="flex items-center justify-between gap-2"><span className="truncate font-medium text-stone-900">{value(supplier.name)}</span><span className="rounded-full bg-teal-100 px-2 py-0.5 text-xs font-semibold text-teal-800">{count}×</span></div>
                  <div className="mt-0.5 flex justify-between gap-2 text-xs text-stone-500"><span dir="ltr">{value(supplier.phone)}</span><span>{number(kg)} kg · {number(litres)} L</span></div>
                </button></li>;
              })}
            </ul>
          </div>
          <div>
            {!selectedSupplier && <div className="grid min-h-72 place-items-center rounded-2xl border-2 border-dashed border-stone-200 bg-white/60 p-8 text-center text-stone-500"><div><BookUser className="mx-auto mb-3 size-10 text-teal-400"/>{lang === "ar" ? "اختر مزوّداً لعرض ملفه وسجل معاملاته" : "Sélectionnez un fournisseur pour consulter son dossier"}</div></div>}
            {selectedSupplier && <div className="code-reveal space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-4 rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
                <div><div className="text-xs font-semibold uppercase tracking-wider text-stone-500">{lang === "ar" ? "المزوّد" : "Fournisseur"}</div><div className="font-heading text-3xl font-bold text-stone-900">{value(selectedSupplier.name)}</div><div className="mt-1 flex items-center gap-2 text-sm text-stone-600"><Phone className="size-4"/><span dir="ltr">{value(selectedSupplier.phone)}</span></div><div className="mt-1 text-xs text-stone-500">{l.taxId}: {value(selectedSupplier.tax_identifier)}</div></div>
                <div className="flex gap-2">{canEditRecords && <Button variant="outline" onClick={() => { beginSupplierEdit(selectedSupplier); setShowSupplierForm(true); }} className="rounded-xl border-teal-300 text-teal-800 hover:bg-teal-50"><Pencil className="size-4"/>{l.editSupplier}</Button>}{canDeleteRecords && <Button variant="outline" onClick={() => window.confirm(l.confirmDeleteSupplier) && deleteSupplier.mutate(selectedSupplier)} disabled={deleteSupplier.isPending} className="rounded-xl border-red-200 text-red-700 hover:bg-red-50"><Trash2 className="size-4"/>{l.deleteSupplier}</Button>}</div>
              </div>
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
                <StatCard tone="rose" label={lang === "ar" ? "عدد المشتريات" : "Achats"} value={supplierPurchaseCount} icon={<ShoppingCart />} />
                <StatCard tone="olive" label={lang === "ar" ? "الزيتون المشترى" : "Olives achetées"} value={number(supplierTotalKg)} unit="kg" icon={<Sprout />} />
                <StatCard tone="gold" label={lang === "ar" ? "المشتريات المعتمدة" : "Achats approuvés"} value={supplierApprovedPurchases.length} icon={<ShieldCheck />} />
                <StatCard tone="sky" label={lang === "ar" ? "مسودات" : "Brouillons"} value={supplierDraftPurchases.length} icon={<ClipboardList />} />
                <StatCard tone="violet" label={lang === "ar" ? "قيمة المشتريات" : "Montant des achats"} value={money(supplierTotalAmount)} icon={<Wallet />} />
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <StatCard tone="emerald" label={lang === "ar" ? "إجمالي المشتريات المعتمدة" : "Achats approuvés"} value={money(supplierStatement.data?.total_purchases_tnd ?? 0)} icon={<ShoppingCart />} />
                <StatCard tone="sky" label={lang === "ar" ? "إجمالي المدفوع" : "Total payé"} value={money(supplierStatement.data?.total_paid_tnd ?? 0)} icon={<Wallet />} />
                <StatCard tone="rose" label={lang === "ar" ? "الدين المتبقي للمزوّد" : "Dette restante"} value={money(supplierStatement.data?.outstanding_tnd ?? 0)} icon={<FileText />} />
              </div>
              <div className="no-print flex justify-end">
                <Button type="button" variant="outline" onClick={printSupplierStatement} disabled={!supplierStatement.data}>
                  <Printer className="mr-2 size-4"/>{lang === "ar" ? "طباعة كشف حساب المزوّد PDF" : "Imprimer le relevé fournisseur PDF"}
                </Button>
              </div>
              <div className="print-sheet print-area supplier-statement-print rounded-2xl border border-stone-200 bg-white p-8 text-stone-900">
                <div className="mb-5 flex items-start justify-between border-b pb-4">
                  <div><div className="text-2xl font-bold">Oro Verde</div><div className="text-sm text-stone-500">{lang === "ar" ? "كشف حساب المزوّد" : "Relevé de compte fournisseur"}</div></div>
                  <div className="text-end"><div className="text-lg font-bold">{value(selectedSupplier.name)}</div><div className="text-sm">{value(selectedSupplier.phone)}</div><div className="text-xs text-stone-500">{new Date().toLocaleDateString(lang === "ar" ? "ar-TN" : "fr-FR")}</div></div>
                </div>
                <div className="mb-4 grid grid-cols-3 gap-3 text-sm">
                  <div><div className="text-stone-500">{lang === "ar" ? "المشتريات" : "Achats"}</div><b>{money(supplierStatement.data?.total_purchases_tnd ?? 0)}</b></div>
                  <div><div className="text-stone-500">{lang === "ar" ? "المدفوع" : "Payé"}</div><b>{money(supplierStatement.data?.total_paid_tnd ?? 0)}</b></div>
                  <div><div className="text-stone-500">{lang === "ar" ? "المتبقي" : "Solde dû"}</div><b>{money(supplierStatement.data?.outstanding_tnd ?? 0)}</b></div>
                </div>
                <table className="w-full border-collapse text-sm">
                  <thead><tr className="border-b text-start"><th className="p-2">{lang === "ar" ? "التاريخ" : "Date"}</th><th className="p-2">{lang === "ar" ? "الوثيقة" : "Document"}</th><th className="p-2">{lang === "ar" ? "البيان" : "Opération"}</th><th className="p-2 text-end">{lang === "ar" ? "المبلغ" : "Montant"}</th><th className="p-2 text-end">{lang === "ar" ? "الرصيد" : "Solde"}</th></tr></thead>
                  <tbody>{(supplierStatement.data?.entries ?? []).map((entry: AnyRecord) => <tr key={entry.document_number} className="border-b"><td className="p-2" dir="ltr">{date(entry.date)}</td><td className="p-2 font-mono">{value(entry.document_number)}</td><td className="p-2">{entry.entry_type === "PURCHASE_OIL" ? (lang === "ar" ? "شراء زيت" : "Achat d’huile") : entry.entry_type === "PURCHASE" ? (lang === "ar" ? "شراء زيتون" : "Achat d’olives") : (lang === "ar" ? "خلاص" : "Paiement")} {entry.method ? `· ${paymentMethodLabel(entry.method)}` : ""}</td><td className="p-2 text-end">{money(entry.amount_tnd)}</td><td className="p-2 text-end font-semibold">{money(entry.balance_tnd)}</td></tr>)}</tbody>
                </table>
              </div>
              {supplierPaymentPurchase && <Card className="no-print border-2 border-emerald-200 bg-emerald-50/50">
                <CardHeader><CardTitle>{lang === "ar" ? "تسجيل خلاص للمزوّد" : "Enregistrer un paiement fournisseur"}</CardTitle><CardDescription>{value(supplierPaymentPurchase.document_number)} · {lang === "ar" ? "المتبقي" : "Reste dû"}: {money(supplierStatement.data?.purchase_balances?.find((balance: AnyRecord) => balance.purchase_id === supplierPaymentPurchase.id)?.outstanding_tnd ?? supplierPaymentPurchase.total_amount_dt)}</CardDescription></CardHeader>
                <CardContent>
                  <form className="grid gap-3 md:grid-cols-2" onSubmit={(event) => { event.preventDefault(); if (parseTndInputToMillimes(supplierPaymentAmount) > 0) recordSupplierPayment.mutate(); }}>
                    <label className="grid gap-1 text-sm font-medium">{lang === "ar" ? "مبلغ الخلاص" : "Montant du paiement"}<input required inputMode="decimal" value={supplierPaymentAmount} onChange={(event) => setSupplierPaymentAmount(event.target.value)} placeholder="0,000" className="h-10 rounded-xl border bg-white px-3"/></label>
                    <label className="grid gap-1 text-sm font-medium">{lang === "ar" ? "تاريخ الخلاص" : "Date du paiement"}<input required type="date" value={supplierPaymentDate} onChange={(event) => setSupplierPaymentDate(event.target.value)} className="h-10 rounded-xl border bg-white px-3"/></label>
                    <label className="grid gap-1 text-sm font-medium">{lang === "ar" ? "طريقة الدفع" : "Mode de paiement"}<select value={supplierPaymentMethod} onChange={(event) => { const method = event.target.value as "CASH" | "BANK_TRANSFER" | "CHEQUE"; setSupplierPaymentMethod(method); setSupplierPaymentTreasuryAccountId(""); if (method === "CASH") setSupplierPaymentReference(""); }} className="h-10 rounded-xl border bg-white px-3"><option value="CASH">{lang === "ar" ? "نقداً" : "Espèces"}</option><option value="BANK_TRANSFER">{lang === "ar" ? "تحويل بنكي" : "Virement bancaire"}</option><option value="CHEQUE">{lang === "ar" ? "صك" : "Chèque"}</option></select></label>
                    {supplierTreasuryAccounts.isLoading ? <div className="text-sm text-muted-foreground">{lang === "ar" ? "جار تحميل حسابات الخزينة..." : "Chargement des comptes de trésorerie..."}</div> : supplierTreasuryAccounts.isError ? <div className="text-sm text-rose-700">{lang === "ar" ? "تعذر تحميل حسابات الخزينة. أعد المحاولة قبل تسجيل الدفع." : "Impossible de charger les comptes de trésorerie. Réessayez avant d’enregistrer le paiement."}</div> : (supplierTreasuryAccounts.data?.accounts ?? []).length > 0 ? <label className="grid gap-1 text-sm font-medium">{lang === "ar" ? "حساب الخزينة" : "Compte de trésorerie"}<select required value={supplierPaymentTreasuryAccountId} onChange={(event) => setSupplierPaymentTreasuryAccountId(event.target.value)} className="h-10 rounded-xl border bg-white px-3"><option value="">{lang === "ar" ? "اختر الحساب" : "Choisir un compte"}</option>{supplierTreasuryChoices.map((account: AnyRecord) => <option key={account.id} value={account.id}>{account.name} · {account.account_type === "CASH" ? (lang === "ar" ? "صندوق" : "Caisse") : (lang === "ar" ? "بنك" : "Banque")}</option>)}</select></label> : <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900 md:col-span-2">{lang === "ar" ? "لم تُنشأ حسابات خزينة بعد. يمكن تسجيل الدفع مؤقتاً دون تخصيص، وسيبقى غير مربوط في التسوية المحاسبية." : "Aucun compte de trésorerie n’est configuré. Le paiement peut être enregistré sans affectation et restera non affecté dans le rapprochement."}</div>}
                    {supplierPaymentMethod !== "CASH" && <label className="grid gap-1 text-sm font-medium">{lang === "ar" ? "مرجع التحويل أو الصك" : "Référence du virement ou chèque"}<input value={supplierPaymentReference} onChange={(event) => setSupplierPaymentReference(event.target.value)} className="h-10 rounded-xl border bg-white px-3"/></label>}
                    <label className="grid gap-1 text-sm font-medium md:col-span-2">{l.notes}<input value={supplierPaymentNotes} onChange={(event) => setSupplierPaymentNotes(event.target.value)} className="h-10 rounded-xl border bg-white px-3"/></label>
                    <div className="flex gap-2 md:col-span-2"><Button type="submit" disabled={recordSupplierPayment.isPending || supplierTreasuryAccounts.isLoading || supplierTreasuryAccounts.isError || parseTndInputToMillimes(supplierPaymentAmount) <= 0 || ((supplierPaymentMethod === "BANK_TRANSFER" || supplierPaymentMethod === "CHEQUE") && !supplierPaymentReference.trim()) || ((supplierTreasuryAccounts.data?.accounts ?? []).length > 0 && !supplierPaymentTreasuryAccountId) || ((supplierTreasuryAccounts.data?.accounts ?? []).length > 0 && supplierTreasuryChoices.length === 0)}>{lang === "ar" ? "تأكيد الخلاص" : "Valider le paiement"}</Button><Button type="button" variant="outline" onClick={() => setSupplierPaymentPurchase(null)}>{lang === "ar" ? "إلغاء" : "Annuler"}</Button></div>
                  </form>
                </CardContent>
              </Card>}
              <div className="overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm">
                <div className="border-b border-stone-100 px-5 py-4 font-heading text-lg font-bold">{lang === "ar" ? "سجل عمليات المزوّد" : "Historique des opérations"}</div>
                <div className="overflow-x-auto"><Table><TableHeader className="bg-stone-50"><TableRow>
                  <TableHead className="text-start">{l.purchaseCode}</TableHead><TableHead className="text-start">{l.purchaseReference}</TableHead><TableHead className="text-start">{l.purchaseDate}</TableHead><TableHead className="text-end">{l.variety}</TableHead><TableHead className="text-end">{lang === "ar" ? "الكمية (كغ / لتر)" : "Quantité (kg / L)"}</TableHead><TableHead className="text-end">{l.totalAmount}</TableHead><TableHead className="text-end">{lang === "ar" ? "المدفوع" : "Payé"}</TableHead><TableHead className="text-end">{lang === "ar" ? "المتبقي" : "Reste dû"}</TableHead><TableHead className="text-start">{l.status}</TableHead><TableHead className="text-center">Bon de réception</TableHead><TableHead className="text-center">{lang === "ar" ? "الخلاص" : "Paiement"}</TableHead>
                </TableRow></TableHeader><TableBody>
                  {selectedSupplierPurchases.map((purchase) => <TableRow key={purchase.id}>
                    <TableCell className="font-mono font-bold text-stone-900">{purchaseCodeDisplay(purchase.batch_codes?.join(", ") || purchase.batch_code || purchase.lines?.map((line: AnyRecord) => line.batch_code).filter(Boolean).join(", "), "—")}</TableCell>
                    <TableCell className="font-mono font-bold text-stone-900">{purchaseCodeDisplay(purchase.document_number)}</TableCell><TableCell className="text-xs text-stone-500" dir="ltr">{date(purchase.purchase_date)}</TableCell>
                    <TableCell className="text-end">{purchase.purchase_kind === "OIL" ? value(purchase.oil_type) : value(purchase.lines?.map((line: AnyRecord) => line.variety_name ?? line.variety_fr ?? line.variety_ar ?? (varieties.data ?? []).find((variety) => variety.id === line.variety_id)?.[lang === "ar" ? "name_ar" : "name_fr"] ?? (varieties.data ?? []).find((variety) => variety.id === line.variety_id)?.name_fr).filter(Boolean).join(", "), "—")}</TableCell>
                    <TableCell className="text-end font-semibold text-lime-800">{purchase.purchase_kind === "OIL" ? number(purchase.quantity_l) + " L" : number(purchase.total_quantity_kg) + " kg"}</TableCell><TableCell className="text-end font-semibold text-violet-700">{money(purchase.total_amount_dt)}</TableCell>
                    <TableCell className="text-end font-semibold text-emerald-700">{purchase.status === "APPROVED" ? money(supplierStatement.data?.purchase_balances?.find((balance: AnyRecord) => balance.purchase_id === purchase.id)?.paid_tnd ?? 0) : "—"}</TableCell>
                    <TableCell className="text-end font-semibold text-rose-700">{purchase.status === "APPROVED" ? money(supplierStatement.data?.purchase_balances?.find((balance: AnyRecord) => balance.purchase_id === purchase.id)?.outstanding_tnd ?? purchase.total_amount_dt) : "—"}</TableCell>
                    <TableCell>{purchase.status === "APPROVED" ? l.approved : purchase.status === "CANCELLED" ? (lang === "ar" ? "ملغى" : "Annulé") : l.draft}</TableCell>
                    <TableCell className="text-center">{purchase.status === "APPROVED" ? <Button type="button" size="sm" variant="outline" onClick={() => { setSelectedPurchaseReceipt(purchase); selectTab("purchases"); }}><Printer className="mr-1 size-4" />{lang === "ar" ? "عرض الوصل" : "Voir le bon"}</Button> : "—"}</TableCell>
                    <TableCell className="text-center">{isAdmin && purchase.status === "APPROVED" && Number(supplierStatement.data?.purchase_balances?.find((balance: AnyRecord) => balance.purchase_id === purchase.id)?.outstanding_tnd ?? purchase.total_amount_dt) > 0 ? <Button type="button" size="sm" onClick={() => { setSupplierPaymentPurchase(purchase); setSupplierPaymentAmount(""); setSupplierPaymentDate(new Date().toISOString().slice(0,10)); setSupplierPaymentMethod("CASH"); setSupplierPaymentReference(""); setSupplierPaymentNotes(""); setSupplierPaymentTreasuryAccountId(""); }}>{lang === "ar" ? "تسجيل خلاص" : "Payer"}</Button> : purchase.status === "APPROVED" ? <span className="text-xs font-semibold text-emerald-700">{lang === "ar" ? "مدفوع" : "Payé"}</span> : "—"}</TableCell>
                  </TableRow>)}
                  {!selectedSupplierPurchases.length && <EmptyRow colSpan={11} text={l.noRows}/>}
                </TableBody></Table></div>
              </div>
              <div className="overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm">
                <div className="border-b border-stone-100 px-5 py-4 font-heading text-lg font-bold">{lang === "ar" ? "كشف حساب المزوّد — المشتريات والدفعات" : "Relevé fournisseur — achats et paiements"}</div>
                <div className="overflow-x-auto"><Table><TableHeader className="bg-stone-50"><TableRow>
                  <TableHead>{lang === "ar" ? "التاريخ" : "Date"}</TableHead><TableHead>{lang === "ar" ? "الوثيقة" : "Document"}</TableHead><TableHead>{lang === "ar" ? "العملية" : "Opération"}</TableHead><TableHead className="text-end">{lang === "ar" ? "المبلغ" : "Montant"}</TableHead><TableHead className="text-end">{lang === "ar" ? "الرصيد المتبقي" : "Solde dû"}</TableHead>
                </TableRow></TableHeader><TableBody>
                  {(supplierStatement.data?.entries ?? []).map((entry: AnyRecord) => <TableRow key={entry.document_number}>
                    <TableCell className="text-xs" dir="ltr">{date(entry.date)}</TableCell><TableCell className="font-mono font-semibold">{purchaseCodeDisplay(entry.document_number)}</TableCell>
                    <TableCell>{entry.entry_type === "PURCHASE_OIL" ? (lang === "ar" ? "شراء زيت" : "Achat d’huile") : entry.entry_type === "PURCHASE" ? (lang === "ar" ? "شراء زيتون" : "Achat d’olives") : <span className="font-semibold text-emerald-700">{lang === "ar" ? "خلاص" : "Paiement"} · {paymentMethodLabel(entry.method)}{entry.treasury_account_id ? ` · ${(supplierTreasuryAccounts.data?.accounts ?? []).find((account: AnyRecord) => account.id === entry.treasury_account_id)?.name ?? entry.treasury_account_id}` : ""}</span>}</TableCell>
                    <TableCell className={`text-end font-semibold ${entry.entry_type === "PAYMENT" ? "text-emerald-700" : "text-stone-900"}`}>{money(entry.amount_tnd)}</TableCell><TableCell className="text-end font-bold text-rose-700">{money(entry.balance_tnd)}</TableCell>
                  </TableRow>)}
                  {!(supplierStatement.data?.entries ?? []).length && <EmptyRow colSpan={5} text={l.noRows}/>}
                </TableBody></Table></div>
              </div>
            </div>}
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard tone="sky" label={lang === "ar" ? "عدد المزوّدين" : "Fournisseurs"} value={supplierRows.length} icon={<UserRound />} />
          <StatCard tone="violet" label={lang === "ar" ? "عدد عمليات الشراء" : "Opérations d’achat"} value={allSupplierPurchaseCount} icon={<ShoppingCart />} />
          <StatCard tone="emerald" label={lang === "ar" ? "إجمالي الزيتون (kg)" : "Olives achetées (kg)"} value={number(allSupplierPurchaseKg)} unit="kg" icon={<Sprout />} />
          <StatCard tone="gold" label={lang === "ar" ? "القيمة الإجمالية" : "Valeur totale"} value={money(allSupplierPurchaseAmount)} icon={<Wallet />} />
        </div>
      </div>}

      {tab === "stock" && stockView === "chargement" && (!embeddedStockView || embeddedStockView === "chargement") && <div data-embedded-stock-section className="space-y-4">
        <div className="flex flex-wrap gap-3 rounded-2xl border border-stone-200 bg-white p-3 shadow-sm">
          <input
            data-testid="gs-chargement-search"
            value={chargementSearch}
            onChange={(event) => setChargementSearch(event.target.value)}
            placeholder="Recherche par code d’achat ou téléphone ou nom"
            aria-label="Recherche par code d’achat ou téléphone ou nom"
            className="h-10 min-w-[240px] flex-1 rounded-xl border border-stone-200 bg-white px-3 text-sm outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
          />
          <select
            data-testid="gs-chargement-filter"
            aria-label="Menu de filtre"
            value={chargementFilter}
            onChange={(event) => setChargementFilter(event.target.value)}
            className="h-10 min-w-44 rounded-xl border border-stone-200 bg-white px-3 text-sm font-medium text-stone-700"
          >
            <option value="ALL">Tous les statuts</option>
            <option value="DRAFT">{l.draft}</option>
            <option value="APPROVED">{l.approved}</option>
            <option value="CANCELLED">{lang === "ar" ? "ملغى" : "Annulé"}</option>
          </select>
        </div>
        <div className="overflow-x-auto rounded-2xl border border-stone-200 bg-white shadow-sm">
          <Table data-testid="gs-chargement-table">
            <TableHeader className="bg-stone-50">
              <TableRow>
                <TableHead className="whitespace-nowrap text-start">{lang === "ar" ? "تاريخ الشراء" : "Date d’achat"}</TableHead>
                <TableHead className="whitespace-nowrap text-start">{lang === "ar" ? "رمز الشراء" : "Code d’achat"}</TableHead>
                <TableHead className="whitespace-nowrap text-start">{lang === "ar" ? "المزوّد" : "Fournisseur"}</TableHead>
                <TableHead className="whitespace-nowrap text-start">{lang === "ar" ? "الهاتف" : "Téléphone"}</TableHead>
                <TableHead className="whitespace-nowrap text-start">{lang === "ar" ? "الصنف" : "Variété"}</TableHead>
                <TableHead className="whitespace-nowrap text-end">{lang === "ar" ? "الزيتون كغ" : "Olive kg"}</TableHead>
                <TableHead className="whitespace-nowrap text-end">{lang === "ar" ? "الزيت لتر" : "Huile L"}</TableHead>
                <TableHead className="whitespace-nowrap text-start">{lang === "ar" ? "المخبر" : "Laboratoire"}</TableHead>
                <TableHead className="whitespace-nowrap text-start">{lang === "ar" ? "الحالة" : "Statut"}</TableHead>
                <TableHead className="whitespace-nowrap text-end">{lang === "ar" ? "متوسط السعر / كغ" : "Prix moyen/kg"}</TableHead>
                <TableHead className="whitespace-nowrap text-end">{lang === "ar" ? "المبلغ" : "Montant"}</TableHead>
                <TableHead className="whitespace-nowrap text-center">{lang === "ar" ? "إجراء" : "Action"}</TableHead>
                <TableHead className="whitespace-nowrap text-start">{lang === "ar" ? "ملاحظات" : "Notes"}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(() => {
                const normalizedSearch = chargementSearch.trim().toLocaleLowerCase();
                const customerOlivePurchases = (oilPurchases.data ?? []).filter((item) => item.product_kind === "OLIVE");
                const rows = [
                  ...purchaseRows.filter((purchase) => purchase.purchase_kind !== "OIL"),
                  ...customerOlivePurchases,
                ]
                  .filter((purchase) => purchase.document_type === "BAH" || chargementFilter === "ALL" || String(purchase.status ?? "").toUpperCase() === chargementFilter)
                  .filter((purchase) => {
                    if (!normalizedSearch) return true;
                    if (purchase.document_type === "BAH") {
                      const code = [purchase.document_number, purchase.traceability_code].filter(Boolean).join(" ");
                      return code.toLocaleLowerCase().includes(normalizedSearch)
                        || String(purchase.customer_name ?? "").toLocaleLowerCase().includes(normalizedSearch)
                        || String(purchase.customer_phone ?? "").toLocaleLowerCase().includes(normalizedSearch);
                    }
                    const supplier = supplierRows.find((item) => item.id === purchase.supplier_id);
                    const code = [purchase.batch_code, purchase.document_number, ...(purchase.batch_codes ?? [])].filter(Boolean).join(" ");
                    return code.toLocaleLowerCase().includes(normalizedSearch)
                      || String(supplier?.name ?? purchase.supplier_name ?? "").toLocaleLowerCase().includes(normalizedSearch)
                      || String(supplier?.phone ?? purchase.supplier_phone ?? "").toLocaleLowerCase().includes(normalizedSearch);
                  })
                  .sort((a, b) => String(b.purchase_date ?? b.created_at ?? "").localeCompare(String(a.purchase_date ?? a.created_at ?? "")));
                if (!rows.length) return <EmptyRow colSpan={13} text={l.noRows} />;
                return rows.map((purchase) => {
                  if (purchase.document_type === "BAH" && purchase.product_kind === "OLIVE") {
                    const linkedLot = (lots.data ?? []).find((lot) => lot.id === purchase.lot_id);
                    const lotId = String(purchase.lot_id ?? "");
                    const linkedAssessments = (quality.data ?? []).filter((assessment) => {
                      const assessmentLotIds = [
                        assessment.olive_lot_id,
                        assessment.source_olive_lot_id,
                        assessment.source_lot_id,
                        assessment.lot_id,
                        ...(Array.isArray(assessment.source_olive_lot_ids) ? assessment.source_olive_lot_ids : []),
                      ].filter(Boolean).map(String);
                      return assessmentLotIds.includes(lotId);
                    });
                    const labLabel = linkedAssessments.length
                      ? [...new Set(linkedAssessments.map((assessment) =>
                          assessment.laboratory_name ?? assessment.lab_name ?? assessment.laboratory
                          ?? (assessment.decision === "RELEASED" ? "Analyse validée" : assessment.status ?? "Analyse enregistrée")
                        ).filter(Boolean))].join(", ")
                      : "Non analysé";
                    const relatedRuns = (productionRuns.data ?? []).filter((run) => {
                      const inputIds = [run.source_olive_lot_id, run.input_lot_id, run.source_lot_id, ...(run.input_lot_ids ?? []), ...(run.consumed_lot_ids ?? []), ...(run.inputs ?? []).map((input: AnyRecord) => input.olive_lot_id ?? input.lot_id)].filter(Boolean).map(String);
                      return inputIds.includes(lotId);
                    });
                    const oilProduced = relatedRuns.reduce((sum, run) => sum + Number(run.actual_oil_output_kg ?? run.output_quantity_liters ?? run.output_liters ?? 0), 0);
                    const totalKg = Number(purchase.quantity_kg ?? 0);
                    const pressedKg = relatedRuns.reduce((sum, run) => sum + (run.inputs ?? []).filter((input: AnyRecord) => String(input.olive_lot_id ?? input.lot_id ?? "") === lotId).reduce((inputSum: number, input: AnyRecord) => inputSum + Number(input.quantity_kg ?? 0), 0), 0);
                    const crushingStatus = pressedKg >= totalKg && totalKg > 0
                      ? (lang === "ar" ? "عُصر بالكامل" : "Entièrement trituré")
                      : pressedKg > 0
                        ? (lang === "ar" ? "عُصر جزئياً" : "Partiellement trituré")
                        : (lang === "ar" ? "لم يُعصر بعد" : "Non trituré");
                    return <TableRow key={purchase.id} data-testid={`gs-chargement-customer-olive-row-${purchase.id}`} className="transition-colors hover:bg-emerald-50/40">
                      <TableCell className="whitespace-nowrap">{date(purchase.purchase_date ?? purchase.created_at)}</TableCell>
                      <TableCell className="whitespace-nowrap">
                        <div className="font-mono font-bold text-emerald-800">{purchaseCodeDisplay(purchase.document_number)}</div>
                        <div className="text-xs text-stone-500">{purchaseCodeDisplay(purchase.traceability_code)}</div>
                      </TableCell>
                      <TableCell className="min-w-36 font-semibold">
                        <div>{value(purchaseMill.data?.mill_name, "Oro Verde")}</div>
                        <div className="text-xs font-normal text-stone-500">{lang === "ar" ? "الحريف" : "Client"}: {value(purchase.customer_name)}</div>
                      </TableCell>
                      <TableCell dir="ltr" className="whitespace-nowrap text-start">{value(purchase.customer_phone)}</TableCell>
                      <TableCell className="min-w-32">{value(linkedLot?.variety_id, "—")}</TableCell>
                      <TableCell className="whitespace-nowrap text-end font-semibold text-lime-800">{number(totalKg)}</TableCell>
                      <TableCell className="whitespace-nowrap text-end font-semibold text-amber-700">{oilProduced > 0 ? number(oilProduced) : "—"}</TableCell>
                      <TableCell className="min-w-32 text-xs">{labLabel}</TableCell>
                      <TableCell className="whitespace-nowrap"><span className={`inline-flex rounded-full px-2 py-1 text-xs font-semibold ${pressedKg >= totalKg && totalKg > 0 ? "bg-emerald-100 text-emerald-800" : pressedKg > 0 ? "bg-amber-100 text-amber-800" : "bg-sky-100 text-sky-800"}`}>{crushingStatus}</span></TableCell>
                      <TableCell className="whitespace-nowrap text-end">{money(purchase.unit_price_tnd_per_kg)}</TableCell>
                      <TableCell className="whitespace-nowrap text-end font-semibold">{money(purchase.agreed_amount_tnd)}</TableCell>
                      <TableCell className="text-center"><Button type="button" size="sm" variant="outline" data-testid={`gs-chargement-open-customer-purchase-${purchase.id}`} onClick={() => { setSelectedOilPurchaseReceipt(purchase); setSelectedOilPaymentReceipt(null); requestAnimationFrame(() => document.getElementById("chargement-customer-purchase-receipt")?.scrollIntoView({ behavior: "smooth", block: "start" })); }}>{lang === "ar" ? "وصل الشراء" : "Voir le bon"}</Button></TableCell>
                      <TableCell className="min-w-40 max-w-64 text-xs text-stone-600">{lang === "ar" ? "شراء من حريف — ملك للمعصرة" : "Achat auprès d’un client — propriété de l’huilerie"}<div>{value(purchase.location_code, "—")} · {oilPurchaseStatusLabel(purchase.payment_status)}</div></TableCell>
                    </TableRow>;
                  }
                  const supplier = supplierRows.find((item) => item.id === purchase.supplier_id);
                  const purchaseCodes = [...new Set([purchase.batch_code, ...(purchase.batch_codes ?? [])].filter(Boolean).map(String))];
                  const sourceLots = (lots.data ?? []).filter((lot) => lot.source_purchase_id === purchase.id || (lot.batch_code && purchaseCodes.includes(String(lot.batch_code))));
                  const sourceLotIds = new Set(sourceLots.map((lot) => lot.id));
                  const linkedAssessments = (quality.data ?? []).filter((assessment) => {
                    const linkedLotId = assessment.olive_lot_id ?? assessment.source_lot_id ?? assessment.lot_id ?? assessment.oil_lot_id;
                    const linkedCode = String(assessment.batch_code ?? assessment.sample_reference ?? "").trim();
                    return assessment.purchase_id === purchase.id || (linkedLotId && sourceLotIds.has(linkedLotId)) || (linkedCode && purchaseCodes.includes(linkedCode));
                  });
                  const labLabel = linkedAssessments.length
                    ? [...new Set(linkedAssessments.map((assessment) => assessment.laboratory_name ?? assessment.lab_name ?? assessment.laboratory ?? assessment.status ?? "Analyse enregistrée").filter(Boolean))].join(", ")
                    : "Non analysé";
                  const oilProduced = (productionRuns.data ?? []).filter((run) => {
                    const inputIds = [run.input_lot_id, run.source_lot_id, ...(run.input_lot_ids ?? []), ...(run.consumed_lot_ids ?? []), ...(run.inputs ?? []).map((input: AnyRecord) => input.lot_id ?? input.olive_lot_id)].filter(Boolean);
                    return inputIds.some((id) => sourceLotIds.has(id)) || run.purchase_id === purchase.id || (run.purchase_code && purchaseCodes.includes(String(run.purchase_code)));
                  }).reduce((sum, run) => sum + Number(run.output_quantity_liters ?? run.output_liters ?? run.actual_oil_output_kg ?? run.output_quantity_kg ?? 0), 0);
                  const varietiesLabel = [...new Set((purchase.lines ?? []).map((line: AnyRecord) => {
                    const variety = (varieties.data ?? []).find((item) => item.id === line.variety_id);
                    return line.variety_name ?? variety?.name_fr ?? variety?.name_ar ?? line.variety_id;
                  }).filter(Boolean))].join(", ") || value(purchase.variety_name);
                  const purchaseStatus = purchase.status === "APPROVED" ? l.approved : purchase.status === "CANCELLED" ? (lang === "ar" ? "ملغى" : "Annulé") : l.draft;
                  const totalKg = Number(purchase.total_quantity_kg ?? (purchase.lines ?? []).reduce((sum: number, line: AnyRecord) => sum + Number(line.quantity_kg ?? 0), 0));
                  const averagePricePerKg = totalKg > 0 ? Number(purchase.total_amount_dt ?? 0) / totalKg : 0;
                  return <TableRow key={purchase.id} data-testid={`gs-chargement-row-${purchase.id}`} className="transition-colors hover:bg-emerald-50/40">
                    <TableCell className="whitespace-nowrap">{date(purchase.purchase_date ?? purchase.created_at)}</TableCell>
                    <TableCell className="whitespace-nowrap"><div className="flex flex-wrap items-center gap-1"><button type="button" data-testid={`gs-chargement-purchase-code-${purchase.id}`} title={lang === "ar" ? "عرض تفاصيل الشراء في صفحة البحث" : "Afficher les détails de l’achat dans Recherche"} onClick={() => navigate(`/search?purchase_id=${encodeURIComponent(purchase.id)}&code=${encodeURIComponent(purchaseCodes[0] ?? purchase.document_number ?? "")}&supplier_name=${encodeURIComponent(supplier?.name ?? purchase.supplier_name ?? "")}&supplier_phone=${encodeURIComponent(supplier?.phone ?? purchase.supplier_phone ?? "")}`)} className="inline-flex cursor-pointer rounded-md text-start transition-opacity hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500">{purchaseCodeDisplay(purchaseCodes.join(", ") || value(purchase.document_number))}</button></div></TableCell>
                    <TableCell className="min-w-36 font-semibold">{supplier?.name ?? purchase.supplier_name ?? "—"}</TableCell>
                    <TableCell dir="ltr" className="whitespace-nowrap text-start">{supplier?.phone ?? purchase.supplier_phone ?? "—"}</TableCell>
                    <TableCell className="min-w-32">{varietiesLabel}</TableCell>
                    <TableCell className="whitespace-nowrap text-end font-semibold text-lime-800">{number(purchase.total_quantity_kg ?? (purchase.lines ?? []).reduce((sum: number, line: AnyRecord) => sum + Number(line.quantity_kg ?? 0), 0))}</TableCell>
                    <TableCell className="whitespace-nowrap text-end font-semibold text-amber-700">{oilProduced > 0 ? number(oilProduced) : "—"}</TableCell>
                    <TableCell className="min-w-32 text-xs">{labLabel}</TableCell>
                    <TableCell className="whitespace-nowrap"><span className={`inline-flex rounded-full px-2 py-1 text-xs font-semibold ${purchase.status === "APPROVED" ? "bg-emerald-100 text-emerald-800" : purchase.status === "CANCELLED" ? "bg-rose-100 text-rose-800" : "bg-amber-100 text-amber-800"}`}>{purchaseStatus}</span></TableCell>
                    <TableCell className="whitespace-nowrap text-end">{averagePricePerKg > 0 ? money(averagePricePerKg) : "—"}</TableCell>
                    <TableCell className="whitespace-nowrap text-end font-semibold">{money(purchase.total_amount_dt)}</TableCell>
                    <TableCell className="text-center"><Button type="button" size="sm" variant="outline" data-testid={`gs-chargement-open-purchase-${purchase.id}`} onClick={() => { if (embeddedStockView === "chargement") { const params = new URLSearchParams(); params.set("tab", "purchases"); params.set("purchase_id", String(purchase.id)); params.set("purchase_action", purchase.status === "DRAFT" ? "edit" : purchase.status === "APPROVED" ? "receipt" : "view"); navigate(`/commercial?${params.toString()}`); return; } selectTab("purchases"); setSelectedPurchaseReceipt(null); if (purchase.status === "DRAFT") { setEditingPurchase(null); if (canEditRecords) startPurchaseEdit(purchase); } else { setEditingPurchase(null); if (purchase.status === "APPROVED") setSelectedPurchaseReceipt(purchase); } }}>{lang === "ar" ? "فتح" : "Ouvrir"}</Button></TableCell>
                    <TableCell className="min-w-40 max-w-64 truncate text-xs text-stone-600" title={String(purchase.notes ?? "")}>{value(purchase.notes, "—")}</TableCell>
                  </TableRow>;
                });
              })()}
            </TableBody>
          </Table>
        </div>
        {printCustomerOliveQrLabel && selectedOilPurchaseReceipt?.product_kind === "OLIVE" && <div className="supplier-olive-qr-label-print"><QRCodeSVG className="supplier-olive-qr-label-code" value={window.location.origin + "/search?purchase_id=" + encodeURIComponent(selectedOilPurchaseReceipt.id ?? "")} size={152} level="M" marginSize={1} /><span>{purchaseCodeDisplay(selectedOilPurchaseReceipt.traceability_code || selectedOilPurchaseReceipt.document_number)}</span></div>}
        {selectedOilPurchaseReceipt?.product_kind === "OLIVE" && <Card id="chargement-customer-purchase-receipt" className="print-area oil-purchase-receipt-print scroll-mt-4 rounded-2xl border-2 border-dashed border-emerald-300 bg-white p-5 text-stone-900 shadow-sm" data-testid="chargement-customer-purchase-receipt">
          <CardHeader className="no-print flex-row items-center justify-between gap-3 p-0 pb-4"><CardTitle>{lang === "ar" ? "وصل شراء الزيتون من الحريف" : "Bon d’achat d’olives auprès du client"}</CardTitle><div className="flex flex-wrap gap-2"><Button type="button" size="sm" variant="outline" onClick={() => setSelectedOilPurchaseReceipt(null)}>{lang === "ar" ? "إغلاق" : "Fermer"}</Button><Button type="button" size="sm" variant="outline" onClick={() => { setPrintCustomerOliveQrLabel(true); window.onafterprint = () => setPrintCustomerOliveQrLabel(false); window.setTimeout(() => window.print(), 200); }}><Printer className="mr-2 size-4" />{lang === "ar" ? "طباعة ملصق QR 5×5 سم" : "Imprimer l’étiquette QR 5×5 cm"}</Button><Button type="button" size="sm" onClick={() => window.print()}><Printer className="mr-2 size-4" />{lang === "ar" ? "طباعة الوصل" : "Imprimer le bon"}</Button></div></CardHeader>
          <CardContent className="space-y-4 p-0">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-stone-200 pb-4"><div><div className="text-lg font-bold">{value(purchaseMill.data?.mill_name, "Oro Verde")}</div><div className="text-sm text-stone-500">{lang === "ar" ? "شراء زيتون من حريف" : "Achat d’olives auprès d’un client"}</div></div><div className="text-end"><div className="text-xs font-semibold uppercase text-emerald-700">{lang === "ar" ? "رقم وصل الشراء" : "N° du bon d’achat"}</div><div className="font-mono text-xl font-bold" dir="ltr">{purchaseCodeDisplay(selectedOilPurchaseReceipt.document_number)}</div><div className="text-sm text-stone-500">{date(selectedOilPurchaseReceipt.purchase_date)}</div></div></div>
            <CustomerOlivePurchaseTraceability purchaseId={String(selectedOilPurchaseReceipt.id ?? "")} traceabilityCode={String(selectedOilPurchaseReceipt.traceability_code || selectedOilPurchaseReceipt.document_number || "")} lang={lang} />
            <div className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3"><div><span className="text-stone-500">{l.oilPurchaseCustomer}: </span><strong>{value(selectedOilPurchaseReceipt.customer_name)}</strong></div><div><span className="text-stone-500">{lang === "ar" ? "الهاتف" : "Téléphone"}: </span><strong dir="ltr">{value(selectedOilPurchaseReceipt.customer_phone)}</strong></div><div><span className="text-stone-500">{l.quantity}: </span><strong>{number(selectedOilPurchaseReceipt.quantity_kg)} kg</strong></div><div><span className="text-stone-500">{lang === "ar" ? "الموقع" : "Emplacement"}: </span><strong>{value(selectedOilPurchaseReceipt.location_code)}</strong></div><div><span className="text-stone-500">{l.oilPurchaseUnitPrice}: </span><strong>{money(selectedOilPurchaseReceipt.unit_price_tnd_per_kg)} / kg</strong></div></div>
            <div className="grid gap-3 border-t border-stone-200 pt-4 sm:grid-cols-3"><div><div className="text-xs text-stone-500">{l.oilPurchaseAgreed}</div><div className="text-lg font-bold">{money(selectedOilPurchaseReceipt.agreed_amount_tnd)}</div></div><div><div className="text-xs text-stone-500">{l.oilPurchasePaid}</div><div className="text-lg font-bold">{money(selectedOilPurchaseReceipt.paid_amount_tnd ?? selectedOilPurchaseReceipt.initial_paid_amount_tnd)}</div></div><div><div className="text-xs text-stone-500">{l.oilPurchaseOutstanding}</div><div className="text-lg font-bold text-amber-700">{money(selectedOilPurchaseReceipt.outstanding_amount_tnd ?? selectedOilPurchaseReceipt.initial_outstanding_amount_tnd)}</div></div></div>
            <div className="border-t border-stone-200 pt-3 text-sm"><span className="text-stone-500">{l.oilPurchaseStatus}: </span><strong>{oilPurchaseStatusLabel(selectedOilPurchaseReceipt.payment_status ?? selectedOilPurchaseReceipt.initial_payment_status)}</strong></div>
            <div className="grid grid-cols-2 gap-8 pt-6 text-center text-xs text-stone-500"><div className="border-t border-stone-300 pt-2">{lang === "ar" ? "إمضاء الحريف" : "Signature du client"}</div><div className="border-t border-stone-300 pt-2">{lang === "ar" ? "إمضاء المعصرة" : "Signature de la huilerie"}</div></div>
          </CardContent>
        </Card>}
        {searchParams.get("chargement_section") !== "olive-purchases" && <Card className="border-2 border-emerald-200 shadow-sm" data-testid="gs-chargement-oil-purchases">
          <CardHeader className="p-3 pb-2">
            <CardTitle className="text-base">{lang === "ar" ? "مشتريات الزيت الجاهز من المزوّدين" : "Achats d’huile prête auprès des fournisseurs"}</CardTitle>
            <CardDescription>{lang === "ar" ? "سجل مستقل داخل حالة الشراء؛ الكميات باللتر ولا تدخل في وزن الزيتون أو حسابات الحمولات." : "Registre distinct des achats d’huile; quantités en litres, sans impact sur le poids des olives ni sur les charges."}</CardDescription>
          </CardHeader>
          <CardContent className="p-3 pt-0">
            <div className="overflow-x-auto">
              <Table data-testid="gs-chargement-oil-purchases-table">
                <TableHeader><TableRow>
                  <TableHead>{lang === "ar" ? "تاريخ الشراء" : "Date d’achat"}</TableHead>
                  <TableHead>{lang === "ar" ? "كود التتبع" : "Code de traçabilité"}</TableHead>
                  <TableHead>{l.supplier}</TableHead>
                  <TableHead>{lang === "ar" ? "الهاتف" : "Téléphone"}</TableHead>
                  <TableHead>{lang === "ar" ? "نوع الزيت" : "Type d’huile"}</TableHead>
                  <TableHead className="text-end">{lang === "ar" ? "الكمية المشتراة (لتر)" : "Quantité achetée (L)"}</TableHead>
                  <TableHead className="text-end">{lang === "ar" ? "الكمية المدخلة (لتر)" : "Quantité entrée (L)"}</TableHead>
                  <TableHead className="text-end">{lang === "ar" ? "سعر اللتر" : "Prix / L"}</TableHead>
                  <TableHead className="text-end">{l.totalAmount}</TableHead>
                  <TableHead className="text-end">{lang === "ar" ? "المدفوع" : "Payé"}</TableHead>
                  <TableHead className="text-end">{lang === "ar" ? "المتبقي" : "Reste dû"}</TableHead>
                  <TableHead>{lang === "ar" ? "حالة الخزان" : "État cuve"}</TableHead>
                  <TableHead>{l.status}</TableHead>
                  <TableHead>{l.actions}</TableHead>
                </TableRow></TableHeader>
                <TableBody>
                  {(() => {
                    const normalizedSearch = chargementSearch.trim().toLocaleLowerCase();
                    const oilRows = purchaseRows
                      .filter((purchase) => purchase.purchase_kind === "OIL")
                      .filter((purchase) => chargementFilter === "ALL" || String(purchase.status ?? "").toUpperCase() === chargementFilter)
                      .filter((purchase) => {
                        if (!normalizedSearch) return true;
                        const supplier = supplierRows.find((item) => item.id === purchase.supplier_id);
                        const code = [purchase.batch_code, purchase.document_number, ...(purchase.batch_codes ?? [])].filter(Boolean).join(" ");
                        return code.toLocaleLowerCase().includes(normalizedSearch)
                          || String(supplier?.name ?? purchase.supplier_name ?? "").toLocaleLowerCase().includes(normalizedSearch)
                          || String(supplier?.phone ?? purchase.supplier_phone ?? "").toLocaleLowerCase().includes(normalizedSearch)
                          || String(purchase.oil_type ?? "").toLocaleLowerCase().includes(normalizedSearch);
                      })
                      .sort((a, b) => String(b.purchase_date ?? b.created_at ?? "").localeCompare(String(a.purchase_date ?? a.created_at ?? "")));
                    if (!oilRows.length) return <EmptyRow colSpan={14} text={lang === "ar" ? "لا توجد مشتريات زيت مطابقة للبحث." : "Aucun achat d’huile correspondant à la recherche."} />;
                    return oilRows.map((purchase) => {
                      const supplier = supplierRows.find((item) => item.id === purchase.supplier_id);
                      const total = Number(purchase.total_quantity_l ?? purchase.quantity_l ?? 0);
                      const received = Number(purchase.received_quantity_l ?? 0);
                      const inventoryStatus = purchase.inventory_status === "RECEIVED"
                        ? (lang === "ar" ? "مُدخل بالكامل" : "Entièrement réceptionné")
                        : purchase.inventory_status === "PARTIALLY_RECEIVED"
                          ? (lang === "ar" ? "إدخال جزئي" : "Partiellement réceptionné")
                          : (lang === "ar" ? "بانتظار الخزان" : "En attente de cuve");
                      const purchaseStatus = purchase.status === "APPROVED" ? l.approved : purchase.status === "CANCELLED" ? (lang === "ar" ? "ملغى" : "Annulé") : l.draft;
                      return <TableRow key={purchase.id} data-testid={`gs-chargement-oil-row-${purchase.id}`}>
                        <TableCell className="whitespace-nowrap">{date(purchase.purchase_date ?? purchase.created_at)}</TableCell>
                        <TableCell className="whitespace-nowrap font-mono font-bold text-emerald-800">{purchaseCodeDisplay(purchase.batch_code || purchase.batch_codes?.[0] || purchase.document_number)}</TableCell>
                        <TableCell className="min-w-32 font-semibold">{value(supplier?.name ?? purchase.supplier_name, purchase.supplier_id)}</TableCell>
                        <TableCell dir="ltr" className="whitespace-nowrap">{value(supplier?.phone ?? purchase.supplier_phone)}</TableCell>
                        <TableCell>{value(purchase.oil_type)}</TableCell>
                        <TableCell className="whitespace-nowrap text-end font-semibold">{number(total)} L</TableCell>
                        <TableCell className="whitespace-nowrap text-end">{number(received)} L</TableCell>
                        <TableCell className="whitespace-nowrap text-end">{money(purchase.unit_price_tnd_per_l)}</TableCell>
                        <TableCell className="whitespace-nowrap text-end font-semibold">{money(purchase.total_amount_dt)}</TableCell>
                        <TableCell className="whitespace-nowrap text-end">{money(purchase.paid_amount_dt ?? purchase.paid_amount ?? 0)}</TableCell>
                        <TableCell className="whitespace-nowrap text-end">{money(purchase.outstanding_amount_dt ?? purchase.outstanding_amount ?? 0)}</TableCell>
                        <TableCell className="whitespace-nowrap"><span className={purchase.inventory_status === "RECEIVED" ? "font-semibold text-emerald-700" : purchase.inventory_status === "PARTIALLY_RECEIVED" ? "font-semibold text-amber-700" : "font-semibold text-sky-700"}>{inventoryStatus}</span></TableCell>
                        <TableCell className="whitespace-nowrap">{purchaseStatus}</TableCell>
                        <TableCell><Button type="button" size="sm" variant="outline" onClick={() => navigate(`/search?purchase_id=${encodeURIComponent(purchase.id)}&code=${encodeURIComponent(purchase.batch_code || purchase.document_number || "")}&supplier_name=${encodeURIComponent(supplier?.name ?? purchase.supplier_name ?? "")}&supplier_phone=${encodeURIComponent(supplier?.phone ?? purchase.supplier_phone ?? "")}`)}>{lang === "ar" ? "التفاصيل" : "Détails"}</Button></TableCell>
                      </TableRow>;
                    });
                  })()}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>}
      </div>}

      {tab === "procurement" && procurementView === "supplier-oil-purchases" && <div className="space-y-4">
        {isAdmin && <Card className="border-emerald-200 shadow-sm"><CardHeader className="p-3 pb-2"><CardTitle className="text-base">{lang === "ar" ? "شراء زيت جاهز من المزوّد" : "Achat d’huile prête auprès d’un fournisseur"}</CardTitle><CardDescription>{lang === "ar" ? "يُسجّل الشراء الآن، ويُسجّل إدخال الزيت إلى الخزان لاحقاً كعملية مستقلة." : "L’achat est enregistré maintenant; l’entrée en cuve sera saisie ultérieurement comme opération distincte."}</CardDescription></CardHeader><CardContent className="p-3 pt-0">
          <form className="grid gap-3 md:grid-cols-2 xl:grid-cols-3" onSubmit={(event) => { event.preventDefault(); createSupplierOilPurchase.mutate(); }}>
            <label className="grid gap-1 text-sm font-medium">{l.supplier}<select required value={supplierOilPurchaseSupplierId} onChange={(e) => { setSupplierOilPurchaseSupplierId(e.target.value); setSupplierOilPurchaseKey(crypto.randomUUID()); }} className="h-10 rounded-lg border bg-background px-3 font-normal"><option value="">—</option>{(suppliers.data ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
            <label className="grid gap-1 text-sm font-medium">{l.purchaseDate}<input required type="date" value={supplierOilPurchaseDate} onChange={(e) => { setSupplierOilPurchaseDate(e.target.value); setSupplierOilPurchaseKey(crypto.randomUUID()); }} className="h-10 rounded-lg border bg-background px-3 font-normal" /></label>
            <label className="grid gap-1 text-sm font-medium">{lang === "ar" ? "نوع الزيت" : "Type d’huile"}<select required value={supplierOilType} onChange={(e) => { setSupplierOilType(e.target.value); setSupplierOilPurchaseKey(crypto.randomUUID()); }} className="h-10 rounded-lg border bg-background px-3 font-normal"><option value="">—</option>{(configuredVarieties.data?.varieties ?? []).map((item) => <option key={item} value={item}>{item}</option>)}</select>{(configuredVarieties.data?.varieties ?? []).length === 0 && <span className="text-xs text-muted-foreground">{lang === "ar" ? "أضف أنواع الزيت أولاً من الإعدادات → التعريفة." : "Ajoutez d’abord les variétés dans Paramètres → Tarif."}</span>}</label>
            <label className="grid gap-1 text-sm font-medium">{lang === "ar" ? "الكمية (لتر)" : "Quantité (L)"}<input required type="number" min="0.001" step="0.001" value={supplierOilQuantityL} onChange={(e) => { setSupplierOilQuantityL(e.target.value); setSupplierOilPurchaseKey(crypto.randomUUID()); }} className="h-10 rounded-lg border bg-background px-3 font-normal" /></label>
            <label className="grid gap-1 text-sm font-medium">{lang === "ar" ? "سعر اللتر (مليم)" : "Prix par litre (millimes)"}<input required type="text" inputMode="numeric" pattern="[0-9]+" placeholder="800" value={supplierOilUnitPrice} onChange={(e) => { setSupplierOilUnitPrice(e.target.value); setSupplierOilPurchaseKey(crypto.randomUUID()); }} className="h-10 rounded-lg border bg-background px-3 font-normal" /><span className="text-xs text-muted-foreground">{lang === "ar" ? "مثال: 800 = 0,800 د.ت" : "Exemple : 800 = 0,800 TND"}</span></label>
            <label className="grid gap-1 text-sm font-medium">{l.notes}<input maxLength={1000} value={supplierOilNotes} onChange={(e) => { setSupplierOilNotes(e.target.value); setSupplierOilPurchaseKey(crypto.randomUUID()); }} className="h-10 rounded-lg border bg-background px-3 font-normal" /></label>
            <div className="flex items-center justify-between gap-3 rounded-lg bg-emerald-50 p-3 md:col-span-2 xl:col-span-3"><div><div className="text-xs text-emerald-800">{lang === "ar" ? "المبلغ الجملي التقديري" : "Montant total"}</div><div className="text-xl font-bold text-emerald-950">{money((Number(supplierOilQuantityL) || 0) * (parseMillimesInteger(supplierOilUnitPrice) / 1000))}</div></div><Button type="submit" disabled={createSupplierOilPurchase.isPending || !supplierOilPurchaseSupplierId || !(Number(supplierOilQuantityL) > 0) || !Number.isSafeInteger(parseMillimesInteger(supplierOilUnitPrice)) || !supplierOilType.trim()}>{lang === "ar" ? "تسجيل شراء الزيت" : "Enregistrer l’achat d’huile"}</Button></div>
          </form>
        </CardContent></Card>}
        {supplierPaymentPurchase?.purchase_kind === "OIL" && <Card className="no-print border-2 border-emerald-200 bg-emerald-50/50"><CardHeader className="p-3"><CardTitle>{lang === "ar" ? "تسجيل استخلاص من المزوّد" : "Enregistrer un paiement fournisseur"}</CardTitle><CardDescription>{purchaseCodeDisplay(supplierPaymentPurchase.batch_code || supplierPaymentPurchase.document_number)} · {lang === "ar" ? "المتبقي" : "Reste dû"}: {money(supplierPaymentPurchase.outstanding_amount_dt ?? supplierPaymentPurchase.outstanding_amount ?? 0)}</CardDescription></CardHeader><CardContent className="p-3 pt-0"><form className="grid gap-3 md:grid-cols-2" onSubmit={(event) => { event.preventDefault(); if (parseTndInputToMillimes(supplierPaymentAmount) > 0) recordSupplierPayment.mutate(); }}><label className="grid gap-1 text-sm font-medium">{lang === "ar" ? "مبلغ الاستخلاص" : "Montant du paiement"}<input required inputMode="decimal" value={supplierPaymentAmount} onChange={(event) => setSupplierPaymentAmount(event.target.value)} placeholder="0,000" className="h-10 rounded-xl border bg-white px-3"/></label><label className="grid gap-1 text-sm font-medium">{lang === "ar" ? "تاريخ الاستخلاص" : "Date du paiement"}<input required type="date" value={supplierPaymentDate} onChange={(event) => setSupplierPaymentDate(event.target.value)} className="h-10 rounded-xl border bg-white px-3"/></label><label className="grid gap-1 text-sm font-medium">{lang === "ar" ? "طريقة الدفع" : "Mode de paiement"}<select value={supplierPaymentMethod} onChange={(event) => { const method = event.target.value as "CASH" | "BANK_TRANSFER" | "CHEQUE"; setSupplierPaymentMethod(method); setSupplierPaymentTreasuryAccountId(""); if (method === "CASH") setSupplierPaymentReference(""); }} className="h-10 rounded-xl border bg-white px-3"><option value="CASH">{lang === "ar" ? "نقداً" : "Espèces"}</option><option value="BANK_TRANSFER">{lang === "ar" ? "تحويل بنكي" : "Virement bancaire"}</option><option value="CHEQUE">{lang === "ar" ? "صك" : "Chèque"}</option></select></label>{supplierTreasuryAccounts.isLoading ? <div className="text-sm text-muted-foreground">{lang === "ar" ? "جار تحميل حسابات الخزينة..." : "Chargement des comptes de trésorerie..."}</div> : supplierTreasuryAccounts.isError ? <div className="text-sm text-rose-700">{lang === "ar" ? "تعذر تحميل حسابات الخزينة. أعد المحاولة قبل تسجيل الدفع." : "Impossible de charger les comptes de trésorerie. Réessayez avant d’enregistrer le paiement."}</div> : (supplierTreasuryAccounts.data?.accounts ?? []).length > 0 ? <label className="grid gap-1 text-sm font-medium">{lang === "ar" ? "حساب الخزينة" : "Compte de trésorerie"}<select required value={supplierPaymentTreasuryAccountId} onChange={(event) => setSupplierPaymentTreasuryAccountId(event.target.value)} className="h-10 rounded-xl border bg-white px-3"><option value="">{lang === "ar" ? "اختر الحساب" : "Choisir un compte"}</option>{supplierTreasuryChoices.map((account: AnyRecord) => <option key={account.id} value={account.id}>{account.name} · {account.account_type === "CASH" ? (lang === "ar" ? "صندوق" : "Caisse") : (lang === "ar" ? "بنك" : "Banque")}</option>)}</select></label> : <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900 md:col-span-2">{lang === "ar" ? "لم تُنشأ حسابات خزينة بعد. يمكن تسجيل الدفع دون تخصيص، وسيبقى غير مربوط في التسوية المحاسبية." : "Aucun compte de trésorerie n’est configuré. Le paiement peut être enregistré sans affectation et restera non affecté dans le rapprochement."}</div>}{supplierPaymentMethod !== "CASH" && <label className="grid gap-1 text-sm font-medium">{lang === "ar" ? "مرجع التحويل أو الصك" : "Référence du virement ou chèque"}<input value={supplierPaymentReference} onChange={(event) => setSupplierPaymentReference(event.target.value)} className="h-10 rounded-xl border bg-white px-3"/></label>}<label className="grid gap-1 text-sm font-medium md:col-span-2">{l.notes}<input value={supplierPaymentNotes} onChange={(event) => setSupplierPaymentNotes(event.target.value)} className="h-10 rounded-xl border bg-white px-3"/></label><div className="flex gap-2 md:col-span-2"><Button type="submit" disabled={recordSupplierPayment.isPending || supplierTreasuryAccounts.isLoading || supplierTreasuryAccounts.isError || parseTndInputToMillimes(supplierPaymentAmount) <= 0 || parseTndInputToMillimes(supplierPaymentAmount) > Math.round(Number(supplierPaymentPurchase.outstanding_amount_dt ?? supplierPaymentPurchase.outstanding_amount ?? 0) * 1000) || ((supplierPaymentMethod === "BANK_TRANSFER" || supplierPaymentMethod === "CHEQUE") && !supplierPaymentReference.trim()) || ((supplierTreasuryAccounts.data?.accounts ?? []).length > 0 && !supplierPaymentTreasuryAccountId) || ((supplierTreasuryAccounts.data?.accounts ?? []).length > 0 && supplierTreasuryChoices.length === 0)}>{lang === "ar" ? "تأكيد الاستخلاص" : "Valider le paiement"}</Button><Button type="button" variant="outline" onClick={() => setSupplierPaymentPurchase(null)}>{lang === "ar" ? "إلغاء" : "Annuler"}</Button></div></form></CardContent></Card>}{supplierOilReceiptPurchase && <Card className="border-2 border-sky-200 shadow-sm"><CardHeader className="p-3 pb-2"><CardTitle className="text-base">{lang === "ar" ? "إدخال الزيت المشترى إلى الخزان" : "Réceptionner l’huile achetée dans une cuve"}</CardTitle><CardDescription>{purchaseCodeDisplay(supplierOilReceiptPurchase.batch_code || supplierOilReceiptPurchase.document_number)} · {value(supplierOilReceiptPurchase.oil_type)} · {lang === "ar" ? "المتبقي للاستلام" : "Reste à réceptionner"}: {number(Math.max(0, Number(supplierOilReceiptPurchase.total_quantity_l ?? supplierOilReceiptPurchase.quantity_l ?? 0) - Number(supplierOilReceiptPurchase.received_quantity_l ?? 0)))} L</CardDescription></CardHeader><CardContent className="p-3 pt-0"><form className="grid gap-3 md:grid-cols-3" onSubmit={(event) => { event.preventDefault(); receiveSupplierOilPurchase.mutate(); }}><label className="grid gap-1 text-sm font-medium">{lang === "ar" ? "الخزان" : "Cuve"}<select required value={supplierOilReceiptTankId} onChange={(e) => { setSupplierOilReceiptTankId(e.target.value); setSupplierOilReceiptKey(crypto.randomUUID()); }} className="h-10 rounded-lg border bg-background px-3 font-normal"><option value="">—</option>{(tanks.data ?? []).filter((tank) => tank.active && tank.role !== "QUARANTINE").map((tank) => <option key={tank.id} value={tank.id}>{tank.code} · {tank.name}</option>)}</select></label><label className="grid gap-1 text-sm font-medium">{lang === "ar" ? "الكمية المدخلة (لتر)" : "Quantité réceptionnée (L)"}<input required type="number" min="0.001" max={Math.max(0, Number(supplierOilReceiptPurchase.total_quantity_l ?? supplierOilReceiptPurchase.quantity_l ?? 0) - Number(supplierOilReceiptPurchase.received_quantity_l ?? 0))} step="0.001" value={supplierOilReceiptQuantityL} onChange={(e) => { setSupplierOilReceiptQuantityL(e.target.value); setSupplierOilReceiptKey(crypto.randomUUID()); }} className="h-10 rounded-lg border bg-background px-3 font-normal" /></label><div className="flex items-end gap-2"><Button type="submit" disabled={receiveSupplierOilPurchase.isPending || !supplierOilReceiptTankId || !(Number(supplierOilReceiptQuantityL) > 0) || Number(supplierOilReceiptQuantityL) > Math.max(0, Number(supplierOilReceiptPurchase.total_quantity_l ?? supplierOilReceiptPurchase.quantity_l ?? 0) - Number(supplierOilReceiptPurchase.received_quantity_l ?? 0))}>{lang === "ar" ? "تأكيد الإدخال" : "Confirmer l’entrée"}</Button><Button type="button" variant="outline" onClick={() => setSupplierOilReceiptPurchase(null)}>{lang === "ar" ? "إلغاء" : "Annuler"}</Button></div></form></CardContent></Card>}
        <Card className="shadow-sm"><CardHeader className="p-3 pb-2"><CardTitle className="text-base">{lang === "ar" ? "سجل مشتريات الزيت من المزوّدين" : "Historique des achats d’huile auprès des fournisseurs"}</CardTitle><CardDescription>{lang === "ar" ? "كل عمليات شراء الزيت المسجلة، مع الدفع وحالة إدخال الكميات إلى الخزانات." : "Achats enregistrés, paiements et état des entrées en cuve."}</CardDescription></CardHeader><CardContent className="p-3 pt-0"><div className="overflow-x-auto"><Table><TableHeader><TableRow><TableHead>{lang === "ar" ? "كود التتبع" : "Code de traçabilité"}</TableHead><TableHead>{l.supplier}</TableHead><TableHead>{l.purchaseDate}</TableHead><TableHead>{lang === "ar" ? "نوع الزيت" : "Type d’huile"}</TableHead><TableHead className="text-end">{lang === "ar" ? "الكمية (لتر)" : "Quantité (L)"}</TableHead><TableHead className="text-end">{lang === "ar" ? "سعر اللتر" : "Prix / L"}</TableHead><TableHead className="text-end">{l.totalAmount}</TableHead><TableHead className="text-end">{lang === "ar" ? "المدفوع" : "Payé"}</TableHead><TableHead className="text-end">{lang === "ar" ? "المتبقي" : "Reste dû"}</TableHead><TableHead>{lang === "ar" ? "حالة الخزان" : "État cuve"}</TableHead><TableHead>{l.actions}</TableHead></TableRow></TableHeader><TableBody>{(purchases.data ?? []).filter((purchase) => purchase.purchase_kind === "OIL").map((purchase) => { const supplier = supplierRows.find((item) => item.id === purchase.supplier_id); const received = Number(purchase.received_quantity_l ?? 0); const total = Number(purchase.total_quantity_l ?? purchase.quantity_l ?? 0); const status = purchase.inventory_status === "RECEIVED" ? (lang === "ar" ? "مُدخل بالكامل" : "Entièrement réceptionné") : purchase.inventory_status === "PARTIALLY_RECEIVED" ? (lang === "ar" ? "إدخال جزئي" : "Partiellement réceptionné") : (lang === "ar" ? "بانتظار الخزان" : "En attente"); return <TableRow key={purchase.id}><TableCell className="whitespace-nowrap font-mono font-bold">{purchaseCodeDisplay(purchase.batch_code || purchase.document_number)}</TableCell><TableCell className="min-w-32">{value(supplier?.name || purchase.supplier_name, purchase.supplier_id)}</TableCell><TableCell className="whitespace-nowrap">{date(purchase.purchase_date ?? purchase.created_at)}</TableCell><TableCell>{value(purchase.oil_type)}</TableCell><TableCell className="text-end tabular-nums">{number(total)}<div className="text-xs text-muted-foreground">{lang === "ar" ? "مدخل" : "Entré"}: {number(received)} L</div></TableCell><TableCell className="whitespace-nowrap text-end">{money(purchase.unit_price_tnd_per_l)}</TableCell><TableCell className="whitespace-nowrap text-end font-semibold">{money(purchase.total_amount_dt)}</TableCell><TableCell className="whitespace-nowrap text-end">{money(purchase.paid_amount_dt ?? purchase.paid_amount ?? 0)}</TableCell><TableCell className="whitespace-nowrap text-end">{money(purchase.outstanding_amount_dt ?? purchase.outstanding_amount ?? 0)}</TableCell><TableCell><span className={purchase.inventory_status === "RECEIVED" ? "font-semibold text-emerald-700" : purchase.inventory_status === "PARTIALLY_RECEIVED" ? "font-semibold text-amber-700" : "font-semibold text-sky-700"}>{status}</span></TableCell><TableCell><div className="flex min-w-44 flex-wrap gap-1">{isAdmin && Number(purchase.outstanding_amount_dt ?? purchase.outstanding_amount ?? 0) > 0 && <Button size="sm" variant="outline" onClick={() => { setSupplierPaymentPurchase(purchase); setSupplierPaymentAmount(""); setSupplierPaymentDate(new Date().toISOString().slice(0, 10)); setSupplierPaymentMethod("CASH"); setSupplierPaymentReference(""); setSupplierPaymentNotes(""); setSupplierPaymentTreasuryAccountId(""); }}>{lang === "ar" ? "استخلاص" : "Payer"}</Button>}<Button size="sm" variant="outline" onClick={() => setSelectedPurchaseReceipt(purchase)}><Printer className="mr-1 size-4" />{lang === "ar" ? "التفاصيل / الوصل" : "Détails / reçu"}</Button>{canPostStock && purchase.inventory_status !== "RECEIVED" && <Button size="sm" onClick={() => { setSupplierOilReceiptPurchase(purchase); setSupplierOilReceiptTankId(""); setSupplierOilReceiptQuantityL(String(Math.max(0, total - received))); setSupplierOilReceiptKey(crypto.randomUUID()); }}>{lang === "ar" ? "إدخال للخزان" : "Entrée en cuve"}</Button>}</div></TableCell></TableRow>; })}{!(purchases.data ?? []).some((purchase) => purchase.purchase_kind === "OIL") && <TableRow><TableCell colSpan={11} className="py-8 text-center text-muted-foreground">{lang === "ar" ? "لا توجد مشتريات زيت مسجلة بعد." : "Aucun achat d’huile enregistré pour le moment."}</TableCell></TableRow>}</TableBody></Table></div></CardContent></Card>
        {selectedPurchaseReceipt?.purchase_kind === "OIL" && <Card id="supplier-olive-purchase-print-receipt" className="print-area oil-purchase-receipt-print code-reveal rounded-2xl border-2 border-dashed border-emerald-300 bg-white p-8 text-stone-900 shadow-sm">
          <CardHeader className="no-print flex-row items-center justify-between p-0 pb-4"><CardTitle>{lang === "ar" ? "وصل شراء زيت من المزوّد" : "Bon de réception fournisseur — achat d’huile"}</CardTitle><div className="flex gap-2"><Button type="button" variant="outline" onClick={() => setSelectedPurchaseReceipt(null)}>{lang === "ar" ? "إغلاق" : "Fermer"}</Button><button type="button" onClick={() => window.print()} className="inline-flex h-10 items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><Printer className="size-4" />{lang === "ar" ? "طباعة الوصل" : "Imprimer le reçu"}</button></div></CardHeader>
          <CardContent className="space-y-4 p-0">
            <div className="flex items-start justify-between gap-4 border-b border-stone-200 pb-4"><div><div className="font-heading text-lg font-bold"> {purchaseMill.data?.mill_name || "Oro Verde"}</div>{purchaseMill.data?.mill_address && <div className="text-xs text-stone-500">{purchaseMill.data.mill_address}</div>}{purchaseMill.data?.mill_phone && <div className="text-xs text-stone-500" dir="ltr">{purchaseMill.data.mill_phone}</div>}</div><div className="text-end"><div className="text-xs font-semibold uppercase tracking-wider text-emerald-700">{lang === "ar" ? "وصل شراء زيت من المزوّد" : "Bon de réception fournisseur"}</div><div className="mt-1 text-xs text-stone-500">{date(selectedPurchaseReceipt.purchase_date)}</div><div className="mt-1 font-mono text-sm font-bold" dir="ltr">{purchaseCodeDisplay(selectedPurchaseReceipt.batch_code || selectedPurchaseReceipt.document_number)}</div></div></div>
            <div className="flex flex-wrap items-center justify-center gap-8 py-3 text-center"><div><div className="mb-2 text-xs text-stone-500">{lang === "ar" ? "كود الشراء والتتبع" : "Code d’achat et de traçabilité"}</div><div className="font-mono text-2xl font-bold" dir="ltr">{purchaseCodeDisplay(selectedPurchaseReceipt.batch_code || selectedPurchaseReceipt.document_number)}</div><div className="mt-2 text-xs text-stone-500">{lang === "ar" ? "يُستعمل هذا الكود في جميع مراحل تتبع الشراء" : "Code conservé pour le suivi de cet achat"}</div></div><div className="flex flex-col items-center gap-1"><QRCodeSVG value={window.location.origin + "/search?purchase_id=" + encodeURIComponent(selectedPurchaseReceipt.id ?? "")} size={112} level="M" marginSize={1} /><span className="text-[10px] text-stone-500">{lang === "ar" ? "امسح لفتح سجل الشراء" : "Scanner pour retrouver cet achat"}</span></div></div>
            <dl className="grid grid-cols-2 gap-4 border-t border-stone-200 pt-4 text-sm"><div><dt className="text-stone-500">{l.supplier}</dt><dd className="font-semibold">{value(supplierRows.find((s) => s.id === selectedPurchaseReceipt.supplier_id)?.name || selectedPurchaseReceipt.supplier_name, selectedPurchaseReceipt.supplier_id)}</dd></div><div><dt className="text-stone-500">{lang === "ar" ? "الهاتف" : "Téléphone"}</dt><dd className="font-semibold" dir="ltr">{value(supplierRows.find((s) => s.id === selectedPurchaseReceipt.supplier_id)?.phone || selectedPurchaseReceipt.supplier_phone)}</dd></div><div><dt className="text-stone-500">{lang === "ar" ? "نوع الزيت" : "Type d’huile"}</dt><dd className="font-semibold">{value(selectedPurchaseReceipt.oil_type)}</dd></div><div><dt className="text-stone-500">{lang === "ar" ? "تاريخ الشراء" : "Date d’achat"}</dt><dd className="font-semibold">{date(selectedPurchaseReceipt.purchase_date)}</dd></div></dl>
            <div className="overflow-x-auto"><table className="w-full border-collapse text-sm"><thead><tr className="border-y border-stone-200 bg-stone-50"><th className="p-2 text-left">{lang === "ar" ? "نوع الزيت" : "Type d’huile"}</th><th className="p-2 text-right">{lang === "ar" ? "الكمية (لتر)" : "Quantité (L)"}</th><th className="p-2 text-right">{lang === "ar" ? "سعر اللتر" : "Prix / L"}</th><th className="p-2 text-right">{l.totalAmount}</th></tr></thead><tbody><tr className="border-b border-stone-200"><td className="p-2">{value(selectedPurchaseReceipt.oil_type)}</td><td className="p-2 text-right">{number(selectedPurchaseReceipt.quantity_l)}</td><td className="p-2 text-right">{money(selectedPurchaseReceipt.unit_price_tnd_per_l)}</td><td className="p-2 text-right font-semibold">{money(selectedPurchaseReceipt.total_amount_dt)}</td></tr></tbody></table></div>
            <div className="ml-auto grid max-w-sm gap-2 border-t border-stone-200 pt-4 text-sm"><div className="flex justify-between"><span>{lang === "ar" ? "الكمية المشتراة" : "Quantité achetée"}</span><strong>{number(selectedPurchaseReceipt.quantity_l)} L</strong></div><div className="flex justify-between"><span>{lang === "ar" ? "الكمية المدخلة" : "Quantité réceptionnée"}</span><strong>{number(selectedPurchaseReceipt.received_quantity_l ?? 0)} L</strong></div><div className="flex justify-between"><span>{l.totalAmount}</span><strong className="text-xl">{money(selectedPurchaseReceipt.total_amount_dt)}</strong></div><div className="flex justify-between"><span>{lang === "ar" ? "حالة المخزون" : "État du stock"}</span><strong>{selectedPurchaseReceipt.inventory_status === "RECEIVED" ? (lang === "ar" ? "تم إدخال الكمية كاملة" : "Entièrement réceptionné") : selectedPurchaseReceipt.inventory_status === "PARTIALLY_RECEIVED" ? (lang === "ar" ? "إدخال جزئي" : "Partiellement réceptionné") : (lang === "ar" ? "لم يُدخل إلى الخزان بعد" : "Non encore entré en cuve")}</strong></div></div>
            {selectedPurchaseReceipt.notes && <div className="border-t pt-3 text-sm"><span className="text-stone-500">{l.notes}: </span>{selectedPurchaseReceipt.notes}</div>}
            <div className="no-print flex gap-2 border-t pt-4"><Button type="button" variant="outline" onClick={(event) => { event.preventDefault(); event.stopPropagation(); window.print(); }}><Printer className="size-4" />{lang === "ar" ? "طباعة الوصل" : "Imprimer le reçu"}</Button></div>
          </CardContent>
        </Card>}

      </div>}

      {tab === "procurement" && procurementView === "purchases" && <div className="space-y-4">
        {(isAdmin || (editingPurchase && canEditRecords)) && <Card className="shadow-sm"><CardHeader className="p-3 pb-2"><CardTitle className="text-base">{editingPurchase ? `${l.editPurchase} · ${value(editingPurchase.batch_codes?.join(", ") || editingPurchase.batch_code, editingPurchase.document_number)}` : l.newPurchase}</CardTitle><CardDescription className="text-xs">{l.bootstrapHint}</CardDescription></CardHeader><CardContent className="p-3 pt-0">
          {(suppliers.data?.length ?? 0) === 0 || (varieties.data?.length ?? 0) === 0 ? <p className="mb-3 text-sm text-amber-700">{(suppliers.data?.length ?? 0) === 0 ? l.noSuppliers : l.noVarieties}</p> : null}
          <form className="space-y-2" onSubmit={(event) => { event.preventDefault(); editingPurchase ? updatePurchase.mutate() : createPurchase.mutate(); }}>
            <div className="grid gap-3 md:grid-cols-2">
              <label className="grid gap-1 text-sm font-medium">{l.supplier}<select required value={purchaseSupplierId} onChange={(e) => setPurchaseSupplierId(e.target.value)} className="h-10 rounded-lg border bg-background px-3 font-normal"><option value="">—</option>{(suppliers.data ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
              <label className="grid gap-1 text-xs font-medium">{l.purchaseDate}<input required type="date" value={purchaseDate} onChange={(e) => setPurchaseDate(e.target.value)} className="h-10 rounded-lg border bg-background px-3 font-normal" /></label>
            </div>
            <div className="space-y-3">
              {purchaseLines.map((line, index) => <div key={index} className="grid items-end gap-3 rounded-xl border p-3 md:grid-cols-[1.3fr_1fr_1fr_auto]">
                <label className="grid gap-1 text-xs font-medium">{l.variety}<select required value={line.variety_id} onChange={(e) => setPurchaseLines((rows) => rows.map((row, i) => i === index ? { ...row, variety_id: e.target.value } : row))} className="h-10 rounded-lg border bg-background px-3 font-normal"><option value="">—</option>{(varieties.data ?? []).filter((v) => v.active).map((v) => <option key={v.id} value={v.id}>{lang === "ar" ? (v.name_ar || v.name_fr) : v.name_fr}</option>)}</select></label>
                <label className="grid gap-1 text-sm font-medium">{l.quantity}<input required type="number" min="0.001" step="0.001" value={line.quantity_kg} onChange={(e) => setPurchaseLines((rows) => rows.map((row, i) => i === index ? { ...row, quantity_kg: e.target.value } : row))} className="h-10 rounded-lg border bg-background px-3 font-normal" /></label>
                <label className="grid gap-1 text-xs font-medium">{l.unitPrice} (millimes/kg)<input required type="text" inputMode="decimal" placeholder="0,000" value={line.unit_price_dt} onChange={(e) => setPurchaseLines((rows) => rows.map((row, i) => i === index ? { ...row, unit_price_dt: e.target.value } : row))} className="h-10 rounded-lg border bg-background px-3 font-normal" /></label>
                <Button type="button" variant="outline" disabled={purchaseLines.length === 1} onClick={() => setPurchaseLines((rows) => rows.filter((_, i) => i !== index))}>{l.removeLine}</Button>
              </div>)}
              <Button type="button" variant="outline" onClick={() => setPurchaseLines((rows) => [...rows, { variety_id: "", quantity_kg: "", unit_price_dt: "" }])}>{l.addLine}</Button>
            </div>
            <label className="grid gap-1 text-sm font-medium">{l.notes}<input maxLength={1000} value={purchaseNotes} onChange={(e) => setPurchaseNotes(e.target.value)} className="h-10 rounded-lg border bg-background px-3 font-normal" /></label>
            <div className="flex flex-wrap gap-2"><Button type="submit" disabled={createPurchase.isPending || updatePurchase.isPending || !purchaseSupplierId || !(varieties.data?.length) || purchaseLines.some((line) => !line.variety_id || !(Number(line.quantity_kg) > 0) || !Number.isSafeInteger(parseMillimesInteger(line.unit_price_dt)))}>{editingPurchase ? l.updateDraft : l.createDraft}</Button>{editingPurchase && <Button type="button" variant="outline" onClick={cancelPurchaseEdit}>{l.cancelEdit}</Button>}</div>
          </form>
        </CardContent></Card>}
        {supplierOilReceiptPurchase && <Card className="border-2 border-sky-200 shadow-sm"><CardHeader className="p-3 pb-2"><CardTitle className="text-base">{lang === "ar" ? "إدخال الزيت المشترى إلى الخزان" : "Réceptionner l’huile achetée dans une cuve"}</CardTitle><CardDescription>{purchaseCodeDisplay(supplierOilReceiptPurchase.batch_code || supplierOilReceiptPurchase.document_number)} · {value(supplierOilReceiptPurchase.oil_type)} · {lang === "ar" ? "المتبقي للاستلام" : "Reste à réceptionner"}: {number(Math.max(0, Number(supplierOilReceiptPurchase.total_quantity_l ?? supplierOilReceiptPurchase.quantity_l ?? 0) - Number(supplierOilReceiptPurchase.received_quantity_l ?? 0)))} L</CardDescription></CardHeader><CardContent className="p-3 pt-0"><form className="grid gap-3 md:grid-cols-3" onSubmit={(event) => { event.preventDefault(); receiveSupplierOilPurchase.mutate(); }}><label className="grid gap-1 text-sm font-medium">{lang === "ar" ? "الخزان" : "Cuve"}<select required value={supplierOilReceiptTankId} onChange={(e) => { setSupplierOilReceiptTankId(e.target.value); setSupplierOilReceiptKey(crypto.randomUUID()); }} className="h-10 rounded-lg border bg-background px-3 font-normal"><option value="">—</option>{(tanks.data ?? []).filter((tank) => tank.active && tank.role !== "QUARANTINE").map((tank) => <option key={tank.id} value={tank.id}>{tank.code} · {tank.name}</option>)}</select></label><label className="grid gap-1 text-sm font-medium">{lang === "ar" ? "الكمية المدخلة (لتر)" : "Quantité réceptionnée (L)"}<input required type="number" min="0.001" max={Math.max(0, Number(supplierOilReceiptPurchase.total_quantity_l ?? supplierOilReceiptPurchase.quantity_l ?? 0) - Number(supplierOilReceiptPurchase.received_quantity_l ?? 0))} step="0.001" value={supplierOilReceiptQuantityL} onChange={(e) => { setSupplierOilReceiptQuantityL(e.target.value); setSupplierOilReceiptKey(crypto.randomUUID()); }} className="h-10 rounded-lg border bg-background px-3 font-normal" /></label><div className="flex items-end gap-2"><Button type="submit" disabled={receiveSupplierOilPurchase.isPending || !supplierOilReceiptTankId || !(Number(supplierOilReceiptQuantityL) > 0) || Number(supplierOilReceiptQuantityL) > Math.max(0, Number(supplierOilReceiptPurchase.total_quantity_l ?? supplierOilReceiptPurchase.quantity_l ?? 0) - Number(supplierOilReceiptPurchase.received_quantity_l ?? 0))}>{lang === "ar" ? "تأكيد الإدخال" : "Confirmer l’entrée"}</Button><Button type="button" variant="outline" onClick={() => setSupplierOilReceiptPurchase(null)}>{lang === "ar" ? "إلغاء" : "Annuler"}</Button></div></form></CardContent></Card>}
                {isAdmin && <Card className="shadow-sm"><CardHeader className="p-3 pb-2"><CardTitle className="text-base">{l.receivingLocation}</CardTitle></CardHeader><CardContent className="p-3 pt-0"><select value={receivingLocationId} onChange={(e) => setReceivingLocationId(e.target.value)} className="h-8 w-full max-w-xl rounded-lg border bg-background px-2 text-sm"><option value="">—</option>{(locations.data ?? []).map((loc) => <option key={loc.id} value={loc.id}>{loc.code} · {loc.name}</option>)}</select></CardContent></Card>}
        <Card className="shadow-sm"><CardHeader className="p-3 pb-2"><CardTitle className="text-base">{l.purchasesTab}</CardTitle></CardHeader><CardContent className="p-3 pt-0"><div className="overflow-x-auto"><Table><TableHeader><TableRow><TableHead>{l.purchaseCode}</TableHead><TableHead>{l.supplier}</TableHead><TableHead>{l.purchaseDate}</TableHead><TableHead>{lang === "ar" ? "الكمية (كغ / لتر)" : "Quantité (kg / L)"}</TableHead><TableHead>{lang === "ar" ? "سعر الوحدة / كغ" : "Prix unitaire / kg"}</TableHead><TableHead>{l.totalAmount}</TableHead><TableHead>{l.status}</TableHead><TableHead>{l.actions}</TableHead></TableRow></TableHeader><TableBody>
          {(purchases.data ?? []).map((purchase) => purchase.purchase_kind === "OIL" ? <TableRow key={purchase.id}>
            <TableCell className="font-mono font-bold text-stone-900">{purchaseCodeDisplay(purchase.batch_code || purchase.document_number)}</TableCell>
            <TableCell>{value((suppliers.data ?? []).find((s) => s.id === purchase.supplier_id)?.name || purchase.supplier_name, purchase.supplier_id)}</TableCell>
            <TableCell>{date(purchase.purchase_date)}</TableCell>
            <TableCell>{number(purchase.quantity_l)} L · {purchase.oil_type}</TableCell>
            <TableCell>{money(purchase.unit_price_tnd_per_l ?? (Number(purchase.quantity_l) > 0 ? Number(purchase.total_amount_dt) / Number(purchase.quantity_l) : 0))} / L</TableCell>
            <TableCell>{money(purchase.total_amount_dt)}</TableCell>
            <TableCell>{purchase.inventory_status === "RECEIVED" ? (lang === "ar" ? "تم إدخال الكمية كاملة" : "Entièrement réceptionné") : purchase.inventory_status === "PARTIALLY_RECEIVED" ? (lang === "ar" ? "إدخال جزئي" : "Partiellement réceptionné") : (lang === "ar" ? "بانتظار إدخال الخزان" : "En attente d’entrée en cuve")}</TableCell>
            <TableCell><div className="flex flex-wrap gap-1"><Button size="sm" variant="outline" onClick={() => setSelectedPurchaseReceipt(purchase)}><Printer className="mr-1 size-4" />{lang === "ar" ? "طباعة الوصل" : "Imprimer"}</Button>{canPostStock && purchase.inventory_status !== "RECEIVED" && <Button size="sm" onClick={() => { setSupplierOilReceiptPurchase(purchase); setSupplierOilReceiptTankId(""); setSupplierOilReceiptQuantityL(String(Math.max(0, Number(purchase.total_quantity_l ?? purchase.quantity_l ?? 0) - Number(purchase.received_quantity_l ?? 0)))); setSupplierOilReceiptKey(crypto.randomUUID()); }}>{lang === "ar" ? "إدخال إلى خزان" : "Entrée en cuve"}</Button>}</div></TableCell>
          </TableRow> : <TableRow key={purchase.id}>
            <TableCell className="font-mono font-bold text-stone-900">{purchase.status === "DRAFT" && canEditRecords ? <button type="button" className="text-primary underline underline-offset-4 hover:opacity-80" onClick={() => startPurchaseEdit(purchase)} title={l.editPurchase}>{purchaseCodeDisplay(purchaseTraceabilityCodes(purchase), purchase.document_number)}</button> : purchaseCodeDisplay(purchaseTraceabilityCodes(purchase), purchase.document_number)}</TableCell>
            <TableCell>{value((suppliers.data ?? []).find((s) => s.id === purchase.supplier_id)?.name, purchase.supplier_id)}</TableCell>
            <TableCell>{date(purchase.purchase_date)}</TableCell>
            <TableCell>{number(purchase.total_quantity_kg)} kg</TableCell>
            <TableCell>{money(Number(purchase.total_quantity_kg) > 0 ? Number(purchase.total_amount_dt) / Number(purchase.total_quantity_kg) : 0)}</TableCell>
            <TableCell>{money(purchase.total_amount_dt)}</TableCell>
            <TableCell>{purchase.status === "APPROVED" ? l.approved : purchase.status === "CANCELLED" ? (lang === "ar" ? "ملغى" : "Annulé") : l.draft}</TableCell>
            <TableCell>{purchase.status === "DRAFT" ? <div className="flex flex-wrap gap-2">{isAdmin && <Button size="sm" disabled={approvePurchase.isPending || !receivingLocationId} onClick={() => approvePurchase.mutate(purchase)}>{l.approve}</Button>}{canDeleteRecords && <Button size="sm" variant="destructive" disabled={cancelPurchase.isPending} onClick={() => { if (!window.confirm(lang === "ar" ? "سيتم إلغاء مسودة الشراء مع الاحتفاظ بها في سجل التدقيق. هل تؤكد؟" : "Annuler ce brouillon en conservant sa trace d’audit ?")) return; const reason = window.prompt(lang === "ar" ? "سبب الإلغاء (5 أحرف على الأقل):" : "Motif de l’annulation (5 caractères minimum) :"); if (reason && reason.trim().length >= 5) cancelPurchase.mutate({ purchase, reason: reason.trim() }); }}>{lang === "ar" ? "إلغاء" : "Annuler"}</Button>}</div> : purchase.status === "APPROVED" ? <Button size="sm" variant="outline" onClick={() => setSelectedPurchaseReceipt(purchase)}><Printer className="mr-1 size-4" />{lang === "ar" ? "عرض الوصل / الطباعة" : "Voir le reçu / Imprimer"}</Button> : "—"}</TableCell>
          </TableRow>)}
          {(oilPurchases.data ?? []).filter((customerPurchase) => customerPurchase.product_kind === "OLIVE").map((customerPurchase) => {
            const originalQuantity = Number(customerPurchase.quantity_kg ?? 0);
            const remainingQuantity = (balances.data ?? [])
              .filter((balance) => balance.lot_id === customerPurchase.lot_id && balance.product_kind === "OLIVE")
              .reduce((total, balance) => total + Number(balance.quantity_kg ?? 0), 0);
            const crushedQuantity = Math.max(0, originalQuantity - remainingQuantity);
            const crushingStatus = remainingQuantity <= 0
              ? (lang === "ar" ? "معصور بالكامل" : "Entièrement pressé")
              : crushedQuantity > 0
                ? (lang === "ar" ? "معصور جزئيًا" : "Partiellement pressé")
                : (lang === "ar" ? "لم يُعصر بعد" : "Non pressé");
            return <TableRow key={"customer-olive-purchase-" + customerPurchase.id} data-testid="customer-olive-purchase-row">
              <TableCell className="font-mono font-bold text-stone-900">{purchaseCodeDisplay(customerPurchase.document_number)}</TableCell>
              <TableCell><div className="font-semibold">{value(purchaseMill.data?.mill_name, "Oro Verde")}</div><div className="text-xs text-muted-foreground">{lang === "ar" ? "شراء من الحريف:" : "Acheté au client :"} {value(customerPurchase.customer_name, customerPurchase.customer_phone)}</div></TableCell>
              <TableCell>{date(customerPurchase.purchase_date)}</TableCell>
              <TableCell><div>{number(originalQuantity)} kg</div><div className="text-xs text-muted-foreground">{lang === "ar" ? "معصور:" : "Pressé :"} {number(crushedQuantity)} kg · {lang === "ar" ? "متبقٍ:" : "Restant :"} {number(remainingQuantity)} kg</div></TableCell>
              <TableCell>{money(originalQuantity > 0 ? Number(customerPurchase.agreed_amount_tnd) / originalQuantity : 0)}</TableCell>
              <TableCell>{money(customerPurchase.agreed_amount_tnd)}</TableCell>
              <TableCell><div>{crushingStatus}</div><div className="text-xs text-muted-foreground">{oilPurchaseStatusLabel(customerPurchase.payment_status)}</div></TableCell>
              <TableCell><Button size="sm" variant="outline" onClick={() => { setSelectedOilPurchaseId(customerPurchase.id); setOilPurchasePaymentAmount(""); setOilPurchasePaymentReference(""); setOilPurchasePaymentDate(new Date().toISOString().slice(0, 10)); setOilPurchasePaymentKey(crypto.randomUUID()); setSelectedOilPurchaseReceipt(customerPurchase); setSelectedOilPaymentReceipt(null); selectTab("chargement"); requestAnimationFrame(() => document.getElementById("chargement-customer-purchase-receipt")?.scrollIntoView({ behavior: "smooth", block: "start" })); }}>{lang === "ar" ? "عرض الوصل" : "Voir le bon"}</Button></TableCell>
            </TableRow>;
          })}
          {(!purchases.isLoading && !(purchases.data?.length) && !(oilPurchases.data ?? []).some((purchase) => purchase.product_kind === "OLIVE")) && <EmptyRow colSpan={8} text={l.noRows} />}
        </TableBody></Table></div></CardContent></Card>
        {printSupplierOliveQrLabel && selectedPurchaseReceipt && selectedPurchaseReceipt.purchase_kind !== "OIL" && <div className="supplier-olive-qr-label-print"><QRCodeSVG className="supplier-olive-qr-label-code" value={window.location.origin + "/commercial?purchase=" + encodeURIComponent(selectedPurchaseReceipt.id ?? "") + "&batch=" + encodeURIComponent(selectedPurchaseReceipt.batch_code || selectedPurchaseReceipt.batch_codes?.[0] || selectedPurchaseReceipt.lines?.[0]?.batch_code || "")} size={152} level="M" marginSize={1} /><span>{purchaseCodeDisplay(selectedPurchaseReceipt.batch_code || selectedPurchaseReceipt.batch_codes?.[0] || selectedPurchaseReceipt.lines?.[0]?.batch_code)}</span></div>}
        {selectedPurchaseReceipt && selectedPurchaseReceipt.purchase_kind !== "OIL" && <Card id="supplier-olive-purchase-print-receipt" className="print-area oil-purchase-receipt-print code-reveal rounded-2xl border-2 border-dashed border-amber-300 bg-white p-8 text-stone-900 shadow-sm">
          <CardHeader className="no-print flex-row items-center justify-between p-0 pb-4">
            <CardTitle>{lang === "ar" ? "وصل استلام المزوّد" : "Bon de réception fournisseur"}</CardTitle>
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={() => setSelectedPurchaseReceipt(null)}>{lang === "ar" ? "إغلاق" : "Fermer"}</Button>
              <button type="button" onClick={() => window.print()} className="inline-flex h-10 items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><Printer className="size-4" />{lang === "ar" ? "طباعة الوصل" : "Imprimer le reçu"}</button>
              <button type="button" onClick={() => { setPrintSupplierOliveQrLabel(true); window.onafterprint = () => setPrintSupplierOliveQrLabel(false); window.setTimeout(() => window.print(), 200); }} className="inline-flex h-10 items-center gap-2 rounded-xl border border-input bg-background px-4 py-2 text-sm font-medium shadow-sm"><Printer className="size-4" />{lang === "ar" ? "طباعة ملصق QR 5×5 سم" : "Imprimer l’étiquette QR 5×5 cm"}</button>
            </div>
          </CardHeader>
          <CardContent className="space-y-0 p-0">
            <div className="flex items-start justify-between gap-4 border-b border-stone-200 pb-4">
              <div>
                <div className="font-heading text-lg font-bold text-stone-900">{purchaseMill.data?.mill_name || "Oro Verde"}</div>
                {purchaseMill.data?.mill_address && <div className="text-xs text-stone-500">{purchaseMill.data.mill_address}</div>}
                {purchaseMill.data?.mill_phone && <div className="text-xs text-stone-500" dir="ltr">{purchaseMill.data.mill_phone}</div>}
              </div>
              <div className="text-end">
                <div className="text-xs font-semibold uppercase tracking-wider text-amber-700">{lang === "ar" ? "وصل استلام المزوّد" : "Bon de réception fournisseur"}</div>
                <div className="mt-1 text-xs text-stone-500" dir="ltr">{date(selectedPurchaseReceipt.purchase_date)}</div>
                <div className="mt-1 text-xs text-stone-500" dir="ltr">{value(selectedPurchaseReceipt.document_number)}</div>
              </div>
            </div>
            <div className="my-6 flex flex-wrap items-center justify-center gap-8 text-center">
              <div>
                <div className="mb-2 text-xs text-stone-500">{lang === "ar" ? "كود التتبع الفريد" : "Code unique de traçabilité"}</div>
                <div className="font-mono text-2xl font-bold text-stone-900" dir="ltr">{purchaseCodeDisplay(selectedPurchaseReceipt.batch_code || selectedPurchaseReceipt.batch_codes?.[0] || selectedPurchaseReceipt.lines?.[0]?.batch_code)}</div>
                <div className="mt-3 text-sm text-stone-500">{lang === "ar" ? "كود GS الواجب الاحتفاظ به لتتبع الدفعة" : "Code GS à conserver pour le suivi du lot"}</div>
              </div>
              <div data-testid="approved-purchase-ticket-qr" className="flex flex-col items-center gap-1">
                <QRCodeSVG value={window.location.origin + "/commercial?purchase=" + encodeURIComponent(selectedPurchaseReceipt.id ?? "") + "&batch=" + encodeURIComponent(selectedPurchaseReceipt.batch_code || selectedPurchaseReceipt.batch_codes?.[0] || selectedPurchaseReceipt.lines?.[0]?.batch_code || "")} size={112} level="M" marginSize={1} />
                <span className="text-[10px] text-stone-500">{lang === "ar" ? "امسح الرمز لفتح الدفعة في GS" : "Scanner pour ouvrir le lot dans GS"}</span>
              </div>
            </div>
            <dl className="grid grid-cols-2 gap-4 border-t border-stone-200 pt-6 text-sm">
              <div><dt className="text-stone-500">{l.supplier}</dt><dd className="font-semibold text-stone-900">{value(supplierRows.find((s) => s.id === selectedPurchaseReceipt.supplier_id)?.name, selectedPurchaseReceipt.supplier_id)}</dd></div>
              <div><dt className="text-stone-500">{lang === "ar" ? "الهاتف" : "Téléphone"}</dt><dd className="font-semibold text-stone-900" dir="ltr">{value(supplierRows.find((s) => s.id === selectedPurchaseReceipt.supplier_id)?.phone)}</dd></div>
              {supplierRows.find((s) => s.id === selectedPurchaseReceipt.supplier_id)?.tax_id && <div><dt className="text-stone-500">{lang === "ar" ? "المعرّف الجبائي" : "Identifiant fiscal"}</dt><dd className="font-semibold text-stone-900" dir="ltr">{supplierRows.find((s) => s.id === selectedPurchaseReceipt.supplier_id)?.tax_id}</dd></div>}
              <div><dt className="text-stone-500">{lang === "ar" ? "كود الشراء" : "Code d’achat"}</dt><dd className="font-mono font-bold text-stone-900" dir="ltr">{purchaseCodeDisplay(selectedPurchaseReceipt.batch_code || selectedPurchaseReceipt.batch_codes?.join(", ") || selectedPurchaseReceipt.lines?.map((line: AnyRecord) => line.batch_code).filter(Boolean).join(", "))}</dd></div>
              <div><dt className="text-stone-500">{lang === "ar" ? "تاريخ الشراء" : "Date d’achat"}</dt><dd className="font-semibold text-stone-900">{date(selectedPurchaseReceipt.purchase_date)}</dd></div>
              <div><dt className="text-stone-500">{lang === "ar" ? "مكان الاستلام" : "Lieu de réception"}</dt><dd className="font-semibold text-stone-900">{value(locations.data?.find((loc) => loc.id === selectedPurchaseReceipt.receiving_location_id)?.name || locations.data?.find((loc) => loc.id === selectedPurchaseReceipt.receiving_location_id)?.code, selectedPurchaseReceipt.receiving_location_id)}</dd></div>
            </dl>
            <div className="mt-6 overflow-x-auto">
              <table className="w-full border-collapse text-sm">
                <thead><tr className="border-y border-stone-200 bg-stone-50"><th className="p-2 text-left">{l.variety}</th><th className="p-2 text-right">{l.quantity} (kg)</th><th className="p-2 text-right">{l.unitPrice}</th><th className="p-2 text-right">{l.totalAmount}</th></tr></thead>
                <tbody>{(selectedPurchaseReceipt.lines ?? []).map((line: AnyRecord, index: number) => {
                  const variety = varieties.data?.find((v) => v.id === line.variety_id);
                  const quantity = Number(line.quantity_kg?.$numberDecimal ?? line.quantity_kg ?? 0);
                  const unitPrice = Number(line.unit_price_dt?.$numberDecimal ?? line.unit_price_dt ?? 0);
                  const lineTotal = Number(line.line_total_dt?.$numberDecimal ?? line.line_total_dt ?? quantity * unitPrice);
                  return <tr key={index} className="border-b border-stone-200"><td className="p-2 text-stone-900">{lang === "ar" ? (variety?.name_ar || variety?.name_fr || line.variety_id) : (variety?.name_fr || line.variety_id)}</td><td className="p-2 text-right text-stone-900">{number(quantity)}</td><td className="p-2 text-right text-stone-900">{money(unitPrice)}</td><td className="p-2 text-right font-semibold text-stone-900">{money(lineTotal)}</td></tr>;
                })}</tbody>
              </table>
            </div>
            <dl className="ml-auto mt-4 grid max-w-sm grid-cols-1 gap-2 border-t border-stone-200 pt-4 text-sm">
              <div className="flex justify-between"><dt className="text-stone-500">{l.totalQuantity}</dt><dd className="font-semibold text-stone-900">{number(Number(selectedPurchaseReceipt.total_quantity_kg?.$numberDecimal ?? selectedPurchaseReceipt.total_quantity_kg ?? 0))} kg</dd></div>
              <div className="flex justify-between"><dt className="text-stone-500">{l.totalAmount}</dt><dd className="font-heading text-xl font-bold text-stone-900">{money(Number(selectedPurchaseReceipt.total_amount_dt?.$numberDecimal ?? selectedPurchaseReceipt.total_amount_dt ?? 0))}</dd></div>
              <div className="flex justify-between"><dt className="text-stone-500">{lang === "ar" ? "الحالة" : "Statut"}</dt><dd className="font-semibold text-stone-900">{lang === "ar" ? "تم تسجيل الاستلام" : "Réception enregistrée"}</dd></div>
            </dl>
            {selectedPurchaseReceipt.notes && <div className="mt-4 border-t border-stone-200 pt-3 text-sm"><span className="text-stone-500">{l.notes}: </span><span className="text-stone-900">{selectedPurchaseReceipt.notes}</span></div>}
            <div className="no-print mt-8 flex flex-wrap gap-3 border-t border-stone-200 pt-4">
              <button type="button" onClick={(event) => { event.preventDefault(); event.stopPropagation(); window.print(); }} className="inline-flex h-10 items-center gap-2 rounded-xl border border-input bg-background px-4 py-2 text-sm font-medium shadow-sm hover:bg-accent hover:text-accent-foreground"><Printer className="size-4" />{lang === "ar" ? "طباعة الوصل" : "Imprimer le reçu"}</button>
            </div>
          </CardContent>
        </Card>}
      </div>}

      {tab === "production" && <div className="space-y-4">
        {isAdmin && <Card>
          <CardHeader><CardTitle>{l.newProduction}</CardTitle><CardDescription>{l.qualityRule}</CardDescription></CardHeader>
          <CardContent>
            <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); completeProduction.mutate(); }}>
              <label className="grid max-w-sm gap-1 text-sm font-medium">{l.productionDate}
                <input required type="date" value={productionDate} onChange={(e) => setProductionDate(e.target.value)} className="h-10 rounded-lg border bg-background px-3 font-normal" />
              </label>
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">{l.inputLots}</h3><p className="text-xs text-muted-foreground">{lang === "ar" ? "عملية الإنتاج مرتبطة بدفعة واحدة فقط." : "Une production est liée à un seul lot."}</p></div>
                {productionInputs.map((line, index) => {
                  const key = (lotId: string, locationId: string, owner: AnyRecord | undefined) => [lotId, locationId, ownerIdentity(owner)].join("::");
                  const selectedBalance = eligibleProductionBalances.find((b) => key(b.lot_id, b.location_id, b.owner) === line.balance_key);
                  const selectedLot = (lots.data ?? []).find((lot) => lot.id === selectedBalance?.lot_id);
                  return <div key={index} className="grid items-end gap-3 rounded-xl border p-3 md:grid-cols-[2fr_1fr_auto]">
                    <label className="grid gap-1 text-sm font-medium">{l.chooseOliveBalance}
                      <select required value={line.balance_key} onChange={(e) => setProductionInputs((rows) => rows.map((row, i) => i === index ? { ...row, balance_key: e.target.value, quantity_kg: "" } : row))} className="h-10 rounded-lg border bg-background px-3 font-normal">
                        <option value="">—</option>
                        {eligibleProductionBalances.map((balance) => {
                          const lot = (lots.data ?? []).find((item) => item.id === balance.lot_id);
                          const loc = (locations.data ?? []).find((item) => item.id === balance.location_id);
                          return <option key={key(balance.lot_id, balance.location_id, balance.owner)} value={key(balance.lot_id, balance.location_id, balance.owner)}>{lot?.batch_code ?? "—"} · {loc?.code ?? balance.location_id} · {displayOwnerLabel(balance.owner)} · {number(balance.quantity_kg)} kg</option>;
                        })}
                      </select>
                    </label>
                    <label className="grid gap-1 text-sm font-medium">{l.inputQuantity}
                      <input required type="number" min="0.001" step="0.001" max={selectedBalance?.quantity_kg ?? undefined} value={line.quantity_kg} disabled={!selectedBalance} onChange={(e) => setProductionInputs((rows) => rows.map((row, i) => i === index ? { ...row, quantity_kg: e.target.value } : row))} className="h-10 rounded-lg border bg-background px-3 font-normal" />
                      {selectedBalance && <span className="text-xs text-muted-foreground">{l.quantity}: {number(selectedBalance.quantity_kg)} kg</span>}
                    </label>
                    
                    {selectedBalance && <div className="grid gap-2 rounded-lg bg-muted/40 p-3 text-sm md:col-span-3 md:grid-cols-2 lg:grid-cols-4">
                      <div><span className="text-muted-foreground">{lang === "ar" ? "الدفعة" : "Lot"} : </span><strong>{lotCode(selectedLot, selectedBalance.lot_id)}</strong></div>
                      <div><span className="text-muted-foreground">{l.location} : </span><strong>{value((locations.data ?? []).find((item) => item.id === selectedBalance.location_id)?.name ?? (locations.data ?? []).find((item) => item.id === selectedBalance.location_id)?.code, selectedBalance.location_id)}</strong></div>
                      <div><span className="text-muted-foreground">{l.owner} : </span><strong>{displayOwnerLabel(selectedBalance.owner ?? selectedLot?.owner)}</strong></div>
                      <div><span className="text-muted-foreground">{l.oliveType} : </span><strong>{(() => { const variety = (varieties.data ?? []).find((item) => item.id === selectedLot?.variety_id); return value(lang === "ar" ? (variety?.name_ar || variety?.name_fr || selectedLot?.variety_name_ar || selectedLot?.variety_name || selectedLot?.variety_name_fr) : (variety?.name_fr || variety?.name_ar || selectedLot?.variety_name_fr || selectedLot?.variety_name || selectedLot?.variety_name_ar)); })()}</strong></div>
                    </div>}
                  </div>;
                })}
                {eligibleProductionBalances.length === 0 && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{lang === "ar" ? "لا توجد دفعات زيتون معتمدة مخبريًا للإنتاج الكامل." : "Aucun lot d’olives n’a encore reçu l’approbation qualité préalable."}</p>}
              </div>
              <div className="grid gap-3 md:grid-cols-3">
                <label className="grid gap-1 text-sm font-medium">{l.totalInput}
                  <input readOnly value={number(productionInputTotal)} className="h-10 rounded-lg border bg-muted px-3 font-normal" />
                </label>
                <label className="grid gap-1 text-sm font-medium">{l.outputQuantity}
                  <input required type="number" min="0.001" step="0.001" max={productionInputTotal || undefined} value={productionOutputKg} onChange={(e) => setProductionOutputKg(e.target.value)} className="h-10 rounded-lg border bg-background px-3 font-normal" />
                </label>
                <label className="grid gap-1 text-sm font-medium">{l.extractionRate} (%)
                  <input readOnly value={productionInputTotal > 0 && Number(productionOutputKg) > 0 ? productionRate.toLocaleString(lang === "ar" ? "ar-TN" : "fr-FR", { maximumFractionDigits: 2 }) : "—"} className="h-10 rounded-lg border bg-muted px-3 font-normal" />
                </label>
              </div>
              <label className="grid max-w-xl gap-1 text-sm font-medium">{l.outputTank}
                <select required value={productionTankId} onChange={(e) => setProductionTankId(e.target.value)} className="h-10 rounded-lg border bg-background px-3 font-normal"><option value="">—</option>{(tanks.data ?? []).filter((tank) => tank.active && (tank.role ?? "NORMAL") === "NORMAL").map((tank) => {
                  const currentOil = (balances.data ?? [])
                    .filter((balance) => balance.product_kind === "OIL" && balance.location_id === tank.id)
                    .reduce((sum, balance) => sum + Number(balance.quantity_kg ?? 0), 0);
                  const maxCapacity = Number(tank.capacity_kg ?? 0);
                  return <option key={tank.id} value={tank.id}>
                    {tank.code} · {tank.name} — {lang === "ar" ? "الموجود" : "Stock"}: {number(currentOil)} L / {lang === "ar" ? "السعة القصوى" : "Capacité max."}: {maxCapacity > 0 ? `${number(maxCapacity)} L` : l.flexible}
                  </option>;
                })}</select>
              </label>
              <label className="grid gap-1 text-sm font-medium">{l.notes}
                <input maxLength={1000} value={productionNotes} onChange={(e) => setProductionNotes(e.target.value)} className="h-10 rounded-lg border bg-background px-3 font-normal" />
              </label>
              <Button type="submit" disabled={completeProduction.isPending || !productionTankId || !productionInputs.every((line) => line.balance_key && Number(line.quantity_kg) > 0) || !(Number(productionOutputKg) > 0) || Number(productionOutputKg) > productionInputTotal || productionInputs.some((line) => { const b = availableOliveBalances.find((x) => [x.lot_id, x.location_id, ownerIdentity(x.owner)].join("::") === line.balance_key); return !b || Number(line.quantity_kg) > Number(b.quantity_kg); })}>
                <Factory className="size-4" /> {l.completeProduction}
              </Button>
            </form>
          </CardContent>
        </Card>}
        <Card id="ready-lots-adjustment">
          <CardHeader>
            <CardTitle>{lang === "ar" ? "دفعات جاهزة للإنتاج" : "Lots prêts pour production"}</CardTitle>
            <CardDescription>{lang === "ar" ? "تظهر هنا دفعات الزيتون التي اجتازت التحليل المسبق وما زالت لها كمية متاحة." : "Seuls les lots d’olives approuvés par le contrôle préalable et disposant d’un stock sont affichés."}</CardDescription>
          </CardHeader>
          <CardContent>
            {adjustingReadyBalance && <form className="mb-4 grid gap-3 rounded-xl border bg-muted/20 p-4 md:grid-cols-3" onSubmit={(event) => { event.preventDefault(); if (readyBalanceReason.trim().length >= 5 && Number(readyBalanceTarget) >= 0) adjustReadyLotBalance.mutate({ balance: adjustingReadyBalance.balance, lot: adjustingReadyBalance.lot, target: readyBalanceTarget, reason: readyBalanceReason.trim() }); }}>
              <div className="md:col-span-3"><p className="font-semibold">{lang === "ar" ? "تعديل رصيد الدفعة" : "Modifier le stock du lot"} · <span className="font-mono">{lotCode(adjustingReadyBalance.lot, adjustingReadyBalance.balance.lot_id)}</span></p><p className="text-xs text-muted-foreground">{lang === "ar" ? "يُسجَّل الفرق كحركة مخزون مدققة. الكمية صفر تزيل الرصيد من قائمة الجاهز." : "L’écart est enregistré comme mouvement audité. Une quantité nulle retire le solde de la liste des lots prêts."}</p></div>
              <label className="grid gap-1 text-sm font-medium">{lang === "ar" ? "الكمية الجديدة (kg)" : "Nouvelle quantité (kg)"}<input required type="number" min="0" step="0.001" value={readyBalanceTarget} onChange={(e) => setReadyBalanceTarget(e.target.value)} className="h-10 rounded-lg border bg-background px-3 font-normal" /></label>
              <label className="grid gap-1 text-sm font-medium md:col-span-2">{l.notes}<input required minLength={5} maxLength={500} value={readyBalanceReason} onChange={(e) => setReadyBalanceReason(e.target.value)} className="h-10 rounded-lg border bg-background px-3 font-normal" /></label>
              <div className="md:col-span-3 flex gap-2"><Button type="submit" disabled={adjustReadyLotBalance.isPending || !(Number(readyBalanceTarget) >= 0) || readyBalanceReason.trim().length < 5}>{lang === "ar" ? "حفظ التعديل" : "Enregistrer"}</Button><Button type="button" variant="outline" onClick={() => { setAdjustingReadyBalance(null); setReadyBalanceTarget(""); setReadyBalanceReason(""); }}>{l.cancelEdit}</Button></div>
            </form>}
            <Table>
              <TableHeader><TableRow>
                <TableHead>{lang === "ar" ? "كود الدفعة" : "Code du lot"}</TableHead>
                <TableHead>{l.currentStock}</TableHead>
                <TableHead>{l.location}</TableHead>
                <TableHead>{l.owner}</TableHead>
                <TableHead>{l.qualityStatus}</TableHead>
                {canEditRecords && <TableHead>{lang === "ar" ? "إجراء" : "Action"}</TableHead>}
              </TableRow></TableHeader>
              <TableBody>
                {eligibleProductionBalances.map((balance) => {
                  const lot = (lots.data ?? []).find((item) => item.id === balance.lot_id);
                  if (!lot) return null;
                  const location = (locations.data ?? []).find((item) => item.id === balance.location_id);
                  const balanceKey = [balance.lot_id, balance.location_id, ownerIdentity(balance.owner)].join("::");
                  return <TableRow key={balanceKey}>
                    <TableCell className="font-mono font-bold text-stone-900">{canEditRecords ? <button type="button" className="text-primary underline underline-offset-2" title={lang === "ar" ? "انقر لتعديل رصيد الدفعة" : "Cliquer pour corriger le solde du lot"} onClick={() => { setAdjustingReadyBalance({ balance, lot }); setReadyBalanceTarget(String(balance.quantity_kg)); setReadyBalanceReason(""); document.getElementById("ready-lots-adjustment")?.scrollIntoView({ behavior: "smooth", block: "center" }); }}>{lotCode(lot, balance.lot_id)}</button> : lotCode(lot, balance.lot_id)}</TableCell>
                    <TableCell>{number(balance.quantity_kg)} kg</TableCell>
                    <TableCell>{value(location?.name ?? location?.code, balance.location_id)}</TableCell>
                    <TableCell>{displayOwnerLabel(balance.owner ?? lot?.owner)}</TableCell>
                    <TableCell>{lang === "ar" ? "مقبولة" : "Approuvée"}</TableCell>
                    {canEditRecords && <TableCell><div className="flex flex-wrap gap-2">{isAdmin && <Button size="sm" variant="outline" onClick={() => setProductionInputs([{ balance_key: balanceKey, quantity_kg: "" }])}>{lang === "ar" ? "اختيار للإنتاج" : "Sélectionner"}</Button>}{canEditRecords && <Button size="sm" variant="outline" onClick={() => { setAdjustingReadyBalance({ balance, lot }); setReadyBalanceTarget(String(balance.quantity_kg)); setReadyBalanceReason(""); document.getElementById("ready-lots-adjustment")?.scrollIntoView({ behavior: "smooth", block: "center" }); }}>{lang === "ar" ? "تعديل" : "Modifier"}</Button>}{canEditRecords && canDeleteRecords && <Button size="sm" variant="destructive" disabled={adjustReadyLotBalance.isPending} onClick={() => { if (!window.confirm(lang === "ar" ? "سيُصفّر هذا الإجراء رصيد الدفعة المتاح في هذا الموقع ويسجّل حركة مخزون عكسية. هل تؤكد؟" : "Cette action mettra à zéro le solde disponible à cet emplacement et enregistrera un mouvement compensatoire. Confirmer ?")) return; const reason = window.prompt(lang === "ar" ? "سبب إزالة الرصيد (5 أحرف على الأقل):" : "Motif de retrait (5 caractères minimum) :"); if (reason && reason.trim().length >= 5) adjustReadyLotBalance.mutate({ balance, lot, target: "0", reason: reason.trim() }); }}>{lang === "ar" ? "إزالة" : "Retirer"}</Button>}</div></TableCell>}
                  </TableRow>;
                })}
                {eligibleProductionBalances.length === 0 && <EmptyRow colSpan={canEditRecords ? 6 : 5} text={lang === "ar" ? "لا توجد دفعات جاهزة للإنتاج حاليًا." : "Aucun lot prêt pour la production pour le moment."} />}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
        <Card><CardHeader><CardTitle>{l.productionHistory}</CardTitle></CardHeader><CardContent>
          <Table><TableHeader><TableRow><TableHead>{l.document}</TableHead><TableHead>{l.productionDate}</TableHead><TableHead>{l.owner}</TableHead><TableHead>{l.totalInput}</TableHead><TableHead>{l.outputQuantity}</TableHead><TableHead>{l.extractionRate} (%)</TableHead><TableHead>{l.outputTank}</TableHead></TableRow></TableHeader>
            <TableBody>{(productionRuns.data ?? []).map((run) => <TableRow key={run.id} className={qrBatchCode && run.batch_code === qrBatchCode ? "bg-amber-100 ring-2 ring-inset ring-amber-500" : undefined}>
              <TableCell className="font-mono font-bold text-stone-900">{purchaseCodeDisplay(run.batch_code)}</TableCell>
              <TableCell>{date(run.production_date)}</TableCell>
              <TableCell>{ownerLabel(run.owner, l)}</TableCell>
              <TableCell>{number(run.total_olive_input_kg)}</TableCell>
              <TableCell>{number(run.actual_oil_output_kg)}</TableCell>
              <TableCell>{number(run.extraction_rate_percent)}</TableCell>
              <TableCell>{value((tanks.data ?? []).find((tank) => tank.id === run.output_tank_id)?.code, run.output_tank_id)}</TableCell>
            </TableRow>)}{(!productionRuns.isLoading && !(productionRuns.data?.length)) && <EmptyRow colSpan={7} text={l.noRows} />}</TableBody>
          </Table>
        </CardContent></Card>
      </div>}

      {tab === "custody" && <div className="space-y-4">
        {(isAdmin || (editingCustodyReceipt && canEditRecords)) && <Card><CardHeader><CardTitle>{editingCustodyReceipt ? (lang === "ar" ? "تصحيح استلام الأمانة" : "Corriger la réception en garde") : l.custodyReceiptTitle}</CardTitle><CardDescription>{editingCustodyReceipt ? (lang === "ar" ? "سيُسجّل التصحيح بقيد عكسي مع الاحتفاظ بالمستند السابق." : "La correction crée une écriture inverse et conserve le document précédent.") : l.custodyReceiptNote}</CardDescription></CardHeader><CardContent>
          {(custodyClients.data?.length ?? 0) === 0 && <p className="mb-3 text-sm text-amber-700">{l.noCustodyClients}</p>}
          <form className="grid gap-3 md:grid-cols-3" onSubmit={(event) => { event.preventDefault(); if (editingCustodyReceipt) { const reason = window.prompt(lang === "ar" ? "سبب تصحيح المستند (5 أحرف على الأقل):" : "Motif de correction (5 caractères minimum) :"); if (reason && reason.trim().length >= 5) receiveCustomerCustody.mutate(reason.trim()); } else receiveCustomerCustody.mutate(undefined); }}>
            <label className="grid gap-1 text-sm font-medium">{l.custodyCustomer}<select required disabled={!!editingCustodyReceipt} value={custodyCustomerPhone} onChange={(e) => { const phone = e.target.value; setCustodyCustomerPhone(phone); setCustodySelectedLoads({}); setCustodyReceiptKey(crypto.randomUUID()); setSelectedCustodyHistoryPhone(phone); const client = (custodyClients.data ?? []).find((item) => item.phone === phone); setSelectedCustodyHistoryName(String(client?.client_name ?? "")); const owner = (custodyOwners.data ?? []).find((item) => item.client_phone === phone); if (owner) { setPickupCustomerId(owner.id); setPickupBalanceKey(""); setPickupQuantity(""); } else { setPickupCustomerId(""); setPickupBalanceKey(""); setPickupQuantity(""); if (phone) resolveCustodyStatementOwner.mutate(phone); } }} className="h-10 rounded-lg border bg-background px-3 font-normal"><option value="">—</option>{(custodyClients.data ?? []).map((client) => <option key={client.phone} value={client.phone}>{client.client_name} · {client.phone}</option>)}</select></label>
            <label className="grid gap-1 text-sm font-medium">{l.custodyDate}<input required type="date" value={custodyReceiptDate} onChange={(e) => { setCustodyReceiptDate(e.target.value); setCustodyReceiptKey(crypto.randomUUID()); }} className="h-10 rounded-lg border bg-background px-3 font-normal" /></label>
            {editingCustodyReceipt ? <>
              <label className="grid gap-1 text-sm font-medium">{l.custodyVariety}<select required value={custodyVarietyId} onChange={(e) => { setCustodyVarietyId(e.target.value); setCustodyReceiptKey(crypto.randomUUID()); }} className="h-10 rounded-lg border bg-background px-3 font-normal"><option value="">—</option>{(varieties.data ?? []).filter((variety) => variety.active).map((variety) => <option key={variety.id} value={variety.id}>{lang === "ar" ? (variety.name_ar || variety.name_fr) : variety.name_fr}</option>)}</select></label>
              <label className="grid gap-1 text-sm font-medium">{l.custodyQuantity}<input required type="number" min="0.001" step="0.001" value={custodyReceiptQuantity} onChange={(e) => { setCustodyReceiptQuantity(e.target.value); setCustodyReceiptKey(crypto.randomUUID()); }} className="h-10 rounded-lg border bg-background px-3 font-normal" /></label>
            </> : <div className="md:col-span-3 rounded-xl border p-3 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2"><div className="font-semibold">{lang === "ar" ? "حمولات الحريف المتاحة للحفظ" : "Charges du client disponibles pour la garde"}</div><div className="text-sm font-semibold text-primary">{lang === "ar" ? "مجموع الكمية المختارة" : "Total sélectionné"} : {number(custodySelectedTotal)} kg</div></div>
              {!custodyCustomerPhone ? <p className="text-sm text-muted-foreground">{lang === "ar" ? "اختر الحريف أولاً لعرض حمولاته." : "Choisissez d’abord un client pour afficher ses charges."}</p>
                : custodyClientHistory.isLoading ? <p className="text-sm text-muted-foreground">{lang === "ar" ? "جار تحميل حمولات الحريف…" : "Chargement des charges du client…"}</p>
                : custodyClientHistory.isError ? <p className="text-sm text-amber-700">{lang === "ar" ? "تعذر تحميل حمولات هذا الحريف." : "Impossible de charger les charges de ce client."}</p>
                : <div className="overflow-x-auto"><Table><TableHeader><TableRow>
                  <TableHead>{lang === "ar" ? "اختيار حمولة واحدة" : "Choisir une seule charge"}</TableHead><TableHead>Code</TableHead><TableHead>{l.custodyDate}</TableHead><TableHead>{l.custodyVariety}</TableHead><TableHead>{lang === "ar" ? "الكمية الأصلية" : "Quantité initiale"}</TableHead><TableHead>{lang === "ar" ? "المستلم سابقاً" : "Déjà reçu"}</TableHead><TableHead>{lang === "ar" ? "المتبقي" : "Restant"}</TableHead><TableHead>{lang === "ar" ? "كمية الاستلام" : "À recevoir"}</TableHead>
                </TableRow></TableHeader><TableBody>
                  {custodySourceLoads.map((load: AnyRecord) => <TableRow key={load.id}>
                    <TableCell><input type="radio" name="custody-source-load" checked={custodySelectedLoads[load.id] !== undefined} onChange={() => { setCustodySelectedLoads({ [load.id]: String(load.remaining_kg) }); setCustodyReceiptKey(crypto.randomUUID()); }} aria-label={lang === "ar" ? "اختيار هذه الحمولة" : "Choisir cette charge"} /></TableCell>
                    <TableCell className="font-mono font-bold text-stone-900">{purchaseCodeDisplay(load.code)}</TableCell><TableCell>{date(load.created_at ?? load.day)}</TableCell><TableCell>{value(load.variety, "—")}</TableCell><TableCell>{number(load.olive_kg)} kg</TableCell><TableCell>{number(load.previously_received_kg)} kg</TableCell><TableCell className="font-semibold text-emerald-700">{number(load.remaining_kg)} kg</TableCell>
                    <TableCell><input type="number" min="0.001" step="0.001" max={load.remaining_kg} disabled={custodySelectedLoads[load.id] === undefined} value={custodySelectedLoads[load.id] ?? ""} onChange={(e) => { setCustodySelectedLoads((current) => ({ ...current, [load.id]: e.target.value })); setCustodyReceiptKey(crypto.randomUUID()); }} className="h-9 w-28 rounded-lg border bg-background px-2 text-sm" /></TableCell>
                  </TableRow>)}
                  {!custodySourceLoads.length && <EmptyRow colSpan={8} text={lang === "ar" ? "لا توجد حمولات زيتون متبقية قابلة للاستلام لهذا الحريف." : "Aucune charge d’olives restante n’est disponible pour ce client."} />}
                </TableBody></Table></div>}
            </div>}
            <label className="grid gap-1 text-sm font-medium">{l.custodyLocation}<select required value={custodyReceivingLocationId} onChange={(e) => { setCustodyReceivingLocationId(e.target.value); setCustodyReceiptKey(crypto.randomUUID()); }} className="h-10 rounded-lg border bg-background px-3 font-normal"><option value="">—</option>{(locations.data ?? []).filter((location) => location.active && ["OLIVE_STORAGE", "STAGING"].includes(location.kind)).map((location) => <option key={location.id} value={location.id}>{location.code} · {location.name}</option>)}</select></label>
            <label className="grid gap-1 text-sm font-medium">{l.custodyAck}<input required minLength={3} maxLength={120} value={custodyReceiptAck} onChange={(e) => { setCustodyReceiptAck(e.target.value); setCustodyReceiptKey(crypto.randomUUID()); }} className="h-10 rounded-lg border bg-background px-3 font-normal" /></label>
            <label className="grid gap-1 text-sm font-medium md:col-span-2">{l.custodySource}<input maxLength={120} value={custodySourceReference} onChange={(e) => { setCustodySourceReference(e.target.value); setCustodyReceiptKey(crypto.randomUUID()); }} className="h-10 rounded-lg border bg-background px-3 font-normal" /></label>
            <div className="flex items-end gap-2"><Button type="submit" disabled={receiveCustomerCustody.isPending || !custodyCustomerPhone || !custodyReceivingLocationId || custodyReceiptAck.trim().length < 3 || (editingCustodyReceipt ? (!custodyVarietyId || !(Number(custodyReceiptQuantity) > 0)) : (!Object.keys(custodySelectedLoads).length || Object.entries(custodySelectedLoads).some(([id, qty]) => { const load = custodySourceLoads.find((item: AnyRecord) => item.id === id); return !load || !(Number(qty) > 0) || Number(qty) > load.remaining_kg; })) )}>{editingCustodyReceipt ? (lang === "ar" ? "حفظ التصحيح" : "Enregistrer la correction") : l.receiveCustody}</Button>{editingCustodyReceipt && <Button type="button" variant="outline" onClick={() => { setEditingCustodyReceipt(null); setCustodyReceiptQuantity(""); setCustodyReceiptAck(""); setCustodySourceReference(""); }}>{l.cancelEdit}</Button>}</div>
          </form>
        </CardContent></Card>}

        {(isAdmin || (editingCustodyRelease && canEditRecords)) && <Card><CardHeader><CardTitle>{editingCustodyRelease ? (lang === "ar" ? "تصحيح تسليم الأمانة" : "Corriger la restitution en garde") : l.custodyReleaseTitle}</CardTitle><CardDescription>{editingCustodyRelease ? (lang === "ar" ? "سيُسجّل التصحيح بقيد عكسي مع الاحتفاظ بالمستند السابق." : "La correction crée une écriture inverse et conserve le document précédent.") : l.custodyReleaseNote}</CardDescription></CardHeader><CardContent>
          <form className="grid gap-3 md:grid-cols-3" onSubmit={(event) => { event.preventDefault(); if (editingCustodyRelease) { const reason = window.prompt(lang === "ar" ? "سبب تصحيح المستند (5 أحرف على الأقل):" : "Motif de correction (5 caractères minimum) :"); if (reason && reason.trim().length >= 5) releaseCustomerCustody.mutate(reason.trim()); } else if (window.confirm(lang === "ar" ? "هل تؤكد تسليم هذه الكمية إلى مالكها؟ سيتم خصمها من المخزون ولن تُسجّل كعملية بيع." : "Confirmer la restitution au propriétaire ? La quantité sera débitée du stock et ne sera pas enregistrée comme une vente.")) releaseCustomerCustody.mutate(undefined); }}>
            <label className="grid gap-1 text-sm font-medium">{l.custodyCustomer}<select required disabled={!!editingCustodyRelease} value={pickupCustomerId} onChange={(e) => { setPickupCustomerId(e.target.value); setPickupBalanceKey(""); setPickupQuantity(""); setPickupKey(crypto.randomUUID()); }} className="h-10 rounded-lg border bg-background px-3 font-normal"><option value="">—</option>{(custodyOwners.data ?? []).map((owner) => <option key={owner.id} value={owner.id}>{owner.client_name} · {owner.client_phone}</option>)}</select></label>
            <label className="grid gap-1 text-sm font-medium">{l.custodyDate}<input required type="date" value={pickupDate} onChange={(e) => { setPickupDate(e.target.value); setPickupKey(crypto.randomUUID()); }} className="h-10 rounded-lg border bg-background px-3 font-normal" /></label>
            <label className="grid gap-1 text-sm font-medium">{l.custodyOilLot}<select required disabled={!!editingCustodyRelease} value={pickupBalanceKey} onChange={(e) => { setPickupBalanceKey(e.target.value); setPickupQuantity(""); setPickupKey(crypto.randomUUID()); }} className="h-10 rounded-lg border bg-background px-3 font-normal"><option value="">—</option>{editingCustodyRelease && <option value={editingCustodyRelease.oil_lot_id + "::" + editingCustodyRelease.source_tank_id}>{editingCustodyRelease.batch_code ?? editingCustodyRelease.oil_lot_id} · {value((tanks.data ?? []).find((tank) => tank.id === editingCustodyRelease.source_tank_id)?.code, editingCustodyRelease.source_tank_id)}</option>}{availableCustomerOilBalances.map((balance) => { const lot = (lots.data ?? []).find((item) => item.id === balance.lot_id); const tank = (tanks.data ?? []).find((item) => item.id === balance.location_id); return <option key={balance.lot_id + "::" + balance.location_id} value={balance.lot_id + "::" + balance.location_id}>{lot?.batch_code ?? "—"} · {tank?.code ?? balance.location_id} · {number(balance.quantity_kg)} kg</option>; })}</select></label>
            <label className="grid gap-1 text-sm font-medium">{l.custodyQuantity}<input required type="number" min="0.001" step="0.001" max={editingCustodyRelease ? Number(editingCustodyRelease.quantity_kg) + Number(selectedPickupBalance?.quantity_kg ?? 0) : selectedPickupBalance?.quantity_kg ?? undefined} value={pickupQuantity} disabled={!selectedPickupBalance && !editingCustodyRelease} onChange={(e) => { setPickupQuantity(e.target.value); setPickupKey(crypto.randomUUID()); }} className="h-10 rounded-lg border bg-background px-3 font-normal" /></label>
            <label className="grid gap-1 text-sm font-medium">{l.custodyAck}<input required minLength={3} maxLength={120} value={pickupAck} onChange={(e) => { setPickupAck(e.target.value); setPickupKey(crypto.randomUUID()); }} className="h-10 rounded-lg border bg-background px-3 font-normal" /></label>
            <label className="grid gap-1 text-sm font-medium">{l.custodyReason}<input required minLength={5} maxLength={500} value={pickupReason} onChange={(e) => { setPickupReason(e.target.value); setPickupKey(crypto.randomUUID()); }} className="h-10 rounded-lg border bg-background px-3 font-normal" /></label>
            <div className="md:col-span-3 flex flex-wrap items-center gap-3"><Button type="submit" disabled={releaseCustomerCustody.isPending || !pickupCustomerId || !pickupBalanceKey || !(Number(pickupQuantity) > 0) || Number(pickupQuantity) > Number(editingCustodyRelease ? Number(editingCustodyRelease.quantity_kg) + Number(selectedPickupBalance?.quantity_kg ?? 0) : selectedPickupBalance?.quantity_kg ?? 0) || pickupAck.trim().length < 3 || pickupReason.trim().length < 5}>{editingCustodyRelease ? (lang === "ar" ? "حفظ التصحيح" : "Enregistrer la correction") : l.releaseCustody}</Button>{editingCustodyRelease && <Button type="button" variant="outline" onClick={() => { setEditingCustodyRelease(null); setPickupQuantity(""); setPickupAck(""); setPickupReason(""); setPickupBalanceKey(""); }}>{l.cancelEdit}</Button>}{!editingCustodyRelease && pickupCustomerId && availableCustomerOilBalances.length === 0 && <span className="text-xs text-amber-700">{l.noCustomerOil}</span>}</div>
          </form>
        </CardContent></Card>}

        <Card id="custody-customer-statement"><CardHeader><CardTitle>{l.custodyStatementTitle}</CardTitle><CardDescription>{l.selectCustodyOwner}</CardDescription><label className="mt-2 grid max-w-xl gap-1 text-sm font-medium">{l.custodyCustomer}<select value={pickupCustomerId} onChange={(e) => { setPickupCustomerId(e.target.value); setPickupBalanceKey(""); setPickupQuantity(""); setPickupKey(crypto.randomUUID()); }} className="h-10 rounded-lg border bg-background px-3 font-normal"><option value="">—</option>{(custodyOwners.data ?? []).map((owner) => <option key={owner.id} value={owner.id}>{owner.client_name} · {owner.client_phone}</option>)}</select></label></CardHeader><CardContent>
          {pickupCustomerId && custodyStatement.data ? <><div className="mb-4 grid gap-3 sm:grid-cols-2"><div className="rounded-lg border p-3"><p className="text-xs text-muted-foreground">{l.olive}</p><p className="text-2xl font-semibold">{number(custodyStatement.data.current_balances_kg?.OLIVE)} kg</p></div><div className="rounded-lg border p-3"><p className="text-xs text-muted-foreground">{l.oil}</p><p className="text-2xl font-semibold">{number(custodyStatement.data.current_balances_kg?.OIL)} L</p></div></div>
            <div className="mb-4 rounded-xl border border-teal-200 bg-teal-50/40 p-3 space-y-3">
              <div className="font-semibold">Historique — carnet client</div>
              {custodyClientHistory.isLoading ? <p className="text-sm text-muted-foreground">{lang === "ar" ? "جار تحميل سجل الحريف…" : "Chargement de l’historique client…"}</p>
                : custodyClientHistory.data ? <>
                  <div className="grid gap-2 sm:grid-cols-3">
                    <div className="rounded-lg bg-background p-3"><div className="text-xs text-muted-foreground">{lang === "ar" ? "عدد العمليات" : "Nombre d’opérations"}</div><div className="text-xl font-semibold">{number(custodyClientHistory.data.loads_count)}</div></div>
                    <div className="rounded-lg bg-background p-3"><div className="text-xs text-muted-foreground">{lang === "ar" ? "الزيتون المسجل" : "Olives enregistrées"}</div><div className="text-xl font-semibold">{number(custodyClientHistory.data.olive_kg)} kg</div></div>
                    <div className="rounded-lg bg-background p-3"><div className="text-xs text-muted-foreground">{lang === "ar" ? "الزيت المسجل" : "Huile enregistrée"}</div><div className="text-xl font-semibold">{number(custodyClientHistory.data.oil_kg)} L</div></div>
                  </div>
                  <div className="overflow-x-auto"><Table><TableHeader><TableRow>
                    <TableHead>Code</TableHead><TableHead>{lang === "ar" ? "التاريخ" : "Date"}</TableHead><TableHead>{lang === "ar" ? "الصنف" : "Variété"}</TableHead><TableHead>{lang === "ar" ? "الزيتون (kg)" : "Olives (kg)"}</TableHead><TableHead>{lang === "ar" ? "الزيت (L)" : "Huile (L)"}</TableHead><TableHead>{lang === "ar" ? "المردودية" : "Rendement"}</TableHead><TableHead>{lang === "ar" ? "الحالة" : "Statut"}</TableHead>
                  </TableRow></TableHeader><TableBody>
                    {(custodyClientHistory.data.loads ?? []).map((load: AnyRecord) => <TableRow key={load.id}>
                      <TableCell className="font-mono font-bold text-stone-900">{purchaseCodeDisplay(load.code)}</TableCell><TableCell>{date(load.created_at)}</TableCell><TableCell>{value(load.variety, "—")}</TableCell><TableCell className="font-semibold text-lime-800">{number(load.olive_kg)}</TableCell><TableCell className="font-semibold text-amber-700">{number(load.oil_kg)}</TableCell><TableCell>{load.yield_pct == null ? "—" : number(load.yield_pct) + "%"}</TableCell><TableCell>{value(load.status, "—")}</TableCell>
                    </TableRow>)}
                    {!(custodyClientHistory.data.loads ?? []).length && <EmptyRow colSpan={7} text={l.noRows} />}
                  </TableBody></Table></div>
                </> : <p className="text-sm text-amber-700">{lang === "ar" ? "تعذر تحميل Historique من دفتر الحريف." : "Impossible de charger l’historique du carnet client."}</p>}
            </div>
            <Table><TableHeader><TableRow><TableHead>{l.custodyRecordedAt}</TableHead><TableHead>{l.document}</TableHead><TableHead>{l.custodyProduct}</TableHead><TableHead>{l.custodyMovement}</TableHead><TableHead>{l.custodyQuantity}</TableHead><TableHead>{l.custodyDelta}</TableHead><TableHead>{l.custodyBalance}</TableHead></TableRow></TableHeader><TableBody>{(custodyStatement.data.movements ?? []).map((movement: AnyRecord) => <TableRow key={movement.id}><TableCell>{date(movement.created_at)}</TableCell><TableCell className="font-mono font-bold text-stone-900">{lotCode((lots.data ?? []).find((lot) => lot.id === movement.lot_id), movement.document_number)}</TableCell><TableCell>{movement.product_kind === "OLIVE" ? l.olive : l.oil}</TableCell><TableCell>{value(movement.movement_kind)}</TableCell><TableCell>{number(movement.quantity_kg)} {movement.product_kind === "OIL" ? "L" : "kg"}</TableCell><TableCell className={Number(movement.delta_kg) < 0 ? "text-red-700" : Number(movement.delta_kg) > 0 ? "text-emerald-700" : ""}>{Number(movement.delta_kg) > 0 ? "+" : ""}{number(movement.delta_kg)} {movement.product_kind === "OIL" ? "L" : "kg"}</TableCell><TableCell>{number(movement.balance_after_kg)} {movement.product_kind === "OIL" ? "L" : "kg"}</TableCell></TableRow>)}{(!custodyStatement.isLoading && !(custodyStatement.data.movements?.length)) && <EmptyRow colSpan={7} text={l.noRows} />}</TableBody></Table></> : <p className="text-sm text-muted-foreground">{pickupCustomerId ? (lang === "ar" ? "جار تحميل كشف الأمانة…" : "Chargement de l’état de garde…") : l.selectCustodyOwner}</p>}
        </CardContent></Card>
        <Card><CardHeader><CardTitle>{l.custodyReceipts}</CardTitle></CardHeader><CardContent>
          <Table><TableHeader><TableRow><TableHead>{l.document}</TableHead><TableHead>{l.custodyDate}</TableHead><TableHead>{l.custodyCustomer}</TableHead><TableHead>{l.custodyVariety}</TableHead><TableHead>{l.custodyQuantity}</TableHead><TableHead>{l.custodyLocation}</TableHead><TableHead>{l.custodyAck}</TableHead><TableHead>{l.status}</TableHead><TableHead>{l.actions}</TableHead></TableRow></TableHeader><TableBody>
            {(custodyReceipts.data ?? []).map((item) => {
              const canCorrect = item.status === "RECEIVED";
              const ownerForReceipt = (custodyOwners.data ?? []).find((candidate) => candidate.id === item.customer_id || (!!item.customer_phone && candidate.client_phone === item.customer_phone));
              const historyPhone = String(item.customer_phone ?? ownerForReceipt?.client_phone ?? item.client_phone ?? "");
              const historySelected = !!historyPhone && selectedCustodyHistoryPhone === historyPhone;
              return <TableRow key={item.id}>
                  <TableCell className="font-mono font-bold text-stone-900">{canCorrect && canEditRecords ? <button type="button" className="text-primary underline underline-offset-2" title={lang === "ar" ? "انقر لتعديل المستند" : "Cliquer pour corriger le document"} onClick={() => beginCustodyReceiptEdit(item)}>{purchaseCodeDisplay(item.document_number ?? item.batch_code)}</button> : value(item.document_number, item.batch_code)}<div className="text-muted-foreground">{purchaseCodeDisplay(item.batch_code)}</div>{item.source_load_code && <div className="text-[11px] text-primary">{lang === "ar" ? "حمولة" : "Charge"}: {item.source_load_code}</div>}</TableCell>
                  <TableCell>{date(item.receipt_date)}</TableCell>
                  <TableCell><button type="button" className="text-left font-medium text-primary underline underline-offset-2 hover:opacity-80" title={lang === "ar" ? "عرض Historique من carnet client" : "Afficher l’historique du carnet client"} aria-expanded={historySelected} onClick={() => {
                    if (!historyPhone) { toast.error(lang === "ar" ? "رقم هاتف الحريف غير موجود في سجل الاستلام." : "Le téléphone du client est absent de cette réception."); return; }
                    setSelectedCustodyHistoryPhone(historySelected ? "" : historyPhone);
                    setSelectedCustodyHistoryName(historySelected ? "" : String(item.customer_name ?? ownerForReceipt?.client_name ?? historyPhone));
                    const owner = ownerForReceipt;
                    if (owner) { setPickupCustomerId(owner.id); setPickupBalanceKey(""); setPickupQuantity(""); }
                    else if (item.customer_phone) resolveCustodyStatementOwner.mutate(item.customer_phone);
                  }}>{value(item.customer_name, historyPhone)}</button></TableCell>
                  <TableCell>{value((varieties.data ?? []).find((variety) => variety.id === item.variety_id)?.name_fr, item.variety_id)}</TableCell>
                  <TableCell>{number(item.quantity_kg)} kg</TableCell>
                  <TableCell>{value((locations.data ?? []).find((location) => location.id === item.receiving_location_id)?.code, item.receiving_location_id)}</TableCell>
                  <TableCell>{value(item.customer_acknowledgement_reference)}</TableCell>
                  <TableCell>{item.status === "CANCELLED" ? (lang === "ar" ? "ملغى" : "Annulé") : (lang === "ar" ? "مسجل" : "Enregistré")}</TableCell>
                  <TableCell><div className="flex gap-2">{canEditRecords && canCorrect && <Button size="sm" variant="outline" onClick={() => beginCustodyReceiptEdit(item)}>{lang === "ar" ? "تعديل" : "Modifier"}</Button>}{canDeleteRecords && canCorrect && <Button size="sm" variant="destructive" disabled={cancelCustodyReceipt.isPending} onClick={() => { const reason = window.prompt(lang === "ar" ? "سبب الإلغاء (5 أحرف على الأقل):" : "Motif de l’annulation (5 caractères minimum) :"); if (reason && reason.trim().length >= 5) cancelCustodyReceipt.mutate({ item, reason: reason.trim() }); }}>{lang === "ar" ? "إزالة" : "Annuler"}</Button>}</div></TableCell>
              </TableRow>;
            })}
          </TableBody></Table>
          {selectedCustodyHistoryPhone && <div className="mt-4 rounded-xl border-2 border-primary/30 bg-background p-4 space-y-3" aria-live="polite">
            <div className="flex items-center justify-between gap-3"><div className="font-semibold">{lang === "ar" ? "Historique — دفتر الحريف" : "Historique — carnet client"} · {selectedCustodyHistoryName}</div><Button type="button" size="sm" variant="outline" onClick={() => { setSelectedCustodyHistoryPhone(""); setSelectedCustodyHistoryName(""); }}>{lang === "ar" ? "إغلاق" : "Fermer"}</Button></div>
            {custodyClientHistory.isLoading ? <p className="text-sm text-muted-foreground">{lang === "ar" ? "جار تحميل سجل الحريف…" : "Chargement de l’historique client…"}</p>
              : custodyClientHistory.isError ? <p className="text-sm text-red-700">{lang === "ar" ? "تعذر تحميل السجل. تحقق من رقم هاتف الحريف." : "Impossible de charger l’historique. Vérifiez le numéro de téléphone du client."}</p>
              : custodyClientHistory.data ? <>
                <div className="grid gap-2 sm:grid-cols-3">
                  <div className="rounded-lg border p-3"><div className="text-xs text-muted-foreground">{lang === "ar" ? "عدد العمليات" : "Nombre d’opérations"}</div><div className="text-xl font-semibold">{number(custodyClientHistory.data.loads_count)}</div></div>
                  <div className="rounded-lg border p-3"><div className="text-xs text-muted-foreground">{lang === "ar" ? "الزيتون المسجل" : "Olives enregistrées"}</div><div className="text-xl font-semibold">{number(custodyClientHistory.data.olive_kg)} kg</div></div>
                  <div className="rounded-lg border p-3"><div className="text-xs text-muted-foreground">{lang === "ar" ? "الزيت المسجل" : "Huile enregistrée"}</div><div className="text-xl font-semibold">{number(custodyClientHistory.data.oil_kg)} L</div></div>
                </div>
                <div className="overflow-x-auto"><Table><TableHeader><TableRow><TableHead>Code</TableHead><TableHead>{lang === "ar" ? "التاريخ" : "Date"}</TableHead><TableHead>{lang === "ar" ? "الصنف" : "Variété"}</TableHead><TableHead>{lang === "ar" ? "الزيتون (kg)" : "Olives (kg)"}</TableHead><TableHead>{lang === "ar" ? "الزيت (L)" : "Huile (L)"}</TableHead><TableHead>{lang === "ar" ? "المردودية" : "Rendement"}</TableHead><TableHead>{lang === "ar" ? "الحالة" : "Statut"}</TableHead></TableRow></TableHeader><TableBody>
                  {(custodyClientHistory.data.loads ?? []).map((load: AnyRecord) => <TableRow key={load.id}><TableCell className="font-mono font-bold text-stone-900">{purchaseCodeDisplay(load.code)}</TableCell><TableCell>{date(load.created_at)}</TableCell><TableCell>{value(load.variety, "—")}</TableCell><TableCell>{number(load.olive_kg)}</TableCell><TableCell>{number(load.oil_kg)}</TableCell><TableCell>{load.yield_pct == null ? "—" : number(load.yield_pct) + "%"}</TableCell><TableCell>{value(load.status, "—")}</TableCell></TableRow>)}
                  {!(custodyClientHistory.data.loads ?? []).length && <EmptyRow colSpan={7} text={l.noRows} />}
                </TableBody></Table></div>
              </> : <p className="text-sm text-muted-foreground">{lang === "ar" ? "لا توجد بيانات في Historique لهذا الحريف." : "لا توجد بيانات في Historique لهذا الحريف."}</p>}
          </div>}
        </CardContent></Card><Card><CardHeader><CardTitle>{l.custodyReleases}</CardTitle></CardHeader><CardContent>
          <Table><TableHeader><TableRow><TableHead>{l.document}</TableHead><TableHead>{l.custodyDate}</TableHead><TableHead>{l.custodyCustomer}</TableHead><TableHead>{l.custodyOilLot}</TableHead><TableHead>{l.custodyQuantity}</TableHead><TableHead>{l.custodySourceTank}</TableHead><TableHead>{l.custodyAck}</TableHead><TableHead>{l.status}</TableHead><TableHead>{l.actions}</TableHead></TableRow></TableHeader><TableBody>
            {(custodyReleases.data ?? []).map((item) => {
              const canCorrect = item.status === "APPROVED";
              return <TableRow key={item.id}>
                <TableCell className="font-mono font-bold text-stone-900">{canCorrect && canEditRecords ? <button type="button" className="text-primary underline underline-offset-2" title={lang === "ar" ? "انقر لتعديل المستند" : "Cliquer pour corriger le document"} onClick={() => beginCustodyReleaseEdit(item)}>{purchaseCodeDisplay(item.document_number)}</button> : value(item.document_number)}</TableCell>
                <TableCell>{date(item.release_date)}</TableCell><TableCell>{value(item.customer_name, item.customer_phone)}</TableCell>
                <TableCell>{lotCode((lots.data ?? []).find((lot) => lot.id === item.oil_lot_id), item.oil_lot_id)}</TableCell>
                <TableCell>{number(item.quantity_kg)} L</TableCell><TableCell>{value((tanks.data ?? []).find((tank) => tank.id === item.source_tank_id)?.code, item.source_tank_id)}</TableCell>
                <TableCell>{value(item.customer_acknowledgement_reference)}</TableCell>
                <TableCell>{item.status === "CANCELLED" ? (lang === "ar" ? "ملغى" : "Annulé") : (lang === "ar" ? "مسجل" : "Enregistré")}</TableCell>
                <TableCell><div className="flex gap-2">{canEditRecords && canCorrect && <Button size="sm" variant="outline" onClick={() => beginCustodyReleaseEdit(item)}>{lang === "ar" ? "تعديل" : "Modifier"}</Button>}{canDeleteRecords && canCorrect && <Button size="sm" variant="destructive" disabled={cancelCustodyRelease.isPending} onClick={() => { const reason = window.prompt(lang === "ar" ? "سبب الإلغاء (5 أحرف على الأقل):" : "Motif de l’annulation (5 caractères minimum) :"); if (reason && reason.trim().length >= 5) cancelCustodyRelease.mutate({ item, reason: reason.trim() }); }}>{lang === "ar" ? "إزالة" : "Annuler"}</Button>}</div></TableCell>
              </TableRow>;
            })}
            {(!custodyReleases.isLoading && !(custodyReleases.data?.length)) && <EmptyRow colSpan={9} text={l.noRows} />}
          </TableBody></Table>
        </CardContent></Card>
      </div>}

      {tab === "sales" && <div className="flex flex-wrap gap-2 rounded-xl border border-stone-200 bg-white p-2 shadow-sm" role="tablist" aria-label={lang === "ar" ? "أقسام البيع" : "Sections des ventes"}>
        <Button type="button" size="sm" variant={salesView === "buyers" ? "default" : "outline"} role="tab" aria-selected={salesView === "buyers"} onClick={() => selectTab("buyers")}><UserRound className="mr-2 size-4" />{salesText.buyers}</Button>
        <Button type="button" size="sm" variant={salesView === "sales" ? "default" : "outline"} role="tab" aria-selected={salesView === "sales"} onClick={() => selectTab("sales")}><ShoppingCart className="mr-2 size-4" />{salesText.sales}</Button>
        <Button type="button" size="sm" variant={salesView === "invoices" ? "default" : "outline"} role="tab" aria-selected={salesView === "invoices"} onClick={() => selectTab("factures")}><FileText className="mr-2 size-4" />{l.facturesTab}</Button>
      </div>}

      {tab === "sales" && salesView === "buyers" && <div className="space-y-5">
        <div className="grid gap-4 xl:grid-cols-[360px_1fr]">
          <div className="rounded-2xl border border-indigo-200 bg-white p-4 shadow-sm">
            {isAdmin && <Button type="button" className="mb-3 w-full rounded-xl bg-indigo-600 hover:bg-indigo-700" onClick={() => { resetBuyerEditor(); setShowBuyerForm((v) => !v); }}>
              <Plus className="mr-2 size-4"/>{lang === "ar" ? "إضافة حريف جديد" : "Nouvel acheteur"}
            </Button>}
            {showBuyerForm && isAdmin && <form className="mb-4 space-y-3 rounded-xl border border-indigo-200 bg-indigo-50/60 p-3" onSubmit={(event) => { event.preventDefault(); if (buyerName.trim().length >= 2) saveBuyer.mutate(); }}>
              <div className="font-semibold text-indigo-900">{editingBuyerId ? salesText.editBuyer : salesText.addBuyer}</div>
              <label className="grid gap-1 text-sm font-medium">{salesText.buyerName}<input required minLength={2} maxLength={160} value={buyerName} onChange={(e) => setBuyerName(e.target.value)} className="h-10 rounded-xl border bg-white px-3 font-normal"/></label>
              <label className="grid gap-1 text-sm font-medium">{salesText.buyerContact}<input maxLength={120} value={buyerContact} onChange={(e) => setBuyerContact(e.target.value)} className="h-10 rounded-xl border bg-white px-3 font-normal"/></label>
              <label className="grid gap-1 text-sm font-medium">{salesText.buyerPhone}<input maxLength={40} value={buyerPhone} onChange={(e) => setBuyerPhone(e.target.value)} className="h-10 rounded-xl border bg-white px-3 font-normal"/></label>
              <label className="grid gap-1 text-sm font-medium">{salesText.buyerTax}<input maxLength={80} value={buyerTaxId} onChange={(e) => setBuyerTaxId(e.target.value)} className="h-10 rounded-xl border bg-white px-3 font-normal"/></label>
              <label className="grid gap-1 text-sm font-medium">{salesText.buyerEmail}<input type="email" maxLength={160} value={buyerEmail} onChange={(e) => setBuyerEmail(e.target.value)} className="h-10 rounded-xl border bg-white px-3 font-normal"/></label>
              <label className="grid gap-1 text-sm font-medium">{salesText.buyerAddress}<input maxLength={500} value={buyerAddress} onChange={(e) => setBuyerAddress(e.target.value)} className="h-10 rounded-xl border bg-white px-3 font-normal"/></label>
              <div className="flex gap-2"><Button type="submit" disabled={saveBuyer.isPending || buyerName.trim().length < 2} className="rounded-xl bg-indigo-600 hover:bg-indigo-700">{editingBuyerId ? salesText.saveBuyer : salesText.addBuyer}</Button><Button type="button" variant="outline" className="rounded-xl" onClick={() => { resetBuyerEditor(); setShowBuyerForm(false); }}>{salesText.cancelEdit}</Button></div>
            </form>}
            <div className="relative mb-3"><Search className="absolute left-3 top-3 size-4 text-stone-400"/><input value={buyerSearch} onChange={(e) => setBuyerSearch(e.target.value)} placeholder={lang === "ar" ? "البحث عن حريف..." : "Rechercher un acheteur..."} className="h-10 w-full rounded-xl border bg-white pl-9 pr-3 text-sm"/></div>
            {filteredBuyerRows.length === 0 && <p className="py-10 text-center text-sm text-stone-500">{l.noRows}</p>}
            <ul className="max-h-[65vh] space-y-1 overflow-y-auto">
              {filteredBuyerRows.map((buyer) => {
                const count = invoiceRows.filter((invoice) => invoice.buyer_id === buyer.id).length;
                const outstanding = invoiceRows.filter((invoice) => invoice.buyer_id === buyer.id).reduce((sum, invoice) => sum + Number(invoice.outstanding_amount_dt ?? 0), 0);
                return <li key={buyer.id}><button type="button" onClick={() => { setSelectedBuyerId(buyer.id); setSelectedBuyerAccountId(buyer.id); setShowBuyerForm(false); resetBuyerEditor(); }} className={`w-full rounded-xl px-3 py-2.5 text-start transition-colors duration-200 ${buyer.id === selectedBuyerId ? "bg-indigo-50 ring-1 ring-indigo-300" : "hover:bg-stone-50"}`}>
                  <div className="flex items-center justify-between gap-2"><span className="truncate font-medium text-stone-900">{value(buyer.name)}</span><span className="rounded-full bg-indigo-100 px-2 py-0.5 text-xs font-semibold text-indigo-800">{count}×</span></div>
                  <div className="mt-0.5 flex justify-between gap-2 text-xs text-stone-500"><span dir="ltr">{value(buyer.phone)}</span><span>{money(outstanding)}</span></div>
                  <div className="mt-1"><span className={buyer.active ? "text-xs font-medium text-emerald-700" : "text-xs font-medium text-stone-400"}>{buyer.active ? salesText.activeBuyer : salesText.inactiveBuyer}</span></div>
                </button></li>;
              })}
            </ul>
          </div>
          <div>
            {!selectedBuyer && <div className="grid min-h-72 place-items-center rounded-2xl border-2 border-dashed border-stone-200 bg-white/60 p-8 text-center text-stone-500"><div><BookUser className="mx-auto mb-3 size-10 text-indigo-400"/>{lang === "ar" ? "اختر حريفاً لعرض ملفه وسجل مبيعاته" : "Sélectionnez un acheteur pour consulter son dossier"}</div></div>}
            {selectedBuyer && <div className="code-reveal space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-4 rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
                <div><div className="text-xs font-semibold uppercase tracking-wider text-stone-500">{lang === "ar" ? "الحريف" : "Acheteur"}</div><div className="font-heading text-3xl font-bold text-stone-900">{value(selectedBuyer.name)}</div><div className="mt-1 flex items-center gap-2 text-sm text-stone-600"><Phone className="size-4"/><span dir="ltr">{value(selectedBuyer.phone)}</span></div><div className="mt-1 text-xs text-stone-500">{salesText.buyerContact}: {value(selectedBuyer.contact_name)} · {salesText.buyerTax}: {value(selectedBuyer.tax_identifier)}</div><div className="mt-1 text-xs text-stone-500">{salesText.buyerEmail}: {value(selectedBuyer.email)} · {salesText.buyerAddress}: {value(selectedBuyer.address)}</div></div>
                <div className="flex gap-2">{isAdmin && <Button variant="outline" onClick={() => { startBuyerEdit(selectedBuyer); setShowBuyerForm(true); }} className="rounded-xl border-indigo-300 text-indigo-800 hover:bg-indigo-50"><Pencil className="size-4"/>{salesText.editBuyer}</Button>}{isAdmin && (selectedBuyer.active ? <Button variant="outline" onClick={() => window.confirm(salesText.confirmDeleteBuyer) && changeBuyerStatus.mutate(selectedBuyer)} disabled={changeBuyerStatus.isPending} className="rounded-xl border-red-200 text-red-700 hover:bg-red-50"><Trash2 className="size-4"/>{salesText.deleteBuyer}</Button> : <Button variant="outline" onClick={() => changeBuyerStatus.mutate(selectedBuyer)} disabled={changeBuyerStatus.isPending} className="rounded-xl border-emerald-200 text-emerald-700 hover:bg-emerald-50"><UserCheck className="size-4"/>{salesText.reactivateBuyer}</Button>)}</div>
              </div>
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
                <StatCard tone="rose" label={lang === "ar" ? "عدد الفواتير" : "Factures"} value={buyerInvoiceCount} icon={<FileText />} />
                <StatCard tone="olive" label={lang === "ar" ? "إجمالي المبيعات" : "Ventes brutes"} value={money(buyerGrossAmount)} icon={<ShoppingCart />} />
                <StatCard tone="gold" label={lang === "ar" ? "الإشعارات الدائنة" : "Avoirs" } value={money(buyerCreditedAmount)} icon={<ClipboardList />} />
                <StatCard tone="sky" label={lang === "ar" ? "المبالغ المسددة" : "Montant payé"} value={money(buyerPaidAmount)} icon={<ShieldCheck />} />
                <StatCard tone="violet" label={lang === "ar" ? "الرصيد المتبقي" : "Reste à recevoir"} value={money(buyerOutstandingAmount)} icon={<Wallet />} />
              </div>
              {selectedBuyerAccountId === selectedBuyer.id && <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                <StatCard tone="sky" label={salesText.accountInvoices} value={buyerAccountSummary.data?.summary?.invoice_count ?? "—"} icon={<FileText />} />
                <StatCard tone="violet" label={salesText.netReceivable} value={money(buyerAccountSummary.data?.summary?.total_amount_dt)} icon={<Wallet />} />
                <StatCard tone="emerald" label={salesText.settledAmount} value={money(buyerAccountSummary.data?.summary?.settled_amount_dt)} icon={<ShieldCheck />} />
                <StatCard tone="gold" label={salesText.buyerCreditBalance} value={money(buyerAccountSummary.data?.summary?.buyer_credit_balance_dt)} icon={<Activity />} />
              </div>}
              <div className="overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm">
                <div className="border-b border-stone-100 px-5 py-4 font-heading text-lg font-bold">{lang === "ar" ? "سجل فواتير الحريف" : "Historique des factures"}</div>
                <div className="overflow-x-auto"><Table><TableHeader className="bg-stone-50"><TableRow>
                  <TableHead className="text-start">{salesText.invoiceNo}</TableHead><TableHead className="text-start">{l.purchaseDate}</TableHead><TableHead className="text-end">{salesText.saleQty}</TableHead><TableHead className="text-end">{salesText.salePrice}</TableHead><TableHead className="text-end">{salesText.total}</TableHead><TableHead className="text-end">{salesText.paidAmount}</TableHead><TableHead className="text-end">{salesText.outstanding}</TableHead><TableHead className="text-start">{salesText.paymentStatus}</TableHead><TableHead className="text-center">{lang === "ar" ? "الفاتورة" : "Facture"}</TableHead>
                </TableRow></TableHeader><TableBody>
                  {selectedBuyerInvoices.map((invoice) => <TableRow key={invoice.id}>
                    <TableCell className="font-mono font-bold text-stone-900">{purchaseCodeDisplay(invoice.document_number)}</TableCell><TableCell className="text-xs text-stone-500" dir="ltr">{date(invoice.sale_date ?? invoice.created_at)}</TableCell><TableCell className="text-end font-semibold text-lime-800">{number(invoice.quantity_kg)} L</TableCell><TableCell className="text-end">{money(invoice.unit_price_dt)}</TableCell><TableCell className="text-end font-semibold text-violet-700">{money(invoice.total_amount_dt)}</TableCell><TableCell className="text-end text-emerald-700">{money(invoice.paid_amount_dt)}</TableCell><TableCell className="text-end font-semibold text-rose-700">{money(invoice.outstanding_amount_dt)}</TableCell><TableCell>{invoice.payment_status === "PAID" ? (lang === "ar" ? "مسددة" : "Payée") : invoice.payment_status === "PARTIALLY_PAID" ? (lang === "ar" ? "جزئية" : "Partielle") : invoice.payment_status === "CREDITED" ? (lang === "ar" ? "مغطاة بإشعار دائن" : "Créditée") : (lang === "ar" ? "غير مسددة" : "Impayée")}</TableCell><TableCell className="text-center"><Button type="button" size="sm" variant="outline" className="border-amber-300 text-amber-800 hover:bg-amber-50" onClick={() => { setBuyerInvoiceToOpen(invoice.id); selectTab("factures"); }}><FileText className="mr-1 size-3.5" />Facture</Button></TableCell>
                  </TableRow>)}
                  {!selectedBuyerInvoices.length && <EmptyRow colSpan={9} text={l.noRows}/>}
                </TableBody></Table></div>
              </div>
            </div>}
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard tone="sky" label={lang === "ar" ? "عدد الحرفاء" : "Acheteurs"} value={buyerRows.length} icon={<UserRound />} />
          <StatCard tone="violet" label={lang === "ar" ? "عدد الفواتير" : "Factures émises"} value={allBuyerInvoiceCount} icon={<FileText />} />
          <StatCard tone="emerald" label={lang === "ar" ? "إجمالي المبيعات" : "Ventes totales"} value={money(allBuyerGrossAmount)} icon={<ShoppingCart />} />
          <StatCard tone="gold" label={lang === "ar" ? "المبالغ غير المسددة" : "Reste à recevoir"} value={money(allBuyerOutstandingAmount)} icon={<Wallet />} />
        </div>
      </div>}

      {tab === "sales" && salesView === "invoices" && ready && <CommercialFactures initialInvoiceId={buyerInvoiceToOpen} />}

      {tab === "sales" && salesView === "sales" && <div className="space-y-4">
        {isAdmin && <Card><CardHeader><CardTitle>{salesText.createSale}</CardTitle><CardDescription>{saleTankOptions.length ? salesText.saleDraftHint : salesText.noEligibleOil}</CardDescription></CardHeader><CardContent>
          <form className="grid gap-3 md:grid-cols-3" onSubmit={(e) => { e.preventDefault(); createSale.mutate(); }}>
            <label className="grid gap-1 text-sm font-medium">{salesText.saleDate}<input required type="date" value={saleDate} onChange={(e) => { setSaleIdempotencyKey(crypto.randomUUID()); setSaleDate(e.target.value); }} className="h-10 rounded-lg border bg-background px-3 font-normal" /></label>
            <label className="grid gap-1 text-sm font-medium">{salesText.selectBuyer}<select required value={saleBuyerId} onChange={(e) => { setSaleIdempotencyKey(crypto.randomUUID()); setSaleBuyerId(e.target.value); }} className="h-10 rounded-lg border bg-background px-3 font-normal"><option value="">—</option>{(buyers.data ?? []).filter((buyer) => buyer.active).map((buyer) => <option key={buyer.id} value={buyer.id}>{buyer.name}</option>)}</select></label>
            <label className="grid gap-1 text-sm font-medium">{salesText.selectTank}<select required value={saleTankId} onChange={(e) => { setSaleIdempotencyKey(crypto.randomUUID()); setSaleTankId(e.target.value); }} className="h-10 rounded-lg border bg-background px-3 font-normal"><option value="">{saleTankOptions.length ? "—" : salesText.noSaleTank}</option>{saleTankOptions.map(({ locationId, tank, quantity }) => <option key={locationId} value={locationId}>{tank?.code ?? locationId} · {number(quantity)} L</option>)}</select></label>
            <label className="grid gap-1 text-sm font-medium">{salesText.saleQty}<input required type="number" min="0.001" step="0.001" max={saleTankOptions.find((option) => option.locationId === saleTankId)?.quantity ?? undefined} value={saleQuantity} onChange={(e) => { setSaleIdempotencyKey(crypto.randomUUID()); setSaleQuantity(e.target.value); }} className="h-10 rounded-lg border bg-background px-3 font-normal" /></label>
            <label className="grid gap-1 text-sm font-medium md:col-span-2"><span>{salesText.salePrice}</span><span className="flex w-full flex-wrap items-center gap-2"><input required type="text" inputMode="numeric" placeholder="1200" value={saleUnitPrice} onChange={(e) => { setSaleIdempotencyKey(crypto.randomUUID()); setSaleUnitPrice(e.target.value); }} className="h-10 min-w-0 flex-1 rounded-lg border bg-background px-3 font-normal" />{saleTotalDisplay !== null && <span aria-live="polite" className="whitespace-nowrap text-sm font-bold text-green-700">{lang === "ar" ? "المجموع التقديري" : "Total estimé"} : {saleTotalDisplay} {lang === "ar" ? "د.ت" : "TND"}</span>}</span></label>
            <label className="grid gap-1 text-sm font-medium md:col-span-3">{l.notes}<input maxLength={1000} value={saleNotes} onChange={(e) => { setSaleIdempotencyKey(crypto.randomUUID()); setSaleNotes(e.target.value); }} className="h-10 rounded-lg border bg-background px-3 font-normal" /></label>
            <p className="text-xs text-amber-700 md:col-span-3">{salesText.taxNotice}</p>
            <Button type="submit" disabled={createSale.isPending || !saleBuyerId || !saleTankId || !(Number(saleQuantity) > 0) || !(parseMillimesInteger(saleUnitPrice) > 0)}><ShoppingCart className="size-4" />{salesText.createSale}</Button>
          </form>
        </CardContent></Card>}
        
        {isAdmin && <Card><CardHeader><CardTitle>{salesText.returnIntake}</CardTitle><CardDescription>{(tanks.data ?? []).some((tank) => tank.active && tank.role === "QUARANTINE") ? salesText.returnWarning : salesText.noQuarantineTank}</CardDescription></CardHeader><CardContent>
          <form className="grid gap-3 md:grid-cols-3" onSubmit={(e) => { e.preventDefault(); if (window.confirm(salesText.returnConfirm)) receiveSaleReturn.mutate(); }}>
            <label className="grid gap-1 text-sm font-medium">{salesText.returnSale}<select required value={returnSaleId} onChange={(e) => { setReturnIdempotencyKey(crypto.randomUUID()); setReturnSaleId(e.target.value); }} className="h-10 rounded-lg border bg-background px-3 font-normal"><option value="">—</option>{(sales.data ?? []).filter((sale) => sale.status === "APPROVED" && Number(sale.quantity_kg) - Number(sale.returned_quantity_kg ?? 0) > 0).map((sale) => <option key={sale.id} value={sale.id}>{sale.document_number ?? sale.batch_code ?? "—"} · {number(Number(sale.quantity_kg) - Number(sale.returned_quantity_kg ?? 0))} L</option>)}</select></label>
            <label className="grid gap-1 text-sm font-medium">{salesText.quarantineTank}<select required value={returnTankId} onChange={(e) => { setReturnIdempotencyKey(crypto.randomUUID()); setReturnTankId(e.target.value); }} className="h-10 rounded-lg border bg-background px-3 font-normal"><option value="">—</option>{(tanks.data ?? []).filter((tank) => tank.active && tank.role === "QUARANTINE").map((tank) => <option key={tank.id} value={tank.id}>{tank.code} · {tank.name}</option>)}</select></label>
            <label className="grid gap-1 text-sm font-medium">{salesText.returnQty}<input required type="number" min="0.001" step="0.001" max={(sales.data ?? []).find((sale) => sale.id === returnSaleId) ? Number((sales.data ?? []).find((sale) => sale.id === returnSaleId)?.quantity_kg) - Number((sales.data ?? []).find((sale) => sale.id === returnSaleId)?.returned_quantity_kg ?? 0) : undefined} value={returnQuantity} onChange={(e) => { setReturnIdempotencyKey(crypto.randomUUID()); setReturnQuantity(e.target.value); }} className="h-10 rounded-lg border bg-background px-3 font-normal" /></label>
            <label className="grid gap-1 text-sm font-medium md:col-span-2">{salesText.returnReason}<input required minLength={5} maxLength={500} value={returnReason} onChange={(e) => { setReturnIdempotencyKey(crypto.randomUUID()); setReturnReason(e.target.value); }} className="h-10 rounded-lg border bg-background px-3 font-normal" /></label>
            <label className="grid gap-1 text-sm font-medium">{salesText.ackRef}<input maxLength={120} value={returnAcknowledgement} onChange={(e) => { setReturnIdempotencyKey(crypto.randomUUID()); setReturnAcknowledgement(e.target.value); }} className="h-10 rounded-lg border bg-background px-3 font-normal" /></label>
            <Button type="submit" disabled={receiveSaleReturn.isPending || !returnSaleId || !returnTankId || !(Number(returnQuantity) > 0) || returnReason.trim().length < 5 || !(tanks.data ?? []).some((tank) => tank.id === returnTankId && tank.role === "QUARANTINE")}>{salesText.returnIntake}</Button>
          </form>
        </CardContent></Card>}
<Card><CardHeader><CardTitle>{salesText.saleHistory}</CardTitle></CardHeader><CardContent>
          <Table><TableHeader><TableRow><TableHead>{l.document}</TableHead><TableHead>{salesText.saleDate}</TableHead><TableHead>{salesText.buyerName}</TableHead><TableHead>{salesText.selectTank}</TableHead><TableHead>{l.quantity}</TableHead><TableHead>{salesText.saleTraceability}</TableHead><TableHead>{salesText.total}</TableHead><TableHead>{l.status}</TableHead>{pumpSettings.data?.pump_system_enabled && <TableHead>{lang === "ar" ? "مضخّة التعبئة" : "Pompe de remplissage"}</TableHead>}<TableHead>{l.actions}</TableHead></TableRow></TableHeader>
            <TableBody>{(sales.data ?? []).map((sale) => <><TableRow key={sale.id}><TableCell className="font-mono font-bold text-stone-900">{purchaseCodeDisplay(sale.batch_code ?? sale.document_number)}</TableCell><TableCell>{date(sale.sale_date)}</TableCell><TableCell>{value((buyers.data ?? []).find((b) => b.id === sale.buyer_id)?.name, sale.buyer_id)}</TableCell><TableCell>{value((tanks.data ?? []).find((tank) => tank.id === sale.source_tank_id)?.code, sale.source_tank_id)}</TableCell><TableCell>{number(sale.quantity_kg)}</TableCell><TableCell><div className="min-w-40 space-y-1">{Array.isArray(sale.dispatch_allocations) && sale.dispatch_allocations.length ? <><div className="space-y-1">{sale.dispatch_allocations.map((allocation: AnyRecord, index: number) => <div key={`${sale.id}-${allocation.lot_id ?? index}`} className="rounded-md bg-muted/60 px-2 py-1 text-xs"><button type="button" className="font-mono font-semibold text-primary underline underline-offset-4 hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm" title={lang === "ar" ? "عرض تفاصيل هذا الكود" : "Afficher les détails de ce code"} aria-label={`${lang === "ar" ? "تفاصيل كود التتبع" : "Détails du code de traçabilité"} ${value(allocation.batch_code)}`} aria-expanded={expandedSaleTraceabilityId === sale.id} onClick={() => setExpandedSaleTraceabilityId((current) => current === sale.id ? "" : sale.id)}>{purchaseCodeDisplay(allocation.batch_code)}</button><span className="ml-2 text-muted-foreground">{number(allocation.quantity_kg)} L</span></div>)}</div></> : <span className="text-xs text-muted-foreground">{salesText.saleTraceabilityEmpty}</span>}</div></TableCell><TableCell>{money(sale.total_amount_dt)}</TableCell><TableCell>{sale.status === "DRAFT" ? (lang === "ar" ? "مسودة" : "Brouillon") : value(sale.status)}</TableCell>{pumpSettings.data?.pump_system_enabled && <TableCell>{sale.status !== "APPROVED" ? "—" : sale.pump_selection?.pump_name ? <div className="flex min-w-40 flex-col items-start gap-2">{sale.pump_selection.status === "SELECTED" ? <select aria-label={lang === "ar" ? "تغيير مضخة التعبئة" : "Changer la pompe de remplissage"} value={sale.pump_selection.pump_id} disabled={selectFillingPump.isPending} onChange={(event) => { const pump = (pumpSettings.data?.pumps ?? []).find((item: AnyRecord) => item.id === event.target.value); if (pump && pump.active && (!pump.busy || pump.active_sale_id === sale.id)) selectFillingPump.mutate({ sale, pump }); }} className="h-9 min-w-44 rounded-md border border-input bg-background px-3 text-sm shadow-sm outline-none focus:ring-2 focus:ring-ring">{(pumpSettings.data?.pumps ?? []).filter((pump: AnyRecord) => pump.active).map((pump: AnyRecord) => <option key={pump.id} value={pump.id} disabled={pump.busy && pump.active_sale_id !== sale.id}>{pump.name}{pump.busy && pump.active_sale_id !== sale.id ? (lang === "ar" ? " — مشغولة" : " — occupée") : ""}</option>)}</select> : <span className="inline-flex rounded-full bg-emerald-100 px-2 py-1 text-xs font-semibold text-emerald-800">{sale.pump_selection.pump_name}</span>}<span className="text-xs text-muted-foreground">{sale.pump_selection.status === "SELECTED" ? (lang === "ar" ? "مختارة — يمكن تغييرها قبل بدء التعبئة" : "Sélectionnée — modifiable avant démarrage") : sale.pump_selection.status === "IN_PROGRESS" ? (lang === "ar" ? "قيد التعبئة" : "En cours") : sale.pump_selection.status === "COMPLETED" ? (lang === "ar" ? "مكتملة" : "Terminée") : (lang === "ar" ? "متوقفة" : "Interrompue")}</span>{sale.pump_selection.status === "SELECTED" && <div className="flex flex-wrap gap-1"><Button size="sm" disabled={updateFillingStatus.isPending} onClick={() => updateFillingStatus.mutate({ sale, status: "IN_PROGRESS" })}>{lang === "ar" ? "بدء التعبئة" : "Démarrer"}</Button><Button size="sm" variant="outline" disabled={updateFillingStatus.isPending} onClick={() => { const reason = window.prompt(lang === "ar" ? "سبب إيقاف التعبئة:" : "Motif de l’interruption :"); if (reason && reason.trim().length >= 3) updateFillingStatus.mutate({ sale, status: "INTERRUPTED", reason: reason.trim() }); else if (reason !== null) toast.error(lang === "ar" ? "أدخل سببًا من 3 أحرف على الأقل" : "Saisissez un motif d’au moins 3 caractères"); }}>{lang === "ar" ? "إيقاف" : "Interrompre"}</Button></div>}{sale.pump_selection.status === "IN_PROGRESS" && <div className="flex flex-wrap gap-1"><Button size="sm" disabled={updateFillingStatus.isPending} onClick={() => updateFillingStatus.mutate({ sale, status: "COMPLETED" })}>{lang === "ar" ? "إنهاء" : "Terminer"}</Button><Button size="sm" variant="outline" disabled={updateFillingStatus.isPending} onClick={() => { const reason = window.prompt(lang === "ar" ? "سبب إيقاف التعبئة:" : "Motif de l’interruption :"); if (reason && reason.trim().length >= 3) updateFillingStatus.mutate({ sale, status: "INTERRUPTED", reason: reason.trim() }); else if (reason !== null) toast.error(lang === "ar" ? "أدخل سببًا من 3 أحرف على الأقل" : "Saisissez un motif d’au moins 3 caractères"); }}>{lang === "ar" ? "إيقاف" : "Interrompre"}</Button></div>}</div> : <select aria-label={lang === "ar" ? "اختيار مضخة التعبئة" : "Choisir une pompe de remplissage"} defaultValue="" disabled={selectFillingPump.isPending || !(pumpSettings.data?.pumps ?? []).some((pump: AnyRecord) => pump.active && !pump.busy)} onChange={(event) => { const pump = (pumpSettings.data?.pumps ?? []).find((item: AnyRecord) => item.id === event.target.value); if (pump && pump.active && !pump.busy) selectFillingPump.mutate({ sale, pump }); event.currentTarget.value = ""; }} className="h-9 min-w-44 rounded-md border border-input bg-background px-3 text-sm shadow-sm outline-none focus:ring-2 focus:ring-ring"><option value="" disabled>{lang === "ar" ? "اختر المضخة…" : "Choisir une pompe…"}</option>{(pumpSettings.data?.pumps ?? []).filter((pump: AnyRecord) => pump.active).map((pump: AnyRecord) => <option key={pump.id} value={pump.id} disabled={pump.busy}>{pump.name}{pump.busy ? (lang === "ar" ? " — مشغولة" : " — occupée") : ""}</option>)}</select>}</TableCell>}<TableCell>{isAdmin && sale.status === "DRAFT" ? <div className="flex flex-wrap gap-1">
              <Button size="sm" disabled={approveSale.isPending || cancelSale.isPending} onClick={() => approveSale.mutate(sale)}>{salesText.approveSale}</Button>
              <Button size="sm" variant="outline" disabled={approveSale.isPending || cancelSale.isPending} onClick={() => { const reason = window.prompt(salesText.cancelSalePrompt); if (reason && reason.trim().length >= 5) cancelSale.mutate({ sale, reason: reason.trim() }); else if (reason !== null) toast.error(lang === "ar" ? "سبب الإلغاء يجب أن يكون 5 أحرف على الأقل" : "Le motif doit contenir au moins 5 caractères"); }}><Ban className="size-3.5" />{salesText.cancelSale}</Button>
            </div> : (() => { const invoice = (salesInvoices.data ?? []).find((item) => item.id === sale.invoice_id); return invoice ? <button type="button" className="font-mono text-xs font-semibold text-primary underline underline-offset-4 hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm" title={lang === "ar" ? "فتح الفاتورة" : "Ouvrir la facture"} onClick={() => { setBuyerInvoiceToOpen(invoice.id); selectTab("factures"); }}>Facture</button> : "—"; })()}</TableCell></TableRow>{expandedSaleTraceabilityId === sale.id && <TableRow key={`${sale.id}-trace-details`}><TableCell colSpan={pumpSettings.data?.pump_system_enabled ? 10 : 9} className="bg-muted/20 p-3"><div className="space-y-2"><div className="font-semibold text-sm">{salesText.saleDetails} — {value(sale.document_number)}</div><div className="overflow-x-auto"><Table><TableHeader><TableRow><TableHead>Code d’achat</TableHead><TableHead>{salesText.purchaseRef}</TableHead><TableHead>{lang === "ar" ? "الحريف / المزوّد" : "Client / fournisseur"}</TableHead><TableHead>{salesText.oliveType}</TableHead><TableHead>{salesText.oliveQuantity}</TableHead><TableHead>{salesText.productionDate}</TableHead><TableHead>{salesText.producedOil}</TableHead><TableHead>{salesText.dispatchedOil}</TableHead><TableHead>{salesText.quality}</TableHead></TableRow></TableHeader><TableBody>{(sale.dispatch_allocations ?? []).map((allocation: AnyRecord, index: number) => { const oilLot = (lots.data ?? []).find((lot) => lot.id === allocation.lot_id); const production = (productionRuns.data ?? []).find((run) => run.id === oilLot?.source_production_id); const oliveLot = (lots.data ?? []).find((lot) => lot.id === production?.source_olive_lot_id); const purchase = (purchases.data ?? []).find((item) => item.id === oliveLot?.source_purchase_id || item.batch_code === allocation.batch_code); const supplier = (suppliers.data ?? []).find((item) => item.id === purchase?.supplier_id); const custodyReceipt = (saleCustodyReceipts.data ?? []).find((item) => item.id === oliveLot?.source_customer_custody_receipt_id || item.batch_code === allocation.batch_code); const custodyOwner = (custodyOwners.data ?? []).find((item) => item.id === (custodyReceipt?.customer_id ?? oliveLot?.owner?.customer_id)); const varietyIds = Array.from(new Set((purchase?.lines ?? []).map((line: AnyRecord) => line.variety_id).filter(Boolean))); const varietyNames = varietyIds.map((id) => (varieties.data ?? []).find((item) => item.id === id)?.name ?? id).join(", "); return <TableRow key={`${sale.id}-trace-${allocation.lot_id ?? index}`}><TableCell className="font-mono font-semibold">{purchaseCodeDisplay(allocation.batch_code)}</TableCell><TableCell>{value(purchase?.document_number ?? purchase?.id, "—")}</TableCell><TableCell>{value(custodyReceipt?.customer_name ?? custodyOwner?.name ?? supplier?.name, "—")}</TableCell><TableCell>{value(varietyNames, "—")}</TableCell><TableCell>{number(purchase?.total_quantity_kg ?? oliveLot?.quantity_received_kg)}</TableCell><TableCell>{date(production?.production_date)}</TableCell><TableCell>{number(production?.actual_oil_output_kg ?? oilLot?.quantity_received_kg)}</TableCell><TableCell className="font-semibold">{number(allocation.quantity_kg)} L</TableCell><TableCell>{value(allocation.quality_status ?? oilLot?.quality_status, "—")}</TableCell></TableRow>})}{!(sale.dispatch_allocations ?? []).length && <EmptyRow colSpan={9} text={salesText.saleTraceabilityEmpty} />}</TableBody></Table></div><div className="text-xs text-muted-foreground">{lang === "ar" ? "كل سطر يمثل دفعة زيت خُصمت من هذا البيع وفق FIFO. تفاصيل الشراء مرتبطة بكود الدفعة الأصلي." : "Chaque ligne représente un lot d’huile déduit de cette vente selon FIFO. Les détails d’achat sont reliés au code de lot d’origine."}</div></div></TableCell></TableRow>}</>)}{(!sales.isLoading && !(sales.data?.length)) && <EmptyRow colSpan={pumpSettings.data?.pump_system_enabled ? 10 : 9} text={l.noRows} />}</TableBody>
          </Table>
        </CardContent></Card>
        <Card><CardHeader><CardTitle>{salesText.returnHistory}</CardTitle></CardHeader><CardContent>
          <Table><TableHeader><TableRow><TableHead>{l.document}</TableHead><TableHead>{salesText.returnSale}</TableHead><TableHead>{salesText.returnQty}</TableHead><TableHead>{salesText.quarantineTank}</TableHead><TableHead>{l.qualityStatus}</TableHead><TableHead>{l.status}</TableHead><TableHead>{salesText.creditNote}</TableHead><TableHead>{salesText.creditedAmount}</TableHead><TableHead>{salesText.returnRejection}</TableHead><TableHead>{l.actions}</TableHead></TableRow></TableHeader>
            <TableBody>{(saleReturns.data ?? []).map((item) => <TableRow key={item.id}><TableCell className="font-mono font-bold text-stone-900">{purchaseCodeDisplay(item.document_number)}</TableCell><TableCell>{purchaseCodeDisplay((sales.data ?? []).find((sale) => sale.id === item.sale_id)?.batch_code ?? (sales.data ?? []).find((sale) => sale.id === item.sale_id)?.document_number, item.sale_id)}</TableCell><TableCell>{number(item.quantity_kg)} L</TableCell><TableCell>{value((tanks.data ?? []).find((tank) => tank.id === item.quarantine_tank_id)?.code, item.quarantine_tank_id)}</TableCell><TableCell>{value((lots.data ?? []).find((lot) => lot.id === item.returned_oil_lot_id)?.quality_status, item.quality_status)}</TableCell><TableCell>{value(item.commercial_acceptance_status)}</TableCell><TableCell>{value((creditNotes.data ?? []).find((note) => note.id === item.credit_note_id)?.document_number)}</TableCell><TableCell>{money((creditNotes.data ?? []).find((note) => note.id === item.credit_note_id)?.amount_dt)}</TableCell><TableCell className="font-mono font-bold text-stone-900">{value(returnRejections.data?.find((doc) => doc.return_id === item.id)?.document_number)}</TableCell><TableCell>{isAdmin && item.status === "RECEIVED" && item.commercial_acceptance_status === "PENDING" ? <div className="flex flex-wrap gap-1"><Button size="sm" disabled={acceptSaleReturn.isPending || rejectSaleReturn.isPending} onClick={() => { const reason = window.prompt(salesText.returnAcceptancePrompt); if (reason && reason.trim().length >= 5) { const normalizedReason = reason.trim(); const previous = returnAcceptanceKeys[item.id]; const idempotencyKey = previous?.reason === normalizedReason ? previous.key : crypto.randomUUID(); setReturnAcceptanceKeys((current) => ({ ...current, [item.id]: { key: idempotencyKey, reason: normalizedReason } })); acceptSaleReturn.mutate({ item, reason: normalizedReason, idempotencyKey }); } else if (reason !== null) toast.error(lang === "ar" ? "يجب أن يحتوي السبب على 5 أحرف على الأقل" : "Le motif doit contenir au moins 5 caractères"); }}>{salesText.acceptReturn}</Button><Button size="sm" variant="destructive" disabled={acceptSaleReturn.isPending || rejectSaleReturn.isPending} onClick={() => { const reason = window.prompt(salesText.returnRejectionReason); if (reason === null) return; const normalizedReason = reason.trim(); if (normalizedReason.length < 5) { toast.error(lang === "ar" ? "يجب أن يحتوي السبب على 5 أحرف على الأقل" : "Le motif doit contenir au moins 5 caractères"); return; } const receiptReference = window.prompt(salesText.buyerReceiptReference); if (receiptReference === null) return; const normalizedReference = receiptReference.trim(); if (normalizedReference.length < 3) { toast.error(lang === "ar" ? "مرجع استلام الحريف مطلوب" : "La référence de réception par l’acheteur est obligatoire"); return; } if (!window.confirm(salesText.rejectReturnConfirm)) return; const previous = returnRejectionKeys[item.id]; const idempotencyKey = previous?.reason === normalizedReason && previous.receiptReference === normalizedReference ? previous.key : crypto.randomUUID(); setReturnRejectionKeys((current) => ({ ...current, [item.id]: { key: idempotencyKey, reason: normalizedReason, receiptReference: normalizedReference } })); rejectSaleReturn.mutate({ item, reason: normalizedReason, receiptReference: normalizedReference, idempotencyKey }); }}>{salesText.rejectReturn}</Button></div> : "—"}</TableCell></TableRow>)}{(!saleReturns.isLoading && !(saleReturns.data?.length)) && <EmptyRow colSpan={10} text={l.noRows} />}</TableBody>
          </Table>
        </CardContent></Card>
        <Card><CardHeader><CardTitle>{salesText.invoice}</CardTitle><CardDescription>{salesText.taxNotice}</CardDescription></CardHeader><CardContent>
          <Table><TableHeader><TableRow><TableHead>{salesText.invoiceNo}</TableHead><TableHead>{salesText.buyerName}</TableHead><TableHead>{salesText.netTotal}</TableHead><TableHead>{salesText.paidAmount}</TableHead><TableHead>{salesText.appliedCredit}</TableHead><TableHead>{salesText.outstanding}</TableHead><TableHead>{salesText.paymentStatus}</TableHead></TableRow></TableHeader>
            <TableBody>{(salesInvoices.data ?? []).map((invoice) => <TableRow key={invoice.id} className={selectedInvoiceId === invoice.id ? "bg-muted/60" : ""} onClick={() => setSelectedInvoiceId(invoice.id)}><TableCell className="font-mono font-bold text-stone-900">{purchaseCodeDisplay(invoice.document_number)}{invoice.batch_code && <span className="ml-1 text-muted-foreground">· {purchaseCodeDisplay(invoice.batch_code)}</span>}</TableCell><TableCell>{value((buyers.data ?? []).find((b) => b.id === invoice.buyer_id)?.name, invoice.buyer_id)}</TableCell><TableCell>{money(invoice.net_amount_dt ?? invoice.total_amount_dt)}</TableCell><TableCell>{money(invoice.paid_amount_dt)}</TableCell><TableCell>{money(invoice.applied_credit_amount_dt)}</TableCell><TableCell>{money(invoice.outstanding_amount_dt)}</TableCell><TableCell>{invoice.payment_status === "CREDITED" ? salesText.credited : invoice.payment_status === "PAID" ? salesText.paid : invoice.payment_status === "PARTIALLY_PAID" ? salesText.partial : salesText.unpaid}</TableCell></TableRow>)}{(!salesInvoices.isLoading && !(salesInvoices.data?.length)) && <EmptyRow colSpan={7} text={l.noRows} />}</TableBody>
          </Table>
          {selectedInvoiceId && <div className="mt-4 space-y-3 rounded-xl border p-4">
            {invoiceBuyerSummary.data?.summary && <div className="rounded-lg border p-3 text-sm"><span className="font-medium">{salesText.creditAvailable}: </span>{money(invoiceBuyerSummary.data.summary.buyer_credit_balance_dt ?? 0)}</div>}
            {isAdmin && selectedSalesInvoice && Number(invoiceBuyerSummary.data?.summary?.buyer_credit_balance_dt ?? 0) > 0 && Number(selectedSalesInvoice.outstanding_amount_dt) > 0 && <div className="rounded-lg border p-3">
              <h3 className="mb-2 font-semibold">{salesText.applyCredit}</h3>
              <form className="grid gap-3 md:grid-cols-3" onSubmit={(e) => { e.preventDefault(); if (window.confirm(salesText.creditApplyConfirm)) applyBuyerCredit.mutate(); }}>
                <label className="grid gap-1 text-sm font-medium">{salesText.creditAmount}<input required type="text" inputMode="decimal" placeholder="0,000" value={creditApplicationAmount} onChange={(e) => { setCreditApplicationAmount(e.target.value); setCreditApplicationKey(crypto.randomUUID()); }} className="h-10 rounded-lg border bg-background px-3 font-normal" /></label>
                <label className="grid gap-1 text-sm font-medium md:col-span-2">{salesText.creditReason}<input required minLength={5} maxLength={500} value={creditApplicationReason} onChange={(e) => { setCreditApplicationReason(e.target.value); setCreditApplicationKey(crypto.randomUUID()); }} className="h-10 rounded-lg border bg-background px-3 font-normal" /></label>
                <div className="md:col-span-3"><Button type="submit" disabled={applyBuyerCredit.isPending || !(parseTndInputToMillimes(creditApplicationAmount) > 0) || parseTndInputToMillimes(creditApplicationAmount) > Math.round(Math.min(Number(invoiceBuyerSummary.data?.summary?.buyer_credit_balance_dt ?? 0), Number(selectedSalesInvoice.outstanding_amount_dt)) * 1000) || creditApplicationReason.trim().length < 5}><Wallet className="size-4"/>{salesText.applyCredit}</Button></div>
              </form>
            </div>}
            <h3 className="font-semibold">{salesText.recordPayment}</h3>
            {isAdmin && <form className="grid gap-3 md:grid-cols-5" onSubmit={(e) => { e.preventDefault(); recordPayment.mutate(); }}>
              <label className="grid gap-1 text-sm font-medium">{salesText.paymentDate}<input required type="date" value={paymentDate} onChange={(e) => setPaymentDate(e.target.value)} className="h-10 rounded-lg border bg-background px-3 font-normal" /></label>
              <label className="grid gap-1 text-sm font-medium">{salesText.paymentAmount}<input required type="text" inputMode="decimal" placeholder="0,000" value={paymentAmount} onChange={(e) => setPaymentAmount(e.target.value)} className="h-10 rounded-lg border bg-background px-3 font-normal" /></label>
              <label className="grid gap-1 text-sm font-medium">{salesText.paymentMethod}<select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value as typeof paymentMethod)} className="h-10 rounded-lg border bg-background px-3 font-normal"><option value="CASH">{salesText.cash}</option><option value="BANK_TRANSFER">{salesText.bank}</option><option value="CHEQUE">{salesText.cheque}</option></select></label>
              <label className="grid gap-1 text-sm font-medium">{lang === "ar" ? "مرجع العملية" : "Référence du paiement"}<input maxLength={120} value={paymentReference} onChange={(e) => setPaymentReference(e.target.value)} className="h-10 rounded-lg border bg-background px-3 font-normal" /></label>
              <div className="flex items-end"><Button type="submit" disabled={recordPayment.isPending || !(parseTndInputToMillimes(paymentAmount) > 0) || Number(selectedSalesInvoice?.outstanding_amount_dt ?? 0) <= 0 || parseTndInputToMillimes(paymentAmount) > Math.round(Number(selectedSalesInvoice?.outstanding_amount_dt ?? 0) * 1000) || (paymentMethod !== "CASH" && !paymentReference.trim())}><Wallet className="size-4" />{salesText.recordPayment}</Button></div>
            </form>}
            <div className="pt-2"><h4 className="mb-2 text-sm font-semibold">{salesText.creditApplicationHistory}</h4><Table><TableHeader><TableRow><TableHead>{salesText.creditApplicationNumber}</TableHead><TableHead>{salesText.paymentDate}</TableHead><TableHead>{salesText.creditAmount}</TableHead><TableHead>{salesText.creditReason}</TableHead></TableRow></TableHeader><TableBody>{(creditApplications.data ?? []).map((item) => <TableRow key={item.id}><TableCell className="font-mono font-bold text-stone-900">{purchaseCodeDisplay(item.document_number)}</TableCell><TableCell>{date(item.created_at)}</TableCell><TableCell>{money(item.amount_dt)}</TableCell><TableCell>{value(item.reason)}</TableCell></TableRow>)}{(!creditApplications.isLoading && !(creditApplications.data?.length)) && <EmptyRow colSpan={4} text={l.noRows} />}</TableBody></Table></div>
            <Table><TableHeader><TableRow><TableHead>{l.document}</TableHead><TableHead>{salesText.paymentDate}</TableHead><TableHead>{salesText.paymentAmount}</TableHead><TableHead>{salesText.paymentMethod}</TableHead><TableHead>{lang === "ar" ? "المرجع" : "Référence"}</TableHead><TableHead>{salesText.remainingReversible}</TableHead><TableHead>{salesText.reversePayment}</TableHead></TableRow></TableHeader><TableBody>{(salePayments.data ?? []).map((payment) => { const remaining = Number(payment.remaining_reversible_dt ?? payment.amount_dt); return <TableRow key={payment.id}><TableCell>{purchaseCodeDisplay(payment.document_number)}</TableCell><TableCell>{date(payment.payment_date)}</TableCell><TableCell>{money(payment.amount_dt)}</TableCell><TableCell>{value(payment.method)}</TableCell><TableCell>{value(payment.reference)}</TableCell><TableCell>{money(remaining)}</TableCell><TableCell>{isAdmin && <Button type="button" size="sm" variant="outline" disabled={remaining <= 0} onClick={() => { setSelectedPaymentForReversal(payment.id); setReversalAmount(dinarsToTndInput(remaining)); setReversalReason(""); setReversalDate(new Date().toISOString().slice(0, 10)); setReversalEvidenceReference(payment.reference || ""); setReversalKey(crypto.randomUUID()); }}>{salesText.reversePayment}</Button>}</TableCell></TableRow>; })}{(!salePayments.isLoading && !(salePayments.data?.length)) && <EmptyRow colSpan={7} text={l.noRows} />}</TableBody></Table>
            {isAdmin && selectedPayment && <div className="rounded-lg border p-3"><h4 className="mb-2 font-semibold">{salesText.reversePayment} · {value(selectedPayment.document_number)}</h4><p className="mb-3 text-xs text-muted-foreground">{salesText.remainingReversible}: {money(Number(selectedPayment.remaining_reversible_dt ?? selectedPayment.amount_dt))}</p><form className="grid gap-3 md:grid-cols-4" onSubmit={(e) => { e.preventDefault(); if (window.confirm(salesText.reverseConfirm)) reversePayment.mutate(); }}><label className="grid gap-1 text-sm font-medium">{salesText.reversalDate}<input required type="date" value={reversalDate} onChange={(e) => { setReversalDate(e.target.value); setReversalKey(crypto.randomUUID()); }} className="h-10 rounded-lg border bg-background px-3 font-normal" /></label><label className="grid gap-1 text-sm font-medium">{salesText.reverseAmount}<input required type="text" inputMode="decimal" placeholder="0,000" value={reversalAmount} onChange={(e) => { setReversalAmount(e.target.value); setReversalKey(crypto.randomUUID()); }} className="h-10 rounded-lg border bg-background px-3 font-normal" /></label><label className="grid gap-1 text-sm font-medium">{salesText.reversalEvidence}<input maxLength={120} value={reversalEvidenceReference} onChange={(e) => { setReversalEvidenceReference(e.target.value); setReversalKey(crypto.randomUUID()); }} className="h-10 rounded-lg border bg-background px-3 font-normal" /></label><label className="grid gap-1 text-sm font-medium">{salesText.reverseReason}<input required minLength={5} maxLength={500} value={reversalReason} onChange={(e) => { setReversalReason(e.target.value); setReversalKey(crypto.randomUUID()); }} className="h-10 rounded-lg border bg-background px-3 font-normal" /></label><div className="md:col-span-4 flex gap-2"><Button type="submit" disabled={reversePayment.isPending || !(parseTndInputToMillimes(reversalAmount) > 0) || parseTndInputToMillimes(reversalAmount) > Math.round((Number(selectedPayment.amount_dt) - (paymentReversals.data ?? []).filter((item) => item.payment_id === selectedPayment.id).reduce((sum, item) => sum + Number(item.amount_dt), 0)) * 1000) || reversalReason.trim().length < 5}>{salesText.reversePayment}</Button><Button type="button" variant="outline" onClick={() => setSelectedPaymentForReversal("")}>{lang === "ar" ? "إلغاء" : "Annuler"}</Button></div></form></div>}
            <div className="pt-2"><h4 className="mb-2 text-sm font-semibold">{salesText.reversalHistory}</h4><Table><TableHeader><TableRow><TableHead>{salesText.reversalNumber}</TableHead><TableHead>{salesText.invoiceNo}</TableHead><TableHead>{salesText.paymentDate}</TableHead><TableHead>{salesText.reverseAmount}</TableHead><TableHead>{salesText.reverseReason}</TableHead><TableHead>{l.status}</TableHead></TableRow></TableHeader><TableBody>{(paymentReversals.data ?? []).map((item) => <TableRow key={item.id}><TableCell className="font-mono font-bold text-stone-900">{purchaseCodeDisplay(item.document_number)}</TableCell><TableCell>{purchaseCodeDisplay(item.original_payment_number)}</TableCell><TableCell>{date(item.created_at)}</TableCell><TableCell>{money(item.amount_dt)}</TableCell><TableCell>{value(item.reason)}</TableCell><TableCell>{value(item.status)}</TableCell></TableRow>)}{(!paymentReversals.isLoading && !(paymentReversals.data?.length)) && <EmptyRow colSpan={11} text={l.noRows} />}</TableBody></Table></div>
          </div>}
        </CardContent></Card>
      </div>}

      {tab === "laboratory" && <QrScanDialog open={qualityQrScanOpen} onClose={() => setQualityQrScanOpen(false)} onScan={handleQualityQrScan} />}
      <style>{`.gs-suppliers-compact { font-size: 12px; }
        .gs-suppliers-compact > * { gap: 0.65rem !important; }
        .gs-suppliers-compact .rounded-2xl { border-radius: 0.75rem !important; }
        .gs-suppliers-compact .shadow-sm { box-shadow: 0 1px 2px rgb(0 0 0 / 0.05) !important; }
        .gs-suppliers-compact .p-6 { padding: 0.75rem !important; }
        .gs-suppliers-compact .p-5 { padding: 0.65rem !important; }
        .gs-suppliers-compact .p-4 { padding: 0.6rem !important; }
        .gs-suppliers-compact .px-5 { padding-left: 0.65rem !important; padding-right: 0.65rem !important; }
        .gs-suppliers-compact .py-4 { padding-top: 0.45rem !important; padding-bottom: 0.45rem !important; }
        .gs-suppliers-compact .space-y-5 > :not([hidden]) ~ :not([hidden]) { margin-top: 0.65rem !important; }
        .gs-suppliers-compact .space-y-3 > :not([hidden]) ~ :not([hidden]) { margin-top: 0.5rem !important; }
        .gs-suppliers-compact .text-3xl { font-size: 1.35rem !important; line-height: 1.7rem !important; }
        .gs-suppliers-compact .text-2xl { font-size: 1.15rem !important; line-height: 1.5rem !important; }
        .gs-suppliers-compact .text-lg { font-size: 0.95rem !important; line-height: 1.35rem !important; }
        .gs-suppliers-compact input, .gs-suppliers-compact select { height: 2rem !important; font-size: 0.75rem !important; padding-top: 0.25rem !important; padding-bottom: 0.25rem !important; }
        .gs-suppliers-compact button { font-size: 0.75rem !important; }
        .gs-suppliers-compact table { font-size: 0.68rem !important; }
        .gs-suppliers-compact th, .gs-suppliers-compact td { padding: 0.35rem 0.4rem !important; white-space: nowrap; }
        .gs-suppliers-compact .print-sheet { font-size: 12px !important; }
        @media print { .gs-suppliers-compact .print-sheet { font-size: 12px !important; } }
        .commercial-embedded-stock > :not([data-embedded-stock-section]) { display: none !important; }
        .commercial-embedded-stock [data-embedded-stock-section] { display: block; }
        @media print {
        body * { visibility: hidden !important; }
        .oil-purchase-statement-print, .oil-purchase-statement-print * { visibility: visible !important; }
        .oil-purchase-statement-print { position: absolute !important; inset: 0 !important; width: 100% !important; margin: 0 !important; padding: 8mm !important; background: #fff !important; color: #111 !important; }
        .oil-purchase-statement-no-print { display: none !important; }
        .oil-purchase-statement-print table { width: 100% !important; min-width: 0 !important; table-layout: fixed !important; font-size: 8pt !important; border-collapse: collapse !important; }
        .oil-purchase-statement-print th, .oil-purchase-statement-print td { padding: 5px !important; border: 1px solid #d6d3d1 !important; color: #111 !important; }
        .oil-purchase-statement-print tr { break-inside: avoid !important; }
        .oil-purchase-statement-print .rounded-lg { border: 1px solid #d6d3d1 !important; background: #f8fafc !important; }
        @page { size: A4 portrait; margin: 5mm !important; }
      /* Print only the customer olive/oil purchase receipt. Avoid :has() so the
         receipt remains printable in browsers/print previews with limited selector support. */
      .oil-purchase-receipt-print,
      .oil-purchase-receipt-print * { visibility: visible !important; }
      .oil-purchase-receipt-print { display: block !important; position: absolute !important; inset: 0 !important; width: 100% !important; margin: 0 !important; padding: 8mm !important; border: 0 !important; border-radius: 0 !important; box-shadow: none !important; background: #fff !important; color: #111 !important; }
      .oil-purchase-receipt-print .no-print { display: none !important; }
      /* Hide the customer statement only while a purchase receipt is being printed.
         Otherwise this rule overrides the statement's own print visibility and creates a blank page. */
      body:has(.oil-purchase-receipt-print) .oil-purchase-statement-print,
      body:has(.oil-purchase-receipt-print) .oil-purchase-statement-print * { visibility: hidden !important; }
      body:has(.supplier-olive-qr-label-print) .oil-purchase-statement-print,
      body:has(.supplier-olive-qr-label-print) .oil-purchase-statement-print * { visibility: hidden !important; }
      }
         @page supplier-olive-qr-label { size: 50mm 50mm; margin: 0; }
         .supplier-olive-qr-label-print { display: none; }
         @media print {
           body:has(.supplier-olive-qr-label-print) * { visibility: hidden !important; }
           body:has(.supplier-olive-qr-label-print) .supplier-olive-qr-label-print, body:has(.supplier-olive-qr-label-print) .supplier-olive-qr-label-print * { visibility: visible !important; }
           body:has(.supplier-olive-qr-label-print) .supplier-olive-qr-label-print { display: flex !important; position: fixed !important; page: supplier-olive-qr-label; top: 0 !important; left: 0 !important; width: 50mm !important; height: 50mm !important; box-sizing: border-box !important; padding: 1.5mm !important; margin: 0 !important; flex-direction: column !important; align-items: center !important; justify-content: center !important; gap: 1mm !important; background: #fff !important; color: #000 !important; overflow: hidden !important; break-after: avoid !important; page-break-after: avoid !important; }
            body:has(.supplier-olive-qr-label-print) .oil-purchase-receipt-print,
            body:has(.supplier-olive-qr-label-print) .oil-purchase-receipt-print * { display: none !important; visibility: hidden !important; }
           .supplier-olive-qr-label-print .supplier-olive-qr-label-code { display: block !important; width: 40mm !important; height: 40mm !important; flex: 0 0 40mm !important; }
           .supplier-olive-qr-label-print span { color: #000 !important; font-family: monospace !important; font-size: 8pt !important; font-weight: 700 !important; line-height: 1 !important; white-space: nowrap !important; }
         }
      `}
</style>

    </div>
  );
}