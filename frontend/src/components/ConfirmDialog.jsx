import React from 'react';

export default function ConfirmDialog({ isOpen, title, message, confirmText, cancelText, isDanger, onConfirm, onCancel, loading }) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
      <div className="bg-surface rounded-lg border-2 border-on-surface shadow-lg max-w-sm w-full mx-4">
        {/* Header */}
        <div className="border-b-2 border-outline px-6 py-4">
          <h3 className="text-headline-sm font-headline text-on-surface">
            {title}
          </h3>
        </div>

        {/* Body */}
        <div className="px-6 py-4">
          <p className="text-body-md text-on-surface-variant leading-relaxed">
            {message}
          </p>
          {isDanger && (
            <div className="mt-4 p-3 bg-[#ffdad6] border border-[#C62828] rounded text-body-sm text-[#C62828]">
              ⚠️ This action cannot be undone.
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="border-t-2 border-outline px-6 py-4 flex gap-3 justify-end">
          <button
            onClick={onCancel}
            disabled={loading}
            className="px-4 py-2 border-2 border-outline rounded text-on-surface hover:bg-surface-container-low disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            {cancelText || 'Cancel'}
          </button>
          <button
            onClick={onConfirm}
            disabled={loading}
            className={`px-4 py-2 border-2 rounded font-semibold transition-colors ${
              isDanger
                ? 'bg-[#C62828] text-white border-[#C62828] hover:bg-[#B71C1C] disabled:opacity-50'
                : 'bg-primary text-on-primary border-primary hover:bg-primary-container disabled:opacity-50'
            } disabled:cursor-not-allowed`}
          >
            {loading ? '...' : (confirmText || 'Confirm')}
          </button>
        </div>
      </div>
    </div>
  );
}
