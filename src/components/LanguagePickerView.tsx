'use client';

import React, { useState } from 'react';
import {
  getSavedAiLanguage,
  saveAiLanguage,
  SUPPORTED_LANGUAGES,
} from '@/lib/languages';

interface LanguagePickerViewProps {
  onBack: () => void;
}

export function LanguagePickerView({ onBack }: LanguagePickerViewProps) {
  const [selectedCode, setSelectedCode] = useState<string>(() => getSavedAiLanguage());

  const suggested = SUPPORTED_LANGUAGES.filter(
    (l) => l.code === 'auto' || l.code === 'en'
  );
  const others = SUPPORTED_LANGUAGES.filter(
    (l) => l.code !== 'auto' && l.code !== 'en'
  );

  const handleSelect = (code: string) => {
    setSelectedCode(code);
    saveAiLanguage(code);
  };

  return (
    <section className="mx-auto w-full max-w-[840px] px-6 pb-32 pt-space-lg">
      <div className="mb-space-lg flex items-center gap-3">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back to Settings"
          className="essential-focus flex h-10 w-10 items-center justify-center rounded-full bg-surface-card text-text-primary transition-colors hover:bg-surface-subtle active:scale-[0.96]"
        >
          <span className="material-symbols-outlined text-[20px]">arrow_back</span>
        </button>
        <div>
          <h1 className="font-headline-lg text-headline-lg text-text-primary">Language</h1>
          <p className="mt-1 font-body-sm text-body-sm text-text-secondary">
            Used for Nothing Cloud AI capture analysis and audio transcription requests.
          </p>
        </div>
      </div>

      {/* SUGGESTED */}
      <div className="mb-space-xl">
        <p className="mb-space-sm px-2 font-section-label text-section-label uppercase text-text-secondary">
          SUGGESTED
        </p>
        <div
          role="radiogroup"
          aria-label="Suggested AI languages"
          className="overflow-hidden rounded-[28px] bg-surface-card divide-y divide-surface-subtle"
        >
          {suggested.map((lang) => {
            const active = selectedCode === lang.code;
            return (
              <button
                key={lang.code}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => handleSelect(lang.code)}
                className="essential-focus flex w-full items-center justify-between px-space-lg py-4 text-left transition-colors hover:bg-surface-subtle"
              >
                <div>
                  <p className="font-body-md text-body-md font-medium text-text-primary">
                    {lang.name}
                  </p>
                  <p className="font-body-sm text-body-sm text-text-secondary">
                    {lang.nativeName}
                  </p>
                </div>
                <span
                  className={`flex h-[22px] w-[22px] items-center justify-center rounded-full border ${
                    active ? 'border-text-primary' : 'border-text-tertiary'
                  }`}
                >
                  {active && <span className="h-2.5 w-2.5 rounded-full bg-text-primary" />}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* OTHER LANGUAGES */}
      <div>
        <p className="mb-space-sm px-2 font-section-label text-section-label uppercase text-text-secondary">
          OTHER LANGUAGES
        </p>
        <div
          role="radiogroup"
          aria-label="Other AI languages"
          className="overflow-hidden rounded-[28px] bg-surface-card divide-y divide-surface-subtle"
        >
          {others.map((lang) => {
            const active = selectedCode === lang.code;
            return (
              <button
                key={lang.code}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => handleSelect(lang.code)}
                className="essential-focus flex w-full items-center justify-between px-space-lg py-4 text-left transition-colors hover:bg-surface-subtle"
              >
                <div>
                  <p className="font-body-md text-body-md font-medium text-text-primary">
                    {lang.name}
                  </p>
                  <p className="font-body-sm text-body-sm text-text-secondary">
                    {lang.nativeName}
                  </p>
                </div>
                <span
                  className={`flex h-[22px] w-[22px] items-center justify-center rounded-full border ${
                    active ? 'border-text-primary' : 'border-text-tertiary'
                  }`}
                >
                  {active && <span className="h-2.5 w-2.5 rounded-full bg-text-primary" />}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
