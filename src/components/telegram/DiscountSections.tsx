import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Gift,
  ArrowRight,
  CheckCircle2,
  Hourglass,
  X,
  Plus,
  Tag,
  Clock,
} from 'lucide-react';
import {
  Category,
  Product,
  Promotion,
  QtyDiscountApplied,
  QtyDiscountPending,
  QtyDiscountResult,
  QtyDiscountRule,
  estimateRuleSavingsForThreshold,
  formatQtyCondition,
  formatQtyRuleHeadline,
  formatQtyThreshold,
  formatScheduleLabel,
  formatShortExpiry,
  formatUzs,
  getQtyRuleType,
  qtyRuleMatches,
} from '../../types';

const EASE_OUT_EXPO: [number, number, number, number] = [0.16, 1, 0.3, 1];

export function getRuleBadgeText(rule: QtyDiscountRule, categories: Category[]): string {
  if (rule.badgeLabel && rule.badgeLabel.trim()) {
    return rule.badgeLabel.trim().toUpperCase().slice(0, 14);
  }
  if (rule.scope === 'category' && rule.targetIds.length === 1) {
    const cat = categories.find((c) => c.id === rule.targetIds[0]);
    if (cat?.nameUz) return cat.nameUz.replace(/\(.*?\)/g, '').trim().toUpperCase().slice(0, 14);
  }
  if (rule.scope === 'brand' && rule.targetIds.length === 1) {
    return rule.targetIds[0].trim().toUpperCase().slice(0, 14);
  }
  if (rule.scope === 'product') {
    const n = Array.isArray(rule.targetIds) ? rule.targetIds.length : 0;
    return n > 0 ? `${n} MAHSULOT` : 'MAHSULOT';
  }
  if (rule.scope === 'all' && getQtyRuleType(rule) !== 'info') return 'BARCHASI';
  return 'AKSIYA';
}

function formatAppliedHeadline(a: QtyDiscountApplied): string {
  if (a.discountType === 'fixed') return `−${formatUzs(a.discountValue || a.amount)} so'm`;
  if (a.discountType === 'bonus') return `+${a.bonusQty || 1} bonus`;
  return `−${Math.round(a.percent * 100) / 100}%`;
}

function formatPendingHeadline(p: QtyDiscountPending): string {
  if (p.discountType === 'fixed') return `−${formatUzs(p.discountValue || 0)} so'm`;
  if (p.discountType === 'bonus') {
    const bonus = Math.round((p.bonusQty || 1) * 100) / 100;
    return p.basis !== 'amount' && p.minQty <= 999 ? `${Math.round(p.minQty)}+${bonus}` : `+${bonus} bonus`;
  }
  return `−${Math.round(p.percent * 100) / 100}%`;
}

function formatMissingPhrase(p: QtyDiscountPending): string {
  if (p.basis === 'amount') return `${formatUzs(Math.ceil(p.missing))} so'mlik`;
  return `${Math.round(p.missing * 100) / 100} ${p.unitLabel || 'dona'}`;
}

interface TopDiscountsSectionProps {
  rules: QtyDiscountRule[];
  promotions: Promotion[];
  categories: Category[];
  qtyDisc: QtyDiscountResult;
  selectedRuleId: string | null;
  onSelectRule: (ruleId: string) => void;
  onOpenAll: () => void;
  onApplyPromoCode: (code: string) => void;
}

export const TopDiscountsSection: React.FC<TopDiscountsSectionProps> = ({
  rules,
  promotions,
  categories,
  qtyDisc,
  selectedRuleId,
  onSelectRule,
  onOpenAll,
  onApplyPromoCode,
}) => {
  if (rules.length === 0 && promotions.length === 0) return null;

  return (
    <section className="space-y-2 pt-0.5" aria-label="Chegirmalar va aksiyalar">
      <div className="flex items-center justify-between px-0.5">
        <div className="flex items-center gap-1.5">
          <Gift className="w-4 h-4 text-[#C8102E] shrink-0" />
          <h2 className="text-[13px] font-extrabold text-neutral-900 tracking-tight">Chegirmalar</h2>
        </div>
        <button
          type="button"
          onClick={onOpenAll}
          className="min-h-[32px] px-1.5 -mr-1.5 text-[11px] font-extrabold text-[#C8102E] hover:text-[#9E0B22] flex items-center gap-0.5 cursor-pointer"
        >
          <span>Hammasi</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="flex gap-2.5 overflow-x-auto overscroll-x-contain no-scrollbar py-0.5 px-0.5 [-webkit-overflow-scrolling:touch]">
        {rules.map((rule, idx) => {
          const isCrimson = idx % 2 === 0;
          const isSelected = selectedRuleId === rule.id;
          const applied = qtyDisc.applied.find((a) => a.ruleId === rule.id);
          const pending = qtyDisc.pending.find((p) => p.ruleId === rule.id);
          const badge = getRuleBadgeText(rule, categories);
          const headline = formatQtyRuleHeadline(rule);
          const isLongHeadline = headline.length >= 7;
          const isInfo = getQtyRuleType(rule) === 'info';

          return (
            <motion.button
              key={rule.id}
              type="button"
              whileTap={{ scale: 0.97 }}
              onClick={() => onSelectRule(rule.id)}
              className={`relative min-w-[148px] w-[46.5%] sm:min-w-[168px] max-w-[230px] shrink-0 rounded-2xl p-3 sm:p-3.5 text-left flex flex-col justify-between transition-shadow cursor-pointer overflow-hidden ${
                isCrimson
                  ? 'bg-gradient-to-br from-[#A20922] via-[#B80D29] to-[#C8102E] text-white shadow-sm shadow-[#A20922]/25'
                  : 'bg-gradient-to-br from-[#2B2B2F] via-[#222226] to-[#17171A] text-white shadow-sm shadow-neutral-900/20'
              } ${isSelected ? 'ring-2 ring-offset-2 ring-[#C8102E]' : ''}`}
            >
              <div className="flex items-start justify-between gap-1.5 min-w-0">
                <span
                  className={`${
                    isLongHeadline
                      ? 'text-[16px] min-[375px]:text-[19px]'
                      : 'text-[22px] min-[375px]:text-[26px]'
                  } font-black leading-none tracking-tight tabular-nums min-w-0 truncate`}
                >
                  {headline}
                </span>
                <span className="bg-white/15 backdrop-blur-[2px] text-white text-[8.5px] min-[375px]:text-[9px] font-extrabold uppercase tracking-wider px-1.5 min-[375px]:px-2 py-0.5 rounded-full max-w-[74px] min-[375px]:max-w-[90px] truncate shrink-0">
                  {badge}
                </span>
              </div>

              <div className="mt-2.5 space-y-1 min-w-0">
                <p className="text-[11px] min-[375px]:text-[11.5px] font-bold leading-snug text-white/95 line-clamp-2 break-words">
                  {isInfo ? rule.title : formatQtyCondition(rule)}
                </p>

                {!applied && !pending && rule.endDate && (
                  <div className="flex items-center gap-1 text-[9.5px] font-bold text-white/75 truncate tabular-nums">
                    <Clock className="w-2.5 h-2.5 shrink-0" />
                    <span className="truncate">{formatShortExpiry(rule.endDate)}</span>
                  </div>
                )}

                {isInfo && !applied && !pending && !rule.endDate && (
                  <div className="text-[9.5px] font-bold text-white/75 truncate">
                    Mahsulotlarni ko&apos;rish →
                  </div>
                )}

                {applied && (
                  <div className="flex items-center gap-1 text-[10px] font-extrabold text-emerald-200 tabular-nums min-w-0">
                    <CheckCircle2 className="w-3 h-3 shrink-0" />
                    <span className="truncate">
                      {applied.discountType === 'bonus'
                        ? `Qo'llandi · +${applied.bonusQty} bonus`
                        : `Qo'llandi · ${formatUzs(applied.amount)} so'm foyda`}
                    </span>
                  </div>
                )}

                {pending && (
                  <div className="space-y-1">
                    <div className="h-1 rounded-full bg-white/25 overflow-hidden">
                      <div
                        className="h-full bg-amber-300 rounded-full origin-left transition-transform duration-300"
                        style={{ transform: `scaleX(${Math.max(0.05, Math.min(1, pending.progressPercent / 100))})` }}
                      />
                    </div>
                    <div className="text-[10px] font-extrabold text-amber-200 leading-tight truncate tabular-nums">
                      Yana {formatMissingPhrase(pending)} kam
                      {pending.estimatedSavings > 0 ? ` · ~${formatUzs(pending.estimatedSavings)} foyda` : ''}
                    </div>
                  </div>
                )}
              </div>
            </motion.button>
          );
        })}

        {promotions.map((promo, pIdx) => {
          const isCrimson = (rules.length + pIdx) % 2 === 0;
          const headline =
            promo.discountType === 'percent' ? `−${promo.discountValue}%` : `−${formatUzs(promo.discountValue)}`;
          return (
            <motion.button
              key={promo.id}
              type="button"
              whileTap={{ scale: 0.97 }}
              onClick={() => onApplyPromoCode(promo.code)}
              className={`relative min-w-[148px] w-[46.5%] sm:min-w-[168px] max-w-[230px] shrink-0 rounded-2xl p-3 sm:p-3.5 text-left flex flex-col justify-between cursor-pointer overflow-hidden ${
                isCrimson
                  ? 'bg-gradient-to-br from-[#A20922] via-[#B80D29] to-[#C8102E] text-white shadow-sm'
                  : 'bg-gradient-to-br from-[#2B2B2F] via-[#222226] to-[#17171A] text-white shadow-sm'
              }`}
            >
              <div className="flex items-start justify-between gap-1.5 min-w-0">
                <span className={`${headline.length >= 7 ? 'text-[16px] min-[375px]:text-[19px]' : 'text-[22px] min-[375px]:text-[26px]'} font-black leading-none tracking-tight tabular-nums min-w-0 truncate`}>
                  {headline}
                </span>
                <span className="bg-white/15 text-white text-[8.5px] min-[375px]:text-[9px] font-extrabold uppercase tracking-wider px-1.5 min-[375px]:px-2 py-0.5 rounded-full max-w-[74px] min-[375px]:max-w-[90px] truncate shrink-0">
                  {promo.code}
                </span>
              </div>
              <div className="mt-2.5 space-y-0.5 min-w-0">
                <p className="text-[11px] min-[375px]:text-[11.5px] font-bold leading-snug text-white/95 line-clamp-2 break-words">
                  {promo.minOrderAmount > 0
                    ? `${formatUzs(promo.minOrderAmount)} so'm va undan ko'p buyurtmaga`
                    : promo.title}
                </p>
                <div className="text-[10px] font-bold text-white/75 flex items-center gap-1 min-w-0">
                  <Tag className="w-3 h-3 shrink-0" />
                  <span className="truncate">
                    Promo-kod: {promo.code}
                    {promo.endDate ? ` · ${formatShortExpiry(promo.endDate)}` : ''}
                  </span>
                </div>
              </div>
            </motion.button>
          );
        })}
      </div>
    </section>
  );
};

interface CategoryDiscountBannerProps {
  rules: QtyDiscountRule[];
  qtyDisc: QtyDiscountResult;
  allProducts: Product[];
  scopeNoun?: string;
}

export const CategoryDiscountBanner: React.FC<CategoryDiscountBannerProps> = ({
  rules,
  qtyDisc,
  allProducts,
  scopeNoun,
}) => {
  if (rules.length === 0) return null;

  return (
    <div className="space-y-2">
      {rules.map((rule) => {
        const applied = qtyDisc.applied.find((a) => a.ruleId === rule.id);
        const pending = qtyDisc.pending.find((p) => p.ruleId === rule.id);
        const isInfo = getQtyRuleType(rule) === 'info';
        const headline = formatQtyRuleHeadline(rule);

        if (isInfo) {
          return (
            <div
              key={rule.id}
              className="bg-[#FFF5F6] border border-dashed border-[#C8102E]/65 rounded-2xl px-3 sm:px-3.5 py-2.5 sm:py-3 flex items-start gap-2.5"
            >
              <Gift className="w-4 h-4 text-[#C8102E] shrink-0 mt-0.5" />
              <div className="min-w-0 break-words">
                <div className="text-xs font-extrabold text-[#9E0B22]">{rule.title}</div>
                <p className="text-[11px] font-semibold text-neutral-700 mt-0.5 leading-snug">
                  {rule.description && rule.description.trim() !== rule.title.trim()
                    ? rule.description
                    : "Faol aksiya · aniq shartlari uchun savdo bo'limi bilan bog'laning."}
                </p>
              </div>
            </div>
          );
        }

        if (applied) {
          const currentLabel = formatQtyThreshold(
            { basis: applied.basis, minQty: applied.minQty, unitLabel: applied.unitLabel },
            applied.qty
          );
          return (
            <div
              key={rule.id}
              className="bg-emerald-50 border border-emerald-300 rounded-2xl px-3.5 py-3 space-y-2"
            >
              <div className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <div className="min-w-0 text-xs leading-snug">
                  <div className="font-extrabold text-emerald-950">
                    {headline} chegirma qo&apos;llandi — {currentLabel} oldingiz
                  </div>
                  <div className="text-[11px] font-extrabold text-emerald-700 mt-0.5 tabular-nums">
                    {applied.discountType === 'bonus'
                      ? `Sizga +${applied.bonusQty} ${applied.bonusProductName || applied.unitLabel} bonus qo'shildi`
                      : `Foydangiz: ${formatUzs(applied.amount)} so'm`}
                  </div>
                </div>
              </div>
              <div className="h-2 rounded-full bg-emerald-200/80 overflow-hidden">
                <div className="h-full bg-emerald-600 rounded-full origin-left scale-x-100" />
              </div>
            </div>
          );
        }

        const ratio = pending ? Math.max(0.03, Math.min(0.99, pending.progressPercent / 100)) : 0;
        const matchingProducts = allProducts.filter((p) =>
          qtyRuleMatches(rule, { productId: p.id, categoryId: p.categoryId, brand: p.brand })
        );
        const potentialSavings = pending
          ? pending.estimatedSavings
          : estimateRuleSavingsForThreshold(rule, matchingProducts, allProducts);
        const isExact = rule.discountType === 'fixed' || (getQtyRuleType(rule) === 'percent' && rule.basis === 'amount');
        const conditionText = formatQtyCondition(rule, scopeNoun);

        return (
          <div
            key={rule.id}
            className="bg-[#FFF5F6] border border-dashed border-[#C8102E]/70 rounded-2xl px-3 sm:px-3.5 py-2.5 sm:py-3 space-y-2"
          >
            <div className="flex items-start gap-2">
              <Gift className="w-4 h-4 text-[#C8102E] shrink-0 mt-0.5" />
              <div className="min-w-0 break-words text-xs leading-snug space-y-0.5">
                <p className="font-bold text-neutral-900">
                  <span className="font-black text-[#9E0B22] tabular-nums">{headline} chegirma</span>
                  {' — '}
                  {conditionText}.
                </p>

                {pending ? (
                  <p className="text-[11.5px] font-semibold text-neutral-800 tabular-nums">
                    Savatingizda:{' '}
                    <span className="font-extrabold">
                      {formatQtyThreshold(
                        { basis: pending.basis, minQty: pending.minQty, unitLabel: pending.unitLabel },
                        pending.qty
                      )}
                    </span>
                    {' · yana '}
                    <span className="font-black text-[#C8102E]">{formatMissingPhrase(pending)} kam</span>
                    {" — qo'shing"}
                  </p>
                ) : (
                  <p className="text-[11px] font-semibold text-neutral-600">
                    Savatingizga qo&apos;shsangiz chegirma avtomatik hisoblanadi.
                  </p>
                )}

                {potentialSavings > 0 && (
                  <p className="text-[11px] font-extrabold text-emerald-700 tabular-nums">
                    Aksiyali olsangiz {isExact ? '' : '~'}
                    {formatUzs(potentialSavings)} so&apos;m foyda qilasiz
                  </p>
                )}

                {rule.endDate && (
                  <p className="text-[10px] font-bold text-neutral-500 flex items-center gap-1 tabular-nums">
                    <Clock className="w-3 h-3 shrink-0" />
                    <span>Amal qilish muddati: {formatScheduleLabel(rule.endDate)} gacha</span>
                  </p>
                )}
              </div>
            </div>

            <div className="h-2 rounded-full bg-rose-200/70 overflow-hidden">
              <div
                className="h-full bg-[#C8102E] rounded-full origin-left transition-transform duration-300"
                style={{ transform: `scaleX(${ratio})` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
};

interface CartAppliedDiscountBannerProps {
  applied: QtyDiscountApplied;
}

export const CartAppliedDiscountBanner: React.FC<CartAppliedDiscountBannerProps> = ({ applied }) => {
  const currentLabel = formatQtyThreshold(
    { basis: applied.basis, minQty: applied.minQty, unitLabel: applied.unitLabel },
    applied.qty
  );
  return (
    <div className="bg-emerald-50 border border-emerald-200 rounded-xl px-2.5 sm:px-3 py-2 flex flex-wrap min-[360px]:flex-nowrap items-center justify-between gap-2">
      <div className="flex items-start gap-2 min-w-0 flex-1">
        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
        <div className="text-[11.5px] leading-snug text-emerald-950 min-w-0 break-words">
          <span className="font-extrabold">
            {applied.title} {formatAppliedHeadline(applied)} qo&apos;llandi
          </span>
          <span className="text-emerald-800 font-semibold"> — {currentLabel} oldingiz</span>
        </div>
      </div>
      <span className="text-[11px] font-black text-emerald-700 whitespace-nowrap shrink-0 tabular-nums">
        {applied.discountType === 'bonus'
          ? `+${applied.bonusQty} bonus`
          : `−${formatUzs(applied.amount)} so'm`}
      </span>
    </div>
  );
};

interface CartPendingDiscountBannerProps {
  pending: QtyDiscountPending;
  quickAddQty?: number;
  quickAddLabel?: string;
  onQuickAdd?: () => void;
  onBrowseRule: (ruleId: string) => void;
}

export const CartPendingDiscountBanner: React.FC<CartPendingDiscountBannerProps> = ({
  pending,
  quickAddQty,
  quickAddLabel,
  onQuickAdd,
  onBrowseRule,
}) => {
  const ratio = Math.max(0.03, Math.min(0.99, pending.progressPercent / 100));
  const missingPhrase = formatMissingPhrase(pending);
  const currentLabel = formatQtyThreshold(
    { basis: pending.basis, minQty: pending.minQty, unitLabel: pending.unitLabel },
    pending.qty
  );
  const targetLabel = formatQtyThreshold({
    basis: pending.basis,
    minQty: pending.minQty,
    unitLabel: pending.unitLabel,
  });
  const isExact = pending.discountType === 'fixed' || (pending.discountType === 'percent' && pending.basis === 'amount');

  return (
    <div className="bg-amber-50 border border-amber-200 rounded-xl px-2.5 sm:px-3 py-2.5 space-y-2">
      <div className="flex flex-wrap min-[360px]:flex-nowrap items-start justify-between gap-2">
        <div className="flex items-start gap-2 min-w-0 flex-1">
          <Hourglass className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <div className="min-w-0 space-y-0.5 break-words">
            <div className="text-[11.5px] font-extrabold text-amber-950 leading-snug tabular-nums">
              {pending.title} {formatPendingHeadline(pending)} uchun yana{' '}
              <span className="text-[#B45309] underline decoration-amber-400 underline-offset-2">{missingPhrase} kam</span>
            </div>
            <div className="text-[10.5px] font-semibold text-amber-800/90 tabular-nums">
              Hozir: {currentLabel} / {targetLabel}
            </div>
            {pending.estimatedSavings > 0 && (
              <div className="text-[11px] font-extrabold text-emerald-700 tabular-nums">
                {pending.discountType === 'bonus'
                  ? `Yetkazsangiz +${pending.bonusQty || 1} ${pending.bonusProductName || pending.unitLabel} (~${formatUzs(pending.estimatedSavings)} so'm foyda)`
                  : `Aksiyali olsangiz ${isExact ? '' : '~'}${formatUzs(pending.estimatedSavings)} so'm foyda qilasiz`}
              </div>
            )}
          </div>
        </div>

        {onQuickAdd && quickAddQty && quickAddQty > 0 ? (
          <button
            type="button"
            onClick={onQuickAdd}
            className="min-h-[34px] px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-extrabold flex items-center gap-0.5 shrink-0 whitespace-nowrap cursor-pointer tabular-nums"
          >
            <Plus className="w-3 h-3 stroke-[2.75]" />
            <span>{quickAddLabel || `${quickAddQty} ${pending.unitLabel || ''}`}</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onBrowseRule(pending.ruleId)}
            className="min-h-[34px] px-2.5 py-1 rounded-lg bg-white hover:bg-amber-100 border border-amber-300 text-amber-900 text-[11px] font-extrabold flex items-center gap-0.5 shrink-0 whitespace-nowrap cursor-pointer"
          >
            <span>Qo&apos;shish</span>
            <ArrowRight className="w-3 h-3" />
          </button>
        )}
      </div>

      <div className="h-1.5 rounded-full bg-amber-200/80 overflow-hidden">
        <div
          className="h-full bg-amber-500 rounded-full origin-left transition-transform duration-300"
          style={{ transform: `scaleX(${ratio})` }}
        />
      </div>
    </div>
  );
};

interface CatalogPendingToastProps {
  pending: QtyDiscountPending;
  hasFloatingCartDock: boolean;
  extraDockHeight?: boolean;
  onOpenRule: (ruleId: string) => void;
  onDismiss: () => void;
}

export const CatalogPendingToast: React.FC<CatalogPendingToastProps> = ({
  pending,
  hasFloatingCartDock,
  extraDockHeight = false,
  onOpenRule,
  onDismiss,
}) => {
  const ratio = Math.max(0.03, Math.min(0.99, pending.progressPercent / 100));
  const missingPhrase = formatMissingPhrase(pending);
  const isExact = pending.discountType === 'fixed' || (pending.discountType === 'percent' && pending.basis === 'amount');

  return (
    <motion.div
      key={`pending-toast-${pending.ruleId}`}
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 12 }}
      transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
      className={`fixed left-0 right-0 z-30 px-3 pointer-events-none ${
        hasFloatingCartDock
          ? extraDockHeight
            ? 'bottom-[calc(10.2rem+env(safe-area-inset-bottom))]'
            : 'bottom-[calc(8.4rem+env(safe-area-inset-bottom))]'
          : 'bottom-[calc(4.6rem+env(safe-area-inset-bottom))]'
      }`}
    >
      <div className="max-w-xl mx-auto pointer-events-auto">
        <div className="bg-amber-50/98 backdrop-blur-md border border-amber-300 rounded-2xl px-3 py-2 shadow-lg shadow-amber-900/10 space-y-1.5">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onOpenRule(pending.ruleId)}
              className="flex-1 min-w-0 flex items-center gap-2 text-left cursor-pointer"
            >
              <Hourglass className="w-4 h-4 text-amber-600 shrink-0" />
              <div className="min-w-0">
                <div className="text-[11px] font-extrabold text-amber-950 truncate tabular-nums">
                  {pending.title} {formatPendingHeadline(pending)} uchun yana {missingPhrase} kam
                </div>
                {pending.estimatedSavings > 0 && (
                  <div className="text-[10px] font-extrabold text-emerald-700 truncate tabular-nums">
                    Aksiyali olsangiz {isExact ? '' : '~'}
                    {formatUzs(pending.estimatedSavings)} so&apos;m foyda
                  </div>
                )}
              </div>
              <ArrowRight className="w-3.5 h-3.5 text-amber-700 shrink-0" />
            </button>
            <button
              type="button"
              onClick={onDismiss}
              className="p-1 text-amber-700 hover:text-amber-950 rounded-lg shrink-0 cursor-pointer"
              aria-label="Yopish"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="h-1 rounded-full bg-amber-200 overflow-hidden">
            <div
              className="h-full bg-amber-500 rounded-full origin-left transition-transform duration-300"
              style={{ transform: `scaleX(${ratio})` }}
            />
          </div>
        </div>
      </div>
    </motion.div>
  );
};

interface AllDiscountsSheetProps {
  open: boolean;
  onClose: () => void;
  rules: QtyDiscountRule[];
  promotions: Promotion[];
  categories: Category[];
  allProducts: Product[];
  qtyDisc: QtyDiscountResult;
  onSelectRule: (ruleId: string) => void;
  onApplyPromoCode: (code: string) => void;
}

export const AllDiscountsSheet: React.FC<AllDiscountsSheetProps> = ({
  open,
  onClose,
  rules,
  promotions,
  categories,
  allProducts,
  qtyDisc,
  onSelectRule,
  onApplyPromoCode,
}) => (
  <AnimatePresence>
    {open && (
      <motion.div
        key="all-discounts-backdrop"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.18 }}
        onClick={onClose}
        className="fixed inset-0 bg-black/60 backdrop-blur-xs z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
      >
        <motion.div
          key="all-discounts-sheet"
          initial={{ opacity: 0, y: 36 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 32 }}
          transition={{ type: 'spring', stiffness: 360, damping: 30 }}
          onClick={(e) => e.stopPropagation()}
          className="bg-white rounded-t-3xl sm:rounded-3xl max-w-md w-full max-h-[82dvh] flex flex-col overflow-hidden shadow-2xl border border-neutral-200"
        >
          <div className="px-5 py-4 border-b border-neutral-200 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Gift className="w-5 h-5 text-[#C8102E]" />
              <h3 className="text-sm font-black text-neutral-900">Barcha faol chegirmalar</h3>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[38px] min-w-[38px] rounded-full hover:bg-neutral-100 text-neutral-500 flex items-center justify-center cursor-pointer"
              aria-label="Yopish"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] space-y-3">
            {rules.map((rule, idx) => {
              const applied = qtyDisc.applied.find((a) => a.ruleId === rule.id);
              const pending = qtyDisc.pending.find((p) => p.ruleId === rule.id);
              const isInfo = getQtyRuleType(rule) === 'info';
              const matching = allProducts.filter((p) =>
                qtyRuleMatches(rule, { productId: p.id, categoryId: p.categoryId, brand: p.brand })
              );
              const potential = pending
                ? pending.estimatedSavings
                : estimateRuleSavingsForThreshold(rule, matching, allProducts);
              const badge = getRuleBadgeText(rule, categories);
              const isCrimson = idx % 2 === 0;

              return (
                <div
                  key={rule.id}
                  className="rounded-2xl border border-neutral-200 overflow-hidden bg-white shadow-xs"
                >
                  <div
                    className={`px-4 py-3 text-white flex items-center justify-between gap-2 ${
                      isCrimson ? 'bg-[#B00D26]' : 'bg-[#222226]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-lg sm:text-xl font-black leading-none tabular-nums">
                        {formatQtyRuleHeadline(rule)}
                      </div>
                      <div className="text-xs font-bold text-white/95 mt-1 break-words">{rule.title}</div>
                    </div>
                    <span className="bg-white/15 text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-1 rounded-full shrink-0 max-w-[100px] truncate">
                      {badge}
                    </span>
                  </div>

                  <div className="p-3.5 space-y-2 text-xs">
                    <p className="text-neutral-700 font-semibold leading-snug break-words">
                      {isInfo
                        ? rule.description && rule.description.trim() !== rule.title.trim()
                          ? rule.description
                          : "Faol aksiya · aniq shartlari uchun savdo bo'limi bilan bog'laning."
                        : formatQtyCondition(rule)}
                    </p>

                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[10.5px] font-bold text-neutral-500 tabular-nums">
                      <span>
                        {rule.scope === 'product'
                          ? `Faqat ${matching.length} ta aniq mahsulotga`
                          : rule.scope === 'category'
                            ? 'Tanlangan kategoriyaga'
                            : rule.scope === 'brand'
                              ? 'Tanlangan brendga'
                              : 'Barcha mahsulotlarga'}
                      </span>
                      {rule.endDate && (
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3 h-3 shrink-0" />
                          {formatScheduleLabel(rule.endDate)} gacha
                        </span>
                      )}
                    </div>

                    {!isInfo && applied && (
                      <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl px-3 py-2 font-extrabold flex items-center gap-1.5 tabular-nums">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        <span>
                          {applied.discountType === 'bonus'
                            ? `Qo'llandi · +${applied.bonusQty} bonus`
                            : `Qo'llandi · ${formatUzs(applied.amount)} so'm foyda`}
                        </span>
                      </div>
                    )}

                    {!isInfo && pending && (
                      <div className="bg-amber-50 border border-amber-200 text-amber-950 rounded-xl px-3 py-2 space-y-1.5">
                        <div className="text-[11px] font-extrabold tabular-nums">
                          Yana {formatMissingPhrase(pending)} kam
                          {pending.estimatedSavings > 0
                            ? ` · olsangiz ~${formatUzs(pending.estimatedSavings)} so'm foyda`
                            : ''}
                        </div>
                        <div className="h-1.5 rounded-full bg-amber-200 overflow-hidden">
                          <div
                            className="h-full bg-amber-500 rounded-full origin-left"
                            style={{ transform: `scaleX(${Math.max(0.03, Math.min(0.99, pending.progressPercent / 100))})` }}
                          />
                        </div>
                      </div>
                    )}

                    {!isInfo && !applied && !pending && potential > 0 && (
                      <div className="text-[11px] font-extrabold text-emerald-700 tabular-nums">
                        Shartni bajarsangiz kamida ~{formatUzs(potential)} so&apos;m foyda qilasiz
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        onSelectRule(rule.id);
                        onClose();
                      }}
                      className="w-full min-h-[40px] bg-neutral-900 hover:bg-[#C8102E] text-white font-bold text-xs rounded-xl flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <span>Mahsulotlarni ko&apos;rish ({matching.length})</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}

            {promotions.map((promo) => (
              <div key={promo.id} className="rounded-2xl border border-neutral-200 p-3.5 space-y-2 bg-neutral-50">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="bg-[#C8102E] text-white text-xs font-black px-2.5 py-1 rounded-lg tabular-nums shrink-0">
                      {promo.discountType === 'percent'
                        ? `−${promo.discountValue}%`
                        : `−${formatUzs(promo.discountValue)} so'm`}
                    </span>
                    <span className="text-xs font-extrabold text-neutral-900 break-words">{promo.title}</span>
                  </div>
                  <span className="font-mono text-[11px] font-black text-neutral-700 bg-white border border-neutral-300 px-2 py-0.5 rounded-lg shrink-0">
                    {promo.code}
                  </span>
                </div>
                {promo.minOrderAmount > 0 && (
                  <p className="text-[11px] text-neutral-600 font-semibold tabular-nums">
                    Minimal buyurtma: {formatUzs(promo.minOrderAmount)} so&apos;m
                  </p>
                )}
                <button
                  type="button"
                  onClick={() => {
                    onApplyPromoCode(promo.code);
                    onClose();
                  }}
                  className="w-full min-h-[38px] bg-white hover:bg-neutral-100 border border-neutral-300 text-neutral-900 font-bold text-xs rounded-xl cursor-pointer"
                >
                  Promo-kodni savatga qo&apos;llash
                </button>
              </div>
            ))}
          </div>
        </motion.div>
      </motion.div>
    )}
  </AnimatePresence>
);
