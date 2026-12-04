
"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "../../lib/supabase";

const ADMIN_EMAIL = "kashifanisahmedbaksh3@gmail.com";

type Method = "cash" | "gpay";
type Status = "Paid" | "Partial" | "Pending";

type PublicRow = {
  session_id: string;
  session_date: string;
  session_name: string;
  turf_name: string | null;
  player_name: string | null;
  player_id: string | null;
  payment_status: Status | null;
};

type PaymentRow = {
  id: string;
  player_id: string;
  amount_paid: number | null;
  payment_method: Method | null;
  players: { name: string } | null;
};

type Session = {
  id: string;
  session_date: string;
  custom_share_amount: number | null;
  booking_amount: number | null;
  session_players: PaymentRow[];
};

const money = (n: number) =>
  `₹${n.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

export default function PaymentsPage() {
  const [isAdmin, setIsAdmin] = useState(false);
  const [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [publicRows, setPublicRows] = useState<PublicRow[]>([]);
  const [adminSessions, setAdminSessions] = useState<Session[]>([]);
  const [sessionId, setSessionId] = useState("");
  const [shareDraft, setShareDraft] = useState("");
  const [drafts, setDrafts] = useState<
    Record<string, { amount: string; method: Method }>
  >({});
  const [saving, setSaving] = useState("");
  const [filter, setFilter] = useState("All");

  const load = useCallback(async (admin: boolean) => {
    setLoading(true);
    setError("");

    const { data, error: publicError } = await supabase.rpc(
      "cricket_public_payment_status"
    );

    if (publicError) {
      setError(publicError.message);
      setLoading(false);
      return;
    }

    const rows = (data || []) as PublicRow[];
    setPublicRows(rows);

    const linkedId =
      new URLSearchParams(window.location.search).get("session") || "";

    setSessionId((previous) => {
      const wanted = linkedId || previous;
      return rows.some((r) => r.session_id === wanted)
        ? wanted
        : rows[0]?.session_id || "";
    });

    if (admin) {
      const { data: adminData, error: adminError } = await supabase
        .from("sessions")
        .select(`
          id,
          session_date,
          custom_share_amount,
          booking_amount,
          session_players(
            id,
            player_id,
            amount_paid,
            payment_method,
            players(name)
          )
        `)
        .order("session_date", { ascending: false });

      if (adminError) {
        setError(adminError.message);
      } else {
        setAdminSessions((adminData || []) as unknown as Session[]);
      }
    } else {
      setAdminSessions([]);
    }

    setLoading(false);
  }, []);

  useEffect(() => {
    let active = true;

    async function initialize() {
      const { data } = await supabase.auth.getUser();
      if (!active) return;

      const admin =
        data.user?.email?.toLowerCase() === ADMIN_EMAIL;

      setIsAdmin(admin);
      setReady(true);
      await load(admin);
    }

    initialize();

    const { data: authListener } =
      supabase.auth.onAuthStateChange((_event, session) => {
        const admin =
          session?.user?.email?.toLowerCase() === ADMIN_EMAIL;
        setIsAdmin(admin);
        setReady(true);
        void load(admin);
      });

    return () => {
      active = false;
      authListener.subscription.unsubscribe();
    };
  }, [load]);

  const sessionOptions = useMemo(() => {
    const map = new Map<string, PublicRow>();
    for (const row of publicRows) {
      if (!map.has(row.session_id)) {
        map.set(row.session_id, row);
      }
    }
    return Array.from(map.values()).sort((a, b) =>
      b.session_date.localeCompare(a.session_date)
    );
  }, [publicRows]);

  const selected = sessionOptions.find(
    (s) => s.session_id === sessionId
  );

  const adminSession = adminSessions.find((s) => s.id === sessionId);
  const share = Number(adminSession?.custom_share_amount || 0);

  useEffect(() => {
    setShareDraft(
      adminSession?.custom_share_amount == null
        ? ""
        : String(adminSession.custom_share_amount)
    );
  }, [adminSession?.custom_share_amount, sessionId]);

  const playerRows = publicRows
    .filter((r) => r.session_id === sessionId && r.player_id)
    .sort((a, b) =>
      (a.player_name || "").localeCompare(b.player_name || "")
    );

  const counts = {
    paid: playerRows.filter((r) => r.payment_status === "Paid").length,
    partial: playerRows.filter((r) => r.payment_status === "Partial").length,
    pending: playerRows.filter((r) => r.payment_status === "Pending").length,
  };

  const collected = (adminSession?.session_players || []).reduce(
    (sum, r) => sum + Number(r.amount_paid || 0),
    0
  );

  const cash = (adminSession?.session_players || [])
    .filter((r) => r.payment_method === "cash")
    .reduce((sum, r) => sum + Number(r.amount_paid || 0), 0);

  const gpay = (adminSession?.session_players || [])
    .filter((r) => r.payment_method === "gpay")
    .reduce((sum, r) => sum + Number(r.amount_paid || 0), 0);

  const pendingAmount = (adminSession?.session_players || []).reduce(
    (sum, r) => sum + Math.max(0, share - Number(r.amount_paid || 0)),
    0
  );

  async function refresh() {
    await load(isAdmin);
  }

  async function saveShare() {
    if (!isAdmin || !sessionId) return;

    const value = Number(shareDraft);
    if (
      !shareDraft.trim() ||
      !Number.isFinite(value) ||
      value <= 0 ||
      Math.round(value * 100) !== value * 100
    ) {
      setError("Enter a valid amount greater than zero.");
      return;
    }

    setSaving("share");
    setError("");

    const { error: e } = await supabase.rpc(
      "cricket_admin_set_share",
      {
        p_session_id: sessionId,
        p_amount: value,
      }
    );

    if (e) setError(e.message);
    else await refresh();

    setSaving("");
  }

  function updateDraft(
    id: string,
    field: "amount" | "method",
    value: string
  ) {
    setDrafts((previous) => ({
      ...previous,
      [id]: {
        amount: previous[id]?.amount ?? "",
        method: previous[id]?.method ?? "gpay",
        [field]: value,
      },
    }));
  }

  async function savePayment(id: string, reset = false) {
    if (!isAdmin || !sessionId) return;

    const draft = drafts[id];
    const amount = reset ? 0 : Number(draft?.amount);
    const method = reset ? null : draft?.method || "gpay";

    if (
      !reset &&
      (!draft?.amount?.trim() ||
        !Number.isFinite(amount) ||
        amount <= 0)
    ) {
      setError("Enter a valid payment amount.");
      return;
    }

    const existing = adminSession?.session_players.find(
      (r) => r.id === id
    );

    if (
      Number(existing?.amount_paid || 0) > 0 &&
      !window.confirm("Replace this player's recorded payment?")
    ) {
      return;
    }

    setSaving(id);
    setError("");

    const { error: e } = await supabase.rpc(
      "cricket_admin_set_payment",
      {
        p_session_player_id: id,
        p_session_id: sessionId,
        p_amount: amount,
        p_method: method,
      }
    );

    if (e) {
      setError(e.message);
    } else {
      setDrafts((previous) => {
        const next = { ...previous };
        delete next[id];
        return next;
      });
      await refresh();
    }

    setSaving("");
  }

  async function shareLink() {
    if (!sessionId) return;

    const url = new URL(window.location.href);
    url.searchParams.set("session", sessionId);

    try {
      await navigator.clipboard.writeText(url.toString());
      alert("Payment status link copied!");
    } catch {
      window.prompt("Copy this payment link:", url.toString());
    }
  }

  function chooseSession(id: string) {
    setSessionId(id);
    setFilter("All");
    setDrafts({});

    const url = new URL(window.location.href);
    url.searchParams.set("session", id);
    window.history.replaceState({}, "", url.toString());
  }

  if (!ready || loading) {
    return (
      <main className="min-h-screen bg-slate-950 p-8 text-white">
        Loading Sunday payments...
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-950 p-4 text-white sm:p-6">
      <div className="mx-auto max-w-5xl space-y-6">
        <Link href="/" className="text-sm text-slate-400">
          ← Back to Dashboard
        </Link>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-3xl font-bold">
              🏏 Sunday Payment Tracker
            </h1>
            <p className="mt-1 text-sm text-slate-400">
              {isAdmin ? "Admin payment management" : "Player payment status"}
            </p>
          </div>
          <button
            onClick={refresh}
            className="rounded-lg border border-slate-700 px-4 py-2 text-sm"
          >
            Refresh
          </button>
        </div>

        {error && (
          <div className="rounded-xl border border-red-500 p-3 text-red-300">
            {error}
          </div>
        )}

        <section className="rounded-2xl bg-slate-900 p-5">
          <label className="mb-2 block font-medium">
            Select Sunday Session
          </label>

          <select
            value={sessionId}
            onChange={(e) => chooseSession(e.target.value)}
            className="w-full rounded-lg border border-slate-700 bg-slate-800 p-3"
          >
            {sessionOptions.map((s) => (
              <option key={s.session_id} value={s.session_id}>
                {s.session_date} — {s.session_name}
              </option>
            ))}
          </select>

          {selected && (
            <p className="mt-3 text-sm text-slate-400">
              📍 {selected.turf_name || "Cricket Turf"}
            </p>
          )}

          <button
            onClick={shareLink}
            disabled={!sessionId}
            className="mt-4 rounded-lg bg-green-600 px-4 py-2 font-semibold disabled:opacity-50"
          >
            🔗 Copy WhatsApp Payment Link
          </button>
        </section>

        {isAdmin && adminSession && (
          <section className="space-y-4 rounded-2xl bg-slate-900 p-5">
            <h2 className="text-xl font-bold">Admin Payment Settings</h2>

            <div className="flex flex-wrap items-end gap-3">
              <label className="text-sm">
                Contribution per player (₹)
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={shareDraft}
                  onChange={(e) => setShareDraft(e.target.value)}
                  className="mt-2 block w-40 rounded-lg bg-slate-800 p-3"
                />
              </label>

              <button
                onClick={saveShare}
                disabled={saving !== ""}
                className="rounded-lg bg-green-600 px-5 py-3 font-semibold disabled:opacity-50"
              >
                Save Amount
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              {[
                ["Each Pays", money(share)],
                ["Collected", money(collected)],
                ["Cash", money(cash)],
                ["GPay", money(gpay)],
                ["Outstanding", money(pendingAmount)],
              ].map(([label, value]) => (
                <div key={label} className="rounded-xl bg-slate-800 p-3">
                  <p className="text-xs text-slate-400">{label}</p>
                  <p className="mt-2 text-lg font-bold">{value}</p>
                </div>
              ))}
            </div>
          </section>
        )}

        <section className="space-y-4 rounded-2xl bg-slate-900 p-5">
          <h2 className="text-xl font-bold">Players Who Attended</h2>

          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl bg-green-950 p-3">
              <p className="text-2xl font-bold text-green-300">
                {counts.paid}
              </p>
              <p className="text-xs">Paid</p>
            </div>
            <div className="rounded-xl bg-amber-950 p-3">
              <p className="text-2xl font-bold text-amber-300">
                {counts.partial}
              </p>
              <p className="text-xs">Partial</p>
            </div>
            <div className="rounded-xl bg-red-950 p-3">
              <p className="text-2xl font-bold text-red-300">
                {counts.pending}
              </p>
              <p className="text-xs">Pending</p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {["All", "Paid", "Partial", "Pending"].map((value) => (
              <button
                key={value}
                onClick={() => setFilter(value)}
                className={`rounded-lg px-4 py-2 text-sm ${
                  filter === value
                    ? "bg-cyan-600 text-white"
                    : "bg-slate-800 text-slate-300"
                }`}
              >
                {value}
              </button>
            ))}
          </div>

          <div className="space-y-3">
            {playerRows
              .filter(
                (r) =>
                  filter === "All" || r.payment_status === filter
              )
              .map((r) => {
                const adminRow = adminSession?.session_players.find(
                  (p) => p.player_id === r.player_id
                );

                const status = r.payment_status || "Pending";
                const paid = Number(adminRow?.amount_paid || 0);

                return (
                  <div
                    key={`${r.session_id}-${r.player_id}`}
                    className="rounded-xl border border-slate-700 bg-slate-800 p-4"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <span className="font-semibold">
                        {r.player_name || "Player"}
                      </span>

                      <span
                        className={`rounded-full px-3 py-1 text-xs font-bold ${
                          status === "Paid"
                            ? "bg-green-950 text-green-300"
                            : status === "Partial"
                              ? "bg-amber-950 text-amber-300"
                              : "bg-red-950 text-red-300"
                        }`}
                      >
                        {status === "Paid"
                          ? "✅ Paid"
                          : status === "Partial"
                            ? "🟡 Partial"
                            : "🔴 Pending"}
                      </span>
                    </div>

                    {isAdmin && adminRow && (
                      <div className="mt-4 space-y-3 border-t border-slate-700 pt-3">
                        <p className="text-sm text-slate-400">
                          Received: {money(paid)} · Due:{" "}
                          {money(Math.max(share - paid, 0))}
                          {adminRow.payment_method
                            ? ` · ${adminRow.payment_method.toUpperCase()}`
                            : ""}
                        </p>

                        <div className="flex flex-wrap items-end gap-2">
                          <label className="text-xs">
                            Amount received
                            <input
                              type="number"
                              min="0.01"
                              step="0.01"
                              placeholder="100"
                              value={drafts[adminRow.id]?.amount ?? ""}
                              onChange={(e) =>
                                updateDraft(
                                  adminRow.id,
                                  "amount",
                                  e.target.value
                                )
                              }
                              className="mt-1 block w-32 rounded-lg bg-slate-900 p-3"
                            />
                          </label>

                          <label className="text-xs">
                            Received through
                            <select
                              value={drafts[adminRow.id]?.method ?? "gpay"}
                              onChange={(e) =>
                                updateDraft(
                                  adminRow.id,
                                  "method",
                                  e.target.value
                                )
                              }
                              className="mt-1 block rounded-lg bg-slate-900 p-3"
                            >
                              <option value="gpay">GPay</option>
                              <option value="cash">Cash</option>
                            </select>
                          </label>

                          <button
                            disabled={saving !== "" || share <= 0}
                            onClick={() => savePayment(adminRow.id)}
                            className="rounded-lg bg-green-600 px-4 py-3 text-sm font-bold disabled:opacity-50"
                          >
                            Save Payment
                          </button>

                          <button
                            disabled={saving !== ""}
                            onClick={() => savePayment(adminRow.id, true)}
                            className="rounded-lg border border-red-500 px-4 py-3 text-sm text-red-300 disabled:opacity-50"
                          >
                            Reset
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}

            {playerRows.length === 0 && (
              <p className="text-slate-400">
                No players found for this Sunday session.
              </p>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
