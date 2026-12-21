import { memo, useEffect, useRef, useState } from 'react';
import type { DraftItem, GameItem } from '../types/app';
import { compressCoverFile, generateAutoCover } from '../services/coverService';
import { normalizeRemixTitle } from '../services/titleUtils';
import { soundService } from '../services/soundService';
import { CheckIcon, CloseIcon } from './Icons';
import { GamePosterArtwork } from './GamePosterArtwork';

interface PublishSheetProps {
  open: boolean;
  target: {
    draftId?: string;
    title: string;
    caption: string;
    hint: string;
    engineId: GameItem['engineId'];
    posterVariant: string;
    coverImage?: string;
    category: GameItem['category'];
    config: GameItem['config'];
    isRemix?: boolean;
  } | null;
  springEnabled: boolean;
  userHandle: string;
  onClose: () => void;
  onConfirmPublish: (payload: {
    draftId?: string;
    title: string;
    coverImage?: string;
  }) => void;
  onToast: (msg: string) => void;
}

/**
 * Clean GPU-only Publish Finalization Sheet
 * Lets the user review/edit the final title and pick or auto-generate a cover before publishing to Feed.
 */
export const PublishSheet = memo(function PublishSheet({
  open,
  target,
  springEnabled,
  userHandle,
  onClose,
  onConfirmPublish,
  onToast,
}: PublishSheetProps) {
  const [title, setTitle] = useState('');
  const [coverImage, setCoverImage] = useState<string | undefined>(undefined);
  const [isCompressing, setIsCompressing] = useState(false);
  const [justConfirmed, setJustConfirmed] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open && target) {
      setTitle(normalizeRemixTitle(target.title, target.isRemix));
      setCoverImage(target.coverImage);
      setJustConfirmed(false);
    }
  }, [open, target?.draftId, target?.title]);

  const handleUploadCover = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setIsCompressing(true);
    try {
      const dataUrl = await compressCoverFile(file);
      setCoverImage(dataUrl);
      soundService.playCopy();
      onToast('کاور انتخاب‌شده فشرده و آماده شد');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'خطا در آپلود تصویر');
    } finally {
      setIsCompressing(false);
    }
  };

  const handleAutoCover = () => {
    if (!target) return;
    const generated = generateAutoCover(
      title || target.title,
      target.category,
      target.config,
      target.engineId
    );
    if (!generated) {
      onToast('امکان تولید کاور نبود');
      return;
    }
    setCoverImage(generated);
    soundService.playBonus();
    onToast('کاور خودکار متناسب با بازی ساخته شد');
  };

  const handleConfirm = () => {
    if (!target || justConfirmed) return;
    const finalTitle = normalizeRemixTitle(title || target.title, target.isRemix);
    const finalCover =
      coverImage ||
      generateAutoCover(finalTitle, target.category, target.config, target.engineId);
    setJustConfirmed(true);
    soundService.playBonus();
    window.setTimeout(() => {
      onConfirmPublish({
        draftId: target.draftId,
        title: finalTitle,
        coverImage: finalCover,
      });
    }, 180);
  };

  const transitionClass = springEnabled ? '' : 'sheet-instant';

  return (
    <>
      <div
        onClick={onClose}
        aria-hidden={!open}
        data-sheet-open={open ? 'true' : 'false'}
        className={`sheet-backdrop ${transitionClass}`}
        style={{ zIndex: 82 }}
      />
      <div
        role="dialog"
        aria-label="انتشار در فید"
        aria-hidden={!open}
        data-sheet-open={open && Boolean(target) ? 'true' : 'false'}
        className={`liquid-glass-sheet sheet-panel ${transitionClass} flex max-h-[88%] flex-col overflow-hidden rounded-t-[32px] px-4 pb-6 pt-2.5`}
        style={{ zIndex: 85 }}
      >
        {target && (
          <>
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/20" />
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="text-[16.5px] font-extrabold text-white">انتشار در فید</h2>
                <p className="text-[11px] text-white/50">
                  نام نهایی و کاور بازی رو مشخص کن (<span dir="ltr">@{userHandle}</span>)
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="بستن"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-white cursor-pointer active:scale-90 transition-transform"
              >
                <CloseIcon size={16} />
              </button>
            </div>

            <div className="flex flex-col gap-3.5 overflow-y-auto no-scrollbar pb-3">
              {/* Cover + Title Card */}
              <div className="glass-static flex items-start gap-3.5 rounded-[22px] p-3.5">
                <div className="h-[132px] w-[99px] shrink-0 overflow-hidden rounded-[16px] border border-white/14 bg-black">
                  <GamePosterArtwork variant={target.posterVariant} coverImage={coverImage} />
                </div>
                <div className="min-w-0 flex-1">
                  <label className="mb-1 block text-[11px] font-semibold text-white/55">
                    نام نهایی بازی
                  </label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="نام بازی"
                    className="prompt-input-clean h-10 w-full rounded-[14px] bg-white/[0.08] px-3 text-[13.5px] font-extrabold text-white"
                  />

                  <div className="mt-3 flex flex-col gap-2">
                    <button
                      type="button"
                      disabled={isCompressing}
                      onClick={() => fileRef.current?.click()}
                      className="h-9 rounded-full bg-white text-[12px] font-extrabold text-[#09090B] cursor-pointer active:scale-95 transition-transform disabled:opacity-60 will-change-transform"
                    >
                      {isCompressing ? 'در حال فشرده‌سازی...' : 'آپلود کاور از گوشی'}
                    </button>
                    <button
                      type="button"
                      onClick={handleAutoCover}
                      className="h-9 rounded-full border border-white/14 bg-white/[0.07] text-[11.5px] font-bold text-white cursor-pointer active:scale-95 transition-transform will-change-transform"
                    >
                      تولید خودکار کاور
                    </button>
                  </div>
                </div>
              </div>

              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                onChange={(e) => void handleUploadCover(e)}
                className="hidden"
              />
            </div>

            <div className="mt-3 flex gap-2">
              <button
                type="button"
                onClick={onClose}
                className="h-[48px] flex-1 rounded-full bg-white/[0.08] text-[13px] font-bold text-white/85 cursor-pointer active:scale-95 transition-transform"
              >
                انصراف
              </button>
              <button
                type="button"
                onClick={handleConfirm}
                className={`flex h-[48px] flex-[1.7] items-center justify-center gap-2 rounded-full text-[13.5px] font-extrabold cursor-pointer active:scale-95 transition-transform will-change-transform ${
                  justConfirmed
                    ? 'bg-[#30D158] text-[#051409]'
                    : 'liquid-glass-bright text-[#09090B]'
                }`}
              >
                {justConfirmed ? (
                  <>
                    <CheckIcon size={17} />
                    <span>ارسال به فید...</span>
                  </>
                ) : (
                  <span>تایید و انتشار در فید</span>
                )}
              </button>
            </div>
          </>
        )}
      </div>
    </>
  );
});

export type PublishTargetFromDraft = DraftItem;
