"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "../../lib/supabase";

type PaymentStatus = "Paid" | "Partial" | "Pending";
type PaymentMethod = "cash" | "gpay" | null;
type PublicPayment = {
  session_id: string;
  session_date: string;
  session_name: string;
  turf_name: string | null;
  player_id: string | null;
  player_name: string | null;
  payment_status: PaymentStatus | null;
  amount_received: number | null;
  payment_method: PaymentMethod;
};

function formatMoney(value: number) {
  return `₹${value.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
}

function paymentDescription(row: PublicPayment) {
  if (row.payment_status === "Pending") return "Pending";
  const method = row.payment_method === "cash" ? "Cash" : row.payment_method === "gpay" ? "GPay" : "Method not recorded";
  return `${row.payment_status || "Pending"} · ${method} · ${formatMoney(Number(row.amount_received || 0))}`;
}

export default function PaymentStatusPage() {
  const [payments, setPayments] = useState<PublicPayment[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<"All" | PaymentStatus>("All");
  const [search, setSearch] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const { data, error: fetchError } = await supabase.rpc("cricket_public_payment_list");
    if (fetchError) {
      setError(fetchError.message);
      setLoading(false);
      return;
    }
    const rows = (data || []) as PublicPayment[];
    setPayments(rows);
    const linkedId = new URLSearchParams(window.location.search).get("session") || "";
    setSelectedId((previous) => {
      if (linkedId && rows.some((r) => r.session_id === linkedId)) return linkedId;
      if (previous && rows.some((r) => r.session_id === previous)) return previous;
      return [...rows].sort((a, b) => b.session_date.localeCompare(a.session_date))[0]?.session_id || "";
    });
    setLoading(false);
  }, []);

  useEffect(() => { void load(); }, [load]);

  const sessions = useMemo(() => {
    const unique = new Map<string, PublicPayment>();
    payments.forEach((row) => { if (!unique.has(row.session_id)) unique.set(row.session_id, row); });
    return [...unique.values()].sort((a, b) => b.session_date.localeCompare(a.session_date));
  }, [payments]);

  const session = sessions.find((s) => s.session_id === selectedId);
  const allPlayers = payments.filter((r) => r.session_id === selectedId && r.player_id && r.player_name)
    .sort((a, b) => (a.player_name || "").localeCompare(b.player_name || ""));
  const counts = {
    Paid: allPlayers.filter((p) => p.payment_status === "Paid").length,
    Partial: allPlayers.filter((p) => p.payment_status === "Partial").length,
    Pending: allPlayers.filter((p) => p.payment_status === "Pending").length,
  };
  const visiblePlayers = allPlayers.filter((row) =>
    (filter === "All" || row.payment_status === filter) &&
    (row.player_name || "").toLowerCase().includes(search.trim().toLowerCase())
  );

  function selectSession(id: string) {
    setSelectedId(id);
    setFilter("All");
    setSearch("");
    const url = new URL(window.location.href);
    url.searchParams.set("session", id);
    window.history.replaceState({}, "", url.toString());
  }

  async function copyText(value: string, message: string) {
    try {
      await navigator.clipboard.writeText(value);
      setNotice(message);
    } catch {
      window.prompt("Copy this text:", value);
    }
  }

  function copyLink() {
    const url = new URL(window.location.href);
    url.searchParams.set("session", selectedId);
    void copyText(url.toString(), "Link copied! Paste it in your WhatsApp group.");
  }

  function copyWhatsApp() {
    if (!session) return;
    const title = `🏏 *Sunday Cricket Payment Status*\n📅 ${session.session_date} · ${session.turf_name || session.session_name}\n`;
    const lines = allPlayers.map((p) => {
      const icon = p.payment_status === "Paid" ? "✅" : p.payment_status === "Partial" ? "🟡" : "🔴";
      return `${icon} ${p.player_name} — ${paymentDescription(p)}`;
    });
    const footer = `\n✅ Paid: ${counts.Paid}  |  🟡 Partial: ${counts.Partial}  |  🔴 Pending: ${counts.Pending}\n🔗 ${window.location.origin}/payment-status?session=${encodeURIComponent(selectedId)}`;
    void copyText(`${title}\n${lines.join("\n")}${footer}`, "WhatsApp list copied!");
  }

  return (
    <main className="min-h-screen bg-[#070f20] text-white">
      <div className="mx-auto max-w-3xl space-y-6 px-4 py-8 sm:py-12">
        <header className="rounded-3xl border border-cyan-400/20 bg-gradient-to-br from-[#132a43] via-[#102035] to-[#111a2b] p-6 shadow-2xl sm:p-8">
          <div className="mb-5 flex items-center justify-between gap-3">
            <span className="rounded-full border border-cyan-400/30 bg-cyan-400/10 px-3 py-1 text-xs font-semibold tracking-wide text-cyan-200">ITTEHAAD · SUNDAY CRICKET</span>
            <Link href="/" className="text-sm text-slate-300 hover:text-white">Home</Link>
          </div>
          <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">🏏 Payment Status</h1>
          <p className="mt-2 text-sm text-slate-300">See who has paid for this Sunday. Updated by the cricket organiser.</p>
          <div className="mt-6">
            <label htmlFor="session-select" className="mb-2 block text-sm font-medium text-slate-200">Choose Sunday session</label>
            <select id="session-select" value={selectedId} onChange={(e) => selectSession(e.target.value)}
              className="w-full rounded-xl border border-slate-500/40 bg-[#172940] px-4 py-3 text-white outline-none focus:border-cyan-400">
              {sessions.map((s) => <option key={s.session_id} value={s.session_id}>{s.session_date} · {s.session_name} · {s.turf_name || "Turf"}</option>)}
            </select>
            {session && <p className="mt-3 text-sm text-slate-300">📅 {session.session_date} &nbsp; 📍 {session.turf_name || "Cricket Turf"} &nbsp; 👥 {allPlayers.length} players</p>}
          </div>
        </header>

        {error && <div role="alert" className="rounded-xl border border-red-500/40 bg-red-950/50 p-4 text-red-200">{error}</div>}
        {loading ? <p className="py-8 text-center text-slate-300">Loading payment statuses...</p> : (
          <>
            <section className="grid grid-cols-3 gap-2 sm:gap-3" aria-label="Payment counts">
              {([
                ["Paid", counts.Paid, "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"],
                ["Partial", counts.Partial, "border-amber-500/30 bg-amber-500/10 text-amber-300"],
                ["Pending", counts.Pending, "border-rose-500/30 bg-rose-500/10 text-rose-300"],
              ] as const).map(([label, value, color]) => (
                <div key={label} className={`rounded-2xl border p-4 text-center ${color}`}>
                  <div className="text-3xl font-black tabular-nums">{value}</div><div className="mt-1 text-xs font-semibold sm:text-sm">{label}</div>
                </div>
              ))}
            </section>

            <section className="overflow-hidden rounded-3xl border border-white/10 bg-[#111d30] shadow-xl">
              <div className="space-y-3 border-b border-white/10 p-4 sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-lg font-bold">Players who attended</h2>
                  <button onClick={() => void load()} className="rounded-lg border border-white/15 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-white/10">↻ Refresh</button>
                </div>
                <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search player name..." aria-label="Search player name"
                  className="w-full rounded-xl border border-white/10 bg-[#0b1628] px-4 py-3 text-sm text-white placeholder:text-slate-500 outline-none focus:border-cyan-400" />
                <div className="flex flex-wrap gap-2">
                  {(["All", "Paid", "Partial", "Pending"] as const).map((f) => (
                    <button key={f} onClick={() => setFilter(f)} className={`rounded-full px-4 py-2 text-xs font-semibold transition ${filter === f ? "bg-cyan-500 text-slate-950" : "bg-white/10 text-slate-300 hover:bg-white/15"}`}>{f}</button>
                  ))}
                </div>
              </div>
              <div className="divide-y divide-white/10">
                {visiblePlayers.map((row) => {
                  const status = row.payment_status || "Pending";
                  const colors = status === "Paid" ? "bg-emerald-500/15 text-emerald-300" : status === "Partial" ? "bg-amber-500/15 text-amber-300" : "bg-rose-500/15 text-rose-300";
                  return (
                    <div key={`${row.session_id}-${row.player_id}`} className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-5">
                      <div className="flex min-w-0 items-center gap-3">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-cyan-500/10 text-sm font-bold text-cyan-200">{(row.player_name || "?").slice(0, 1).toUpperCase()}</div>
                        <div className="min-w-0"><p className="font-semibold">{row.player_name}</p>
                          {status !== "Pending" && <p className="mt-1 text-xs text-slate-400">{row.payment_method === "cash" ? "Cash" : row.payment_method === "gpay" ? "GPay" : "Method not recorded"} · {formatMoney(Number(row.amount_received || 0))} received</p>}
                        </div>
                      </div>
                      <span className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-bold ${colors}`}>{status === "Paid" ? "✓ Paid" : status === "Partial" ? "◐ Partial" : "● Pending"}</span>
                    </div>
                  );
                })}
                {!visiblePlayers.length && <p className="px-5 py-10 text-center text-slate-400">No players match this view.</p>}
              </div>
            </section>
            <div className="grid gap-3 sm:grid-cols-2">
              <button disabled={!selectedId} onClick={copyLink} className="rounded-xl bg-cyan-500 px-5 py-3 font-bold text-[#071323] hover:bg-cyan-400 disabled:opacity-50">🔗 Copy public page link</button>
              <button disabled={!selectedId} onClick={copyWhatsApp} className="rounded-xl bg-emerald-600 px-5 py-3 font-bold text-white hover:bg-emerald-500 disabled:opacity-50">📋 Copy WhatsApp status list</button>
            </div>
            {notice && <p role="status" className="text-center text-sm text-emerald-300">{notice}</p>}
            <p className="pb-5 text-center text-xs text-slate-500">Read-only page · Payments are recorded by the cricket organiser.</p>
          </>
        )}
      </div>
    </main>
  );
}
