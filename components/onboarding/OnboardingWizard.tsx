"use client";

import { useActionState, useState } from "react";
import { submitOnboarding, type OnboardingFormState } from "@/app/onboarding/actions";
import { MAX_KEYWORDS } from "@/lib/validation/onboarding";

const initialState: OnboardingFormState = { error: null };

const STEPS = [
  { id: 1, label: "Workspace" },
  { id: 2, label: "Keywords" },
  { id: 3, label: "Competitors" },
] as const;

export function OnboardingWizard() {
  const [state, formAction, isPending] = useActionState(submitOnboarding, initialState);
  const [step, setStep] = useState<1 | 2 | 3>(1);

  const [name, setName] = useState("");
  const [industry, setIndustry] = useState("");
  const [niche, setNiche] = useState("");

  const [keywordInput, setKeywordInput] = useState("");
  const [keywords, setKeywords] = useState<string[]>([]);

  const [competitorInput, setCompetitorInput] = useState("");
  const [competitors, setCompetitors] = useState<string[]>([]);

  function addKeyword() {
    const value = keywordInput.trim();
    if (!value || keywords.includes(value) || keywords.length >= MAX_KEYWORDS) {
      setKeywordInput("");
      return;
    }
    setKeywords([...keywords, value]);
    setKeywordInput("");
  }

  function addCompetitor() {
    const value = competitorInput.trim();
    if (!value || competitors.includes(value)) {
      setCompetitorInput("");
      return;
    }
    setCompetitors([...competitors, value]);
    setCompetitorInput("");
  }

  const canGoToStep2 = name.trim().length >= 2 && industry.trim().length >= 2 && niche.trim().length >= 10;
  const canGoToStep3 = keywords.length >= 1;
  const canSubmit = competitors.length >= 1;

  return (
    <div className="mx-auto max-w-2xl">
      <ol className="mb-10 flex items-center justify-center gap-4 text-sm font-medium">
        {STEPS.map((s) => (
          <li
            key={s.id}
            className={`flex items-center gap-2 ${
              s.id === step ? "text-blue-600" : "text-slate-400"
            }`}
          >
            <span
              className={`flex h-6 w-6 items-center justify-center rounded-full border text-xs ${
                s.id === step
                  ? "border-blue-600 bg-blue-50"
                  : "border-slate-300"
              }`}
            >
              {s.id}
            </span>
            {s.label}
          </li>
        ))}
      </ol>

      <form action={formAction} className="rounded-lg border border-slate-200 bg-white p-8 shadow-sm">
        {/* Hidden fields keep collected data in the FormData across steps */}
        <input type="hidden" name="name" value={name} />
        <input type="hidden" name="industry" value={industry} />
        <input type="hidden" name="niche" value={niche} />
        {keywords.map((keyword) => (
          <input key={keyword} type="hidden" name="targetKeywords" value={keyword} />
        ))}
        {competitors.map((competitor) => (
          <input key={competitor} type="hidden" name="competitors" value={competitor} />
        ))}

        {step === 1 && (
          <div className="space-y-5">
            <h2 className="text-lg font-semibold text-slate-900">Tell us about your workspace</h2>
            <div>
              <label className="block text-sm font-medium text-slate-700">Workspace name</label>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                placeholder="Acme Creators"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700">Industry</label>
              <input
                value={industry}
                onChange={(e) => setIndustry(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                placeholder="Personal finance"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700">Niche description</label>
              <textarea
                value={niche}
                onChange={(e) => setNiche(e.target.value)}
                rows={3}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                placeholder="Budgeting and investing tips for early-career professionals."
              />
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-5">
            <h2 className="text-lg font-semibold text-slate-900">Target keywords</h2>
            <p className="text-sm text-slate-500">
              Add up to {MAX_KEYWORDS} keywords that describe the topics you want to grow around.
            </p>
            <div className="flex gap-2">
              <input
                value={keywordInput}
                onChange={(e) => setKeywordInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === ",") {
                    e.preventDefault();
                    addKeyword();
                  }
                }}
                className="flex-1 rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                placeholder="e.g. index funds"
                disabled={keywords.length >= MAX_KEYWORDS}
              />
              <button
                type="button"
                onClick={addKeyword}
                disabled={keywords.length >= MAX_KEYWORDS}
                className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-40"
              >
                Add
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {keywords.map((keyword) => (
                <span
                  key={keyword}
                  className="flex items-center gap-2 rounded-full bg-blue-50 px-3 py-1 text-sm text-blue-700"
                >
                  {keyword}
                  <button
                    type="button"
                    onClick={() => setKeywords(keywords.filter((k) => k !== keyword))}
                    className="text-blue-400 hover:text-blue-700"
                    aria-label={`Remove ${keyword}`}
                  >
                    &times;
                  </button>
                </span>
              ))}
            </div>
            <p className="text-xs text-slate-400">
              {keywords.length}/{MAX_KEYWORDS} keywords added
            </p>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-5">
            <h2 className="text-lg font-semibold text-slate-900">Competitor channels</h2>
            <p className="text-sm text-slate-500">
              Add at least one competitor channel by handle (@channel) or full YouTube URL.
            </p>
            <div className="flex gap-2">
              <input
                value={competitorInput}
                onChange={(e) => setCompetitorInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addCompetitor();
                  }
                }}
                className="flex-1 rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                placeholder="@mkbhd or https://youtube.com/@mkbhd"
              />
              <button
                type="button"
                onClick={addCompetitor}
                className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white"
              >
                Add
              </button>
            </div>
            <ul className="space-y-2">
              {competitors.map((competitor) => (
                <li
                  key={competitor}
                  className="flex items-center justify-between rounded-md border border-slate-200 px-3 py-2 text-sm"
                >
                  {competitor}
                  <button
                    type="button"
                    onClick={() => setCompetitors(competitors.filter((c) => c !== competitor))}
                    className="text-slate-400 hover:text-red-600"
                  >
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {state.error && (
          <p className="mt-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{state.error}</p>
        )}

        <div className="mt-8 flex justify-between">
          <button
            type="button"
            onClick={() => setStep((s) => (s > 1 ? ((s - 1) as 1 | 2) : s))}
            disabled={step === 1}
            className="rounded-md border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 disabled:opacity-40"
          >
            Back
          </button>

          {step < 3 ? (
            <button
              type="button"
              onClick={() => setStep((s) => (s + 1) as 2 | 3)}
              disabled={step === 1 ? !canGoToStep2 : !canGoToStep3}
              className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-40"
            >
              Next
            </button>
          ) : (
            <button
              type="submit"
              disabled={!canSubmit || isPending}
              className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-40"
            >
              {isPending ? "Creating workspace..." : "Finish setup"}
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
