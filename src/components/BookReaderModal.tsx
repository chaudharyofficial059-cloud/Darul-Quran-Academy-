import { BookOpen, Download, Printer, X } from 'lucide-react';
import { isSafeAcademyUrl } from '../services/madrasaService';
import { LibraryResource } from '../types/madrasa';

interface BookReaderModalProps {
  book: LibraryResource;
  onClose: () => void;
}

export function BookReaderModal({ book, onClose }: BookReaderModalProps) {
  const hasPdfUrl = isSafeAcademyUrl(book.fileUrl);
  const sections = book.studySections || [];

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div className="bg-white border border-slate-200 rounded-2xl max-w-3xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
        <div className="px-6 py-4 bg-[#0A1931] text-white flex items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="text-[11px] uppercase tracking-wider text-amber-300 font-semibold">
              DARUL QURAN ACADEMY · {book.category} {book.isFreeCatalog ? '· FREE LIBRARY' : ''}
            </div>
            <h3 className="text-base font-bold truncate">{book.title}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-300 hover:text-white cursor-pointer shrink-0"
            aria-label="Close book reader"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-5 text-xs">
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-slate-500">
                Course: <strong className="text-slate-900">{book.courseTitle}</strong>
              </div>
              <div className="text-slate-500 mt-0.5">
                Author / Desk: <strong className="text-slate-800">{book.author}</strong>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {hasPdfUrl && (
                <a
                  href={book.fileUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#0F2547] text-white font-semibold rounded-lg"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Open / Download PDF</span>
                </a>
              )}
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 font-medium rounded-lg cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print / Save PDF</span>
              </button>
            </div>
          </div>

          {book.summary && (
            <div className="p-4 bg-amber-50/70 border border-amber-200 rounded-xl text-slate-800 leading-relaxed">
              {book.summary}
            </div>
          )}

          {sections.length > 0 ? (
            <div className="space-y-4">
              {sections.map((sec, idx) => (
                <div key={idx} className="border border-slate-200 rounded-xl p-5 space-y-3">
                  <div className="flex items-center gap-2 font-bold text-sm text-[#0F2547]">
                    <BookOpen className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>{sec.heading}</span>
                  </div>
                  {sec.arabic && (
                    <div
                      dir="rtl"
                      className="font-arabic text-xl sm:text-2xl leading-loose text-amber-900 bg-amber-50/50 border border-amber-100 rounded-lg px-4 py-3 text-right"
                    >
                      {sec.arabic}
                    </div>
                  )}
                  <p className="text-slate-700 leading-relaxed">{sec.content}</p>
                </div>
              ))}
            </div>
          ) : (
            <div className="p-6 border border-slate-200 rounded-xl text-center text-slate-600">
              {hasPdfUrl
                ? 'Use "Open / Download PDF" above to view or download this full PDF textbook.'
                : 'Study notes for this resource will be updated by Academy Administration.'}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
