"use client";

import { useState, useEffect, useMemo, useRef } from "react";
import {
  supabase,
  getProcesses,
  createProcess,
  updateProcess,
  deleteProcess,
  getActivity,
  addActivity,
  autoDeleteLiberated,
  subscribeToProcesses,
  subscribeToActivity,
  getClientSpecifics,
  createClientSpecific,
  updateClientSpecific,
  deleteClientSpecific,
  subscribeToClientSpecifics,
  getMinutas,
  createMinuta,
  updateMinuta,
  deleteMinuta,
  subscribeToMinutas,
} from "@/lib/supabase";
import type { ContainerProcess, ActivityLog, Stage, ClientSpecific, ClientNote, Minuta } from "@/lib/supabase";

const AUTO_DELETE_MS = 2 * 60 * 60 * 1000;
// Datas no fuso local (antes usava UTC e depois das 21h virava o dia seguinte)
const localISO = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const today = () => localISO(new Date());
const tomorrow = () => { const d = new Date(); d.setDate(d.getDate() + 1); return localISO(d); };
const daysUntil = (d: string) => Math.round((new Date(d + "T12:00:00").getTime() - new Date(today() + "T12:00:00").getTime()) / 86400000);
const weekdayLabel = (d: string) => { const s = new Date(d + "T12:00:00").toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "2-digit", year: "numeric" }); return s.charAt(0).toUpperCase() + s.slice(1); };
const isToday = (d: string | null) => d === today();
const isTomorrow = (d: string | null) => d === tomorrow();
const isUrgent = (d: string | null) => isToday(d) || isTomorrow(d);
const isPast = (d: string | null) => { if (!d) return false; return d < today(); };
const STAGES: { key: Stage; label: string; icon: string; color: string; bg: string }[] = [
  { key: "sem_container", label: "Sem Container", icon: "📭", color: "#dc2626", bg: "#fef2f2" },
  { key: "contato_terminal", label: "Contato Terminal", icon: "📞", color: "#7c3aed", bg: "#f5f3ff" },
  { key: "aguardando", label: "Aguard. Estratégia", icon: "⏳", color: "#db2777", bg: "#fdf2f8" },
  { key: "aguardando_data_liberacao", label: "Aguard. Data Liberação", icon: "📅", color: "#0891b2", bg: "#ecfeff" },
  { key: "aguardando_vistoria", label: "Aguard. Vistoria", icon: "🔍", color: "#f59e0b", bg: "#fffbeb" },
  { key: "aguardando_retirada", label: "Aguard. Retirada", icon: "🚚", color: "#ea580c", bg: "#fff7ed" },
  { key: "liberado", label: "Liberado", icon: "✅", color: "#059669", bg: "#ecfdf5" },
  { key: "concluido", label: "Concluído", icon: "📦", color: "#0284c7", bg: "#f0f9ff" },
];
const CTYPES = ["20' Dry","40' Dry","40' HC","20' Reefer","40' Reefer","20' OT","40' OT","20' FR","40' FR"];
interface AppUser { email: string; name: string; role: "admin" | "user"; }
const fd = (d: string | null) => { if (!d) return "—"; return new Date(d + "T12:00:00").toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit" }); };
const ff = (d: string | null) => { if (!d) return "—"; return new Date(d + "T12:00:00").toLocaleDateString("pt-BR"); };
const ago = (iso: string) => { const m = Math.floor((Date.now() - new Date(iso).getTime()) / 60000); if (m < 1) return "agora"; if (m < 60) return m+"min"; const h = Math.floor(m / 60); if (h < 24) return h+"h"; return Math.floor(h / 24)+"d"; };
const dateColor = (d: string | null) => { if (!d) return "#b0b0b0"; if (isPast(d)) return "#dc2626"; if (isToday(d)) return "#dc2626"; if (isTomorrow(d)) return "#ea580c"; return "#1a1a2e"; };
const dateLabel = (d: string | null) => { if (!d) return ""; if (isPast(d)) return "ATRASADO"; if (isToday(d)) return "HOJE"; if (isTomorrow(d)) return "AMANHÃ"; return ""; };
const normName = (s: string) => (s || "").trim().toLowerCase();

const IX = () => <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>;
const IPlus = () => <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>;
const ISearch = () => <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>;
const ITrash = () => <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2"/></svg>;
const IEdit = () => <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>;
const IDown = () => <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>;
const ILog = () => <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>;
const IOut = () => <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>;
const IAlert = () => <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>;
const IChev = ({ d = "down" }: { d?: string }) => <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" style={{ transform: d === "up" ? "rotate(180deg)" : "none", transition: "0.2s" }}><polyline points="6 9 12 15 18 9"/></svg>;
const IMenu = () => <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg>;
const IShield = () => <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>;
const ITimer = () => <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2 2"/><path d="M5 3L2 6"/><path d="M22 6l-3-3"/><line x1="12" y1="1" x2="12" y2="3"/></svg>;
const IStar = () => <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>;
const IDoc = () => <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="13" y2="17"/></svg>;
const IBox = () => <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 16V8a2 2 0 00-1-1.73l-7-4a2 2 0 00-2 0l-7 4A2 2 0 003 8v8a2 2 0 001 1.73l7 4a2 2 0 002 0l7-4A2 2 0 0021 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/></svg>;
const ICheck = () => <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>;
const IUndo = () => <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 102.13-9.36L1 10"/></svg>;
const IUsers = () => <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 00-3-3.87"/><path d="M16 3.13a4 4 0 010 7.75"/></svg>;

const ip: React.CSSProperties = { width: "100%", padding: "10px 14px", fontSize: 14, border: "2px solid #e2e2ea", borderRadius: 10, background: "#fff", color: "#1a1a2e", outline: "none", fontFamily: "'Nunito',sans-serif", boxSizing: "border-box", fontWeight: 600 };
const sl: React.CSSProperties = { ...ip, cursor: "pointer" };

function Modal({ open, onClose, title, children, w = 560 }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode; w?: number }) {
  if (!open) return null;
  return (<div onClick={onClose} style={{ position: "fixed", inset: 0, zIndex: 2000, background: "rgba(0,0,0,0.3)", backdropFilter: "blur(6px)", display: "flex", alignItems: "center", justifyContent: "center", padding: 12 }}><div onClick={e => e.stopPropagation()} style={{ background: "#fff", borderRadius: 20, width: "100%", maxWidth: w, maxHeight: "92vh", overflow: "auto", boxShadow: "0 24px 64px rgba(0,0,0,0.15)", animation: "mIn .22s cubic-bezier(.16,1,.3,1)" }}><div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "18px 24px", borderBottom: "2px solid #f0f0f4" }}><h2 style={{ margin: 0, fontSize: 17, fontWeight: 800, color: "#1a1a2e" }}>{title}</h2><button onClick={onClose} style={{ background: "none", border: "none", color: "#aaa", cursor: "pointer", padding: 4, borderRadius: 8, display: "flex" }}><IX /></button></div><div style={{ padding: "20px 24px" }}>{children}</div></div></div>);
}
function Fl({ label, children, span }: { label: string; children: React.ReactNode; span?: boolean }) {
  return (<div style={{ gridColumn: span ? "1/-1" : undefined }}><label style={{ display: "block", fontSize: 11, fontWeight: 800, color: "#555", marginBottom: 5, textTransform: "uppercase", letterSpacing: ".06em" }}>{label}</label>{children}</div>);
}

// ══════════ INSTALAR APP (celular / computador) ══════════
// O navegador dispara "beforeinstallprompt" uma vez, às vezes antes da tela montar: guardamos aqui.
let deferredInstall: any = null;
const installListeners = new Set<() => void>();
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e: any) => { e.preventDefault(); deferredInstall = e; installListeners.forEach(f => f()); });
  window.addEventListener("appinstalled", () => { deferredInstall = null; installListeners.forEach(f => f()); });
}
const isStandalone = () => typeof window !== "undefined" && (window.matchMedia?.("(display-mode: standalone)").matches || (navigator as any).standalone === true);
const isIOS = () => typeof navigator !== "undefined" && (/iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));
const isMobile = () => typeof navigator !== "undefined" && /android|iphone|ipad|ipod|mobile/i.test(navigator.userAgent);

function InstallApp({ variant }: { variant: "login" | "header" | "banner" }) {
  const [, force] = useState(0);
  const [ready, setReady] = useState(false);
  const [help, setHelp] = useState(false);
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    setReady(true);
    const f = () => force(x => x + 1); installListeners.add(f);
    try { if (variant === "banner" && localStorage.getItem("install-banner-off") === "1") setHidden(true); } catch {}
    return () => { installListeners.delete(f); };
  }, [variant]);
  if (!ready || isStandalone() || hidden) return null;
  if (variant === "banner" && !isMobile()) return null;
  if (variant === "header" && !deferredInstall) return null; // no computador só aparece quando o navegador permite instalar

  const install = async () => {
    if (deferredInstall) { try { deferredInstall.prompt(); await deferredInstall.userChoice; } catch {} deferredInstall = null; force(x => x + 1); return; }
    setHelp(true);
  };
  const ios = isIOS();
  const helpModal = (
    <Modal open={help} onClose={() => setHelp(false)} title="📲 Instalar o Interação" w={420}>
      {ios ? (
        <ol style={{ paddingLeft: 20, fontSize: 14, color: "#444", fontWeight: 600, lineHeight: 1.9 }}>
          <li>Abra este site no <b>Safari</b>.</li>
          <li>Toque em <b>Compartilhar</b> (o quadrado com a seta para cima ⬆️).</li>
          <li>Role e toque em <b>Adicionar à Tela de Início</b>.</li>
          <li>Toque em <b>Adicionar</b>. O ícone do Interação aparece junto com os outros apps.</li>
        </ol>
      ) : (
        <ol style={{ paddingLeft: 20, fontSize: 14, color: "#444", fontWeight: 600, lineHeight: 1.9 }}>
          <li>Abra este site no <b>Chrome</b>.</li>
          <li>Toque no menu <b>⋮</b> (canto de cima, à direita).</li>
          <li>Toque em <b>Instalar app</b> ou <b>Adicionar à tela inicial</b>.</li>
          <li>Confirme em <b>Instalar</b>. O ícone do Interação aparece junto com os outros apps.</li>
        </ol>
      )}
      <button onClick={() => setHelp(false)} style={{ width: "100%", marginTop: 16, padding: 12, borderRadius: 10, background: "linear-gradient(135deg,#6366f1,#8b5cf6)", border: "none", color: "#fff", fontSize: 14, fontWeight: 800, cursor: "pointer" }}>Entendi</button>
    </Modal>
  );

  if (variant === "login") return (<>
    <button onClick={install} style={{ width: "100%", padding: "12px", borderRadius: 12, marginTop: 10, background: "#fff", border: "2px solid #e0e0f0", color: "#6366f1", fontSize: 14, fontWeight: 800, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}>📲 Instalar app no {isMobile() ? "celular" : "computador"}</button>
    {helpModal}
  </>);
  if (variant === "header") return (<>
    <button onClick={install} title="Instalar o Interação como app" style={{ display: "flex", alignItems: "center", gap: 4, padding: "8px 14px", borderRadius: 10, background: "#fff", border: "2px solid #e0e0f0", color: "#6366f1", fontSize: 12, fontWeight: 800, cursor: "pointer" }}>📲 Instalar app</button>
    {helpModal}
  </>);
  return (<>
    <div className="mob" style={{ margin: "12px 20px 0", display: "flex", alignItems: "center", gap: 10, padding: "10px 12px", borderRadius: 12, background: "linear-gradient(135deg,#eef2ff,#f5f3ff)", border: "2px solid #ddd8ff" }}>
      <span style={{ fontSize: 20 }}>📲</span>
      <span style={{ flex: 1, fontSize: 13, fontWeight: 700, color: "#4338ca" }}>Instale o Interação no celular</span>
      <button onClick={install} style={{ padding: "7px 14px", borderRadius: 9, background: "linear-gradient(135deg,#6366f1,#8b5cf6)", border: "none", color: "#fff", fontSize: 12, fontWeight: 800, cursor: "pointer" }}>Instalar</button>
      <button onClick={() => { setHidden(true); try { localStorage.setItem("install-banner-off", "1"); } catch {} }} title="Fechar" style={{ background: "none", border: "none", color: "#a5b4fc", cursor: "pointer", fontSize: 18, lineHeight: 1, padding: 2 }}>×</button>
    </div>
    {helpModal}
  </>);
}

function LoginScreen({ onLogin }: { onLogin: (u: AppUser) => void }) {
  const [email, setEmail] = useState(""); const [pass, setPass] = useState(""); const [err, setErr] = useState(""); const [loading, setLoading] = useState(false); const [show, setShow] = useState(false);
  useEffect(() => { setTimeout(() => setShow(true), 80); }, []);
  const go = async () => { setLoading(true); setErr(""); try { const { data, error } = await supabase.from("users").select("*").eq("email", email.trim().toLowerCase()).eq("password_hash", pass).single(); if (error || !data) setErr("E-mail ou senha incorretos"); else onLogin({ email: data.email, name: data.name, role: data.role }); } catch { setErr("Erro de conexão"); } setLoading(false); };
  return (<div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: "linear-gradient(155deg,#f2f4f8,#eaecf5,#f5f1f8)" }}><div style={{ width: "100%", maxWidth: 400, background: "#fff", borderRadius: 24, padding: "44px 40px", boxShadow: "0 20px 60px rgba(0,0,0,0.08)", opacity: show ? 1 : 0, transform: show ? "none" : "translateY(16px)", transition: "all .5s cubic-bezier(.16,1,.3,1)", margin: 16 }}><div style={{ textAlign: "center", marginBottom: 32 }}><div style={{ fontSize: 30, fontWeight: 900, letterSpacing: "-.04em", color: "#1a1a2e" }}>Inter<span style={{ color: "#6366f1" }}>ação</span></div><p style={{ fontSize: 13, color: "#999", marginTop: 6 }}>Controle de Liberação de Contêineres</p></div><div style={{ marginBottom: 16 }}><label style={{ display: "block", fontSize: 11, fontWeight: 800, color: "#555", marginBottom: 5, textTransform: "uppercase" }}>E-mail</label><input value={email} onChange={e => setEmail(e.target.value)} onKeyDown={e => e.key === "Enter" && go()} placeholder="seu@email.com" style={{ ...ip, padding: "12px 16px" }} /></div><div style={{ marginBottom: 8 }}><label style={{ display: "block", fontSize: 11, fontWeight: 800, color: "#555", marginBottom: 5, textTransform: "uppercase" }}>Senha</label><input type="password" value={pass} onChange={e => setPass(e.target.value)} onKeyDown={e => e.key === "Enter" && go()} placeholder="••••••••" style={{ ...ip, padding: "12px 16px" }} /></div>{err && <div style={{ display: "flex", alignItems: "center", gap: 6, padding: "10px 14px", borderRadius: 10, background: "#fef2f2", color: "#dc2626", fontSize: 13, fontWeight: 700, marginTop: 12 }}><IAlert />{err}</div>}<button onClick={go} disabled={loading} style={{ width: "100%", padding: "14px", borderRadius: 12, border: "none", marginTop: 18, background: "linear-gradient(135deg,#6366f1,#8b5cf6)", color: "#fff", fontSize: 15, fontWeight: 800, cursor: loading ? "wait" : "pointer", opacity: loading ? 0.7 : 1, boxShadow: "0 6px 24px rgba(99,102,241,0.3)" }}>{loading ? "Entrando..." : "Entrar"}</button><InstallApp variant="login" /><p style={{ textAlign: "center", fontSize: 11, color: "#ccc", marginTop: 20 }}>Inter Shipping © {new Date().getFullYear()}</p></div></div>);
}

function ProcessCard({ card, stgData, onEdit, onDelete, onChangeStage, autoMin }: { card: ContainerProcess; stgData: typeof STAGES[0]; onEdit: (c: ContainerProcess) => void; onDelete: (id: string) => void; onChangeStage: (id: string, s: Stage) => void; autoMin: number | null; }) {
  const [open, setOpen] = useState(false);
  const past = isPast(card.data_retirada); const todayFlag = isToday(card.data_retirada); const tomorrowFlag = isTomorrow(card.data_retirada);
  const dColor = dateColor(card.data_retirada); const dLabel = dateLabel(card.data_retirada);
  const dColorC = dateColor(card.data_carregamento); const dLabelC = dateLabel(card.data_carregamento);
  return (<div style={{ background: (past || todayFlag) ? "#fff5f5" : tomorrowFlag ? "#fffbeb" : "#fff", border: past ? "2px solid #dc2626" : todayFlag ? "2px solid #ef4444" : tomorrowFlag ? "2px solid #f59e0b" : "1px solid #e8e8ee", borderRadius: 16, marginBottom: 10, overflow: "hidden", borderLeft: past ? "6px solid #dc2626" : todayFlag ? "6px solid #ef4444" : tomorrowFlag ? "6px solid #f59e0b" : `6px solid ${stgData.color}`, transition: "box-shadow .2s" }} onMouseEnter={e => { (e.currentTarget as HTMLDivElement).style.boxShadow = "0 6px 24px rgba(0,0,0,0.07)"; }} onMouseLeave={e => { (e.currentTarget as HTMLDivElement).style.boxShadow = "none"; }}>
    <div onClick={() => setOpen(!open)} style={{ display: "flex", alignItems: "center", padding: "14px 18px", cursor: "pointer", gap: 12, flexWrap: "wrap" }}>
      {dLabel && <span style={{ padding: "4px 10px", borderRadius: 6, fontSize: 11, fontWeight: 900, letterSpacing: ".05em", background: past ? "#dc2626" : todayFlag ? "#ef4444" : "#f59e0b", color: "#fff", animation: (past || todayFlag) ? "pulse 1.5s infinite" : "none", flexShrink: 0 }}>{past ? "⚠️" : "🔥"} {dLabel}</span>}
      <span style={{ display: "inline-flex", alignItems: "center", gap: 4, padding: "5px 12px", borderRadius: 8, fontSize: 12, fontWeight: 800, background: stgData.bg, color: stgData.color, border: `2px solid ${stgData.color}30`, whiteSpace: "nowrap", flexShrink: 0 }}>{stgData.icon} {stgData.label}</span>
      <span style={{ fontSize: 17, fontWeight: 900, color: "#1a1a2e", flexShrink: 0, letterSpacing: "-.02em" }}>{card.exportador}</span>
      <span style={{ fontSize: 15, fontWeight: 800, color: stgData.color, fontFamily: "var(--fm)", flexShrink: 0 }}>{card.reserva}</span>
      <span style={{ fontSize: 13, fontWeight: 800, color: "#1a1a2e", background: "#f0f0f5", padding: "3px 10px", borderRadius: 6, flexShrink: 0 }}>{card.quantidade}× {card.tipo_container}</span>
      {card.transportadora && <span style={{ fontSize: 13, fontWeight: 700, color: "#444", flexShrink: 0 }}>🚛 {card.transportadora}</span>}
      {card.data_retirada && <span style={{ fontSize: 14, fontWeight: 900, color: dColor, fontFamily: "var(--fm)", flexShrink: 0, background: (past || todayFlag) ? "#fee2e2" : tomorrowFlag ? "#fff7ed" : "#f5f5f5", padding: "4px 10px", borderRadius: 7, border: (past || todayFlag) ? "1px solid #fca5a5" : "none" }}>📅 {fd(card.data_retirada)}</span>}
      {card.data_carregamento && <span style={{ fontSize: 12, fontWeight: 700, color: dColorC, fontFamily: "var(--fm)", flexShrink: 0, background: "#f0f5ff", padding: "3px 8px", borderRadius: 6 }}>🚢 {fd(card.data_carregamento)}{dLabelC && <span style={{ fontSize: 9, fontWeight: 900, marginLeft: 4, color: dColorC }}>{dLabelC}</span>}</span>}
      {card.stage === "liberado" && autoMin !== null && <span style={{ fontSize: 11, color: "#059669", fontFamily: "var(--fm)", background: "#ecfdf5", padding: "3px 8px", borderRadius: 6, fontWeight: 800, flexShrink: 0, display: "flex", alignItems: "center", gap: 3 }}><ITimer />{autoMin > 60 ? `${Math.floor(autoMin / 60)}h${autoMin % 60}m` : `${autoMin}min`}</span>}
      {card.referencia && <span style={{ fontSize: 12, fontWeight: 700, color: "#888", fontFamily: "var(--fm)", flexShrink: 0 }}>REF: {card.referencia}</span>}
      <div style={{ marginLeft: "auto", flexShrink: 0, display: "flex", alignItems: "center", gap: 6 }}>
        <button onClick={e => { e.stopPropagation(); onEdit(card); }} style={{ background: "#f0eeff", border: "1px solid #ddd8ff", color: "#6366f1", cursor: "pointer", padding: "6px 8px", borderRadius: 8, display: "flex" }} title="Editar"><IEdit /></button>
        <button onClick={e => { e.stopPropagation(); onDelete(card.id); }} style={{ background: "#fef2f2", border: "1px solid #fecaca", color: "#ef4444", cursor: "pointer", padding: "6px 8px", borderRadius: 8, display: "flex" }} title="Excluir"><ITrash /></button>
        <IChev d={open ? "up" : "down"} />
      </div>
    </div>
    {!open && card.comentarios && <div style={{ padding: "0 18px 10px", marginTop: -4 }}><span style={{ fontSize: 12, color: "#888", fontWeight: 600, fontStyle: "italic" }}>💬 {card.comentarios.length > 80 ? card.comentarios.slice(0, 80) + "…" : card.comentarios}</span></div>}
    {open && (<div style={{ padding: "0 18px 18px", borderTop: "2px solid #f0f0f5", animation: "fUp .18s ease" }}>
      {card.comentarios && <div style={{ margin: "14px 0", padding: "10px 14px", borderRadius: 10, background: "#f8f8fc", fontSize: 14, color: "#444", lineHeight: 1.6, borderLeft: "4px solid #6366f1", fontWeight: 600, whiteSpace: "pre-wrap" }}>💬 {card.comentarios}</div>}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: "10px 18px", padding: "12px 0 16px" }}>
        <div><div style={{ fontSize: 10, color: "#999", fontWeight: 800, textTransform: "uppercase", marginBottom: 3 }}>Transportadora</div><div style={{ fontSize: 15, color: "#1a1a2e", fontWeight: 700 }}>{card.transportadora || "—"}</div></div>
        <div><div style={{ fontSize: 10, color: "#999", fontWeight: 800, textTransform: "uppercase", marginBottom: 3 }}>Data Retirada</div><div style={{ fontSize: 15, color: dColor, fontWeight: 900 }}>{ff(card.data_retirada)} {dLabel && <span style={{ fontSize: 10, background: dColor, color: "#fff", padding: "1px 6px", borderRadius: 4, marginLeft: 4 }}>{dLabel}</span>}</div></div>
        <div><div style={{ fontSize: 10, color: "#999", fontWeight: 800, textTransform: "uppercase", marginBottom: 3 }}>Data Carregamento</div><div style={{ fontSize: 15, color: dColorC, fontWeight: 900 }}>{ff(card.data_carregamento)}</div></div>
        <div><div style={{ fontSize: 10, color: "#999", fontWeight: 800, textTransform: "uppercase", marginBottom: 3 }}>Referência</div><div style={{ fontSize: 15, color: "#1a1a2e", fontWeight: 700 }}>{card.referencia || "—"}</div></div>
        <div><div style={{ fontSize: 10, color: "#999", fontWeight: 800, textTransform: "uppercase", marginBottom: 3 }}>Criado por</div><div style={{ fontSize: 14, color: "#555", fontWeight: 600 }}>{card.created_by || "—"}</div></div>
        <div><div style={{ fontSize: 10, color: "#999", fontWeight: 800, textTransform: "uppercase", marginBottom: 3 }}>Quando</div><div style={{ fontSize: 14, color: "#555", fontWeight: 600 }}>{card.created_at ? ago(card.created_at) + " atrás" : "—"}</div></div>
      </div>
      <div style={{ marginBottom: 14 }}><div style={{ fontSize: 11, color: "#999", fontWeight: 800, textTransform: "uppercase", marginBottom: 8 }}>Mover para:</div><div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>{STAGES.map(s => (<button key={s.key} onClick={() => onChangeStage(card.id, s.key)} style={{ padding: "7px 14px", borderRadius: 9, fontSize: 12, fontWeight: 800, border: card.stage === s.key ? `3px solid ${s.color}` : "2px solid #e4e4ec", background: card.stage === s.key ? s.bg : "#fff", color: card.stage === s.key ? s.color : "#999", cursor: "pointer", display: "flex", alignItems: "center", gap: 4, transition: ".15s" }}>{s.icon} {s.label}</button>))}</div></div>
    </div>)}
  </div>);
}

// ══════════ CLIENTS MODAL ══════════
function ClientsModal({ open, onClose, clients, userName, onChanged }: { open: boolean; onClose: () => void; clients: ClientSpecific[]; userName: string; onChanged: () => void; }) {
  const [newClientName, setNewClientName] = useState("");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [newNoteText, setNewNoteText] = useState<Record<string, string>>({});
  const [editNameId, setEditNameId] = useState<string | null>(null);
  const [editNameValue, setEditNameValue] = useState("");
  const [busy, setBusy] = useState(false);

  const addClient = async () => {
    const n = newClientName.trim();
    if (!n || busy) return;
    if (clients.some(c => normName(c.client_name) === normName(n))) { alert("Cliente já cadastrado."); return; }
    setBusy(true);
    try { const c = await createClientSpecific(n); setNewClientName(""); setExpandedId(c.id); onChanged(); }
    catch (e: any) { console.error(e); alert("Erro ao criar cliente: " + (e?.message || "")); }
    setBusy(false);
  };

  const addNote = async (client: ClientSpecific) => {
    const text = (newNoteText[client.id] || "").trim();
    if (!text || busy) return;
    setBusy(true);
    try {
      const note: ClientNote = { id: crypto.randomUUID(), text, created_at: new Date().toISOString(), created_by: userName };
      await updateClientSpecific(client.id, { notes: [...client.notes, note] });
      setNewNoteText(s => ({ ...s, [client.id]: "" }));
      onChanged();
    } catch (e) { console.error(e); }
    setBusy(false);
  };

  const removeNote = async (client: ClientSpecific, noteId: string) => {
    if (busy) return;
    setBusy(true);
    try { await updateClientSpecific(client.id, { notes: client.notes.filter(n => n.id !== noteId) }); onChanged(); }
    catch (e) { console.error(e); }
    setBusy(false);
  };

  const saveClientName = async (client: ClientSpecific) => {
    const n = editNameValue.trim();
    if (!n || busy) { setEditNameId(null); return; }
    if (n.toLowerCase() === client.client_name.toLowerCase()) { setEditNameId(null); return; }
    if (clients.some(c => c.id !== client.id && normName(c.client_name) === normName(n))) { alert("Já existe cliente com esse nome."); return; }
    setBusy(true);
    try { await updateClientSpecific(client.id, { client_name: n }); setEditNameId(null); onChanged(); }
    catch (e: any) { console.error(e); alert("Erro: " + (e?.message || "")); }
    setBusy(false);
  };

  const removeClient = async (client: ClientSpecific) => {
    if (!confirm(`Excluir cliente "${client.client_name}" e todas as suas notas?`)) return;
    setBusy(true);
    try { await deleteClientSpecific(client.id); onChanged(); }
    catch (e) { console.error(e); }
    setBusy(false);
  };

  return (
    <Modal open={open} onClose={onClose} title="⭐ Particularidades dos Clientes" w={680}>
      <p style={{ fontSize: 13, color: "#666", marginBottom: 14, lineHeight: 1.5 }}>Cadastre clientes e suas instruções. Sempre que um novo processo for criado com o nome do cliente no campo <b>Exportador</b>, as notas serão adicionadas automaticamente aos comentários.</p>

      <div style={{ display: "flex", gap: 8, marginBottom: 18, padding: 12, background: "#faf9ff", borderRadius: 12, border: "2px solid #eeebff" }}>
        <input value={newClientName} onChange={e => setNewClientName(e.target.value)} onKeyDown={e => e.key === "Enter" && addClient()} placeholder="Nome do cliente (ex: ACME Trading)" style={{ ...ip, flex: 1 }} />
        <button onClick={addClient} disabled={!newClientName.trim() || busy} style={{ padding: "10px 18px", borderRadius: 10, background: "linear-gradient(135deg,#6366f1,#8b5cf6)", border: "none", color: "#fff", fontSize: 13, fontWeight: 800, cursor: "pointer", opacity: !newClientName.trim() || busy ? 0.4 : 1, display: "flex", alignItems: "center", gap: 4, whiteSpace: "nowrap" }}><IPlus />Adicionar</button>
      </div>

      {clients.length === 0 ? (
        <div style={{ textAlign: "center", padding: "36px 20px", color: "#bbb" }}>
          <div style={{ fontSize: 38, marginBottom: 8 }}>⭐</div>
          <div style={{ fontSize: 14, fontWeight: 700 }}>Nenhum cliente cadastrado ainda</div>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {clients.map(c => {
            const isOpen = expandedId === c.id;
            const isEditing = editNameId === c.id;
            return (
              <div key={c.id} style={{ border: "2px solid #eeeef2", borderRadius: 12, overflow: "hidden", background: "#fff" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "12px 14px", cursor: "pointer", background: isOpen ? "#faf9ff" : "#fff" }} onClick={() => !isEditing && setExpandedId(isOpen ? null : c.id)}>
                  <div style={{ color: "#f59e0b", display: "flex" }}><IStar /></div>
                  {isEditing ? (
                    <input autoFocus value={editNameValue} onChange={e => setEditNameValue(e.target.value)} onClick={e => e.stopPropagation()} onKeyDown={e => { if (e.key === "Enter") saveClientName(c); if (e.key === "Escape") setEditNameId(null); }} onBlur={() => saveClientName(c)} style={{ ...ip, flex: 1, padding: "6px 10px", fontSize: 15 }} />
                  ) : (
                    <span style={{ fontSize: 15, fontWeight: 800, color: "#1a1a2e", flex: 1 }}>{c.client_name}</span>
                  )}
                  <span style={{ fontSize: 11, fontWeight: 800, color: "#888", background: "#f0f0f5", padding: "3px 10px", borderRadius: 6 }}>{c.notes.length} nota{c.notes.length !== 1 ? "s" : ""}</span>
                  <button onClick={e => { e.stopPropagation(); setEditNameId(c.id); setEditNameValue(c.client_name); }} style={{ background: "#f0eeff", border: "1px solid #ddd8ff", color: "#6366f1", cursor: "pointer", padding: "5px 7px", borderRadius: 7, display: "flex" }} title="Renomear"><IEdit /></button>
                  <button onClick={e => { e.stopPropagation(); removeClient(c); }} style={{ background: "#fef2f2", border: "1px solid #fecaca", color: "#ef4444", cursor: "pointer", padding: "5px 7px", borderRadius: 7, display: "flex" }} title="Excluir"><ITrash /></button>
                  <IChev d={isOpen ? "up" : "down"} />
                </div>
                {isOpen && (
                  <div style={{ padding: "4px 14px 14px", borderTop: "1px solid #f0f0f5", animation: "fUp .18s ease" }}>
                    {c.notes.length > 0 && (
                      <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 10 }}>
                        {c.notes.map(n => (
                          <div key={n.id} style={{ display: "flex", gap: 8, padding: "10px 12px", background: "#fffef5", border: "1px solid #fef3c7", borderLeft: "4px solid #f59e0b", borderRadius: 8 }}>
                            <div style={{ flex: 1, fontSize: 13, color: "#444", lineHeight: 1.5, fontWeight: 600, whiteSpace: "pre-wrap" }}>{n.text}</div>
                            <button onClick={() => removeNote(c, n.id)} style={{ background: "none", border: "none", color: "#ef4444", cursor: "pointer", padding: 4, display: "flex", alignSelf: "flex-start" }} title="Remover nota"><ITrash /></button>
                          </div>
                        ))}
                      </div>
                    )}
                    <div style={{ display: "flex", gap: 6, marginTop: 10 }}>
                      <textarea value={newNoteText[c.id] || ""} onChange={e => setNewNoteText(s => ({ ...s, [c.id]: e.target.value }))} placeholder="Nova instrução/observação do cliente..." rows={2} style={{ ...ip, flex: 1, resize: "vertical", fontSize: 13 }} />
                      <button onClick={() => addNote(c)} disabled={!(newNoteText[c.id] || "").trim() || busy} style={{ padding: "0 14px", borderRadius: 10, background: "#6366f1", border: "none", color: "#fff", fontSize: 12, fontWeight: 800, cursor: "pointer", opacity: !(newNoteText[c.id] || "").trim() || busy ? 0.4 : 1, display: "flex", alignItems: "center", gap: 4, whiteSpace: "nowrap" }}><IPlus />Nota</button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </Modal>
  );
}

// ══════════ CONTROLE DE MINUTA ══════════
// Status calculado pela data: vira "vencida" sozinho quando passa do vencimento (e volta se a data for corrigida)
type MinutaStatusView = "pendente" | "vencida" | "resolvida";
const minutaStatus = (m: Minuta): MinutaStatusView => m.status === "resolvida" ? "resolvida" : daysUntil(m.data_vencimento) < 0 ? "vencida" : "pendente";
const MIN_STATUS: Record<MinutaStatusView, { label: string; icon: string; color: string; bg: string; border: string }> = {
  pendente: { label: "Pendente", icon: "⏳", color: "#0f766e", bg: "#f0fdfa", border: "#99f6e4" },
  vencida: { label: "Vencida", icon: "🚨", color: "#fff", bg: "#dc2626", border: "#dc2626" },
  resolvida: { label: "Resolvida", icon: "✅", color: "#059669", bg: "#ecfdf5", border: "#a7f3d0" },
};
// Um ou mais containers no mesmo campo (separados por vírgula, espaço ou quebra de linha)
const normCntr = (v: string) => v.toUpperCase().split(/[\s,;\/]+/).map(x => x.trim()).filter(Boolean).join(", ");
const cntrList = (v: string | null) => (v || "").split(/[\s,;\/]+/).map(x => x.trim()).filter(Boolean);
const notifSupported = () => typeof window !== "undefined" && "Notification" in window;
const notifPermission = (): NotificationPermission | "unsupported" => notifSupported() ? Notification.permission : "unsupported";
async function showNotif(title: string, body: string) {
  try {
    const reg = "serviceWorker" in navigator ? await navigator.serviceWorker.getRegistration() : undefined;
    const opts: any = { body, tag: "minutas", renotify: true, icon: "/icon-192.png", badge: "/icon-192.png", data: { url: "/?view=minutas" } };
    if (reg) { await reg.showNotification(title, opts); return; }
    new Notification(title, opts);
  } catch (e) { console.error("Notificação:", e); }
}
async function askNotifPermission(): Promise<NotificationPermission | "unsupported"> {
  if (!notifSupported()) return "unsupported";
  try { return await Notification.requestPermission(); } catch { return Notification.permission; }
}

function NotifBanner() {
  const [perm, setPerm] = useState<NotificationPermission | "unsupported">("default");
  useEffect(() => { setPerm(notifPermission()); }, []);
  if (perm === "granted" || perm === "unsupported") return null;
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", padding: "10px 14px", marginBottom: 14, borderRadius: 12, background: "#eff6ff", border: "2px solid #bfdbfe", color: "#1e40af", fontSize: 13, fontWeight: 700 }}>
      <span style={{ fontSize: 18 }}>🔔</span>
      {perm === "denied"
        ? <span style={{ flex: 1 }}>As notificações estão bloqueadas neste navegador. Para receber aviso quando uma minuta vencer, clique no cadeado ao lado do endereço do site e permita <b>Notificações</b>.</span>
        : <><span style={{ flex: 1 }}>Ative as notificações neste aparelho para ser avisada quando uma minuta vencer.</span><button onClick={async () => setPerm(await askNotifPermission())} style={{ padding: "7px 14px", borderRadius: 9, background: "#2563eb", border: "none", color: "#fff", fontSize: 12, fontWeight: 800, cursor: "pointer" }}>Ativar notificações</button></>}
    </div>
  );
}
const urgencyStyle = (d: string) => {
  const n = daysUntil(d);
  if (n < 0) return { color: "#dc2626", bg: "#fef2f2", border: "#fca5a5", tag: "VENCIDA", icon: "🚨" };
  if (n === 0) return { color: "#dc2626", bg: "#fff5f5", border: "#fca5a5", tag: "VENCE HOJE", icon: "🔥" };
  if (n === 1) return { color: "#ea580c", bg: "#fff7ed", border: "#fdba74", tag: "VENCE AMANHÃ", icon: "⏰" };
  if (n <= 3) return { color: "#d97706", bg: "#fffbeb", border: "#fde68a", tag: `EM ${n} DIAS`, icon: "📅" };
  return { color: "#0d9488", bg: "#f0fdfa", border: "#99f6e4", tag: `EM ${n} DIAS`, icon: "📅" };
};

function MinutasView({ minutas, userName, onChanged }: { minutas: Minuta[]; userName: string; onChanged: () => void; }) {
  const empty = { booking: "", depot: "", cntr: "", data_vencimento: "", exportador: "", observacao: "" };
  const [nf, setNf] = useState(empty);
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<"todas" | "vencidas" | "hoje" | "amanha" | "semana">("todas");
  const [showResolved, setShowResolved] = useState(false);
  const [edit, setEdit] = useState<Minuta | null>(null);
  const [ef, setEf] = useState(empty);
  const [delId, setDelId] = useState<string | null>(null);

  const pend = minutas.filter(m => m.status === "pendente");
  const resolved = minutas.filter(m => m.status === "resolvida").sort((a, b) => (b.resolved_at || "").localeCompare(a.resolved_at || ""));
  const cVenc = pend.filter(m => daysUntil(m.data_vencimento) < 0).length;
  const cHoje = pend.filter(m => daysUntil(m.data_vencimento) === 0).length;
  const cAmanha = pend.filter(m => daysUntil(m.data_vencimento) === 1).length;
  const cSemana = pend.filter(m => { const n = daysUntil(m.data_vencimento); return n >= 0 && n <= 7; }).length;

  const matchQ = (m: Minuta) => { if (!q) return true; const s = q.toLowerCase(); return [m.booking, m.depot, m.cntr, m.exportador, m.observacao, m.created_by].some(v => v?.toLowerCase().includes(s)); };
  const visible = pend.filter(m => {
    const n = daysUntil(m.data_vencimento);
    if (filter === "vencidas" && n >= 0) return false;
    if (filter === "hoje" && n !== 0) return false;
    if (filter === "amanha" && n !== 1) return false;
    if (filter === "semana" && (n < 0 || n > 7)) return false;
    return matchQ(m);
  });

  // Vencidas ficam num grupo só no topo; as demais separadas por dia
  const groups = useMemo(() => {
    const out: { key: string; title: string; date: string | null; items: Minuta[] }[] = [];
    const overdue = visible.filter(m => daysUntil(m.data_vencimento) < 0);
    if (overdue.length) out.push({ key: "vencidas", title: "Vencidas", date: null, items: overdue });
    const byDay: Record<string, Minuta[]> = {};
    visible.filter(m => daysUntil(m.data_vencimento) >= 0).forEach(m => { (byDay[m.data_vencimento] ||= []).push(m); });
    Object.keys(byDay).sort().forEach(d => {
      const n = daysUntil(d);
      out.push({ key: d, title: n === 0 ? "Hoje" : n === 1 ? "Amanhã" : weekdayLabel(d).split(",")[0], date: d, items: byDay[d] });
    });
    return out;
  }, [visible]);

  const dupPending = (booking: string, ignoreId?: string) => pend.find(m => m.id !== ignoreId && m.booking.trim().toUpperCase() === booking.trim().toUpperCase());

  const add = async () => {
    const booking = nf.booking.trim().toUpperCase();
    if (!booking || !nf.data_vencimento || busy) return;
    const dup = dupPending(booking);
    if (dup && !confirm(`O booking ${booking} já tem minuta pendente vencendo em ${ff(dup.data_vencimento)}. Cadastrar mesmo assim?`)) return;
    setBusy(true);
    try {
      await createMinuta({ booking, depot: nf.depot.trim() || null, cntr: normCntr(nf.cntr) || null, data_vencimento: nf.data_vencimento, exportador: nf.exportador.trim() || null, observacao: nf.observacao.trim() || null, created_by: userName });
      await addActivity(`📄 Minuta cadastrada: ${booking} — vence ${ff(nf.data_vencimento)}`, userName);
      setNf(empty); onChanged();
    } catch (e: any) { console.error(e); alert("Erro ao cadastrar minuta: " + (e?.message || "")); }
    setBusy(false);
  };

  const toggleResolved = async (m: Minuta) => {
    if (busy) return; setBusy(true);
    try {
      const toRes = m.status === "pendente";
      await updateMinuta(m.id, { status: toRes ? "resolvida" : "pendente", resolved_at: toRes ? new Date().toISOString() : null, resolved_by: toRes ? userName : null });
      await addActivity(toRes ? `✅ Minuta resolvida: ${m.booking}` : `↩️ Minuta reaberta: ${m.booking}`, userName);
      onChanged();
    } catch (e) { console.error(e); }
    setBusy(false);
  };

  const openEdit = (m: Minuta) => { setEdit(m); setEf({ booking: m.booking, depot: m.depot || "", cntr: m.cntr || "", data_vencimento: m.data_vencimento, exportador: m.exportador || "", observacao: m.observacao || "" }); };
  const saveEdit = async () => {
    if (!edit || !ef.booking.trim() || !ef.data_vencimento || busy) return;
    setBusy(true);
    try {
      const booking = ef.booking.trim().toUpperCase();
      await updateMinuta(edit.id, { booking, depot: ef.depot.trim() || null, cntr: normCntr(ef.cntr) || null, data_vencimento: ef.data_vencimento, exportador: ef.exportador.trim() || null, observacao: ef.observacao.trim() || null });
      await addActivity(`✏️ Minuta editada: ${booking}${edit.data_vencimento !== ef.data_vencimento ? ` (venc. ${ff(edit.data_vencimento)} → ${ff(ef.data_vencimento)})` : ""}`, userName);
      setEdit(null); onChanged();
    } catch (e: any) { console.error(e); alert("Erro ao salvar: " + (e?.message || "")); }
    setBusy(false);
  };
  const doDelete = async () => {
    const m = minutas.find(x => x.id === delId); if (!m) { setDelId(null); return; }
    setBusy(true);
    try { await deleteMinuta(m.id); await addActivity(`🗑️ Minuta excluída: ${m.booking}`, userName); onChanged(); } catch (e) { console.error(e); }
    setDelId(null); setBusy(false);
  };

  const Row = ({ m }: { m: Minuta }) => {
    const u = urgencyStyle(m.data_vencimento); const done = m.status === "resolvida"; const n = daysUntil(m.data_vencimento);
    return (
      <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", padding: "12px 16px", background: done ? "#fafafa" : "#fff", border: "1px solid #e8e8ee", borderLeft: `6px solid ${done ? "#cbd5e1" : u.color}`, borderRadius: 12, opacity: done ? 0.75 : 1 }}>
        <span style={{ fontSize: 16, fontWeight: 900, fontFamily: "var(--fm)", color: done ? "#94a3b8" : "#1a1a2e", textDecoration: done ? "line-through" : "none", letterSpacing: "-.01em" }}>{m.booking}</span>
        {m.depot && <span style={{ fontSize: 12, fontWeight: 800, color: done ? "#94a3b8" : "#4338ca", background: done ? "#f1f5f9" : "#eef2ff", border: `1px solid ${done ? "#e2e8f0" : "#c7d2fe"}`, padding: "3px 9px", borderRadius: 6, whiteSpace: "nowrap" }}>🏭 {m.depot}</span>}
        {cntrList(m.cntr).map(c => <span key={c} style={{ fontSize: 12, fontWeight: 800, fontFamily: "var(--fm)", color: done ? "#94a3b8" : "#0f172a", background: done ? "#f1f5f9" : "#f8fafc", border: `1px solid ${done ? "#e2e8f0" : "#cbd5e1"}`, padding: "3px 9px", borderRadius: 6, whiteSpace: "nowrap" }}>📦 {c}</span>)}
        {m.exportador && <span style={{ fontSize: 14, fontWeight: 800, color: "#444" }}>{m.exportador}</span>}
        {(() => { const st = minutaStatus(m); const c = MIN_STATUS[st]; return <span style={{ fontSize: 11, fontWeight: 900, color: c.color, background: c.bg, border: `1px solid ${c.border}`, padding: "3px 8px", borderRadius: 6, letterSpacing: ".03em", textTransform: "uppercase", animation: st === "vencida" ? "pulse 1.5s infinite" : "none", whiteSpace: "nowrap" }}>{c.icon} {c.label}</span>; })()}
        {!done && n < 0 && <span style={{ fontSize: 11, fontWeight: 800, fontFamily: "var(--fm)", color: "#dc2626" }}>venceu {fd(m.data_vencimento)} · há {Math.abs(n)} dia{Math.abs(n) !== 1 ? "s" : ""}</span>}
        {done && <span style={{ fontSize: 11, fontWeight: 700, color: "#64748b" }}>venc. {fd(m.data_vencimento)}{m.resolved_by ? ` · por ${m.resolved_by.split(" ")[0]}` : ""}{m.resolved_at ? ` · ${ago(m.resolved_at)} atrás` : ""}</span>}
        {m.observacao && <span style={{ fontSize: 12, color: "#888", fontWeight: 600, fontStyle: "italic", flexBasis: "100%", order: 10 }}>💬 {m.observacao}</span>}
        <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 6 }}>
          {m.created_by && <span className="desk" style={{ fontSize: 11, color: "#aaa", fontWeight: 700, marginRight: 4 }}>{m.created_by.split(" ")[0]} · {ago(m.created_at)}</span>}
          <button onClick={() => toggleResolved(m)} disabled={busy} title={done ? "Reabrir" : "Marcar como resolvida"} style={{ display: "flex", alignItems: "center", gap: 4, padding: "6px 10px", borderRadius: 8, fontSize: 12, fontWeight: 800, cursor: "pointer", background: done ? "#f1f5f9" : "#ecfdf5", border: done ? "1px solid #e2e8f0" : "1px solid #a7f3d0", color: done ? "#64748b" : "#059669" }}>{done ? <><IUndo />Reabrir</> : <><ICheck />Resolvida</>}</button>
          {!done && <button onClick={() => openEdit(m)} title="Editar" style={{ background: "#f0eeff", border: "1px solid #ddd8ff", color: "#6366f1", cursor: "pointer", padding: "6px 8px", borderRadius: 8, display: "flex" }}><IEdit /></button>}
          <button onClick={() => setDelId(m.id)} title="Excluir" style={{ background: "#fef2f2", border: "1px solid #fecaca", color: "#ef4444", cursor: "pointer", padding: "6px 8px", borderRadius: 8, display: "flex" }}><ITrash /></button>
        </div>
      </div>
    );
  };

  const canAdd = !!nf.booking.trim() && !!nf.data_vencimento && !busy;
  const chips: { key: typeof filter; label: string; color: string; bg: string }[] = [
    { key: "todas", label: `Em aberto (${pend.length})`, color: "#0d9488", bg: "#f0fdfa" },
    { key: "vencidas", label: `🚨 Vencidas (${cVenc})`, color: "#dc2626", bg: "#fef2f2" },
    { key: "hoje", label: `🔥 Hoje (${cHoje})`, color: "#ef4444", bg: "#fef2f2" },
    { key: "amanha", label: `⏰ Amanhã (${cAmanha})`, color: "#ea580c", bg: "#fff7ed" },
    { key: "semana", label: `📅 Próx. 7 dias (${cSemana})`, color: "#d97706", bg: "#fffbeb" },
  ];

  return (
    <div style={{ padding: "12px 20px 32px" }}>
      <NotifBanner />
      {/* Cadastro rápido */}
      <div style={{ background: "#fff", border: "2px solid #ccfbf1", borderRadius: 16, padding: 16, marginBottom: 14 }}>
        <div style={{ fontSize: 12, fontWeight: 900, color: "#0f766e", textTransform: "uppercase", letterSpacing: ".06em", marginBottom: 10, display: "flex", alignItems: "center", gap: 6 }}><IDoc />Cadastrar minuta</div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 10, alignItems: "end" }}>
          <Fl label="Booking *"><input value={nf.booking} onChange={e => setNf(f => ({ ...f, booking: e.target.value }))} onKeyDown={e => e.key === "Enter" && add()} placeholder="Nº do booking" style={{ ...ip, fontFamily: "var(--fm)", textTransform: "uppercase" }} /></Fl>
          <Fl label="Depot"><input value={nf.depot} onChange={e => setNf(f => ({ ...f, depot: e.target.value }))} onKeyDown={e => e.key === "Enter" && add()} placeholder="Ex: Rodrimar" style={ip} /></Fl>
          <Fl label="Container (CNTR)"><input value={nf.cntr} onChange={e => setNf(f => ({ ...f, cntr: e.target.value }))} onKeyDown={e => e.key === "Enter" && add()} placeholder="Ex: MSCU1234567" style={{ ...ip, fontFamily: "var(--fm)", textTransform: "uppercase" }} /></Fl>
          <Fl label="Vencimento da minuta *"><input type="date" value={nf.data_vencimento} onChange={e => setNf(f => ({ ...f, data_vencimento: e.target.value }))} onKeyDown={e => e.key === "Enter" && add()} style={ip} /></Fl>
          <Fl label="Exportador"><input value={nf.exportador} onChange={e => setNf(f => ({ ...f, exportador: e.target.value }))} onKeyDown={e => e.key === "Enter" && add()} placeholder="Opcional" style={ip} /></Fl>
          <Fl label="Observação"><input value={nf.observacao} onChange={e => setNf(f => ({ ...f, observacao: e.target.value }))} onKeyDown={e => e.key === "Enter" && add()} placeholder="Opcional" style={ip} /></Fl>
          <button onClick={add} disabled={!canAdd} style={{ padding: "11px 18px", borderRadius: 10, background: "linear-gradient(135deg,#0d9488,#14b8a6)", border: "none", color: "#fff", fontSize: 13, fontWeight: 800, cursor: canAdd ? "pointer" : "not-allowed", opacity: canAdd ? 1 : 0.4, display: "flex", alignItems: "center", justifyContent: "center", gap: 4, boxShadow: "0 4px 16px rgba(13,148,136,.25)" }}><IPlus />{busy ? "Salvando..." : "Adicionar"}</button>
        </div>
      </div>

      {/* Filtros + busca */}
      <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap", marginBottom: 14 }}>
        {chips.map(c => (<button key={c.key} onClick={() => setFilter(c.key)} style={{ padding: "6px 12px", borderRadius: 9, fontSize: 12, fontWeight: 800, border: filter === c.key ? `2px solid ${c.color}` : "2px solid #e4e4ec", background: filter === c.key ? c.bg : "#fff", color: filter === c.key ? c.color : "#bbb", cursor: "pointer", whiteSpace: "nowrap" }}>{c.label}</button>))}
        <div style={{ position: "relative", marginLeft: "auto", minWidth: 200, flex: "0 1 260px" }}><div style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", color: "#bbb" }}><ISearch /></div><input value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar booking, cntr, depot..." style={{ ...ip, padding: "8px 12px 8px 34px", fontSize: 13 }} /></div>
      </div>

      {/* Lista separada por dia */}
      {groups.length === 0 ? (
        <div style={{ textAlign: "center", padding: "50px 20px", color: "#bbb" }}><div style={{ fontSize: 42, marginBottom: 10 }}>📄</div><div style={{ fontSize: 16, fontWeight: 800 }}>{pend.length === 0 ? "Nenhuma minuta pendente" : "Nenhuma minuta nesse filtro"}</div></div>
      ) : groups.map(g => {
        const u = g.date ? urgencyStyle(g.date) : urgencyStyle("1900-01-01");
        return (
          <div key={g.key} style={{ marginBottom: 18, animation: "fUp .25s both" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 14px", marginBottom: 8, borderRadius: 12, background: u.bg, border: `2px solid ${u.border}` }}>
              <span style={{ fontSize: 18 }}>{u.icon}</span>
              <span style={{ fontSize: 16, fontWeight: 900, color: u.color, letterSpacing: "-.02em" }}>{g.title}</span>
              {g.date && <span style={{ fontSize: 13, fontWeight: 800, color: "#555", fontFamily: "var(--fm)" }}>{ff(g.date)}</span>}
              {g.date && daysUntil(g.date) > 1 && <span className="desk" style={{ fontSize: 10, fontWeight: 900, color: u.color, background: "#fff", padding: "2px 8px", borderRadius: 6, letterSpacing: ".05em" }}>{u.tag}</span>}
              <span style={{ marginLeft: "auto", fontSize: 12, fontWeight: 900, color: "#fff", background: u.color, padding: "3px 10px", borderRadius: 20, whiteSpace: "nowrap", flexShrink: 0 }}>{g.items.length} minuta{g.items.length !== 1 ? "s" : ""}</span>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 6, paddingLeft: 6 }}>{g.items.map(m => <Row key={m.id} m={m} />)}</div>
          </div>
        );
      })}

      {/* Resolvidas */}
      {resolved.length > 0 && (
        <div style={{ marginTop: 10 }}>
          <button onClick={() => setShowResolved(!showResolved)} style={{ display: "flex", alignItems: "center", gap: 6, padding: "8px 14px", borderRadius: 10, background: "#fff", border: "2px solid #e4e4ec", color: "#888", fontSize: 12, fontWeight: 800, cursor: "pointer" }}>✅ Resolvidas ({resolved.length}) <IChev d={showResolved ? "up" : "down"} /></button>
          {showResolved && <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 10 }}>{resolved.filter(matchQ).map(m => <Row key={m.id} m={m} />)}</div>}
        </div>
      )}

      <Modal open={!!edit} onClose={() => setEdit(null)} title="✏️ Editar Minuta" w={480}>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px 16px" }}>
          <Fl label="Booking *"><input value={ef.booking} onChange={e => setEf(f => ({ ...f, booking: e.target.value }))} style={{ ...ip, fontFamily: "var(--fm)", textTransform: "uppercase" }} /></Fl>
          <Fl label="Depot"><input value={ef.depot} onChange={e => setEf(f => ({ ...f, depot: e.target.value }))} style={ip} /></Fl>
          <Fl label="Container (CNTR)" span><input value={ef.cntr} onChange={e => setEf(f => ({ ...f, cntr: e.target.value }))} placeholder="Vários? separe por vírgula" style={{ ...ip, fontFamily: "var(--fm)", textTransform: "uppercase" }} /></Fl>
          <Fl label="Vencimento *"><input type="date" value={ef.data_vencimento} onChange={e => setEf(f => ({ ...f, data_vencimento: e.target.value }))} style={ip} /></Fl>
          <Fl label="Exportador"><input value={ef.exportador} onChange={e => setEf(f => ({ ...f, exportador: e.target.value }))} style={ip} /></Fl>
          <Fl label="Observação" span><textarea value={ef.observacao} onChange={e => setEf(f => ({ ...f, observacao: e.target.value }))} rows={3} style={{ ...ip, resize: "vertical" }} /></Fl>
        </div>
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 16 }}>
          <button onClick={() => setEdit(null)} style={{ padding: "10px 20px", borderRadius: 10, background: "#fff", border: "2px solid #e4e4ec", color: "#888", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>Cancelar</button>
          <button onClick={saveEdit} disabled={busy || !ef.booking.trim() || !ef.data_vencimento} style={{ padding: "10px 24px", borderRadius: 10, background: "linear-gradient(135deg,#0d9488,#14b8a6)", border: "none", color: "#fff", fontSize: 13, fontWeight: 800, cursor: "pointer", opacity: (busy || !ef.booking.trim() || !ef.data_vencimento) ? 0.4 : 1 }}>{busy ? "Salvando..." : "Salvar"}</button>
        </div>
      </Modal>

      <Modal open={!!delId} onClose={() => setDelId(null)} title="⚠️ Excluir Minuta" w={400}>
        <p style={{ color: "#555", fontSize: 14, fontWeight: 600, marginBottom: 16 }}>Excluir a minuta do booking <b style={{ fontFamily: "var(--fm)" }}>{minutas.find(m => m.id === delId)?.booking}</b>? Se ela só foi resolvida, prefira marcar como <b>Resolvida</b>.</p>
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
          <button onClick={() => setDelId(null)} style={{ padding: "10px 20px", borderRadius: 10, background: "#fff", border: "2px solid #e4e4ec", color: "#888", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>Cancelar</button>
          <button onClick={doDelete} style={{ padding: "10px 24px", borderRadius: 10, background: "#ef4444", border: "none", color: "#fff", fontSize: 13, fontWeight: 800, cursor: "pointer" }}>Excluir</button>
        </div>
      </Modal>
    </div>
  );
}

export default function Page() {
  const [user, setUser] = useState<AppUser | null>(null);
  const [cards, setCards] = useState<ContainerProcess[]>([]);
  const [activityList, setActivityList] = useState<ActivityLog[]>([]);
  const [clientSpecs, setClientSpecs] = useState<ClientSpecific[]>([]);
  const [minutas, setMinutas] = useState<Minuta[]>([]);
  const [view, setView] = useState<"liberacao" | "minutas">("liberacao");
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [showClients, setShowClients] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [form, setForm] = useState({ stage: "sem_container" as Stage, exportador: "", reserva: "", data_retirada: "", data_carregamento: "", quantidade: 1, tipo_container: "40' HC", transportadora: "", referencia: "", comentarios: "" });
  const [search, setSearch] = useState("");
  const [filterStage, setFilterStage] = useState("todos");
  const [filterDate, setFilterDate] = useState("todos");
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null);
  const [showLog, setShowLog] = useState(false);
  const [mobileMenu, setMobileMenu] = useState(false);
  const [saving, setSaving] = useState(false);
  const [tick, setTick] = useState(0);
  const [showMinAlert, setShowMinAlert] = useState(false);
  const alertShownRef = useRef(false);
  const notifiedRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!user) return; let m = true;
    const load = async () => { try { const [p, a, cs] = await Promise.all([getProcesses(), getActivity(), getClientSpecifics()]); if (m) { setCards(p); setActivityList(a); setClientSpecs(cs); } } catch (e) { console.error(e); } try { const mn = await getMinutas(); if (m) setMinutas(mn); } catch (e) { console.error("Minutas: rode supabase/minutas.sql no Supabase", e); } if (m) setLoading(false); };
    load();
    const s1 = subscribeToProcesses(() => { getProcesses().then(d => m && setCards(d)).catch(console.error); });
    const s2 = subscribeToActivity(() => { getActivity().then(d => m && setActivityList(d)).catch(console.error); });
    const s3 = subscribeToClientSpecifics(() => { getClientSpecifics().then(d => m && setClientSpecs(d)).catch(console.error); });
    const s4 = subscribeToMinutas(() => { getMinutas().then(d => m && setMinutas(d)).catch(console.error); });
    const iv = setInterval(() => { setTick(t => t + 1); autoDeleteLiberated().catch(console.error); }, 30000);
    return () => { m = false; s1.unsubscribe(); s2.unsubscribe(); s3.unsubscribe(); s4.unsubscribe(); clearInterval(iv); };
  }, [user]);

  const reloadClients = () => { getClientSpecifics().then(setClientSpecs).catch(console.error); };
  const reloadMinutas = () => { getMinutas().then(setMinutas).catch(console.error); };
  const minPend = minutas.filter(x => x.status === "pendente");
  const minDue = minPend.filter(x => daysUntil(x.data_vencimento) <= 0).sort((a, b) => a.data_vencimento.localeCompare(b.data_vencimento));
  const minAlert = minDue.length;
  const minVencidas = minDue.filter(x => daysUntil(x.data_vencimento) < 0);
  const minHoje = minDue.filter(x => daysUntil(x.data_vencimento) === 0);

  const resolveMinuta = async (m: Minuta) => {
    if (!user) return;
    try { await updateMinuta(m.id, { status: "resolvida", resolved_at: new Date().toISOString(), resolved_by: user.name }); await addActivity(`✅ Minuta resolvida: ${m.booking}`, user.name); reloadMinutas(); } catch (e) { console.error(e); }
  };

  // Service worker (notificações + app instalável) e abrir direto em Minutas pela notificação
  useEffect(() => {
    try { if (new URLSearchParams(window.location.search).get("view") === "minutas") setView("minutas"); } catch {}
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js").catch(console.error);
    const onMsg = (e: MessageEvent) => { if (e.data?.type === "open-minutas") setView("minutas"); };
    navigator.serviceWorker.addEventListener("message", onMsg);
    return () => navigator.serviceWorker.removeEventListener("message", onMsg);
  }, []);

  // Aviso ao entrar: uma vez por login, se houver minuta vencida ou vencendo hoje
  useEffect(() => {
    if (!user) { alertShownRef.current = false; return; }
    if (loading || alertShownRef.current) return;
    alertShownRef.current = true;
    if (minAlert > 0) setShowMinAlert(true);
  }, [user, loading, minAlert]);

  // Notificação no aparelho: 1x por dia por minuta (vencida ou vencendo hoje). Checa a cada 30s, então pega a virada da meia-noite.
  useEffect(() => {
    if (!user || loading || notifPermission() !== "granted") return;
    const t = today();
    const fresh = minDue.filter(m => {
      const k = `minnotif:${m.id}:${t}:${daysUntil(m.data_vencimento) < 0 ? "v" : "h"}`;
      if (notifiedRef.current.has(k)) return false;
      notifiedRef.current.add(k);
      try { if (localStorage.getItem(k)) return false; localStorage.setItem(k, "1"); } catch {}
      return true;
    });
    if (fresh.length === 0) return;
    const v = fresh.filter(m => daysUntil(m.data_vencimento) < 0); const h = fresh.filter(m => daysUntil(m.data_vencimento) === 0);
    if (fresh.length === 1) {
      const m = fresh[0];
      showNotif(v.length ? `🚨 Minuta vencida: ${m.booking}` : `🔥 Minuta vence hoje: ${m.booking}`, `${m.exportador ? m.exportador + " · " : ""}vencimento ${ff(m.data_vencimento)}`);
    } else {
      const parts = [v.length ? `${v.length} vencida${v.length > 1 ? "s" : ""}` : "", h.length ? `${h.length} vencendo hoje` : ""].filter(Boolean).join(" e ");
      showNotif(`📄 Minutas: ${parts}`, fresh.map(m => m.booking).join(", "));
    }
  }, [user, loading, minutas, tick]);

  // Cliente que bate com o exportador digitado no form (lookup local)
  const matchedClient = useMemo(() => {
    const n = normName(form.exportador);
    if (!n) return null;
    return clientSpecs.find(c => normName(c.client_name) === n) || null;
  }, [form.exportador, clientSpecs]);

  const openNew = () => { setForm({ stage: "sem_container", exportador: "", reserva: "", data_retirada: "", data_carregamento: "", quantidade: 1, tipo_container: "40' HC", transportadora: "", referencia: "", comentarios: "" }); setEditId(null); setShowForm(true); setMobileMenu(false); };
  const openEdit = (c: ContainerProcess) => { setForm({ stage: c.stage, exportador: c.exportador, reserva: c.reserva, data_retirada: c.data_retirada || "", data_carregamento: c.data_carregamento || "", quantidade: c.quantidade, tipo_container: c.tipo_container, transportadora: c.transportadora || "", referencia: c.referencia || "", comentarios: c.comentarios || "" }); setEditId(c.id); setShowForm(true); };
  const closeForm = () => { setShowForm(false); setEditId(null); };

  const saveCard = async () => {
    if (!form.exportador || !form.reserva || !user) return;
    if (saving) return;
    setSaving(true);
    try {
      if (editId) {
        const old = cards.find(c => c.id === editId);
        await updateProcess(editId, { stage: form.stage, exportador: form.exportador, reserva: form.reserva, data_retirada: form.data_retirada || null, data_carregamento: form.data_carregamento || null, quantidade: form.quantidade, tipo_container: form.tipo_container, transportadora: form.transportadora || null, referencia: form.referencia || null, comentarios: form.comentarios || null, liberated_at: form.stage === "liberado" && old?.stage !== "liberado" ? new Date().toISOString() : old?.liberated_at || null });
        await addActivity(`✏️ Editou ${form.exportador} — ${form.reserva}`, user.name);
      } else {
        // Auto-append de notas do cliente cadastrado (apenas na criação)
        let finalComentarios = form.comentarios || "";
        if (matchedClient && matchedClient.notes.length > 0) {
          const block = matchedClient.notes.map(n => `⭐ ${n.text}`).join("\n");
          finalComentarios = finalComentarios ? `${block}\n\n${finalComentarios}` : block;
        }
        await createProcess({ stage: form.stage, exportador: form.exportador, reserva: form.reserva, data_retirada: form.data_retirada || null, data_carregamento: form.data_carregamento || null, quantidade: form.quantidade, tipo_container: form.tipo_container, transportadora: form.transportadora || null, referencia: form.referencia || null, comentarios: finalComentarios || null, created_by: user.name, liberated_at: form.stage === "liberado" ? new Date().toISOString() : null });
        await addActivity(`📋 Criou ${form.exportador} — ${form.reserva}${matchedClient && matchedClient.notes.length > 0 ? ` (⭐ ${matchedClient.notes.length} nota(s) do cliente aplicadas)` : ""}`, user.name);
      }
      setCards(await getProcesses());
      closeForm();
    } catch (e) { console.error(e); alert("Erro ao salvar. Tente novamente."); }
    setSaving(false);
  };

  const changeStage = async (id: string, ns: Stage) => { if (!user) return; const c = cards.find(x => x.id === id); if (!c || c.stage === ns) return; try { await updateProcess(id, { stage: ns, liberated_at: ns === "liberado" ? new Date().toISOString() : c.liberated_at }); await addActivity(`➡️ ${c.exportador}: ${STAGES.find(s => s.key === c.stage)?.label} → ${STAGES.find(s => s.key === ns)?.label}`, user.name); setCards(await getProcesses()); } catch (e) { console.error(e); } };
  const handleDelete = async (id: string) => { if (!user) return; const c = cards.find(x => x.id === id); try { await deleteProcess(id); if (c) await addActivity(`🗑️ Excluiu ${c.exportador} — ${c.reserva}`, user.name); setCards(await getProcesses()); } catch (e) { console.error(e); } setDeleteConfirm(null); };
  const updateField = (k: string, v: any) => setForm(f => ({ ...f, [k]: v }));

  const filtered = cards.filter(c => {
    if (filterStage !== "todos" && c.stage !== filterStage) return false;
    if (filterDate === "hoje" && !isToday(c.data_retirada)) return false;
    if (filterDate === "amanha" && !isTomorrow(c.data_retirada)) return false;
    if (filterDate === "atrasado" && !isPast(c.data_retirada)) return false;
    if (filterDate === "urgente" && !isUrgent(c.data_retirada) && !isPast(c.data_retirada)) return false;
    if (!search) return true; const q = search.toLowerCase();
    return [c.exportador, c.reserva, c.transportadora, c.referencia, c.comentarios].some(v => v?.toLowerCase().includes(q));
  });

  const exportMinutasCSV = () => { const h = ["Booking","Depot","Container","Vencimento","Exportador","Observação","Status","Cadastrado por","Resolvido por"]; const r = [...minutas].sort((a, b) => a.data_vencimento.localeCompare(b.data_vencimento)).map(x => [x.booking, x.depot, x.cntr, x.data_vencimento, x.exportador, x.observacao, MIN_STATUS[minutaStatus(x)].label, x.created_by, x.resolved_by]); const csv = [h, ...r].map(x => x.map(c => `"${(c || "").toString().replace(/"/g, '""')}"`).join(",")).join("\n"); const b = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" }); const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = `minutas-${today()}.csv`; a.click(); };
  const exportProcCSV = () => { const h = ["Etapa","Data Retirada","Data Carregamento","Exportador","Reserva","Qtd","Tipo","Transportadora","REF","Comentários"]; const r = cards.map(c => [STAGES.find(s => s.key === c.stage)?.label, c.data_retirada, c.data_carregamento, c.exportador, c.reserva, c.quantidade, c.tipo_container, c.transportadora, c.referencia, c.comentarios]); const csv = [h, ...r].map(x => x.map(c => `"${c || ""}"`).join(",")).join("\n"); const b = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" }); const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = `interacao-${today()}.csv`; a.click(); };
  const exportCSV = () => view === "minutas" ? exportMinutasCSV() : exportProcCSV();

  const totalC = cards.reduce((a, c) => a + (c.quantidade || 0), 0);
  const todayCount = cards.filter(c => isToday(c.data_retirada)).length;
  const urgentCount = cards.filter(c => isUrgent(c.data_retirada) || isPast(c.data_retirada)).length;
  const isAdmin = user?.role === "admin";

  if (!user) return <LoginScreen onLogin={setUser} />;
  if (loading) return (<div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: "#f4f5f9" }}><div style={{ textAlign: "center" }}><div style={{ fontSize: 40, marginBottom: 12 }}>📦</div><p style={{ color: "#999", fontWeight: 700, fontSize: 16 }}>Carregando...</p></div></div>);

  return (
    <div style={{ minHeight: "100vh", background: "#f2f3f8" }}>
      <header style={{ background: "#fff", borderBottom: "2px solid #eeeef2", padding: "12px 20px", position: "sticky", top: 0, zIndex: 100 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <div style={{ width: 40, height: 40, borderRadius: 12, background: "linear-gradient(135deg,#6366f1,#a855f7)", display: "flex", alignItems: "center", justifyContent: "center", color: "#fff", fontSize: 18, boxShadow: "0 4px 16px rgba(99,102,241,.25)" }}>📦</div>
            <div><h1 style={{ fontSize: 20, fontWeight: 900, letterSpacing: "-.03em", lineHeight: 1 }}>Inter<span style={{ color: "#6366f1" }}>ação</span></h1><p style={{ fontSize: 11, color: "#888", fontWeight: 700 }}>{view === "minutas" ? <>{minPend.length} minuta{minPend.length !== 1 ? "s" : ""} em aberto{minAlert > 0 && <span style={{ color: "#dc2626", fontWeight: 900 }}> · ⚠️ {minAlert} vencendo/vencida{minAlert > 1 ? "s" : ""}</span>}</> : <>{cards.length} processos · {totalC} cnt{urgentCount > 0 && <span style={{ color: "#dc2626", fontWeight: 900 }}> · ⚠️ {urgentCount} urgente{urgentCount > 1 ? "s" : ""}</span>}</>}</p></div>
          </div>
          <div className="desk" style={{ display: "flex", gap: 8, alignItems: "center" }}>
            {view === "liberacao" && <div style={{ position: "relative" }}><div style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", color: "#bbb" }}><ISearch /></div><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Buscar exportador, reserva..." style={{ ...ip, width: 280, paddingLeft: 34, fontSize: 13, padding: "8px 12px 8px 34px", borderRadius: 10, background: "#f7f7fb", border: "2px solid #e8e8ee" }} /></div>}
            <button onClick={() => setShowClients(true)} style={{ display: "flex", alignItems: "center", gap: 4, padding: "8px 14px", borderRadius: 10, background: "#fffbeb", border: "2px solid #fde68a", color: "#d97706", fontSize: 12, fontWeight: 800, cursor: "pointer" }} title="Particularidades dos Clientes"><IStar />Clientes</button>
            <InstallApp variant="header" />
            <button onClick={() => setShowLog(!showLog)} style={{ display: "flex", alignItems: "center", gap: 4, padding: "8px 14px", borderRadius: 10, background: showLog ? "#f0eeff" : "#fff", border: "2px solid #e8e8ee", color: showLog ? "#6366f1" : "#888", fontSize: 12, fontWeight: 800, cursor: "pointer" }}><ILog />Log</button>
            <button onClick={exportCSV} style={{ display: "flex", alignItems: "center", gap: 4, padding: "8px 14px", borderRadius: 10, background: "#fff", border: "2px solid #e8e8ee", color: "#888", fontSize: 12, fontWeight: 800, cursor: "pointer" }}><IDown />CSV</button>
            {view === "liberacao" && <button onClick={openNew} style={{ display: "flex", alignItems: "center", gap: 4, padding: "8px 18px", borderRadius: 10, background: "linear-gradient(135deg,#6366f1,#8b5cf6)", border: "none", color: "#fff", fontSize: 13, fontWeight: 800, cursor: "pointer", boxShadow: "0 4px 16px rgba(99,102,241,.3)" }}><IPlus />Novo Processo</button>}
            <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 12px 6px 10px", borderRadius: 10, background: "#f7f7fb", border: "2px solid #e8e8ee" }}>
              <div style={{ width: 26, height: 26, borderRadius: "50%", background: isAdmin ? "linear-gradient(135deg,#f59e0b,#ef4444)" : "linear-gradient(135deg,#6366f1,#a855f7)", display: "flex", alignItems: "center", justifyContent: "center", color: "#fff", fontSize: 10, fontWeight: 900 }}>{user.name.split(" ").map(w => w[0]).join("").slice(0, 2)}</div>
              <div style={{ lineHeight: 1.2 }}><span style={{ fontSize: 12, fontWeight: 800, color: "#333", display: "block" }}>{user.name.split(" ")[0]}</span>{isAdmin && <span style={{ fontSize: 9, fontWeight: 900, color: "#f59e0b", display: "flex", alignItems: "center", gap: 2 }}><IShield />ADMIN</span>}</div>
              <button onClick={() => setUser(null)} style={{ background: "none", border: "none", color: "#bbb", cursor: "pointer", display: "flex", padding: 2 }}><IOut /></button>
            </div>
          </div>
          <button className="mob" onClick={() => setMobileMenu(!mobileMenu)} style={{ background: "none", border: "none", color: "#333", cursor: "pointer", padding: 4, display: "flex" }}><IMenu /></button>
        </div>
        {mobileMenu && (<div className="mob" style={{ padding: "12px 0", display: "flex", flexDirection: "column", gap: 8, animation: "fUp .2s ease" }}><div style={{ position: "relative" }}><div style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", color: "#bbb" }}><ISearch /></div><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Buscar..." style={{ ...ip, width: "100%", paddingLeft: 34, fontSize: 14, padding: "10px 12px 10px 34px" }} /></div><div style={{ display: "flex", gap: 6 }}>{view === "liberacao" && <button onClick={openNew} style={{ flex: 1, padding: "10px 0", borderRadius: 10, background: "linear-gradient(135deg,#6366f1,#8b5cf6)", border: "none", color: "#fff", fontSize: 13, fontWeight: 800, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 4 }}><IPlus />Novo</button>}<button onClick={() => { setShowClients(true); setMobileMenu(false); }} style={{ flex: 1, padding: "10px 0", borderRadius: 10, background: "#fffbeb", border: "2px solid #fde68a", color: "#d97706", fontSize: 13, fontWeight: 800, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 4 }}><IStar />Clientes</button></div><div style={{ display: "flex", gap: 6 }}><button onClick={() => { setShowLog(!showLog); setMobileMenu(false); }} style={{ flex: 1, padding: "10px 0", borderRadius: 10, background: "#f7f7fb", border: "2px solid #e8e8ee", color: "#888", fontSize: 13, fontWeight: 800, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 4 }}><ILog />Log</button><button onClick={exportCSV} style={{ flex: 1, padding: "10px 0", borderRadius: 10, background: "#f7f7fb", border: "2px solid #e8e8ee", color: "#888", fontSize: 13, fontWeight: 800, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 4 }}><IDown />CSV</button></div><div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "8px 10px", borderRadius: 10, background: "#f7f7fb" }}><span style={{ fontSize: 13, fontWeight: 800, color: "#333" }}>{user.name}</span><button onClick={() => setUser(null)} style={{ background: "none", border: "none", color: "#999", cursor: "pointer", fontSize: 12 }}><IOut /></button></div></div>)}
      </header>

      <InstallApp variant="banner" />

      <div style={{ padding: "14px 20px 0" }}>
        <div style={{ display: "inline-flex", gap: 4, padding: 4, background: "#fff", border: "2px solid #eeeef2", borderRadius: 14 }}>
          <button onClick={() => setView("liberacao")} style={{ display: "flex", alignItems: "center", gap: 6, padding: "8px 16px", borderRadius: 10, border: "none", fontSize: 13, fontWeight: 800, cursor: "pointer", background: view === "liberacao" ? "linear-gradient(135deg,#6366f1,#8b5cf6)" : "transparent", color: view === "liberacao" ? "#fff" : "#888" }}><IBox /><span className="desk">Liberação de Contêineres</span><span className="mob">Liberação</span><span style={{ fontSize: 11, fontWeight: 900, padding: "1px 8px", borderRadius: 20, background: view === "liberacao" ? "rgba(255,255,255,.25)" : "#f0f0f5", color: view === "liberacao" ? "#fff" : "#888" }}>{cards.length}</span></button>
          <button onClick={() => setView("minutas")} style={{ display: "flex", alignItems: "center", gap: 6, padding: "8px 16px", borderRadius: 10, border: "none", fontSize: 13, fontWeight: 800, cursor: "pointer", background: view === "minutas" ? "linear-gradient(135deg,#0d9488,#14b8a6)" : "transparent", color: view === "minutas" ? "#fff" : "#888" }}><IDoc /><span className="desk">Controle de Minuta</span><span className="mob">Minutas</span>{minAlert > 0 ? <span style={{ fontSize: 11, fontWeight: 900, padding: "1px 8px", borderRadius: 20, background: "#dc2626", color: "#fff", animation: "pulse 1.5s infinite" }}>{minAlert}</span> : <span style={{ fontSize: 11, fontWeight: 900, padding: "1px 8px", borderRadius: 20, background: view === "minutas" ? "rgba(255,255,255,.25)" : "#f0f0f5", color: view === "minutas" ? "#fff" : "#888" }}>{minPend.length}</span>}</button>
        </div>
      </div>

      {view === "minutas" ? (
        <MinutasView minutas={minutas} userName={user.name} onChanged={reloadMinutas} />
      ) : (<>
      <div style={{ padding: "12px 20px 0" }}>
        <div style={{ display: "flex", gap: 5, overflowX: "auto", paddingBottom: 8 }}>
          <button onClick={() => setFilterStage("todos")} style={{ padding: "6px 16px", borderRadius: 9, fontSize: 12, fontWeight: 800, border: filterStage === "todos" ? "2px solid #6366f1" : "2px solid #e4e4ec", background: filterStage === "todos" ? "#f0eeff" : "#fff", color: filterStage === "todos" ? "#6366f1" : "#888", cursor: "pointer", whiteSpace: "nowrap", flexShrink: 0 }}>Todos ({cards.length})</button>
          {STAGES.map(s => { const n = cards.filter(c => c.stage === s.key).length; return <button key={s.key} onClick={() => setFilterStage(s.key)} style={{ padding: "6px 14px", borderRadius: 9, fontSize: 12, fontWeight: 800, border: filterStage === s.key ? `2px solid ${s.color}` : "2px solid #e4e4ec", background: filterStage === s.key ? s.bg : "#fff", color: filterStage === s.key ? s.color : "#bbb", cursor: "pointer", whiteSpace: "nowrap", display: "flex", alignItems: "center", gap: 4, flexShrink: 0 }}>{s.icon} {s.label} ({n})</button>; })}
        </div>
        <div style={{ display: "flex", gap: 5, overflowX: "auto", paddingBottom: 4 }}>
          {[{ key: "todos", label: "Todas as datas", color: "#888", bg: "#fff" },{ key: "urgente", label: `⚠️ Urgentes (${urgentCount})`, color: "#dc2626", bg: "#fef2f2" },{ key: "hoje", label: `🔥 Hoje (${todayCount})`, color: "#ef4444", bg: "#fef2f2" },{ key: "amanha", label: `⏰ Amanhã (${cards.filter(c => isTomorrow(c.data_retirada)).length})`, color: "#ea580c", bg: "#fff7ed" },{ key: "atrasado", label: `🚨 Atrasados (${cards.filter(c => isPast(c.data_retirada)).length})`, color: "#dc2626", bg: "#fef2f2" }].map(f => (<button key={f.key} onClick={() => setFilterDate(f.key)} style={{ padding: "5px 12px", borderRadius: 8, fontSize: 11, fontWeight: 800, border: filterDate === f.key ? `2px solid ${f.color}` : "2px solid #e4e4ec", background: filterDate === f.key ? f.bg : "#fff", color: filterDate === f.key ? f.color : "#bbb", cursor: "pointer", whiteSpace: "nowrap", flexShrink: 0 }}>{f.label}</button>))}
        </div>
      </div>

      <div style={{ display: "flex", gap: 0, padding: "12px 20px 32px", minHeight: "calc(100vh - 180px)" }} className="mfull">
        <div style={{ flex: 1, minWidth: 0 }}>
          {filtered.length === 0 ? (<div style={{ textAlign: "center", padding: "60px 20px", color: "#bbb" }}><div style={{ fontSize: 44, marginBottom: 10 }}>📭</div><div style={{ fontSize: 16, fontWeight: 800 }}>Nenhum processo encontrado</div><div style={{ fontSize: 13, marginTop: 6 }}>Clique em &quot;Novo Processo&quot; para criar</div></div>) : filtered.map((card, i) => { const stgData = STAGES.find(s => s.key === card.stage)!; const libAt = card.liberated_at ? new Date(card.liberated_at) : null; const autoMin = libAt ? Math.max(0, Math.ceil((libAt.getTime() + AUTO_DELETE_MS - Date.now()) / 60000)) : null; return <div key={card.id} style={{ animation: `fUp .25s ${i * 0.02}s both` }}><ProcessCard card={card} stgData={stgData} onEdit={openEdit} onDelete={id => setDeleteConfirm(id)} onChangeStage={changeStage} autoMin={autoMin} /></div>; })}
          {filtered.length > 0 && <div style={{ padding: "12px 18px", fontSize: 13, color: "#aaa", fontWeight: 700, display: "flex", justifyContent: "space-between" }}><span>{filtered.length} processo{filtered.length !== 1 ? "s" : ""}</span><span style={{ fontFamily: "var(--fm)" }}>{filtered.reduce((a, c) => a + (c.quantidade || 0), 0)} contêineres</span></div>}
        </div>
        {showLog && (<div style={{ width: 250, flexShrink: 0, marginLeft: 14, background: "#fff", borderRadius: 16, border: "2px solid #eeeef2", padding: 14, overflow: "auto", maxHeight: "calc(100vh - 180px)", position: "sticky", top: 90, animation: "slideR .25s cubic-bezier(.16,1,.3,1)" }}><h3 style={{ fontSize: 13, fontWeight: 800, color: "#888", marginBottom: 12, display: "flex", alignItems: "center", gap: 5 }}><ILog />Atividade</h3>{activityList.length === 0 ? <p style={{ fontSize: 12, color: "#ccc", textAlign: "center", padding: "14px 0" }}>Nenhuma atividade</p> : activityList.map((a, i) => (<div key={a.id} style={{ padding: "8px 0", borderBottom: i < activityList.length - 1 ? "1px solid #f5f5f8" : "none" }}><div style={{ fontSize: 12, color: "#444", lineHeight: 1.5, fontWeight: 600 }}>{a.text}</div><div style={{ fontSize: 10, color: "#bbb", marginTop: 2, fontFamily: "var(--fm)" }}>{ago(a.created_at)}</div></div>))}</div>)}
      </div>
      </>)}

      <Modal open={showForm} onClose={closeForm} title={editId ? "✏️ Editar Processo" : "📋 Novo Processo"}>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px 16px" }}>
          <Fl label="Exportador *"><input value={form.exportador} onChange={e => updateField("exportador", e.target.value)} placeholder="Nome do exportador" style={ip} /></Fl>
          <Fl label="Reserva (Booking) *"><input value={form.reserva} onChange={e => updateField("reserva", e.target.value)} placeholder="Nº da reserva" style={ip} /></Fl>
          <Fl label="Data de Retirada"><input type="date" value={form.data_retirada} onChange={e => updateField("data_retirada", e.target.value)} style={ip} /></Fl>
          <Fl label="Data de Carregamento"><input type="date" value={form.data_carregamento} onChange={e => updateField("data_carregamento", e.target.value)} style={ip} /></Fl>
          <Fl label="Referência"><input value={form.referencia} onChange={e => updateField("referencia", e.target.value)} placeholder="REF." style={ip} /></Fl>
          <Fl label="Transportadora"><input value={form.transportadora} onChange={e => updateField("transportadora", e.target.value)} placeholder="Nome" style={ip} /></Fl>
          <Fl label="Quantidade"><input type="number" min={1} value={form.quantidade} onChange={e => updateField("quantidade", parseInt(e.target.value) || 1)} style={ip} /></Fl>
          <Fl label="Tipo de Contêiner"><select value={form.tipo_container} onChange={e => updateField("tipo_container", e.target.value)} style={sl}>{CTYPES.map(t => <option key={t} value={t}>{t}</option>)}</select></Fl>
          <Fl label="Etapa" span><div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>{STAGES.map(s => <button key={s.key} onClick={() => updateField("stage", s.key)} style={{ padding: "6px 14px", borderRadius: 9, fontSize: 12, fontWeight: 800, border: form.stage === s.key ? `3px solid ${s.color}` : "2px solid #e4e4ec", background: form.stage === s.key ? s.bg : "#fff", color: form.stage === s.key ? s.color : "#bbb", cursor: "pointer", display: "flex", alignItems: "center", gap: 3 }}>{s.icon} {s.label}</button>)}</div></Fl>
          <Fl label="Comentários" span><textarea value={form.comentarios} onChange={e => updateField("comentarios", e.target.value)} placeholder="Observações, notas, instruções..." rows={3} style={{ ...ip, resize: "vertical" }} /></Fl>
          {!editId && matchedClient && matchedClient.notes.length > 0 && (
            <div style={{ gridColumn: "1/-1", padding: "14px 16px", borderRadius: 12, background: "linear-gradient(135deg,#fffbeb,#fef3c7)", border: "2px solid #f59e0b" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10, color: "#92400e", fontSize: 12, fontWeight: 900, textTransform: "uppercase", letterSpacing: ".05em" }}>
                <IStar /> Particularidades de "{matchedClient.client_name}" — {matchedClient.notes.length} nota{matchedClient.notes.length !== 1 ? "s" : ""}
              </div>
              <div style={{ fontSize: 11, color: "#92400e", marginBottom: 10, fontWeight: 700, fontStyle: "italic" }}>Será{matchedClient.notes.length !== 1 ? "ão" : ""} adicionada{matchedClient.notes.length !== 1 ? "s" : ""} automaticamente aos comentários ao criar o processo:</div>
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {matchedClient.notes.map((n, i) => (
                  <div key={n.id} style={{ display: "flex", gap: 8, padding: "10px 12px", background: "#fff", border: "1px solid #fde68a", borderLeft: "4px solid #f59e0b", borderRadius: 8 }}>
                    <span style={{ fontSize: 11, fontWeight: 900, color: "#f59e0b", fontFamily: "var(--fm)", flexShrink: 0 }}>#{i + 1}</span>
                    <div style={{ flex: 1, fontSize: 13, color: "#444", lineHeight: 1.5, fontWeight: 600, whiteSpace: "pre-wrap" }}>{n.text}</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 16 }}>
          <button onClick={closeForm} disabled={saving} style={{ padding: "10px 20px", borderRadius: 10, background: "#fff", border: "2px solid #e4e4ec", color: "#888", fontSize: 13, fontWeight: 700, cursor: saving ? "not-allowed" : "pointer", opacity: saving ? 0.5 : 1 }}>Cancelar</button>
          <button onClick={saveCard} disabled={saving || !form.exportador || !form.reserva} style={{ padding: "10px 28px", borderRadius: 10, background: "linear-gradient(135deg,#6366f1,#8b5cf6)", border: "none", color: "#fff", fontSize: 13, fontWeight: 800, cursor: saving ? "wait" : "pointer", opacity: (saving || !form.exportador || !form.reserva) ? 0.4 : 1, boxShadow: "0 4px 16px rgba(99,102,241,.25)" }}>{saving ? "Salvando..." : (editId ? "Salvar Alterações" : "Criar Processo")}</button>
        </div>
      </Modal>

      <Modal open={!!deleteConfirm} onClose={() => setDeleteConfirm(null)} title="⚠️ Excluir Processo" w={400}>
        <p style={{ color: "#555", fontSize: 14, fontWeight: 600, marginBottom: 16 }}>Tem certeza que deseja excluir? Ação irreversível.</p>
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
          <button onClick={() => setDeleteConfirm(null)} style={{ padding: "10px 20px", borderRadius: 10, background: "#fff", border: "2px solid #e4e4ec", color: "#888", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>Cancelar</button>
          <button onClick={() => deleteConfirm && handleDelete(deleteConfirm)} style={{ padding: "10px 24px", borderRadius: 10, background: "#ef4444", border: "none", color: "#fff", fontSize: 13, fontWeight: 800, cursor: "pointer" }}>Excluir</button>
        </div>
      </Modal>

      <Modal open={showMinAlert} onClose={() => setShowMinAlert(false)} title="📄 Atenção: minutas" w={560}>
        {minAlert === 0 ? (
          <div style={{ textAlign: "center", padding: "20px 0", color: "#059669", fontWeight: 800 }}>✅ Tudo resolvido por aqui!</div>
        ) : (<>
          <p style={{ fontSize: 13, color: "#555", fontWeight: 600, marginBottom: 14 }}>
            {minVencidas.length > 0 && <><b style={{ color: "#dc2626" }}>{minVencidas.length} vencida{minVencidas.length > 1 ? "s" : ""}</b>{minHoje.length > 0 ? " e " : ""}</>}
            {minHoje.length > 0 && <b style={{ color: "#ea580c" }}>{minHoje.length} vencendo hoje</b>}
            . Já resolveu alguma? Marque aqui mesmo.
          </p>
          <div style={{ display: "flex", flexDirection: "column", gap: 6, maxHeight: "50vh", overflow: "auto" }}>
            {minDue.map(m => { const n = daysUntil(m.data_vencimento); const venc = n < 0; return (
              <div key={m.id} style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", padding: "10px 12px", borderRadius: 10, background: venc ? "#fef2f2" : "#fff7ed", border: `1px solid ${venc ? "#fca5a5" : "#fdba74"}`, borderLeft: `5px solid ${venc ? "#dc2626" : "#ea580c"}` }}>
                <span style={{ fontSize: 15, fontWeight: 900, fontFamily: "var(--fm)" }}>{m.booking}</span>
                {m.depot && <span style={{ fontSize: 12, fontWeight: 800, color: "#4338ca", background: "#eef2ff", border: "1px solid #c7d2fe", padding: "2px 8px", borderRadius: 6 }}>🏭 {m.depot}</span>}
                {cntrList(m.cntr).map(c => <span key={c} style={{ fontSize: 12, fontWeight: 800, fontFamily: "var(--fm)", color: "#0f172a", background: "#fff", border: "1px solid #cbd5e1", padding: "2px 8px", borderRadius: 6 }}>📦 {c}</span>)}
                {m.exportador && <span style={{ fontSize: 13, fontWeight: 700, color: "#555" }}>{m.exportador}</span>}
                <span style={{ fontSize: 11, fontWeight: 900, color: venc ? "#dc2626" : "#ea580c" }}>{venc ? `🚨 VENCIDA · ${fd(m.data_vencimento)} · há ${Math.abs(n)}d` : "🔥 VENCE HOJE"}</span>
                <button onClick={() => resolveMinuta(m)} style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 4, padding: "6px 10px", borderRadius: 8, fontSize: 12, fontWeight: 800, cursor: "pointer", background: "#ecfdf5", border: "1px solid #a7f3d0", color: "#059669" }}><ICheck />Resolvida</button>
              </div>
            ); })}
          </div>
        </>)}
        {notifPermission() === "default" && <div style={{ marginTop: 14, display: "flex", alignItems: "center", gap: 8, padding: "10px 12px", borderRadius: 10, background: "#eff6ff", border: "1px solid #bfdbfe", fontSize: 12, fontWeight: 700, color: "#1e40af" }}><span style={{ flex: 1 }}>🔔 Quer ser avisada no aparelho quando uma minuta vencer?</span><button onClick={async () => { await askNotifPermission(); setTick(t => t + 1); }} style={{ padding: "6px 12px", borderRadius: 8, background: "#2563eb", border: "none", color: "#fff", fontSize: 12, fontWeight: 800, cursor: "pointer" }}>Ativar</button></div>}
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 16 }}>
          <button onClick={() => setShowMinAlert(false)} style={{ padding: "10px 20px", borderRadius: 10, background: "#fff", border: "2px solid #e4e4ec", color: "#888", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>Fechar</button>
          <button onClick={() => { setView("minutas"); setShowMinAlert(false); }} style={{ padding: "10px 22px", borderRadius: 10, background: "linear-gradient(135deg,#0d9488,#14b8a6)", border: "none", color: "#fff", fontSize: 13, fontWeight: 800, cursor: "pointer" }}>Ver minutas</button>
        </div>
      </Modal>

      <ClientsModal open={showClients} onClose={() => setShowClients(false)} clients={clientSpecs} userName={user.name} onChanged={reloadClients} />
    </div>
  );
}
