import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, Edit3, Eye, RotateCcw, Save, X } from "lucide-react";
import { apiGet, apiPut } from "@/lib/api";

type EditRule = {
  backgroundColor?: string;
  color?: string;
  fontSize?: string;
  borderRadius?: string;
  translateX?: number;
  translateY?: number;
  display?: "none" | "block";
  text?: string;
};
type RuleMap = Record<string, EditRule>;
type Draft = EditRule & { selector: string; label: string };

const STORAGE_KEY = "oroverde-visual-edits-v1";

function readRules(): RuleMap {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
    return value && typeof value === "object" ? value as RuleMap : {};
  } catch {
    return {};
  }
}

function selectorFor(element: HTMLElement): string {
  const parts: string[] = [];
  const main = document.querySelector("main");
  let node: HTMLElement | null = element;
  while (node && node !== main && node !== document.body && parts.length < 10) {
    let part = node.tagName.toLowerCase();
    if (node.id) {
      part = "#" + CSS.escape(node.id);
    } else if (node.dataset.testid) {
      part = '[data-testid="' + node.dataset.testid.replace(/"/g, '\\"') + '"]';
    } else {
      const stableAttribute = node.getAttribute("aria-label") || node.getAttribute("title") || node.getAttribute("name");
      if (stableAttribute) {
        const attribute = node.hasAttribute("aria-label") ? "aria-label" : node.hasAttribute("title") ? "title" : "name";
        part += "[" + attribute + '="' + stableAttribute.replace(/"/g, '\\"') + '"]';
      } else if (node.classList.length) {
        // Utility classes are more stable across renders than positional selectors.
        part += Array.from(node.classList).map((name) => "." + CSS.escape(name)).join("");
      }
    }
    const parent: HTMLElement | null = node.parentElement;
    if (parent) {
      const matches = Array.from(parent.children).filter((child) => {
        if (child.tagName !== node!.tagName) return false;
        if (part.startsWith("#") || part.startsWith("[data-testid=") || part.includes("[aria-label=") || part.includes("[title=") || part.includes("[name=")) {
          return child.matches(part);
        }
        const childPart = child.tagName.toLowerCase() + Array.from(child.classList).map((name) => "." + CSS.escape(name)).join("");
        return childPart === part;
      });
      if (matches.length > 1) part += ":nth-of-type(" + (Array.from(parent.children).filter((child) => child.tagName === node!.tagName).indexOf(node) + 1) + ")";
    }
    parts.unshift(part);
    node = parent;
  }
  return "main > " + parts.join(" > ");
}

function applyRule(element: HTMLElement, rule: EditRule) {
  if (rule.backgroundColor !== undefined) element.style.setProperty("background-color", rule.backgroundColor);
  if (rule.color !== undefined) element.style.setProperty("color", rule.color);
  if (rule.fontSize !== undefined) element.style.setProperty("font-size", rule.fontSize);
  if (rule.borderRadius !== undefined) element.style.setProperty("border-radius", rule.borderRadius);
  if (rule.translateX !== undefined || rule.translateY !== undefined) {
    element.style.setProperty("transform", "translate(" + (rule.translateX || 0) + "px, " + (rule.translateY || 0) + "px)");
  }
  if (rule.display !== undefined) element.style.setProperty("display", rule.display);
  if (rule.text !== undefined && element.children.length === 0 && element.textContent !== rule.text) element.textContent = rule.text;
}

function applyAllRules(rules: RuleMap) {
  for (const [key, rule] of Object.entries(rules)) {
    const splitAt = key.indexOf("::");
    if (splitAt < 0 || key.slice(0, splitAt) !== window.location.pathname) continue;
    try {
      const element = document.querySelector<HTMLElement>(key.slice(splitAt + 2));
      if (element) applyRule(element, rule);
    } catch {
      // Ignore stale selectors after a page's structure changes.
    }
  }
}

export default function VisualEditor() {
  const [enabled, setEnabled] = useState(false);
  const [rules, setRules] = useState<RuleMap>(() => readRules());
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saved, setSaved] = useState(false);
  const [remoteReady, setRemoteReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const selectedRef = useRef<HTMLElement | null>(null);
  const draftRef = useRef<Draft | null>(null);
  draftRef.current = draft;
  const key = useMemo(() => draft ? window.location.pathname + "::" + draft.selector : "", [draft]);

  useEffect(() => {
    let active = true;
    apiGet<{ rules?: RuleMap; revision?: number }>("/visual-editor")
      .then((data) => {
        if (!active) return;
        const remoteRules = data.rules && typeof data.rules === "object" ? data.rules : {};
        setRules(remoteRules);
        localStorage.setItem(STORAGE_KEY, JSON.stringify(remoteRules));
        setRemoteReady(true);
      })
      .catch(() => {
        if (!active) return;
        setSaveError("Impossible de charger les réglages partagés. Vérifiez la connexion.");
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    applyAllRules(rules);
    const observer = new MutationObserver(() => applyAllRules(rules));
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [rules]);

  const updateDraft = useCallback((patch: Partial<Draft>) => {
    setDraft((current) => {
      if (!current) return current;
      const next = { ...current, ...patch };
      if (selectedRef.current) applyRule(selectedRef.current, next);
      setSaved(false);
      return next;
    });
  }, []);

  useEffect(() => {
    if (!enabled) return;
    let drag: { x: number; y: number; originX: number; originY: number } | null = null;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      const selected = selectedRef.current;
      if (!(target instanceof HTMLElement) || target.closest("[data-visual-editor]") || !selected) return;
      if (target !== selected && !selected.contains(target)) return;
      drag = { x: event.clientX, y: event.clientY, originX: draftRef.current?.translateX || 0, originY: draftRef.current?.translateY || 0 };
      event.preventDefault();
    };
    const onPointerMove = (event: PointerEvent) => {
      if (!drag) return;
      const nextX = drag.originX + event.clientX - drag.x;
      const nextY = drag.originY + event.clientY - drag.y;
      setDraft((current) => {
        if (!current) return current;
        const next = { ...current, translateX: nextX, translateY: nextY };
        if (selectedRef.current) applyRule(selectedRef.current, next);
        setSaved(false);
        return next;
      });
    };
    const onPointerUp = () => { drag = null; };
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("pointermove", onPointerMove, true);
    document.addEventListener("pointerup", onPointerUp, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("pointermove", onPointerMove, true);
      document.removeEventListener("pointerup", onPointerUp, true);
    };
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return;
    const onClick = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof HTMLElement) || target.closest("[data-visual-editor]")) return;
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      const element = target.closest<HTMLElement>("main *") || target;
      selectedRef.current = element;
      const computed = window.getComputedStyle(element);
      const selector = selectorFor(element);
      const existing = rules[window.location.pathname + "::" + selector] || {};
      setDraft({
        selector,
        label: element.tagName.toLowerCase() + (element.dataset.testid ? " · " + element.dataset.testid : ""),
        backgroundColor: existing.backgroundColor ?? (computed.backgroundColor === "rgba(0, 0, 0, 0)" ? "" : computed.backgroundColor),
        color: existing.color ?? computed.color,
        fontSize: existing.fontSize ?? computed.fontSize,
        borderRadius: existing.borderRadius ?? computed.borderRadius,
        translateX: existing.translateX ?? 0,
        translateY: existing.translateY ?? 0,
        display: existing.display,
        text: existing.text ?? (element.children.length === 0 ? element.textContent || "" : undefined),
      });
      setSaved(false);
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [enabled, rules]);

  const save = async () => {
    if (!draft || !remoteReady || saving) return;
    const next = { ...rules, [key]: {
      backgroundColor: draft.backgroundColor,
      color: draft.color,
      fontSize: draft.fontSize,
      borderRadius: draft.borderRadius,
      translateX: draft.translateX,
      translateY: draft.translateY,
      display: draft.display,
      text: draft.text,
    } };
    setSaving(true);
    setSaveError("");
    try {
      await apiPut("/visual-editor", { rules: next });
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      setRules(next);
      setSaved(true);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "Échec de l’enregistrement partagé.");
      setSaved(false);
    } finally {
      setSaving(false);
    }
  };

  const undo = async () => {
    if (!remoteReady || saving) return;
    const next = { ...rules };
    delete next[key];
    setSaving(true);
    setSaveError("");
    try {
      await apiPut("/visual-editor", { rules: next });
      setRules(next);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      selectedRef.current = null;
      setDraft(null);
      setSaved(false);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "Échec de l’annulation.");
    } finally {
      setSaving(false);
    }
  };

  const field = (label: string, value: string | number | undefined, onChange: (value: string) => void, type = "text") => (
    <label className="block space-y-1 text-xs font-semibold text-stone-700">
      <span>{label}</span>
      <input type={type} value={value ?? ""} onChange={(event) => onChange(event.target.value)} className="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-2 text-sm font-normal text-stone-900" />
    </label>
  );

  return (
    <>
      <div data-visual-editor className="fixed bottom-24 right-4 z-[90]">
        {!enabled ? (
          <button type="button" onClick={() => setEnabled(true)} className="flex items-center gap-2 rounded-full bg-indigo-700 px-4 py-3 text-sm font-bold text-white shadow-xl hover:bg-indigo-800" title="Activer l’édition visuelle">
            <Edit3 className="size-4" /> Modifier la page
          </button>
        ) : (
          <div className="w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-indigo-200 bg-white text-stone-900 shadow-2xl">
            <div className="flex items-center justify-between bg-indigo-800 px-4 py-3 text-white">
              <div className="flex items-center gap-2 font-bold"><Edit3 className="size-4" /> Édition visuelle</div>
              <button type="button" onClick={() => { setEnabled(false); setDraft(null); selectedRef.current = null; }} aria-label="Fermer"><X className="size-4" /></button>
            </div>
            <div className="space-y-3 p-4">
              <p className="text-xs text-stone-600">Cliquez sur un élément pour le sélectionner, puis faites-le glisser pour le déplacer. Les changements sont visuels, enregistrés sur le serveur et partagés entre appareils. Ils ne modifient aucune opération ni donnée financière.</p>
              {draft ? (
                <>
                  <div className="rounded-lg bg-indigo-50 px-3 py-2 text-xs font-bold text-indigo-900">Élément : {draft.label}</div>
                  {draft.text !== undefined && field("Texte", draft.text, (text) => updateDraft({ text }))}
                  <div className="grid grid-cols-2 gap-2">
                    {field("Couleur du texte", draft.color, (color) => updateDraft({ color }), "color")}
                    {field("Couleur du fond", draft.backgroundColor, (backgroundColor) => updateDraft({ backgroundColor }), "color")}
                    {field("Taille du texte (px)", Number.parseFloat(draft.fontSize || "16"), (v) => updateDraft({ fontSize: v ? v + "px" : "" }), "number")}
                    {field("Coins arrondis (px)", Number.parseFloat(draft.borderRadius || "0"), (v) => updateDraft({ borderRadius: v ? v + "px" : "" }), "number")}
                    {field("Déplacement horizontal (px)", draft.translateX, (v) => updateDraft({ translateX: Number(v) }), "number")}
                    {field("Déplacement vertical (px)", draft.translateY, (v) => updateDraft({ translateY: Number(v) }), "number")}
                  </div>
                  <label className="flex items-center gap-2 text-xs font-semibold text-stone-700">
                    <input type="checkbox" checked={draft.display === "none"} onChange={(event) => updateDraft({ display: event.target.checked ? "none" : "block" })} />
                    Masquer cet élément
                  </label>
                  <div className="flex gap-2">
                    <button type="button" disabled={!remoteReady || saving} onClick={save} className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-emerald-700 px-3 py-2 text-sm font-bold text-white disabled:opacity-50"><Save className="size-4" /> {saving ? "Enregistrement…" : "Enregistrer"}</button>
                    <button type="button" onClick={undo} className="flex items-center gap-1 rounded-lg border border-stone-300 px-3 py-2 text-sm font-semibold"><RotateCcw className="size-4" /> Annuler</button>
                  </div>
                  {!remoteReady && !saveError && <p className="text-xs text-stone-500">Chargement des réglages partagés…</p>}
                  {saved && <p className="flex items-center gap-1 text-xs font-semibold text-emerald-700"><Check className="size-3.5" /> Enregistré sur le serveur — visible sur les autres appareils</p>}
                  {saveError && <p role="alert" className="text-xs font-semibold text-red-700">{saveError}</p>}
                </>
              ) : (
                <div className="rounded-lg border border-dashed border-stone-300 p-4 text-center text-sm text-stone-500"><Eye className="mx-auto mb-2 size-5" /> Sélectionnez un texte, une carte ou un bloc sur la page.</div>
              )}
              <button type="button" onClick={() => { setEnabled(false); setDraft(null); selectedRef.current = null; }} className="w-full rounded-lg border border-stone-300 px-3 py-2 text-xs font-semibold text-stone-700">Terminer</button>
            </div>
          </div>
        )}
      </div>
      {enabled && <div className="pointer-events-none fixed inset-0 z-[80] border-2 border-indigo-400/40" />}
    </>
  );
}
