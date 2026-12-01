import React, { useState } from 'react';
import { Download, FileSpreadsheet, CheckCircle2, HelpCircle, FileText, ArrowRight } from 'lucide-react';
import { IMPORT_TEMPLATES, downloadTemplateById, TemplateDefinition } from '../../utils/templateUtils';

export const ImportTemplatesHub: React.FC = () => {
  const [selectedTemplate, setSelectedTemplate] = useState<TemplateDefinition>(IMPORT_TEMPLATES[0]);
  const [downloadedId, setDownloadedId] = useState<string | null>(null);

  const handleDownload = (id: string) => {
    downloadTemplateById(id);
    setDownloadedId(id);
    setTimeout(() => setDownloadedId(null), 3000);
  };

  return (
    <div className="space-y-4 text-xs font-sans max-w-6xl mx-auto animate-fadeIn">
      {/* Header */}
      <div className="bg-gradient-to-r from-emerald-900 via-teal-900 to-slate-900 text-white p-5 rounded-3xl shadow-xl flex flex-col md:flex-row md:items-center justify-between gap-4 border border-emerald-500/20">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 bg-emerald-500/20 text-emerald-300 px-3 py-1 rounded-full text-[11px] font-bold border border-emerald-500/30">
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>EXCEL & CSV IMPORT SHABLONLARI</span>
          </div>
          <h2 className="text-base font-black">
            Ma'lumotlarni ERP Tizimiga Import Qilish Shablonlari
          </h2>
          <p className="text-slate-300 text-[11px] max-w-2xl leading-relaxed">
            Quyida mahsulotlar, B2B mijozlar, kategoriyalar, xodimlar va teritoriyalarni ommaviy kiritish uchun barcha rasmiy va tayyor shablonlar joylashtirilgan.
          </p>
        </div>

        <button
          onClick={() => IMPORT_TEMPLATES.forEach((t) => downloadTemplateById(t.id))}
          className="bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black px-4 py-2.5 rounded-2xl flex items-center gap-2 shadow-lg shadow-emerald-500/20 transition-all shrink-0 cursor-pointer"
        >
          <Download className="w-4 h-4 stroke-[2.5]" />
          <span>Barcha Shablonlarni Yuklash (.CSV)</span>
        </button>
      </div>

      {/* Main Grid: Template Cards list + Active Template Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Templates Selector Cards */}
        <div className="space-y-2 lg:col-span-1">
          <div className="text-slate-500 font-extrabold uppercase text-[10px] tracking-wider px-1">
            Mavjud Import Shablonlari ({IMPORT_TEMPLATES.length} ta):
          </div>

          {IMPORT_TEMPLATES.map((tpl) => {
            const isSelected = selectedTemplate.id === tpl.id;
            return (
              <div
                key={tpl.id}
                onClick={() => setSelectedTemplate(tpl)}
                className={`p-3.5 rounded-2xl border transition-all cursor-pointer flex items-start justify-between gap-3 ${
                  isSelected
                    ? 'bg-teal-50/90 border-teal-500 shadow-md ring-2 ring-teal-500/20'
                    : 'bg-white border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="flex items-start gap-2.5">
                  <div className="text-xl p-1 bg-slate-100 rounded-xl shrink-0">{tpl.icon}</div>
                  <div>
                    <h4 className="font-extrabold text-slate-900 text-xs">{tpl.titleUz}</h4>
                    <p className="text-[10px] text-slate-500 line-clamp-1 mt-0.5">{tpl.descriptionUz}</p>
                    <span className="inline-block text-[10px] font-mono text-teal-700 bg-teal-100/60 px-2 py-0.5 rounded-md mt-1 font-bold">
                      {tpl.filename}
                    </span>
                  </div>
                </div>

                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    handleDownload(tpl.id);
                  }}
                  className={`p-2 rounded-xl transition-all shrink-0 ${
                    downloadedId === tpl.id
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-teal-600 hover:text-white'
                  }`}
                  title="Shablonni yuklab olish"
                >
                  {downloadedId === tpl.id ? (
                    <CheckCircle2 className="w-4 h-4" />
                  ) : (
                    <Download className="w-4 h-4" />
                  )}
                </button>
              </div>
            );
          })}
        </div>

        {/* Selected Template Details & Data Preview */}
        <div className="lg:col-span-2 space-y-4">
          <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-sm space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-3">
                <span className="text-2xl">{selectedTemplate.icon}</span>
                <div>
                  <h3 className="font-black text-slate-900 text-sm">{selectedTemplate.titleUz}</h3>
                  <span className="text-[11px] font-mono text-slate-500">{selectedTemplate.filename}</span>
                </div>
              </div>

              <button
                onClick={() => handleDownload(selectedTemplate.id)}
                className="bg-teal-600 hover:bg-teal-700 text-white font-extrabold px-4 py-2 rounded-xl flex items-center gap-2 shadow-md shadow-teal-600/20 transition-all text-xs"
              >
                <Download className="w-4 h-4" />
                <span>Ushbu Shablonni Yuklash (.CSV)</span>
              </button>
            </div>

            <p className="text-xs text-slate-600 bg-slate-50 p-3 rounded-2xl border border-slate-100">
              {selectedTemplate.descriptionUz}
            </p>

            {/* Structure Preview Table */}
            <div>
              <div className="font-extrabold text-slate-800 text-xs mb-2 flex items-center gap-1.5">
                <FileText className="w-4 h-4 text-teal-600" />
                <span>Shablon ustunlari va namunaviy ma'lumotlar struktura ko'rinishi:</span>
              </div>

              <div className="overflow-x-auto rounded-2xl border border-slate-200">
                <table className="w-full text-[11px] text-left">
                  <thead className="bg-slate-100 font-extrabold text-slate-800 border-b border-slate-200">
                    <tr>
                      <th className="p-2.5">#</th>
                      {selectedTemplate.headers.map((h, idx) => (
                        <th key={idx} className="p-2.5 whitespace-nowrap">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-medium text-slate-700">
                    {selectedTemplate.sampleRows.map((row, rIdx) => (
                      <tr key={rIdx} className="hover:bg-slate-50">
                        <td className="p-2.5 font-bold text-slate-400 font-mono">{rIdx + 1}</td>
                        {row.map((cell, cIdx) => (
                          <td key={cIdx} className="p-2.5 whitespace-nowrap">
                            {cell}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Instruction Banner */}
            <div className="bg-amber-50 border border-amber-200 p-3.5 rounded-2xl space-y-1.5 text-[11px] text-amber-900">
              <div className="font-extrabold flex items-center gap-1.5 text-amber-950">
                <HelpCircle className="w-4 h-4 text-amber-600" />
                <span>Import qilish bo'yicha ko'rsatmalari:</span>
              </div>
              <ul className="list-disc list-inside space-y-1 text-[11px] text-slate-700 pl-1">
                <li>Ushbu fayllar Microsoft Excel va Google Sheets bilan mos keluvchi <b>UTF-8 (BOM)</b> formatida yaratilgan.</li>
                <li>Shablondagi 1-qator (sarlovhalar) o'zgartirilmasligi kerak.</li>
                <li>Yangi ma'lumotlarni 2-qatordan boshlab to'ldiring va CSV formatida saqlab, import tugmasiga yuklang.</li>
              </ul>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
