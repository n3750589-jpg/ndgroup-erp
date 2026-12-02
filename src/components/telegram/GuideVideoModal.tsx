import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Play,
  Pause,
  X,
  Phone,
  ShoppingBag,
  MapPin,
  CheckCircle2,
  RotateCcw,
  Film,
} from 'lucide-react';

interface GuideVideoModalProps {
  open: boolean;
  hasCustomVideo: boolean;
  onClose: () => void;
}

const GUIDE_SCENES = [
  {
    id: 0,
    title: '1-qadam: Telefon va Joylashuv',
    subtitle: 'Botda "Telefon raqamni yuborish" va "Joylashuvni yuborish" tugmalarini bosing.',
    icon: Phone,
    badge: 'Tezkor boshlash',
    mockTitle: 'NDGROUP Botga kirish',
    mockDetail: 'Telefon raqamingiz va manzilingiz bir marta saqlanadi — har safar yozmaysiz.',
    color: 'from-sky-600 to-blue-700',
  },
  {
    id: 1,
    title: '2-qadam: Katalogdan tanlang',
    subtitle: 'Qidiruv yoki bo‘limlar orqali tovarlarni topib, "+ Savatga" tugmasini bosing.',
    icon: ShoppingBag,
    badge: 'Qulay katalog',
    mockTitle: 'Mahsulot sonini belgilang',
    mockDetail: 'Kerakli miqdorni "+" / "-" bilan qo‘shib savatga o‘tasiz.',
    color: 'from-red-600 to-rose-700',
  },
  {
    id: 2,
    title: '3-qadam: Geolokatsiyani yuboring',
    subtitle: 'Savatda "Mening Joylashuvimni Aniqlash (GPS)" tugmasini bosing.',
    icon: MapPin,
    badge: 'Aniq yetkazish',
    mockTitle: 'Do‘koningiz xaritada belgilanadi',
    mockDetail: 'Kuryer va admin botiga do‘koningizning aniq xarita nuqtasi tushadi.',
    color: 'from-emerald-600 to-teal-700',
  },
  {
    id: 3,
    title: '4-qadam: Buyurtmani tasdiqlang',
    subtitle: 'To‘lov turini tanlang va "Buyurtmani tasdiqlash" tugmasini bosing!',
    icon: CheckCircle2,
    badge: 'Tayyor!',
    mockTitle: 'Buyurtma #ND-1024 yuborildi',
    mockDetail: 'Operator darhol buyurtmangizni ko‘rib chiqadi va yetkazib berishni boshlaydi.',
    color: 'from-amber-500 to-orange-600',
  },
];

export const GuideVideoModal: React.FC<GuideVideoModalProps> = ({
  open,
  hasCustomVideo,
  onClose,
}) => {
  const [activeScene, setActiveScene] = useState(0);
  const [isPlaying, setIsPlaying] = useState(true);
  const [videoFailed, setVideoFailed] = useState(false);

  useEffect(() => {
    if (!open) return;
    setVideoFailed(false);
    setActiveScene(0);
    setIsPlaying(true);
  }, [open]);

  useEffect(() => {
    if (!open || !isPlaying || (hasCustomVideo && !videoFailed)) return;
    const timer = setInterval(() => {
      setActiveScene((prev) => (prev + 1) % GUIDE_SCENES.length);
    }, 3400);
    return () => clearInterval(timer);
  }, [open, isPlaying, hasCustomVideo, videoFailed]);

  if (!open) return null;

  const scene = GUIDE_SCENES[activeScene];
  const SceneIcon = scene.icon;
  const showCustomVideoPlayer = hasCustomVideo && !videoFailed;

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
        className="fixed inset-0 bg-black/75 backdrop-blur-xs z-50 flex items-center justify-center p-3 sm:p-4"
      >
        <motion.div
          initial={{ opacity: 0, y: 20, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 20, scale: 0.96 }}
          transition={{ duration: 0.2 }}
          onClick={(e) => e.stopPropagation()}
          className="bg-[#111318] text-white border border-white/15 rounded-3xl max-w-md w-full overflow-hidden shadow-2xl"
        >
          {/* Header */}
          <div className="px-4 py-3.5 border-b border-white/10 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-red-600/20 border border-red-500/30 flex items-center justify-center text-red-400">
                <Film className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-xs font-extrabold text-white">Botdan Foydalanish Qo&apos;llanmasi</h3>
                <p className="text-[10px] text-neutral-400">Video yo&apos;riqnoma (1 daqiqada buyurtma berish)</p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-9 h-9 rounded-full hover:bg-white/10 flex items-center justify-center text-neutral-400 hover:text-white cursor-pointer"
              aria-label="Yopish"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Body: Real MP4 Video OR Interactive Animated Video Walkthrough */}
          <div className="p-4 space-y-3.5">
            {showCustomVideoPlayer ? (
              <div className="rounded-2xl overflow-hidden bg-black border border-white/10 aspect-video relative">
                <video
                  src={`/api/public/guide-video?t=${Date.now()}`}
                  controls
                  playsInline
                  autoPlay
                  onError={() => setVideoFailed(true)}
                  className="w-full h-full object-contain bg-black"
                />
              </div>
            ) : (
              <div className="space-y-3">
                {/* Animated Player Screen */}
                <div className={`rounded-2xl bg-gradient-to-br ${scene.color} p-5 min-h-[220px] flex flex-col justify-between relative overflow-hidden shadow-inner`}>
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-extrabold uppercase tracking-wider bg-black/30 px-2.5 py-1 rounded-full">
                      {scene.badge}
                    </span>
                    <span className="text-[11px] font-mono font-bold bg-black/25 px-2 py-0.5 rounded-lg">
                      {activeScene + 1} / {GUIDE_SCENES.length}
                    </span>
                  </div>

                  <motion.div
                    key={scene.id}
                    initial={{ opacity: 0, x: 18 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ duration: 0.35 }}
                    className="my-3 space-y-2.5"
                  >
                    <div className="w-12 h-12 rounded-2xl bg-white/20 backdrop-blur-xs flex items-center justify-center shadow-lg">
                      <SceneIcon className="w-6 h-6 text-white" />
                    </div>
                    <div>
                      <h4 className="text-base font-black text-white leading-tight">{scene.title}</h4>
                      <p className="text-xs text-white/90 mt-1 leading-relaxed">{scene.subtitle}</p>
                    </div>
                    <div className="bg-black/25 border border-white/15 rounded-xl p-2.5">
                      <div className="text-[11px] font-extrabold text-white">{scene.mockTitle}</div>
                      <div className="text-[10px] text-white/80 mt-0.5">{scene.mockDetail}</div>
                    </div>
                  </motion.div>

                  {/* Progress Bar */}
                  <div className="grid grid-cols-4 gap-1.5 pt-1">
                    {GUIDE_SCENES.map((s, idx) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => {
                          setActiveScene(idx);
                          setIsPlaying(false);
                        }}
                        className="h-1.5 rounded-full bg-white/30 overflow-hidden cursor-pointer"
                        aria-label={s.title}
                      >
                        <div
                          className={`h-full bg-white transition-all duration-300 ${
                            idx < activeScene ? 'w-full' : idx === activeScene ? 'w-full' : 'w-0'
                          }`}
                        />
                      </button>
                    ))}
                  </div>
                </div>

                {/* Controls */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setIsPlaying((p) => !p)}
                      className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                      <span>{isPlaying ? 'Pauza' : 'Ijro etish'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveScene(0);
                        setIsPlaying(true);
                      }}
                      className="p-2 rounded-xl bg-white/10 hover:bg-white/15 text-neutral-300 cursor-pointer"
                      aria-label="Qaytadan"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => setActiveScene((prev) => (prev + 1) % GUIDE_SCENES.length)}
                    className="px-3.5 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-xs font-extrabold cursor-pointer"
                  >
                    Keyingi qadam →
                  </button>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={onClose}
              className="w-full py-3 rounded-2xl bg-white text-[#111318] font-extrabold text-xs hover:bg-neutral-200 transition-colors cursor-pointer"
            >
              Tushunarli, Katalogga Qaytish
            </button>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
};
