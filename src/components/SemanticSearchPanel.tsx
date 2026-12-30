"use client";

import { useEffect, useRef, useState } from "react";
import { Spinner } from "@/components/Spinner";
import { buttonClass } from "@/components/Button";
import { Check, CircleAlert, RefreshCw, Sparkles } from "lucide-react";
import { toast } from "@/components/Toasts";
import { Field, TextInput, Select } from "@/components/form";

// Semantic-search configuration (Settings → AI): provider, key, model, base
// URL, index status, and a background rebuild with live progress.

interface Status {
  pgvector: boolean;
  provider: "off" | "voyage" | "openai";
  model: string;
  base_url: string;
  has_key: boolean;
  indexed_docs: number;
  chunks: number;
  total_docs: number;
  index_model: string;
  reindex: { running: boolean; done: number; total: number; error: string };
}

const DEFAULTS = {
  voyage: { model: "voyage-3.5-lite", baseUrl: "https://api.voyageai.com/v1/embeddings" },
  openai: { model: "text-embedding-3-small", baseUrl: "https://api.openai.com/v1/embeddings" },
};

export function SemanticSearchPanel({ initial }: { initial: Status }) {
  const [status, setStatus] = useState<Status>(initial);
  const [provider, setProvider] = useState<string>(initial.provider);
  const [apiKey, setApiKey] = useState("");
  const [model, setModel] = useState(initial.provider === "off" ? "" : initial.model);
  const [baseUrl, setBaseUrl] = useState(initial.provider === "off" ? "" : initial.base_url);
  const [busy, setBusy] = useState(false);
  const pollRef = useRef<ReturnType<typeof setInterval> | undefined>(undefined);

  const defaults = provider === "voyage" || provider === "openai" ? DEFAULTS[provider] : null;

  // Poll status while a rebuild runs.
  useEffect(() => {
    if (!status.reindex.running) return;
    pollRef.current = setInterval(async () => {
      const res = await fetch("/api/admin/embeddings");
      if (res.ok) {
        const data = await res.json();
        setStatus(data);
        if (!data.reindex.running && pollRef.current) clearInterval(pollRef.current);
      }
    }, 2000);
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, [status.reindex.running]);

  async function send(payload: Record<string, unknown>, okText: string) {
    setBusy(true);
    try {
      const res = await fetch("/api/admin/embeddings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast("error", data?.error || "Could not save.");
      } else {
        if (data.state) setStatus(data.state);
        if (data.started) setStatus((s) => ({ ...s, reindex: { ...s.reindex, running: true } }));
        if (data.test) {
          if (data.test.ok) {
            toast("ok", `Connection works — ${data.test.dims}-dimension embeddings.`);
          } else {
            toast("error", data.test.error || "Connection test failed.");
          }
        } else {
          toast("ok", okText);
        }
      }
    } catch {
      toast("error", "Request failed.");
    }
    setBusy(false);
  }

  function payload(extra: Record<string, unknown> = {}) {
    return {
      provider,
      model,
      base_url: baseUrl,
      ...(apiKey.trim() ? { api_key: apiKey.trim() } : {}),
      ...extra,
    };
  }

  const configured = status.provider !== "off" && status.has_key;
  const pct = status.total_docs ? Math.round((status.indexed_docs / status.total_docs) * 100) : 0;

  return (
    <div id="semantic-search" className="scroll-mt-6 rounded-xl border border-slate-200 bg-surface p-4 shadow-xs">
      <h3 className="mb-1 flex items-center gap-2 font-semibold text-slate-900">
        <Sparkles className="h-4 w-4 text-compass-600" /> Semantic search
      </h3>
      <p className="mb-3 text-sm text-slate-500">
        Understands meaning, not just keywords — &ldquo;how do we handle refunds?&rdquo; finds the
        billing policy even when no words match. Works alongside keyword search in the app and in
        Ask answers; the public site stays keyword-only. Requires the{" "}
        <code className="rounded-sm bg-slate-100 px-1 text-xs">pgvector</code> Postgres extension and
        an embeddings provider.
      </p>

      {!status.pgvector ? (
        <div className="notice-warn mb-3 flex items-start gap-2 rounded-lg border px-3 py-2 text-sm">
          <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            The <strong>pgvector</strong> extension isn&rsquo;t available in your PostgreSQL.
            Deployments using the bundled docker-compose get it automatically from 0.49 — for an
            external database, install <code className="font-mono">postgresql-16-pgvector</code>{" "}
            (or your distro&rsquo;s equivalent) and try again.
          </span>
        </div>
      ) : configured ? (
        <div className="notice-ok mb-3 flex items-center gap-2 rounded-lg border px-3 py-2 text-sm">
          <Check className="h-4 w-4 shrink-0" />
          <span>
            Semantic search is <strong>on</strong> — {status.indexed_docs} of {status.total_docs}{" "}
            documents indexed ({status.chunks} chunks
            {status.index_model ? `, model ${status.index_model}` : ""}).
          </span>
        </div>
      ) : (
        <div className="mb-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-600">
          Semantic search is <strong>off</strong> — searches use keywords only.
        </div>
      )}

      {status.reindex.running && (
        <div className="mb-3 flex items-center gap-2 rounded-lg border border-compass-100 bg-compass-50 px-3 py-2 text-sm text-compass-700">
          <Spinner />
          Rebuilding index… {status.reindex.done} / {status.reindex.total} documents
        </div>
      )}
      {status.reindex.error && !status.reindex.running && (
        <div className="notice-error mb-3 rounded-lg border px-3 py-2 text-sm">
          Last rebuild failed: {status.reindex.error}
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Provider">
          <Select
            value={provider}
            onChange={(e) => {
              const p = e.target.value;
              setProvider(p);
              if (p === "voyage" || p === "openai") {
                setModel(DEFAULTS[p].model);
                setBaseUrl(DEFAULTS[p].baseUrl);
              }
            }}
          >
            <option value="off">Off</option>
            <option value="voyage">Voyage AI</option>
            <option value="openai">OpenAI-compatible (OpenAI, Ollama, LM Studio…)</option>
          </Select>
        </Field>
        <Field
          label={
            <>
              API key {status.has_key && <span className="text-slate-500">(saved — enter to replace)</span>}
            </>
          }
        >
          <TextInput
            type="password"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            className="font-mono"
            placeholder={provider === "voyage" ? "pa-…" : "sk-… (any value for local engines)"}
            autoComplete="off"
            spellCheck={false}
            disabled={provider === "off"}
          />
        </Field>
        <Field label="Embedding model">
          <TextInput
            value={model}
            onChange={(e) => setModel(e.target.value)}
            placeholder={defaults?.model ?? ""}
            disabled={provider === "off"}
          />
        </Field>
        <Field
          label={
            <>
              Endpoint URL <span className="text-slate-500">(change for Ollama or a gateway)</span>
            </>
          }
        >
          <TextInput
            value={baseUrl}
            onChange={(e) => setBaseUrl(e.target.value)}
            placeholder={defaults?.baseUrl ?? ""}
            disabled={provider === "off"}
          />
        </Field>
      </div>
      <p className="mt-2 text-xs text-slate-500">
        Changing the model re-embeds everything on the next rebuild. Documents embed automatically
        as they&rsquo;re created and edited; use Rebuild to index existing content the first time.
      </p>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          onClick={() => send(payload(), "Semantic search settings saved.").then(() => setApiKey(""))}
          disabled={busy}
          className={buttonClass("primary")}
        >
          {busy ? "Working…" : "Save"}
        </button>
        <button
          onClick={() => send(payload({ action: "test" }), "Connection works.")}
          disabled={busy || provider === "off"}
          className={buttonClass("secondary")}
        >
          Test connection
        </button>
        <button
          onClick={() => send({ action: "reindex" }, "Rebuild started.")}
          disabled={busy || !configured || !status.pgvector || status.reindex.running}
          className={buttonClass("secondary")}
        >
          <RefreshCw className="h-4 w-4" /> Rebuild index
        </button>
      </div>
    </div>
  );
}
