import { memo, useEffect, useState } from 'react';
import type {
  PreBuildOption,
  PreBuildQuestion,
  PromptLanguage,
} from '../services/preBuildQuestionService';
import { toPersianDigits } from '../data/initialData';
import { soundService } from '../services/soundService';
import { CheckIcon, CloseIcon } from './Icons';

interface PreBuildQuestionFlowProps {
  open: boolean;
  language: PromptLanguage;
  questions: [PreBuildQuestion, PreBuildQuestion] | null;
  onCancel: () => void;
  onComplete: (answers: [PreBuildOption | null, PreBuildOption | null]) => void;
}

export const PreBuildQuestionFlow = memo(function PreBuildQuestionFlow({
  open,
  language,
  questions,
  onCancel,
  onComplete,
}: PreBuildQuestionFlowProps) {
  const [stepIndex, setStepIndex] = useState<0 | 1>(0);
  const [answers, setAnswers] = useState<[PreBuildOption | null, PreBuildOption | null]>([
    null,
    null,
  ]);

  useEffect(() => {
    if (open) {
      setStepIndex(0);
      setAnswers([null, null]);
    }
  }, [open, questions]);

  if (!questions) return null;

  const isFa = language === 'fa';
  const currentQ = questions[stepIndex];
  const selectedId = answers[stepIndex]?.id ?? null;

  const handleSelectOption = (opt: PreBuildOption) => {
    soundService.playTick();
    setAnswers((prev) => {
      const next: [PreBuildOption | null, PreBuildOption | null] = [prev[0], prev[1]];
      next[stepIndex] = prev[stepIndex]?.id === opt.id ? null : opt;
      return next;
    });
  };

  const advance = (finalAnswers: [PreBuildOption | null, PreBuildOption | null]) => {
    if (stepIndex === 0) {
      soundService.playSwipe();
      setStepIndex(1);
    } else {
      soundService.playBonus();
      onComplete(finalAnswers);
    }
  };

  const handleSkip = () => {
    soundService.playTick();
    const next: [PreBuildOption | null, PreBuildOption | null] = [answers[0], answers[1]];
    next[stepIndex] = null;
    setAnswers(next);
    advance(next);
  };

  const handleNext = () => {
    advance(answers);
  };

  const stepLabel = isFa
    ? `سوال ${toPersianDigits(stepIndex + 1)} از ${toPersianDigits(2)}`
    : `Step ${stepIndex + 1} of 2`;

  const nextLabel = isFa
    ? stepIndex === 0
      ? 'سوال بعدی'
      : 'شروع ساخت'
    : stepIndex === 0
      ? 'Next question'
      : 'Start build';

  return (
    <>
      <div
        onClick={onCancel}
        aria-hidden={!open}
        data-qa-open={open ? 'true' : 'false'}
        className="qa-backdrop"
      />
      <div
        role="dialog"
        aria-modal="true"
        dir={isFa ? 'rtl' : 'ltr'}
        aria-hidden={!open}
        data-qa-open={open ? 'true' : 'false'}
        className="qa-panel flex flex-col overflow-hidden p-4"
      >
        {/* Top Header */}
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-white/10 px-2.5 py-1 text-[10.5px] font-bold text-white/85 tabular-nums">
              {stepLabel}
            </span>
            <div className="flex items-center gap-1" aria-hidden="true">
              <span
                className="h-1.5 rounded-full bg-white transition-transform duration-200"
                style={{ width: stepIndex === 0 ? 20 : 8, opacity: stepIndex === 0 ? 1 : 0.35 }}
              />
              <span
                className="h-1.5 rounded-full bg-white transition-transform duration-200"
                style={{ width: stepIndex === 1 ? 20 : 8, opacity: stepIndex === 1 ? 1 : 0.35 }}
              />
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label={isFa ? 'بستن' : 'Close'}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-white cursor-pointer active:scale-90 transition-transform"
          >
            <CloseIcon size={15} />
          </button>
        </div>

        {/* Question Content */}
        <div key={currentQ.id} className="micro-pop flex flex-col">
          <h3 className="text-[16px] font-extrabold leading-snug text-white">
            {currentQ.title}
          </h3>
          <p className="mt-1 text-[11.5px] text-white/55">{currentQ.subtitle}</p>

          <div className="mt-3.5 grid grid-cols-1 gap-2">
            {currentQ.options.map((opt) => {
              const checked = selectedId === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleSelectOption(opt)}
                  className={`flex items-center justify-between gap-3 rounded-[18px] border px-3.5 py-3 transition-transform duration-150 active:scale-[0.98] cursor-pointer ${
                    isFa ? 'text-right' : 'text-left'
                  } ${
                    checked
                      ? 'border-white/75 bg-white/[0.13] text-white'
                      : 'border-white/10 bg-white/[0.04] text-white/85'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-[13px] font-bold leading-snug">{opt.label}</div>
                    <div className="mt-0.5 text-[11px] leading-snug text-white/55">
                      {opt.detail}
                    </div>
                  </div>
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border transition-transform duration-150 ${
                      checked
                        ? 'scale-100 border-white bg-white text-[#09090B]'
                        : 'scale-95 border-white/25 bg-transparent text-transparent'
                    }`}
                  >
                    <CheckIcon size={13} />
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Footer Actions: Explicit Skip + Next/Start Build */}
        <div className="mt-4 flex items-center gap-2">
          <button
            type="button"
            onClick={handleSkip}
            className="h-[44px] flex-1 rounded-full border border-white/12 bg-white/[0.06] text-[12.5px] font-bold text-white/80 cursor-pointer active:scale-95 transition-transform"
          >
            {currentQ.skipLabel}
          </button>
          <button
            type="button"
            onClick={handleNext}
            className="liquid-glass-bright h-[44px] flex-[1.5] rounded-full text-[13px] font-extrabold text-[#09090B] cursor-pointer active:scale-95 transition-transform"
          >
            {nextLabel}
          </button>
        </div>
      </div>
    </>
  );
});
